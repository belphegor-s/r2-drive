import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteTitle, noteFile, continueList } from '@/app/lib/notes';

test('note names come from the title, then the first line, then the date', () => {
  assert.equal(noteTitle('My title', 'x'), 'My title');
  assert.equal(noteTitle('', '\n\n## **Shopping** list\nmilk'), 'Shopping list');
  assert.equal(noteTitle('', '- [ ] Call [Sam](https://x.y)'), 'Call Sam');
  assert.equal(noteTitle('', '   ', new Date(2026, 0, 5, 9, 3)), 'Note 2026-01-05 09.03');
  assert.equal(noteTitle('a/../b\\c:d', ''), 'a . b c d');
  assert.equal(Array.from(noteTitle('😀'.repeat(200), '')).length, 80);
});

test('notes are UTF-8 markdown files', async () => {
  const file = noteFile('Café.md', '# héllo');
  assert.equal(file.name, 'Café.md');
  assert.equal(file.type, 'text/markdown;charset=utf-8');
  assert.equal(await file.text(), '# héllo');
});

test('Enter continues lists and ends them on an empty item', () => {
  const at = (s) => continueList(s, s.length);
  assert.equal(at('plain'), null);
  assert.equal(at('- a').insert, '\n- ');
  assert.equal(at('x\n  * a').insert, '\n  * ');
  assert.equal(at('9. a').insert, '\n10. ');
  assert.equal(at('- [x] done').insert, '\n- [ ] ');
  assert.deepEqual(at('- a\n- '), { clear: 2 });
});
