import { Fragment } from 'react';
import { highlight } from '@/lib/highlight';
import CopyButton from './CopyButton';

export default async function CodeBlock({ title, code, lang = 'bash', tall = false }) {
  const lines = await highlight(code, lang);

  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-sunken">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line bg-surface py-1.5 pl-4 pr-1.5 text-xs text-ink-muted">
        <span className="truncate">{title}</span>
        <CopyButton text={code} />
      </figcaption>
      <pre tabIndex={0} role="group" aria-label={title} className={`custom-scrollbar overflow-auto p-4 text-[13px] leading-relaxed ${tall ? 'max-h-[32rem]' : ''}`}>
        <code>
          {lines.map((tokens, i) => (
            <Fragment key={i}>
              {i > 0 && '\n'}
              {tokens.map((token, j) => <span key={j} style={{ color: token.color }}>{token.content}</span>)}
            </Fragment>
          ))}
        </code>
      </pre>
    </figure>
  );
}
