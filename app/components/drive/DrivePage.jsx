'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import toast from 'react-hot-toast';
import {
  Eye, Download, Pencil, Move, Copy, Trash2, Share2, Link as LinkIcon, FolderOpen, Archive,
  Star, Scissors, ClipboardPaste, Info, FolderPlus, Upload, FolderUp, LayoutGrid, List,
  RefreshCw, Keyboard, KeyRound, Clock, PanelRight, Files, ShieldAlert, NotebookPen, TriangleAlert,
} from 'lucide-react';
import Navbar from '@/app/components/Navbar';
import Sidebar from './Sidebar';
import Breadcrumbs from './Breadcrumbs';
import Toolbar from './Toolbar';
import ViewControls from './ViewControls';
import FileGrid from './FileGrid';
import FileList from './FileList';
import FilterBar from './FilterBar';
import ContextMenu from './ContextMenu';
import SelectionBar from './SelectionBar';
import NewFolderModal from './NewFolderModal';
import RenameDialog from './RenameDialog';
import ConfirmDialog from './ConfirmDialog';
import UploadProgress from './UploadProgress';
import CommandPalette from './CommandPalette';
import DetailsPanel from './DetailsPanel';
import { GridSkeleton, ListSkeleton } from './Skeletons';
import lazyDialog from '@/app/lib/lazyDialog';
import useDialog from '@/app/hooks/useDialog';
import useDriveData from '@/app/hooks/useDriveData';
import useSelection from '@/app/hooks/useSelection';
import useContextMenu from '@/app/hooks/useContextMenu';
import useKeyboardShortcuts from '@/app/hooks/useKeyboardShortcuts';
import useClipboard from '@/app/hooks/useClipboard';
import useStarred from '@/app/hooks/useStarred';
import useUsage from '@/app/hooks/useUsage';
import usePersistentState from '@/app/hooks/usePersistentState';
import useMediaQuery from '@/app/hooks/useMediaQuery';
import { driveApi, downloadFileWithProgress, downloadZipWithProgress } from '@/app/lib/driveClient';
import { uploadEntries, fileListToEntries, snapshotDataTransferEntries, walkSnapshot } from '@/app/lib/uploadClient';
import { noteFile } from '@/app/lib/notes';
import { categoryOf } from '@/app/lib/fileTypes';
import { DRAG_MIME } from '@/app/lib/dnd';
import { clearSelection, isTouch } from '@/app/lib/interaction';
import { verticalNeighbor } from '@/app/lib/itemNav';
import { relPathFromKey, keyFromRelPath, folderOfRelPath, fileLink } from '@/app/lib/driveLinks';
import { MOD_LABEL, formatCombo, getShortcut } from '@/app/lib/shortcuts';
import { formatCompactBytes } from '@/utils/formatFileSize';
import copyToClipboard from '@/utils/copyToClipboard';

// Rarely opened, or heavy: each is downloaded the first time it is needed.
const PreviewModal = dynamic(() => import('./PreviewModal'), { ssr: false });
const NoteEditor = lazyDialog(() => import('./NoteEditor'));
const MoveCopyDialog = lazyDialog(() => import('./MoveCopyDialog'));
const ShareDialog = lazyDialog(() => import('./ShareDialog'));
const ShortcutsModal = lazyDialog(() => import('./ShortcutsModal'));
const TrashDialog = lazyDialog(() => import('./TrashDialog'));

const PREVIEWABLE = ['image', 'video', 'audio', 'pdf', 'text', 'doc'];

// Rebuilds the querystring with `path` ahead of `preview`, so a drive URL always
// reads folder-then-file however the params were set. A null patch value drops
// the param.
function orderedParams(searchParams, patch = {}) {
  const current = new URLSearchParams(Array.from(searchParams.entries()));
  for (const [k, v] of Object.entries(patch)) {
    if (v) current.set(k, v);
    else current.delete(k);
  }
  const out = new URLSearchParams();
  for (const key of ['path', 'preview']) {
    if (current.has(key)) out.set(key, current.get(key));
    current.delete(key);
  }
  for (const [k, v] of current.entries()) out.set(k, v);
  return out;
}

function shortcutLabel(id) {
  const s = getShortcut(id);
  return s ? formatCombo(s.combo, s.keyLabel) : undefined;
}

function sortItems(data = {}, sort) {
  const folders = [...(Array.isArray(data.folders) ? data.folders : [])];
  const files = [...(Array.isArray(data.files) ? data.files : [])];
  const dir = sort.dir === 'asc' ? 1 : -1;

  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

  const cmp = (a, b) => {
    if (sort.by === 'name') return byName(a, b) * dir;
    if (sort.by === 'size') return ((a.size ?? 0) - (b.size ?? 0)) * dir;
    if (sort.by === 'type') {
      const ca = categoryOf(a.mime || '', a.name);
      const cb = categoryOf(b.mime || '', b.name);
      return (ca.localeCompare(cb) || byName(a, b)) * dir;
    }
    return (new Date(a.lastModified || 0) - new Date(b.lastModified || 0)) * dir;
  };

  // Folders have no size or mtime of their own, so those sorts fall back to
  // name for them; name/type sorts still honour the chosen direction.
  const folderDir = sort.by === 'name' || sort.by === 'type' ? dir : 1;
  folders.sort((a, b) => byName(a, b) * folderDir);
  files.sort(cmp);

  return { folders, files };
}

export default function DrivePage({ scope }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefix = searchParams.get('path') || '';

  // The open file lives in the URL (`?preview=<path relative to scope root>`),
  // so a preview is shareable, survives a reload, and Back closes it.
  const previewRel = searchParams.get('preview') || '';
  const previewKey = useMemo(() => keyFromRelPath(scope, previewRel), [scope, previewRel]);

  const { data, loading, error: listError, refresh } = useDriveData(scope, prefix);

  const [view, setView] = usePersistentState('drive.view', 'grid');
  const [sort, setSort] = usePersistentState('drive.sort', { by: 'modified', dir: 'desc' });
  const [detailsOpen, setDetailsOpen] = usePersistentState('drive.details', false);
  const [sidebarHidden, setSidebarHidden] = usePersistentState('drive.sidebarHidden', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 48rem)');
  const sidebarOpen = drawerOpen && !isDesktop;
  const drawerRef = useDialog(sidebarOpen, () => setDrawerOpen(false));
  const [treeRefreshKey, setTreeRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // 'browse' shows the current folder; 'recent' and 'starred' are virtual views.
  // Mobile browsers do not implement `webkitdirectory`, so folder upload is
  // offered only where it can actually work.
  const canUploadFolder = useMediaQuery('(min-width: 640px)');

  const [viewMode, setViewMode] = useState('browse');
  const [recent, setRecent] = useState({ loading: false, files: [] });
  const [filterCat, setFilterCat] = useState(null);

  const selection = useSelection();
  const ctxMenu = useContextMenu();
  const clipboard = useClipboard();
  const starred = useStarred(scope);
  const { usage, loading: usageLoading, error: usageError, refresh: refreshUsage } = useUsage();

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [moveDialog, setMoveDialog] = useState(null);
  const [moveBusy, setMoveBusy] = useState(false);
  const [shareKey, setShareKey] = useState(null);
  // Seeded when a file is opened, or fetched on a cold deep link: it holds the
  // previewed object when it is not part of the current listing.
  const [previewFile, setPreviewFile] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);

  const [batches, setBatches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dropOver, setDropOver] = useState(false);
  const [cursorIndex, setCursorIndex] = useState(-1);

  // True while this session owns the history entry the preview pushed, so
  // closing can step back instead of stacking a second entry.
  const pushedPreviewRef = useRef(false);
  const deepLinkSyncedRef = useRef(false);
  const dragCounter = useRef(0);
  const batchControllers = useRef(new Map());
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const contentRef = useRef(null);

  const anyModalOpen =
    Boolean(previewKey) || Boolean(confirm) || Boolean(renameTarget) || Boolean(moveDialog) ||
    Boolean(shareKey) || newFolderOpen || noteOpen || paletteOpen || shortcutsOpen || trashOpen;

  // ─── Data shaping ────────────────────────────────────────────────────────
  const baseData = useMemo(() => {
    if (viewMode === 'recent') return { folders: [], files: recent.files };
    if (viewMode === 'starred') {
      return {
        folders: starred.items.filter((i) => i.kind === 'folder').map((i) => i.item),
        files: starred.items.filter((i) => i.kind === 'file').map((i) => i.item),
      };
    }
    return data;
  }, [viewMode, recent.files, starred.items, data]);

  const sorted = useMemo(() => sortItems(baseData, sort), [baseData, sort]);

  const categoryCounts = useMemo(() => {
    const counts = {};
    if (sorted.folders.length) counts.folder = sorted.folders.length;
    for (const f of sorted.files) {
      const cat = categoryOf(f.mime || '', f.name);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [sorted]);

  const visible = useMemo(() => {
    if (!filterCat) return sorted;
    if (filterCat === 'folder') return { folders: sorted.folders, files: [] };
    return {
      folders: [],
      files: sorted.files.filter((f) => categoryOf(f.mime || '', f.name) === filterCat),
    };
  }, [sorted, filterCat]);

  const allCurrentIds = useMemo(
    () => [...visible.folders.map((f) => `folder:${f.prefix}`), ...visible.files.map((f) => f.key)],
    [visible],
  );

  const idToEntry = useCallback(
    (id) => {
      if (id.startsWith('folder:')) {
        const p = id.slice(7);
        const f = visible.folders.find((x) => x.prefix === p);
        return f ? { kind: 'folder', item: f, id } : null;
      }
      const file = visible.files.find((x) => x.key === id);
      return file ? { kind: 'file', item: file, id } : null;
    },
    [visible],
  );

  const selectionItems = useCallback(
    () => selection.ids.map(idToEntry).filter(Boolean),
    [selection.ids, idToEntry],
  );

  const selectionBytes = useMemo(
    () => selectionItems().reduce((acc, e) => acc + (e.item.size || 0), 0),
    [selectionItems],
  );

  const cursorEntry = useMemo(
    () => (cursorIndex >= 0 ? idToEntry(allCurrentIds[cursorIndex]) : null),
    [cursorIndex, allCurrentIds, idToEntry],
  );

  const detailsTarget = useMemo(() => {
    if (selection.size === 1) return idToEntry(selection.ids[0]);
    if (selection.size === 0 && cursorEntry) return cursorEntry;
    return null;
  }, [selection.size, selection.ids, idToEntry, cursorEntry]);

  const previewableFiles = useMemo(
    () => visible.files.filter((f) => PREVIEWABLE.includes(categoryOf(f.mime || '', f.name))),
    [visible.files],
  );

  // ─── Navigation ──────────────────────────────────────────────────────────
  const navigate = useCallback(
    (newPrefix) => {
      const params = new URLSearchParams(Array.from(searchParams.entries()));
      if (newPrefix) params.set('path', newPrefix);
      else params.delete('path');
      params.delete('q');
      params.delete('preview');
      const qs = params.toString();
      router.push(qs ? `?${qs}` : '?');
      setViewMode('browse');
    },
    [router, searchParams],
  );

  const goUp = useCallback(() => {
    if (viewMode !== 'browse') {
      setViewMode('browse');
      return;
    }
    if (!prefix) return;
    navigate(prefix.split('/').slice(0, -1).join('/'));
  }, [prefix, navigate, viewMode]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
      setTreeRefreshKey((k) => k + 1);
      refreshUsage();
      if (viewMode === 'recent') {
        const res = await driveApi.recent(scope, { refresh: true });
        setRecent({ loading: false, files: res.files || [] });
      }
    } finally {
      setRefreshing(false);
    }
  }, [refresh, refreshUsage, viewMode, scope]);

  // Reset transient state whenever the working set changes.
  useEffect(() => {
    selection.clear();
    setCursorIndex(-1);
    setFilterCat(null);
  }, [prefix, scope, viewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [prefix, scope, viewMode, view]);

  useEffect(() => {
    if (viewMode !== 'recent') return;
    let cancelled = false;
    setRecent({ loading: true, files: [] });
    driveApi
      .recent(scope)
      .then((res) => !cancelled && setRecent({ loading: false, files: res.files || [] }))
      .catch(() => !cancelled && setRecent({ loading: false, files: [] }));
    // eslint-disable-next-line consistent-return
    return () => {
      cancelled = true;
    };
  }, [viewMode, scope]);

  // ─── Transfers ───────────────────────────────────────────────────────────
  const trackBatch = useCallback((id, label) => {
    setBatches((b) => [...b, { id, label, status: 'uploading', percent: 0, indeterminate: true, message: 'Preparing…' }]);
  }, []);

  const patchBatch = useCallback((id, patch) => {
    setBatches((b) => b.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }, []);

  const runTransfer = useCallback(
    ({ label, filename, run }) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const controller = new AbortController();
      batchControllers.current.set(id, controller);
      trackBatch(id, label);

      run({
        signal: controller.signal,
        onProgress: ({ loaded, total, percent }) => {
          patchBatch(id, {
            percent: percent ?? 0,
            indeterminate: percent === null,
            message: total
              ? `${formatCompactBytes(loaded)} / ${formatCompactBytes(total)}`
              : `${formatCompactBytes(loaded)} transferred`,
          });
        },
      })
        .then(({ bytes }) => {
          patchBatch(id, { status: 'done', percent: 100, indeterminate: false, message: `Saved ${filename} (${formatCompactBytes(bytes)})` });
        })
        .catch((err) => {
          const cancelled = err?.name === 'AbortError';
          patchBatch(id, {
            status: cancelled ? 'cancelled' : 'error',
            indeterminate: false,
            message: cancelled ? 'Cancelled' : err?.message || 'Transfer failed',
          });
          if (!cancelled) toast.error(err?.message || 'Transfer failed');
        })
        .finally(() => batchControllers.current.delete(id));
    },
    [trackBatch, patchBatch],
  );

  const downloadOne = useCallback(
    (file) => {
      runTransfer({
        label: `Downloading “${file.name}”`,
        filename: file.name,
        run: (opts) => downloadFileWithProgress(scope, file.key, file.name, opts),
      });
    },
    [scope, runTransfer],
  );

  const startZipDownload = useCallback(
    ({ payload, filename, label }) => {
      runTransfer({
        label,
        filename,
        run: (opts) => downloadZipWithProgress(scope, payload, filename, opts),
      });
    },
    [scope, runTransfer],
  );

  const zipFolder = useCallback(
    (folder) => startZipDownload({
      payload: { folderPrefix: folder.prefix },
      filename: `${folder.name}.zip`,
      label: `Zipping “${folder.name}”`,
    }),
    [startZipDownload],
  );

  const zipMultiple = useCallback(
    (items) => {
      const files = items.filter((x) => x.kind === 'file').map((x) => x.item);
      const folders = items.filter((x) => x.kind === 'folder').map((x) => x.item);
      if (!files.length && !folders.length) return;

      // Each folder becomes its own archive so the download keeps its structure;
      // loose files are bundled together.
      for (const folder of folders) zipFolder(folder);
      if (files.length) {
        startZipDownload({
          payload: { keys: files.map((f) => f.key) },
          filename: `files-${Date.now()}.zip`,
          label: `Zipping ${files.length} file${files.length > 1 ? 's' : ''}`,
        });
      }
    },
    [startZipDownload, zipFolder],
  );

  const copyLink = useCallback(async (url) => {
    if (!url) return;
    const ok = await copyToClipboard(url);
    if (ok) toast.success('Link copied');
    else toast.error('Failed to copy');
  }, []);

  // ─── Preview ─────────────────────────────────────────────────────────────
  // Writes the `preview` search param. Opening pushes (so Back closes the
  // viewer); flipping through the filmstrip replaces (so Back does not have to
  // walk every file the user paged past).
  const setPreviewParam = useCallback(
    (rel, { replace = false } = {}) => {
      const params = orderedParams(searchParams, { preview: rel || null });
      const qs = params.toString();
      const href = qs ? `?${qs}` : '?';
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [router, searchParams],
  );

  const openPreview = useCallback(
    (file) => {
      if (!file?.key) return;
      if (PREVIEWABLE.includes(categoryOf(file.mime || '', file.name))) {
        // Seed the object so a file outside the current listing (sidebar leaf,
        // palette hit, recent view) renders without a metadata round trip.
        setPreviewFile(file);
        pushedPreviewRef.current = true;
        setPreviewParam(relPathFromKey(scope, file.key));
        return;
      }
      driveApi.previewUrl(scope, file.key).then(({ url }) => window.open(url, '_blank', 'noopener'));
    },
    [scope, setPreviewParam],
  );

  const closePreview = useCallback(() => {
    if (pushedPreviewRef.current) {
      pushedPreviewRef.current = false;
      router.back();
      return;
    }
    // Landed here directly — there is nothing to go back to.
    setPreviewParam('', { replace: true });
  }, [router, setPreviewParam]);

  // Anything that removes the previewed object has to take the viewer with it.
  const closePreviewIfAffected = useCallback(
    (keys = [], prefixes = []) => {
      if (!previewKey) return;
      const rel = relPathFromKey(scope, previewKey);
      const hit = keys.includes(previewKey)
        || prefixes.some((p) => p && (rel === p || rel.startsWith(`${p}/`)));
      if (!hit) return;
      pushedPreviewRef.current = false;
      setPreviewFile(null);
      setPreviewParam('', { replace: true });
    },
    [previewKey, scope, setPreviewParam],
  );

  const previewIndex = useMemo(
    () => (previewKey ? previewableFiles.findIndex((f) => f.key === previewKey) : -1),
    [previewKey, previewableFiles],
  );

  // In the listing: the whole folder is the filmstrip. Otherwise: just this file.
  const previewFiles = useMemo(() => {
    if (previewIndex !== -1) return previewableFiles;
    if (previewFile && previewFile.key === previewKey) return [previewFile];
    return null;
  }, [previewIndex, previewableFiles, previewFile, previewKey]);

  const previewCursor = previewIndex !== -1 ? previewIndex : 0;

  const setPreviewIndex = useCallback(
    (i) => {
      const target = previewFiles?.[i];
      if (!target) return;
      setPreviewFile(target);
      setPreviewParam(relPathFromKey(scope, target.key), { replace: true });
    },
    [previewFiles, scope, setPreviewParam],
  );

  const copyDriveLink = useCallback(
    async (file) => {
      const link = fileLink(scope, file?.key);
      if (!link) return;
      const ok = await copyToClipboard(link);
      if (ok) toast.success('Link copied');
      else toast.error('Failed to copy');
    },
    [scope],
  );

  // A `preview` value that is malformed or points at reserved space is dropped
  // rather than shown as a broken viewer.
  useEffect(() => {
    if (previewRel && !previewKey) setPreviewParam('', { replace: true });
  }, [previewRel, previewKey, setPreviewParam]);

  // A cold deep link carries the file but may not carry its folder — land the
  // listing underneath the viewer where the file actually lives, once, on mount.
  useEffect(() => {
    if (deepLinkSyncedRef.current) return;
    deepLinkSyncedRef.current = true;
    if (!previewRel || !previewKey) return;
    const folder = folderOfRelPath(previewRel);
    if (folder === prefix) return;
    router.replace(`?${orderedParams(searchParams, { path: folder || null })}`, { scroll: false });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cold deep link to a file the listing does not contain: one HEAD to describe
  // it. Files opened in-app are already seeded, so this stays rare.
  useEffect(() => {
    if (!previewKey) {
      setPreviewFile(null);
      return undefined;
    }
    if (previewableFiles.some((f) => f.key === previewKey)) return undefined;
    if (previewFile?.key === previewKey) return undefined;
    if (viewMode === 'browse' && loading) return undefined;

    let cancelled = false;
    driveApi
      .meta(scope, previewKey)
      .then((m) => {
        if (cancelled) return;
        setPreviewFile({
          key: m.key,
          name: m.name,
          size: m.size,
          lastModified: m.lastModified,
          mime: m.mime,
          url: m.url,
        });
      })
      .catch(() => {
        if (cancelled) return;
        toast.error('That file no longer exists');
        pushedPreviewRef.current = false;
        setPreviewParam('', { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [previewKey, previewableFiles, previewFile, viewMode, loading, scope, setPreviewParam]);

  // The tab title names the open file, so a pinned preview is identifiable.
  useEffect(() => {
    const name = previewFiles?.[previewCursor]?.name;
    if (!name) return undefined;
    const previous = document.title;
    document.title = `${name} · ${scope === 'public' ? 'Public' : 'Private'} drive`;
    return () => {
      document.title = previous;
    };
  }, [previewFiles, previewCursor, scope]);

  // ─── Trash / delete ──────────────────────────────────────────────────────
  const undoTrash = useCallback(
    async (tokens) => {
      try {
        for (const token of tokens) {
          await driveApi.trash.restore(scope, token);
        }
        toast.success('Restored');
        await refreshAll();
      } catch (err) {
        toast.error(err.message || 'Restore failed');
      }
    },
    [scope, refreshAll],
  );

  const performDelete = useCallback(
    async (items, permanent) => {
      const fileKeys = items.filter((x) => x.kind === 'file').map((x) => x.item.key);
      const folders = items.filter((x) => x.kind === 'folder');
      const tokens = [];

      if (fileKeys.length) {
        const res = await driveApi.deleteKeys(scope, fileKeys, { permanent });
        if (res.trashToken) tokens.push(res.trashToken);
      }
      for (const f of folders) {
        const res = await driveApi.deleteFolder(scope, f.item.prefix, { permanent });
        if (res.trashToken) tokens.push(res.trashToken);
      }

      closePreviewIfAffected(fileKeys, folders.map((f) => f.item.prefix));
      for (const item of items) starred.remove(item.id);
      selection.clear();
      setCursorIndex(-1);
      await refreshAll();
      return tokens;
    },
    [scope, starred, selection, refreshAll, closePreviewIfAffected],
  );

  const askDelete = useCallback(
    (items, { permanent = false } = {}) => {
      if (!items.length) return;
      const fileCount = items.filter((x) => x.kind === 'file').length;
      const folderCount = items.filter((x) => x.kind === 'folder').length;
      const parts = [];
      if (folderCount) parts.push(`${folderCount} folder${folderCount > 1 ? 's' : ''}`);
      if (fileCount) parts.push(`${fileCount} file${fileCount > 1 ? 's' : ''}`);
      const what = parts.join(' and ');

      if (!permanent) {
        // Soft delete is reversible, so skip the confirm and offer undo instead.
        setBusy(true);
        performDelete(items, false)
          .then((tokens) => {
            toast.success(
              (t) => (
                <span className="flex items-center gap-3">
                  Moved {what} to trash
                  {tokens.length > 0 && (
                    <button
                      onClick={() => {
                        toast.dismiss(t.id);
                        undoTrash(tokens);
                      }}
                      className="btn btn-neutral btn-sm"
                    >
                      Undo
                    </button>
                  )}
                </span>
              ),
              { duration: 6000 },
            );
          })
          .catch((err) => toast.error(err.message || 'Delete failed'))
          .finally(() => setBusy(false));
        return;
      }

      setConfirm({
        title: 'Delete permanently?',
        message: `${what} will be erased from R2 immediately.\n\nThis cannot be undone.`,
        danger: true,
        confirmLabel: 'Delete forever',
        action: async () => {
          setConfirmBusy(true);
          try {
            await performDelete(items, true);
            toast.success('Deleted permanently');
            setConfirm(null);
          } catch (err) {
            toast.error(err.message || 'Delete failed');
          } finally {
            setConfirmBusy(false);
          }
        },
      });
    },
    [performDelete, undoTrash],
  );

  // ─── Clipboard ───────────────────────────────────────────────────────────
  const doClipCopy = useCallback(
    (items) => {
      const list = items || selectionItems();
      if (!list.length) return;
      clipboard.copy(list, prefix);
      toast.success(`Copied ${list.length} item${list.length > 1 ? 's' : ''}`);
    },
    [clipboard, selectionItems, prefix],
  );

  const doClipCut = useCallback(
    (items) => {
      const list = items || selectionItems();
      if (!list.length) return;
      clipboard.cut(list, prefix);
      toast.success(`Cut ${list.length} item${list.length > 1 ? 's' : ''}`);
    },
    [clipboard, selectionItems, prefix],
  );

  const doPaste = useCallback(
    async (destPrefix = prefix) => {
      const load = clipboard.payload();
      if (!load) return;
      if (load.mode === 'cut' && load.sourcePrefix === destPrefix) {
        clipboard.clear();
        return;
      }

      setBusy(true);
      try {
        const args = { keys: load.keys, prefixes: load.prefixes, destPrefix };
        if (load.mode === 'cut') await driveApi.move(scope, args);
        else await driveApi.copy(scope, args);
        toast.success(load.mode === 'cut' ? 'Moved' : 'Copied');
        if (load.mode === 'cut') {
          closePreviewIfAffected(load.keys || [], load.prefixes || []);
          clipboard.clear();
        }
        await refreshAll();
      } catch (err) {
        toast.error(err.message || 'Paste failed');
      } finally {
        setBusy(false);
      }
    },
    [clipboard, prefix, scope, refreshAll, closePreviewIfAffected],
  );

  // ─── Drag and drop between items ─────────────────────────────────────────
  const onDragStartItem = useCallback(
    (e, entry) => {
      // Dragging an unselected item operates on that item alone.
      const list = selection.isSelected(entry.id) ? selectionItems() : [entry];
      const payload = {
        keys: list.filter((x) => x.kind === 'file').map((x) => x.item.key),
        prefixes: list.filter((x) => x.kind === 'folder').map((x) => x.item.prefix),
        count: list.length,
      };
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = 'move';
    },
    [selection, selectionItems],
  );

  const onDropIntoFolder = useCallback(
    async (destPrefix, payload) => {
      if (!payload || (!payload.keys?.length && !payload.prefixes?.length)) return;
      // Dropping a folder on itself or its own parent is a no-op, not an error.
      if (payload.prefixes?.some((p) => p === destPrefix || destPrefix.startsWith(`${p}/`))) {
        toast.error('Cannot move a folder into itself');
        return;
      }

      setBusy(true);
      try {
        await driveApi.move(scope, { keys: payload.keys || [], prefixes: payload.prefixes || [], destPrefix });
        toast.success(`Moved ${payload.count || ''} to /${destPrefix || ''}`.replace('  ', ' '));
        closePreviewIfAffected(payload.keys || [], payload.prefixes || []);
        selection.clear();
        await refreshAll();
      } catch (err) {
        toast.error(err.message || 'Move failed');
      } finally {
        setBusy(false);
      }
    },
    [scope, selection, refreshAll, closePreviewIfAffected],
  );

  // ─── Upload ──────────────────────────────────────────────────────────────
  const handleUpload = useCallback(
    async (entries, label) => {
      if (!entries.length) return;
      const id = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const controller = new AbortController();
      batchControllers.current.set(id, controller);
      setBatches((b) => [...b, { id, label, status: 'uploading', percent: 0 }]);
      try {
        await uploadEntries({
          scope,
          prefix,
          entries,
          signal: controller.signal,
          onProgress: ({ percent }) => patchBatch(id, { percent }),
        });
        patchBatch(id, { status: 'done', percent: 100 });
        await refreshAll();
      } catch (err) {
        const cancelled = err?.name === 'AbortError';
        patchBatch(id, { status: cancelled ? 'cancelled' : 'error', message: cancelled ? 'Cancelled' : err.message });
        if (!cancelled) toast.error(err.message || 'Upload failed');
        else toast('Upload cancelled');
      } finally {
        batchControllers.current.delete(id);
      }
    },
    [scope, prefix, refreshAll, patchBatch],
  );

  // Notes land in the current folder, so leave the virtual views first.
  const openNote = useCallback(() => {
    setViewMode('browse');
    setNoteOpen(true);
  }, []);

  const cancelBatch = useCallback((id) => batchControllers.current.get(id)?.abort(), []);

  const onUploadFiles = useCallback(
    (fileList) => {
      const entries = Array.from(fileList).map((file) => ({ file, relativePath: file.name }));
      handleUpload(entries, `Uploading ${entries.length} file${entries.length > 1 ? 's' : ''}`);
    },
    [handleUpload],
  );

  const onUploadFolder = useCallback(
    (fileList) => {
      const entries = fileListToEntries(fileList);
      const folderName = entries[0]?.relativePath?.split('/')[0] || 'folder';
      handleUpload(entries, `Uploading folder “${folderName}” (${entries.length} files)`);
    },
    [handleUpload],
  );

  // ─── Page-level file drop ────────────────────────────────────────────────
  const onDragEnter = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragCounter.current += 1;
    setDropOver(true);
  };
  const onDragLeave = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setDropOver(false);
    }
  };
  const onDragOver = (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    setDropOver(false);
    dragCounter.current = 0;
    // Snapshot synchronously — the DataTransferItemList is invalidated once the
    // event dispatch returns.
    const items = e.dataTransfer.items;
    if (items?.length) {
      const snap = snapshotDataTransferEntries(items);
      walkSnapshot(snap).then((entries) => {
        if (entries.length) handleUpload(entries, `Uploading ${entries.length} item${entries.length > 1 ? 's' : ''}`);
      });
    } else if (e.dataTransfer.files?.length) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  // ─── Stars ───────────────────────────────────────────────────────────────
  const toggleStar = useCallback(
    (entry) => {
      if (!entry) return;
      const added = starred.toggle({ id: entry.id, kind: entry.kind, item: entry.item });
      toast.success(added ? `Starred “${entry.item.name}”` : `Removed star from “${entry.item.name}”`);
    },
    [starred],
  );

  // ─── Cursor movement ─────────────────────────────────────────────────────
  // Real focus travels with the cursor, so a screen reader hears each item.
  const focusItem = useCallback((index) => {
    const el = contentRef.current?.querySelector(`[data-item-index="${index}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  }, []);

  // `axis` is 'x' for the next item in order, 'y' for the one a row away.
  const moveCursor = useCallback(
    (direction, { axis = 'y', extend = false } = {}) => {
      const last = allCurrentIds.length - 1;
      if (last < 0) return;
      let next;
      if (cursorIndex < 0) next = direction > 0 ? 0 : last;
      else if (axis === 'y') next = verticalNeighbor(contentRef.current, cursorIndex, direction);
      else next = Math.max(0, Math.min(last, cursorIndex + direction));
      setCursorIndex(next);

      const id = allCurrentIds[next];
      if (extend) selection.click(id, next, allCurrentIds, { shiftKey: true });
      else selection.setOnly(id);

      focusItem(next);
    },
    [allCurrentIds, cursorIndex, selection, focusItem],
  );

  const jumpCursor = useCallback(
    (target) => {
      if (allCurrentIds.length === 0) return;
      const next = target === 'first' ? 0 : allCurrentIds.length - 1;
      setCursorIndex(next);
      selection.setOnly(allCurrentIds[next]);
      focusItem(next);
    },
    [allCurrentIds, selection, focusItem],
  );

  // ─── Item handlers ───────────────────────────────────────────────────────
  const onItemSelect = ({ id, index, ids, e }) => {
    setCursorIndex(index);
    selection.click(id, index, ids, e);
  };

  // A tap opens, as in any phone file app, until something is selected; from
  // then on taps add to the selection.
  const onItemClick = ({ kind, item, ...rest }) => {
    if (isTouch(rest.e) && selection.size === 0) onItemOpen({ kind, item });
    else onItemSelect(rest);
  };

  const onItemOpen = ({ kind, item, e }) => {
    // On touch the first tap already did this.
    if (e && isTouch(e)) return;
    // Safety net: if anything did slip through, do not leave it highlighted
    // behind the preview.
    clearSelection();
    if (kind === 'folder') navigate(item.prefix);
    else openPreview(item);
  };

  const onItemContext = ({ e, kind, item, id }) => {
    if (!selection.isSelected(id)) selection.setOnly(id);
    ctxMenu.open(e, { kind, item, id });
  };

  const openCursorItem = useCallback(() => {
    const entry = cursorEntry || (selection.size === 1 ? idToEntry(selection.ids[0]) : null);
    if (entry) onItemOpen(entry);
  }, [cursorEntry, selection.size, selection.ids, idToEntry]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Context menu contents ───────────────────────────────────────────────
  const contextItems = useCallback(
    (target) => {
      const sel = selection.ids;
      const isSelected = target ? sel.includes(target.id) : false;
      const operatingIds = isSelected && sel.length > 1 ? sel : target ? [target.id] : sel;
      const operating = operatingIds.map(idToEntry).filter(Boolean);
      const single = operating.length === 1 ? operating[0] : null;
      const items = [];

      if (single?.kind === 'file') {
        items.push({ label: 'Preview', icon: <Eye size={16} />, shortcut: shortcutLabel('open'), onClick: () => openPreview(single.item) });
        items.push({ label: 'Download', icon: <Download size={16} />, shortcut: shortcutLabel('download'), onClick: () => downloadOne(single.item) });
        if (single.item.url) {
          items.push({ label: 'Copy link', icon: <LinkIcon size={16} />, shortcut: shortcutLabel('copyLink'), onClick: () => copyLink(single.item.url) });
        }
        if (scope === 'private') {
          items.push({ label: 'Share (pre-signed)', icon: <Share2 size={16} />, onClick: () => setShareKey(single.item.key) });
        }
        items.push({ label: 'Copy drive link', icon: <LinkIcon size={16} />, onClick: () => copyDriveLink(single.item) });
        items.push({ label: 'Copy object key', icon: <Copy size={16} />, onClick: () => copyLink(single.item.key) });
      }

      if (single?.kind === 'folder') {
        items.push({ label: 'Open', icon: <FolderOpen size={16} />, shortcut: shortcutLabel('open'), onClick: () => navigate(single.item.prefix) });
        items.push({ label: 'Download as ZIP', icon: <Archive size={16} />, onClick: () => zipFolder(single.item) });
      }

      if (operating.length > 1) {
        items.push({ label: `Download ${operating.length} as ZIP`, icon: <Archive size={16} />, onClick: () => zipMultiple(operating) });
      }

      if (single) {
        items.push({ divider: true });
        items.push({
          label: starred.isStarred(single.id) ? 'Remove star' : 'Star',
          icon: <Star size={16} />,
          shortcut: shortcutLabel('star'),
          onClick: () => toggleStar(single),
        });
        items.push({ label: 'Rename', icon: <Pencil size={16} />, shortcut: shortcutLabel('rename'), onClick: () => setRenameTarget(single) });
        items.push({ label: 'Details', icon: <Info size={16} />, shortcut: shortcutLabel('toggleDetails'), onClick: () => setDetailsOpen(true) });
      }

      if (operating.length >= 1) {
        items.push({ divider: true });
        items.push({ label: 'Cut', icon: <Scissors size={16} />, shortcut: shortcutLabel('clipCut'), onClick: () => doClipCut(operating) });
        items.push({ label: 'Copy', icon: <Copy size={16} />, shortcut: shortcutLabel('clipCopy'), onClick: () => doClipCopy(operating) });
        items.push({ label: 'Move to…', icon: <Move size={16} />, onClick: () => setMoveDialog({ mode: 'move', items: operating }) });
        items.push({ label: 'Copy to…', icon: <Copy size={16} />, onClick: () => setMoveDialog({ mode: 'copy', items: operating }) });
      }

      if (clipboard.has && viewMode === 'browse') {
        items.push({ label: `Paste here (${clipboard.payload()?.count || 0})`, icon: <ClipboardPaste size={16} />, shortcut: shortcutLabel('clipPaste'), onClick: () => doPaste() });
      }

      if (operating.length >= 1) {
        items.push({ divider: true });
        items.push({ label: 'Move to trash', icon: <Trash2 size={16} />, shortcut: shortcutLabel('trash'), onClick: () => askDelete(operating) });
        items.push({ label: 'Delete permanently', icon: <ShieldAlert size={16} />, danger: true, shortcut: shortcutLabel('purge'), onClick: () => askDelete(operating, { permanent: true }) });
      }

      return items;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selection.ids, idToEntry, scope, navigate, starred, clipboard.clip, viewMode, copyDriveLink],
  );

  // ─── Command palette entries ─────────────────────────────────────────────
  const commands = useMemo(
    () => [
      { id: 'cmd-upload-files', label: 'Upload files', keywords: 'add new', icon: <Upload size={16} />, shortcut: shortcutLabel('uploadFiles'), run: () => fileInputRef.current?.click() },
      { id: 'cmd-upload-folder', label: 'Upload folder', keywords: 'directory add', icon: <FolderUp size={16} />, shortcut: shortcutLabel('uploadFolder'), hidden: !canUploadFolder, run: () => folderInputRef.current?.click() },
      { id: 'cmd-new-folder', label: 'New folder', keywords: 'create mkdir', icon: <FolderPlus size={16} />, shortcut: shortcutLabel('newFolder'), run: () => setNewFolderOpen(true) },
      { id: 'cmd-new-note', label: 'Quick note', keywords: 'markdown write text memo new', icon: <NotebookPen size={16} />, shortcut: shortcutLabel('newNote'), run: openNote },
      { id: 'cmd-refresh', label: 'Refresh listing', keywords: 'reload sync', icon: <RefreshCw size={16} />, shortcut: shortcutLabel('refresh'), run: refreshAll },
      { id: 'cmd-view', label: view === 'grid' ? 'Switch to list view' : 'Switch to grid view', keywords: 'layout toggle', icon: view === 'grid' ? <List size={16} /> : <LayoutGrid size={16} />, shortcut: shortcutLabel('toggleView'), run: () => setView(view === 'grid' ? 'list' : 'grid') },
      { id: 'cmd-details', label: detailsOpen ? 'Hide details panel' : 'Show details panel', keywords: 'info sidebar', icon: <PanelRight size={16} />, shortcut: shortcutLabel('toggleDetails'), run: () => setDetailsOpen(!detailsOpen) },
      { id: 'cmd-recent', label: 'Go to Recent', keywords: 'latest new', icon: <Clock size={16} />, run: () => setViewMode('recent') },
      { id: 'cmd-starred', label: 'Go to Starred', keywords: 'favourites bookmarks', icon: <Star size={16} />, run: () => setViewMode('starred') },
      { id: 'cmd-home', label: 'Go to drive root', keywords: 'home top', icon: <Files size={16} />, shortcut: shortcutLabel('goHome'), run: () => navigate('') },
      { id: 'cmd-trash', label: 'Open trash', keywords: 'deleted bin restore', icon: <Trash2 size={16} />, run: () => setTrashOpen(true) },
      { id: 'cmd-paste', label: 'Paste here', keywords: 'clipboard move copy', icon: <ClipboardPaste size={16} />, shortcut: shortcutLabel('clipPaste'), hidden: !clipboard.has, run: () => doPaste() },
      { id: 'cmd-zip', label: 'Download selection as ZIP', keywords: 'archive export', icon: <Archive size={16} />, hidden: selection.size === 0, run: () => zipMultiple(selectionItems()) },
      { id: 'cmd-trash-sel', label: 'Move selection to trash', keywords: 'delete remove', icon: <Trash2 size={16} />, hidden: selection.size === 0, shortcut: shortcutLabel('trash'), run: () => askDelete(selectionItems()) },
      { id: 'cmd-shortcuts', label: 'Keyboard shortcuts', keywords: 'help keys', icon: <Keyboard size={16} />, shortcut: shortcutLabel('help'), run: () => setShortcutsOpen(true) },
      { id: 'cmd-switch', label: scope === 'public' ? 'Switch to private drive' : 'Switch to public drive', keywords: 'scope bucket', icon: <Files size={16} />, run: () => router.push(scope === 'public' ? '/upload/private' : '/upload/public') },
      { id: 'cmd-tokens', label: 'API tokens', keywords: 'key access developer docs', icon: <KeyRound size={16} />, run: () => router.push('/upload/tokens') },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, detailsOpen, clipboard.has, selection.size, scope, canUploadFolder, refreshAll, navigate, router],
  );

  // ─── Keyboard ────────────────────────────────────────────────────────────
  useKeyboardShortcuts(
    {
      palette: () => setPaletteOpen((v) => !v),
      help: () => setShortcutsOpen((v) => !v),
      helpAlt: () => setShortcutsOpen((v) => !v),
      // "/" and ⌘F are search muscle memory; the palette is now the only search.
      search: () => setPaletteOpen(true),
      searchAlt: () => setPaletteOpen(true),
      refresh: refreshAll,
      toggleSidebar: () => (isDesktop ? setSidebarHidden(!sidebarHidden) : setDrawerOpen((v) => !v)),
      toggleView: () => setView(view === 'grid' ? 'list' : 'grid'),
      toggleDetails: () => setDetailsOpen(!detailsOpen),

      cursorDown: () => moveCursor(1),
      cursorUp: () => moveCursor(-1),
      cursorRight: () => moveCursor(1, { axis: 'x' }),
      cursorLeft: () => moveCursor(-1, { axis: 'x' }),
      cursorFirst: () => jumpCursor('first'),
      cursorLast: () => jumpCursor('last'),
      open: openCursorItem,
      goUp: goUp,
      goHome: () => navigate(''),

      selectAll: () => selection.setAll(allCurrentIds),
      toggleSelect: () => {
        if (cursorIndex >= 0) selection.toggle(allCurrentIds[cursorIndex]);
      },
      extendDown: () => moveCursor(1, { extend: true }),
      extendUp: () => moveCursor(-1, { extend: true }),
      clear: () => {
        selection.clear();
        ctxMenu.close();
        setCursorIndex(-1);
      },

      newFolder: () => setNewFolderOpen(true),
      newNote: openNote,
      uploadFiles: () => fileInputRef.current?.click(),
      uploadFolder: () => folderInputRef.current?.click(),
      rename: () => {
        const entry = detailsTarget;
        if (entry) setRenameTarget(entry);
      },
      download: () => {
        const items = selectionItems();
        if (items.length === 1 && items[0].kind === 'file') downloadOne(items[0].item);
        else if (items.length) zipMultiple(items);
      },
      star: () => toggleStar(detailsTarget),
      copyLink: () => {
        const entry = detailsTarget;
        if (entry?.kind !== 'file') return toast.error('Select a file first');
        return entry.item.url ? copyLink(entry.item.url) : copyDriveLink(entry.item);
      },
      clipCopy: () => doClipCopy(),
      clipCut: () => doClipCut(),
      clipPaste: () => doPaste(),
      trash: () => askDelete(selectionItems()),
      trashAlt: () => askDelete(selectionItems()),
      purge: () => askDelete(selectionItems(), { permanent: true }),
    },
    { enabled: !anyModalOpen },
  );

  // The palette owns ⌘K while it is open, so it stays bound even then.
  useKeyboardShortcuts(
    { palette: () => setPaletteOpen((v) => !v) },
    { enabled: paletteOpen },
  );

  // ─── Dialog submits ──────────────────────────────────────────────────────
  const submitNewFolder = async (name) => {
    setCreatingFolder(true);
    try {
      await driveApi.createFolder(scope, prefix, name);
      toast.success('Folder created');
      setNewFolderOpen(false);
      await refreshAll();
    } catch (err) {
      toast.error(err.message || 'Failed');
    } finally {
      setCreatingFolder(false);
    }
  };

  // A note is an ordinary .md file, saved through the same presigned upload.
  const saveNote = async ({ title, body }) => {
    setSavingNote(true);
    try {
      const file = noteFile(title, body);
      await uploadEntries({ scope, prefix, entries: [{ file, relativePath: file.name }] });
      toast.success(`Saved “${file.name}”`);
      refreshAll();
      return true;
    } catch (err) {
      toast.error(`Note not saved: ${err.message || 'upload failed'}. Your draft is kept.`);
      return false;
    } finally {
      setSavingNote(false);
    }
  };

  const submitRename = async (newName) => {
    if (!renameTarget) return;
    setRenaming(true);
    try {
      const payload = renameTarget.kind === 'folder'
        ? { prefix: renameTarget.item.prefix, newName }
        : { key: renameTarget.item.key, newName };
      await driveApi.rename(scope, payload);
      // The key changed, so any star — or open preview — pointing at the old
      // one is dead.
      starred.remove(renameTarget.id);
      if (renameTarget.kind === 'folder') closePreviewIfAffected([], [renameTarget.item.prefix]);
      else closePreviewIfAffected([renameTarget.item.key]);
      toast.success('Renamed');
      setRenameTarget(null);
      await refreshAll();
    } catch (err) {
      toast.error(err.message || 'Rename failed');
    } finally {
      setRenaming(false);
    }
  };

  const submitMoveCopy = async (destPrefix) => {
    if (!moveDialog) return;
    setMoveBusy(true);
    try {
      const keys = moveDialog.items.filter((x) => x.kind === 'file').map((x) => x.item.key);
      const prefixes = moveDialog.items.filter((x) => x.kind === 'folder').map((x) => x.item.prefix);
      const args = { keys, prefixes, destPrefix };

      if (moveDialog.mode === 'move') await driveApi.move(scope, args);
      else await driveApi.copy(scope, args);

      if (moveDialog.mode === 'move') {
        closePreviewIfAffected(keys, prefixes);
        for (const item of moveDialog.items) starred.remove(item.id);
      }
      toast.success(moveDialog.mode === 'move' ? 'Moved' : 'Copied');
      setMoveDialog(null);
      selection.clear();
      await refreshAll();
    } catch (err) {
      toast.error(err.message || 'Failed');
    } finally {
      setMoveBusy(false);
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────
  const isEmpty = visible.folders.length === 0 && visible.files.length === 0;
  const isLoading = viewMode === 'recent' ? recent.loading : viewMode === 'browse' && loading;

  const gridProps = {
    folders: visible.folders,
    files: visible.files,
    selection,
    scope,
    cursorIndex,
    // The one item Tab lands on; arrows move between the rest.
    tabStop: Math.max(0, Math.min(cursorIndex, allCurrentIds.length - 1)),
    onItemFocus: setCursorIndex,
    onItemClick,
    onItemSelect,
    onItemOpen,
    onItemContext,
    onDragStartItem,
    onDropIntoFolder,
    onToggleStar: toggleStar,
    isStarred: starred.isStarred,
    isCut: clipboard.isCut,
    sort,
    onSort: setSort,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <Navbar onShowShortcuts={() => setShortcutsOpen(true)} />

      <div
        className="relative flex min-h-0 flex-1"
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        {/* The width is reserved in CSS, but the tree only mounts when it can be
            seen: each one costs a LIST. */}
        <div className={sidebarHidden ? 'hidden' : 'hidden w-64 shrink-0 md:block'}>
          {isDesktop && !sidebarHidden && <Sidebar
            scope={scope}
            currentPrefix={prefix}
            view={viewMode}
            onNavigate={navigate}
            onSetView={setViewMode}
            onFileOpen={openPreview}
            onOpenTrash={() => setTrashOpen(true)}
            onDropItems={onDropIntoFolder}
            refreshKey={treeRefreshKey}
            starredCount={starred.count}
            usage={usage}
            usageLoading={usageLoading}
            usageError={usageError}
            onRefreshUsage={refreshUsage}
          />}
        </div>

        {sidebarOpen && (
          // Above the selection bar (z-40) and upload toasts (z-50), below modals.
          <div className="fixed inset-0 z-[55] flex md:hidden">
            <div className="absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} />
            <div ref={drawerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sidebar" className="relative outline-none">
              <Sidebar
                scope={scope}
                currentPrefix={prefix}
                view={viewMode}
                onNavigate={(p) => {
                  navigate(p);
                  setDrawerOpen(false);
                }}
                onSetView={(v) => {
                  setViewMode(v);
                  setDrawerOpen(false);
                }}
                onFileOpen={(file) => {
                  openPreview(file);
                  setDrawerOpen(false);
                }}
                onOpenTrash={() => {
                  setTrashOpen(true);
                  setDrawerOpen(false);
                }}
                onDropItems={onDropIntoFolder}
                refreshKey={treeRefreshKey}
                onClose={() => setDrawerOpen(false)}
                starredCount={starred.count}
                usage={usage}
                usageLoading={usageLoading}
                usageError={usageError}
                onRefreshUsage={refreshUsage}
              />
            </div>
          </div>
        )}

        <main id="main" tabIndex={-1} className="relative flex min-h-0 min-w-0 flex-1 flex-col outline-none">
          <h1 className="sr-only">
            {scope === 'private' ? 'Private drive' : 'Public drive'}
            {viewMode === 'browse' ? prefix && `: ${prefix}` : `: ${viewMode}`}
          </h1>
          <div className="flex shrink-0 flex-col gap-2 px-3 pb-2 pt-3 sm:gap-3 sm:px-6 sm:pt-4">
            {clipboard.has && (
              <div className="flex items-center">
                <button type="button" onClick={() => doPaste()} className="btn btn-neutral">
                  <ClipboardPaste aria-hidden />
                  Paste {clipboard.payload()?.count} here
                  <span aria-hidden className="kbd hidden sm:inline-flex">{MOD_LABEL} V</span>
                </button>
                <button type="button" onClick={clipboard.clear} className="btn btn-ghost ml-1">Cancel</button>
              </div>
            )}

            <Toolbar
              scope={scope}
              canUploadFolder={canUploadFolder}
              onNewFolder={() => setNewFolderOpen(true)}
              onNewNote={openNote}
              onUploadFiles={onUploadFiles}
              onUploadFolder={onUploadFolder}
              onOpenPalette={() => setPaletteOpen(true)}
              onToggleSidebar={() => setDrawerOpen(true)}
              onRefresh={refreshAll}
              refreshing={refreshing}
              onToggleDetails={() => setDetailsOpen(!detailsOpen)}
              detailsOpen={detailsOpen}
              fileInputRef={fileInputRef}
              folderInputRef={folderInputRef}
              disabled={viewMode !== 'browse'}
            />

            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                {viewMode === 'browse' ? (
                  <Breadcrumbs scope={scope} prefix={prefix} onNavigate={navigate} onDropItems={onDropIntoFolder} />
                ) : (
                  <div className="flex items-center gap-3">
                    <p className="min-w-0 truncate">
                      <span className="text-lg font-semibold">{viewMode === 'recent' ? 'Recent' : 'Starred'}</span>
                      <span className="ml-2 text-sm text-ink-muted max-lg:hidden">
                        {viewMode === 'recent' ? 'The files you changed most recently' : 'Kept on this device'}
                      </span>
                    </p>
                    <button type="button" onClick={() => setViewMode('browse')} className="btn btn-neutral btn-sm">Back to files</button>
                  </div>
                )}
              </div>
              <ViewControls view={view} setView={setView} sort={sort} setSort={setSort} />
            </div>

            <FilterBar counts={categoryCounts} active={filterCat} onChange={setFilterCat} />
          </div>

          {/* select-none on the container too: a double-click landing in the
              padding or a grid gap would otherwise seed a selection here, which
              is the ancestor the browser falls back to. Matches Finder/Drive,
              where grid text is not selectable; use Details to copy a key. */}
          <div ref={contentRef} className="custom-scrollbar flex-1 select-none overflow-y-auto px-3 pt-2 pb-32 sm:px-6">
            {isLoading ? (
              view === 'grid' ? <GridSkeleton /> : <ListSkeleton />
            ) : listError && viewMode === 'browse' ? (
              <div role="alert">
                <Empty icon={TriangleAlert} title="This folder could not be loaded" hint="Check your connection and try again.">
                  <button type="button" onClick={refreshAll} disabled={refreshing} className="btn btn-neutral mt-4">Try again</button>
                </Empty>
              </div>
            ) : isEmpty ? (
              <EmptyState
                viewMode={viewMode}
                filterCat={filterCat}
                onClearFilter={() => setFilterCat(null)}
                onUpload={() => fileInputRef.current?.click()}
              />
            ) : view === 'grid' ? (
              <FileGrid {...gridProps} />
            ) : (
              <FileList {...gridProps} />
            )}
          </div>
          <SelectionBar
            // The mobile drawer overlays the same corner; showing both is noise.
            count={sidebarOpen ? 0 : selection.size}
            totalCount={allCurrentIds.length}
            bytes={selectionBytes}
            onClear={selection.clear}
            onSelectAll={() => selection.setAll(allCurrentIds)}
            busy={busy}
            onDelete={() => askDelete(selectionItems())}
            onMove={() => setMoveDialog({ mode: 'move', items: selectionItems() })}
            onCopy={() => setMoveDialog({ mode: 'copy', items: selectionItems() })}
            onCut={() => doClipCut()}
            onClipboardCopy={() => doClipCopy()}
            onStar={() => selectionItems().forEach((e) => starred.toggle({ id: e.id, kind: e.kind, item: e.item }))}
            onDownloadZip={() => zipMultiple(selectionItems())}
          />
        </main>

        <DetailsPanel
          open={detailsOpen}
          scope={scope}
          target={detailsTarget}
          selectionCount={selection.size}
          selectionBytes={selectionBytes}
          onClose={() => setDetailsOpen(false)}
          onPreview={openPreview}
          onDownload={downloadOne}
          onRename={setRenameTarget}
          onCopyLink={copyLink}
          onToggleStar={toggleStar}
          isStarred={detailsTarget ? starred.isStarred(detailsTarget.id) : false}
        />

        {dropOver && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center border-4 border-dashed border-accent/60 bg-accent/10">
            <div className="overlay rounded-2xl px-6 py-4 font-medium text-accent-ink">
              Drop to upload to <span className="text-ink">/{prefix || ''}</span>
            </div>
          </div>
        )}
      </div>

      <ContextMenu menu={ctxMenu.menu} items={ctxMenu.menu ? contextItems(ctxMenu.menu.target) : []} onClose={ctxMenu.close} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        scope={scope}
        commands={commands}
        folders={visible.folders}
        onNavigate={navigate}
        onOpenFile={openPreview}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <TrashDialog
        open={trashOpen}
        scope={scope}
        onClose={() => setTrashOpen(false)}
        onChanged={refreshAll}
      />

      <NewFolderModal open={newFolderOpen} onClose={() => setNewFolderOpen(false)} onSubmit={submitNewFolder} busy={creatingFolder} />

      <NoteEditor open={noteOpen} scope={scope} prefix={prefix} busy={savingNote} onSave={saveNote} onClose={() => setNoteOpen(false)} />

      <RenameDialog
        open={Boolean(renameTarget)}
        initialName={renameTarget?.item?.name || ''}
        title={renameTarget?.kind === 'folder' ? 'Rename folder' : 'Rename file'}
        onClose={() => setRenameTarget(null)}
        onSubmit={submitRename}
        busy={renaming}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm?.action()}
        busy={confirmBusy}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        danger={confirm?.danger}
      />

      <MoveCopyDialog
        open={Boolean(moveDialog)}
        scope={scope}
        mode={moveDialog?.mode}
        sourcePrefixes={moveDialog?.items?.filter((x) => x.kind === 'folder').map((x) => x.item.prefix) || []}
        onClose={() => setMoveDialog(null)}
        onSubmit={submitMoveCopy}
        busy={moveBusy}
      />

      {scope === 'private' && <ShareDialog open={Boolean(shareKey)} fileKey={shareKey} onClose={() => setShareKey(null)} />}

      {previewKey && previewFiles && (
        <PreviewModal
          scope={scope}
          files={previewFiles}
          index={previewCursor}
          onIndexChange={setPreviewIndex}
          onClose={closePreview}
          onDownload={downloadOne}
          onCopyLink={copyLink}
          onCopyDriveLink={copyDriveLink}
          onToggleStar={(file) => toggleStar({ id: file.key, kind: 'file', item: file })}
          isStarred={(file) => starred.isStarred(file.key)}
        />
      )}

      <UploadProgress
        batches={batches}
        onDismiss={(id) => setBatches((b) => b.filter((x) => x.id !== id))}
        onCancel={cancelBatch}
        lift={selection.size > 0}
      />
    </div>
  );
}

function EmptyState({ viewMode, filterCat, onClearFilter, onUpload }) {
  if (filterCat) {
    return (
      <Empty title="Nothing matches this filter" hint="Try a different file type.">
        <button type="button" onClick={onClearFilter} className="btn btn-neutral mt-4">Clear filter</button>
      </Empty>
    );
  }
  if (viewMode === 'starred') {
    return <Empty title="No starred items" hint="Star a file or folder to pin it here. Stars are kept on this device." />;
  }
  if (viewMode === 'recent') {
    return <Empty title="Nothing here yet" hint="Recently modified files will appear here once you upload something." />;
  }
  return (
    <Empty title="This folder is empty" hint="Drag files anywhere on this page, or use the button below.">
      <button type="button" onClick={onUpload} className="btn btn-neutral mt-4">
        <Upload aria-hidden /> Upload files
      </button>
    </Empty>
  );
}

function Empty({ icon: Icon = FolderOpen, title, hint, children }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center text-ink-muted">
      <span className="mb-4 flex size-20 items-center justify-center rounded-full bg-surface">
        <Icon size={32} strokeWidth={1.5} aria-hidden className="text-ink-muted" />
      </span>
      <p className="text-base font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-xs text-sm">{hint}</p>
      {children}
    </div>
  );
}
