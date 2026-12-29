// Syntax highlighting for the docs. Server-only: /docs/api is static, so this
// runs at build time and the browser receives plain coloured spans, no library.
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import http from 'shiki/langs/http.mjs';
import json from 'shiki/langs/json.mjs';
import theme from 'shiki/themes/github-dark-default.mjs';

let highlighter;

/** Split code into lines of `{ content, color }` tokens. */
export async function highlight(code, lang) {
  highlighter ||= createHighlighterCore({ langs: [bash, http, json], themes: [theme], engine: createJavaScriptRegexEngine() });
  return (await highlighter).codeToTokensBase(code, { lang, theme: 'github-dark-default' });
}
