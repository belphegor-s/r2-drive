'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, HardDrive, Clock, Star, Trash2, Globe, Lock, X } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import * as m from 'framer-motion/m';
import { driveApi } from '@/app/lib/driveClient';
import { FolderIcon, FileTypeIcon } from './fileIcons';
import StorageMeter from './StorageMeter';
import useDropTarget from '@/app/hooks/useDropTarget';

function FileLeaf({ file, depth, onClick }) {
  return (
    <button
      type="button"
      onClick={() => onClick(file)}
      className="row"
      style={{ paddingLeft: depth * 12 + 36 }}
      title={file.name}
    >
      <FileTypeIcon name={file.name} mime={file.mime} size={16} />
      <span className="truncate">{file.name}</span>
    </button>
  );
}

function TreeNode({ scope, node, currentPrefix, onNavigate, onFileOpen, onDropItems, depth = 0, refreshKey }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const { over, dropProps } = useDropTarget(onDropItems && ((payload) => onDropItems(node.prefix, payload)));

  const isActive = currentPrefix === node.prefix;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await driveApi.list(scope, node.prefix);
      setData({ folders: res.folders || [], files: res.files || [] });
    } catch (err) {
      console.error(err);
      setData({ folders: [], files: [] });
    } finally {
      setLoading(false);
    }
  }, [scope, node.prefix]);

  useEffect(() => {
    if (open && data === null) load();
  }, [open, data, load]);

  // Auto-expand along the active path.
  useEffect(() => {
    if (currentPrefix && (currentPrefix === node.prefix || currentPrefix.startsWith(`${node.prefix}/`))) {
      setOpen(true);
    }
  }, [currentPrefix, node.prefix]);

  useEffect(() => {
    if (open && refreshKey) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  return (
    <li>
      <div
        className={`flex items-center rounded-md ${over ? 'bg-accent/25 ring-1 ring-accent' : ''}`}
        style={{ paddingLeft: depth * 12 }}
        {...dropProps}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="btn btn-ghost btn-icon btn-sm"
          aria-label={`Contents of ${node.name}`}
          aria-expanded={open}
        >
          <ChevronRight aria-hidden className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => onNavigate(node.prefix)}
          className={`row ${isActive ? 'row-active' : ''}`}
          aria-current={isActive ? 'page' : undefined}
          title={node.prefix}
        >
          <FolderIcon size={16} />
          <span className="truncate">{node.name}</span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="children"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            {loading && <p role="status" className="py-1 text-xs text-ink-faint" style={{ paddingLeft: depth * 12 + 48 }}>Loading…</p>}
            {!loading && data && data.folders.length === 0 && data.files.length === 0 && (
              <p className="py-1 text-xs text-ink-faint" style={{ paddingLeft: depth * 12 + 48 }}>Empty</p>
            )}
            <ul>
            {data?.folders.map((c) => (
              <TreeNode
                key={c.prefix}
                scope={scope}
                node={c}
                currentPrefix={currentPrefix}
                onNavigate={onNavigate}
                onFileOpen={onFileOpen}
                onDropItems={onDropItems}
                depth={depth + 1}
                refreshKey={refreshKey}
              />
            ))}
            {data?.files.map((f) => (
              <li key={f.key}><FileLeaf file={f} depth={depth + 1} onClick={onFileOpen} /></li>
            ))}
            </ul>
          </m.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function NavItem({ icon: Icon, label, active, badge, onClick, onDropItems }) {
  const { over, dropProps } = useDropTarget(onDropItems);

  return (
    <button
      type="button"
      onClick={onClick}
      {...dropProps}
      aria-current={active ? 'page' : undefined}
      className={`row px-2.5 ${active ? 'row-active' : over ? 'bg-accent/25 ring-1 ring-accent' : ''}`}
    >
      <Icon size={16} aria-hidden className={active ? 'text-accent-ink' : ''} />
      <span className="flex-1 truncate">{label}</span>
      {badge > 0 && <span className="text-xs tabular-nums text-ink-faint">{badge}</span>}
    </button>
  );
}

export default function Sidebar({
  scope,
  currentPrefix,
  view = 'browse',
  onNavigate,
  onSetView,
  onFileOpen,
  onOpenTrash,
  onDropItems,
  refreshKey,
  onClose,
  starredCount = 0,
  usage,
  usageLoading,
  usageError,
  onRefreshUsage,
}) {
  const [roots, setRoots] = useState(null);
  const [rootFiles, setRootFiles] = useState([]);

  const loadRoots = useCallback(async () => {
    try {
      const res = await driveApi.list(scope, '');
      setRoots(res.folders || []);
      setRootFiles(res.files || []);
    } catch (err) {
      console.error(err);
      setRoots([]);
      setRootFiles([]);
    }
  }, [scope]);

  useEffect(() => {
    loadRoots();
  }, [loadRoots, refreshKey]);

  const atHome = view === 'browse' && !currentPrefix;

  return (
    <aside aria-label="Sidebar" className="flex h-full w-64 shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line pl-4 pr-1.5 text-sm font-semibold">
        {scope === 'private' ? <Lock size={16} aria-hidden className="text-warn" /> : <Globe size={16} aria-hidden className="text-accent-ink" />}
        <span className="flex-1">{scope === 'private' ? 'Private drive' : 'Public drive'}</span>
        {onClose && (
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Close sidebar">
            <X aria-hidden />
          </button>
        )}
      </div>

      <nav aria-label="Views" className="space-y-0.5 border-b border-line p-2">
        <NavItem
          icon={HardDrive}
          label="My drive"
          active={atHome}
          onClick={() => {
            onSetView?.('browse');
            onNavigate('');
          }}
          onDropItems={onDropItems ? (payload) => onDropItems('', payload) : undefined}
        />
        <NavItem icon={Clock} label="Recent" active={view === 'recent'} onClick={() => onSetView?.('recent')} />
        <NavItem icon={Star} label="Starred" active={view === 'starred'} badge={starredCount} onClick={() => onSetView?.('starred')} />
        <NavItem icon={Trash2} label="Trash" onClick={onOpenTrash} />
      </nav>

      <nav aria-label="Folders" className="custom-scrollbar flex-1 overflow-y-auto p-2">
        <h2 className="px-2.5 pb-1 pt-1 text-xs font-medium text-ink-faint">Folders</h2>
        {roots === null ? (
          <div className="space-y-1.5 px-2 py-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-5 rounded" />
            ))}
          </div>
        ) : roots.length === 0 ? (
          <p className="px-2.5 py-1 text-xs text-ink-faint">No folders yet</p>
        ) : (
          <ul>{roots.map((r) => (
            <TreeNode
              key={r.prefix}
              scope={scope}
              node={r}
              currentPrefix={view === 'browse' ? currentPrefix : null}
              onNavigate={(p) => {
                onSetView?.('browse');
                onNavigate(p);
              }}
              onFileOpen={onFileOpen}
              onDropItems={onDropItems}
              refreshKey={refreshKey}
            />
          ))}</ul>
        )}
        {rootFiles.length > 0 && (
          <ul>
            {rootFiles.map((f) => <li key={f.key}><FileLeaf file={f} depth={0} onClick={onFileOpen} /></li>)}
          </ul>
        )}
      </nav>

      <StorageMeter
        usage={usage}
        loading={usageLoading}
        error={usageError}
        onRefresh={onRefreshUsage}
        onOpenTrash={onOpenTrash}
      />
    </aside>
  );
}
