// Pure helpers for the quick note editor.
const MAX_NAME = 80;

const pad = (n) => String(n).padStart(2, '0');

/** Title for a note: what was typed, else its first line, else the date. */
export function noteTitle(title, body, now = new Date()) {
  const firstLine = body.split('\n').find((line) => line.trim()) || '';
  const plain = firstLine.replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s*/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '');
  const clean = (s) => Array.from(s.replace(/[\\/:*?"<>|\p{C}]+/gu, ' ').replace(/\s+/g, ' ').replace(/\.{2,}/g, '.').trim()).slice(0, MAX_NAME).join('').trim();
  return clean(title) || clean(plain) || `Note ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`;
}

export function noteFile(title, body) {
  const name = noteTitle(title, body).replace(/\.md$/i, '');
  // The charset matters: opened from its public link, a note without one shows broken accents.
  return new File([body], `${name}.md`, { type: 'text/markdown;charset=utf-8' });
}

/**
 * What Enter should insert inside a list. Returns null outside lists, and
 * `{ clear }` (characters to remove) on an empty item, which ends the list.
 */
export function continueList(value, caret) {
  const line = value.slice(value.lastIndexOf('\n', caret - 1) + 1, caret);
  const match = /^(\s*)([-*+]|(\d+)([.)]))( \[[ xX]\])? (.*)$/.exec(line);
  if (!match) return null;
  const [, indent, bullet, number, delimiter, task, text] = match;
  if (!text.trim()) return { clear: line.length };
  return { insert: `\n${indent}${number ? `${Number(number) + 1}${delimiter}` : bullet}${task ? ' [ ]' : ''} ` };
}
