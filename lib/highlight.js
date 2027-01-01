// Syntax highlighting for the docs. Server-only: the browser receives plain
// coloured spans, no library. Results are kept, as the docs render per request.
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import http from 'shiki/langs/http.mjs';
import json from 'shiki/langs/json.mjs';
import theme from 'shiki/themes/github-dark-default.mjs';

let highlighter;
const cache = new Map();

/** Split code into lines of `{ content, color }` tokens. For our own fixed snippets: the cache has no limit. */
export async function highlight(code, lang) {
  const key = `${lang}\n${code}`;
  if (cache.has(key)) return cache.get(key);

  highlighter ||= createHighlighterCore({ langs: [bash, http, json], themes: [theme], engine: createJavaScriptRegexEngine() });
  const lines = (await highlighter).codeToTokensBase(code, { lang, theme: 'github-dark-default' });
  cache.set(key, lines);
  return lines;
}
