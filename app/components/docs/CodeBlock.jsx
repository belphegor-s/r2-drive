import CopyButton from './CopyButton';

export default function CodeBlock({ title, code, tall = false }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-sunken">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line bg-surface py-1.5 pl-4 pr-1.5 text-xs text-ink-muted">
        <span className="truncate">{title}</span>
        <CopyButton text={code} />
      </figcaption>
      <pre tabIndex={0} aria-label={title} className={`custom-scrollbar overflow-auto p-4 text-[13px] leading-relaxed ${tall ? 'max-h-[32rem]' : ''}`}>
        <code>{code}</code>
      </pre>
    </figure>
  );
}
