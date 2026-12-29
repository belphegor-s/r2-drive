'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Load this with next/dynamic: the parser is only needed once a note is open.
// react-markdown builds React elements and ignores raw HTML, so a note cannot
// inject scripts into the app.
const plugins = [remarkGfm];
const components = {
  a: ({ node, children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>,
};

export default function Markdown({ children }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={plugins} components={components}>{children}</ReactMarkdown>
    </div>
  );
}
