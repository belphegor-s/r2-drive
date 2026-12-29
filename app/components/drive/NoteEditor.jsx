'use client';

import { useDeferredValue, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Bold, Code, Eye, Globe, Heading, Italic, Link as LinkIcon, List, ListChecks, Lock, Pencil, X } from 'lucide-react';
import Modal from '@/app/components/Modal';
import { continueList, noteTitle } from '@/app/lib/notes';
import { MOD_LABEL } from '@/app/lib/shortcuts';

const loadMarkdown = () => import('./Markdown');
const Markdown = dynamic(loadMarkdown, { loading: () => <div className="skeleton h-5 w-2/3 rounded" /> });

const EMPTY = { title: '', body: '' };
const draftKey = (scope) => `drive.note.${scope}`;

function readDraft(scope) {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(draftKey(scope)) || '{}') };
  } catch {
    return EMPTY;
  }
}

function writeDraft(scope, note) {
  try {
    if (note.title || note.body) localStorage.setItem(draftKey(scope), JSON.stringify(note));
    else localStorage.removeItem(draftKey(scope));
  } catch {} // storage full or blocked: the note is still on screen
}

// `wrap` surrounds the selection; `line` prefixes every selected line.
const TOOLS = [
  { label: 'Bold', icon: Bold, wrap: ['**', '**'], key: 'b' },
  { label: 'Italic', icon: Italic, wrap: ['_', '_'], key: 'i' },
  { label: 'Heading', icon: Heading, line: '## ' },
  { label: 'List', icon: List, line: '- ' },
  { label: 'Checklist', icon: ListChecks, line: '- [ ] ' },
  { label: 'Code', icon: Code, wrap: ['`', '`'] },
  { label: 'Link', icon: LinkIcon, wrap: ['[', '](https://)'] },
];

// execCommand is the only way to edit a textarea and keep the browser's undo.
function replaceRange(el, start, end, text) {
  el.focus();
  el.setSelectionRange(start, end);
  const done = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
  if (!done) {
    el.setRangeText(text, start, end, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function applyTool(el, { wrap, line }) {
  const { selectionStart: start, selectionEnd: end, value } = el;
  if (wrap) {
    const [before, after] = wrap;
    replaceRange(el, start, end, before + value.slice(start, end) + after);
    el.setSelectionRange(start + before.length, end + before.length);
    return;
  }
  const from = value.lastIndexOf('\n', start - 1) + 1;
  replaceRange(el, from, end, value.slice(from, end).split('\n').map((l) => line + l).join('\n'));
}

function Editor({ scope, prefix, busy, onSave, onClose }) {
  const [note, setNote] = useState(() => readDraft(scope));
  const [preview, setPreview] = useState(false); // phones show one pane at a time
  const bodyRef = useRef(null);
  const latest = useRef(note);
  const deferredBody = useDeferredValue(note.body);
  const canSave = Boolean(note.body.trim()) && !busy;

  const update = (patch) => {
    latest.current = { ...latest.current, ...patch };
    setNote(latest.current);
  };

  // Keep a draft on this device, so closing or reloading loses nothing.
  useEffect(() => {
    const timer = setTimeout(() => writeDraft(scope, note), 300);
    return () => clearTimeout(timer);
  }, [scope, note]);

  useEffect(() => {
    loadMarkdown();
    const flush = () => writeDraft(scope, latest.current);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [scope]);

  const save = async () => {
    if (!canSave) return;
    const saved = await onSave(note);
    if (!saved) return; // the draft stays, so the user can retry
    latest.current = EMPTY;
    writeDraft(scope, EMPTY);
    onClose();
  };

  const onKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
      e.preventDefault();
      save();
    }
  };

  const onBodyKeyDown = (e) => {
    const el = e.currentTarget;
    const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
    const tool = mod && TOOLS.find((t) => t.key === e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      applyTool(el, tool);
      return;
    }
    if (e.key !== 'Enter' || mod || e.shiftKey || e.nativeEvent.isComposing || el.selectionStart !== el.selectionEnd) return;
    const next = continueList(el.value, el.selectionStart);
    if (!next) return;
    e.preventDefault();
    const at = el.selectionStart;
    if (next.insert) replaceRange(el, at, at, next.insert);
    else replaceRange(el, at - next.clear, at, '');
  };

  return (
    <div className="flex h-[calc(100dvh-2rem)] flex-col sm:h-[min(80dvh,46rem)]" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 border-b border-line py-2 pl-5 pr-2">
        <input
          value={note.title}
          onChange={(e) => update({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            bodyRef.current?.focus();
          }}
          placeholder={note.body.trim() ? noteTitle('', note.body) : 'Title (optional)'}
          aria-label="Note title"
          maxLength={80}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-lg font-semibold placeholder:text-ink-faint !outline-none"
        />
        <button type="button" onClick={onClose} className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink" aria-label="Close and keep draft" title="Close and keep draft (Esc)">
          <X size={18} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div role="toolbar" aria-label="Formatting" className={`flex ${preview ? 'invisible md:visible' : ''}`}>
          {TOOLS.map((tool) => (
            <button
              key={tool.label}
              type="button"
              // Keeps focus, and the phone keyboard, in the textarea.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyTool(bodyRef.current, tool)}
              className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
              aria-label={tool.label}
              title={tool.key ? `${tool.label} (${MOD_LABEL} ${tool.key.toUpperCase()})` : tool.label}
            >
              <tool.icon size={16} />
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setPreview((v) => !v)} className="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-xs text-ink-muted transition-colors hover:bg-hover hover:text-ink md:hidden">
          {preview ? <><Pencil size={14} /> Write</> : <><Eye size={14} /> Preview</>}
        </button>
      </div>

      <div className="grid min-h-0 flex-1 md:grid-cols-2 md:divide-x md:divide-line">
        <textarea
          ref={bodyRef}
          autoFocus
          value={note.body}
          onChange={(e) => update({ body: e.target.value })}
          onKeyDown={onBodyKeyDown}
          placeholder="Write a note. Markdown works."
          aria-label="Note"
          className={`custom-scrollbar h-full w-full resize-none bg-transparent px-5 py-4 leading-relaxed placeholder:text-ink-faint !outline-none ${preview ? 'hidden md:block' : ''}`}
        />
        <div className={`custom-scrollbar min-w-0 overflow-y-auto px-5 py-4 ${preview ? '' : 'hidden md:block'}`} aria-label="Preview">
          {deferredBody.trim() ? <Markdown>{deferredBody}</Markdown> : <p className="text-ink-faint">Preview</p>}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
          {scope === 'public' ? <Globe size={13} className="shrink-0 text-accent" /> : <Lock size={13} className="shrink-0 text-warn" />}
          <span className="truncate">
            {scope === 'public' ? 'Public' : 'Private'} / {prefix || 'My drive'}
            {scope === 'public' && <span className="hidden sm:inline"> · Anyone with the link can read it</span>}
          </span>
        </p>
        <button type="button" onClick={save} disabled={!canSave} className="btn-primary !w-auto shrink-0 items-center gap-2" title={`Save (${MOD_LABEL} Enter)`}>
          {busy ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </div>
  );
}

export default function NoteEditor({ open, onClose, ...props }) {
  return (
    <Modal open={open} onClose={props.busy ? () => {} : onClose} maxWidth="max-w-5xl" closeOnBackdrop={false}>
      <Editor key={props.scope} onClose={onClose} {...props} />
    </Modal>
  );
}
