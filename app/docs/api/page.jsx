import fs from 'node:fs';
import path from 'node:path';
import Image from 'next/image';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import Logo from '@/assets/logo/logo.svg';
import CodeBlock from '@/app/components/docs/CodeBlock';
import { openapi } from '@/lib/api/openapi';
import { ERRORS } from '@/lib/api/errors';
import { API_BASE_URL, LIMITS } from '@/lib/api/config';

export const dynamic = 'force-static';
export const metadata = { title: 'API docs', description: 'Upload files to private storage from any script.' };

const SITE = API_BASE_URL.replace('/api/v1', '');
const script = fs.readFileSync(path.join(process.cwd(), 'public', 'r2-upload.sh'), 'utf8').replace(/\r\n/g, '\n');
const mb = (bytes) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
const PATH = 'backups/picloud/2026-01-31.tar.enc';

const QUICK_START = `# 1. Save your token where only you can read it
mkdir -p ~/.config/r2-drive && chmod 700 ~/.config/r2-drive
(umask 077; read -rsp 'Token: ' t && printf '%s' "$t" > ~/.config/r2-drive/token)

# 2. Get the upload script
curl -fsSo r2-upload.sh ${SITE}/r2-upload.sh && chmod +x r2-upload.sh

# 3. Upload a file (use a path inside your token's folder)
echo hello > hello.txt
./r2-upload.sh hello.txt backups/picloud/hello.txt`;

const RESTORE = `export R2D_TOKEN='r2d_EXAMPLE_DOWNLOAD_TOKEN'
api=${API_BASE_URL}
path=${PATH}

# 1. Get a download URL and the expected checksum
info=$(curl -fsS "$api/files/download-url" \\
  -H "Authorization: Bearer $R2D_TOKEN" \\
  -H 'Content-Type: application/json' \\
  --data "$(jq -n --arg path "$path" '{path: $path}')")

# 2. Download, then check the file before you trust it
curl -fSo restored.tar.enc "$(jq -r .url <<< "$info")"
echo "$(jq -r .file.sha256 <<< "$info")  restored.tar.enc" | sha256sum -c -

# 3. Decrypt with the same options you encrypted with, for example
openssl enc -d -aes-256-cbc -pbkdf2 -in restored.tar.enc -out restored.tar`;

const ENDPOINTS = Object.entries(openapi.paths).flatMap(([url, ops]) => Object.entries(ops).map(([method, op]) => ({ url, method: method.toUpperCase(), op })));

const SECTIONS = [
  ['quick-start', 'Quick start'],
  ['authentication', 'Authentication'],
  ['endpoints', 'Endpoints'],
  ['script', 'Upload script'],
  ['errors', 'Errors'],
  ['limits', 'Limits'],
  ['restore', 'Restore a file'],
];

// Descriptions use `backticks` for code, as OpenAPI viewers expect.
function Rich({ children }) {
  return String(children)
    .split('`')
    .map((part, i) => (i % 2 ? <code key={i} className="break-words rounded bg-raised px-1 py-0.5 text-[0.9em] text-ink">{part}</code> : part));
}

function curlFor({ url, method, op }) {
  const query = (op.parameters || []).filter((p) => p.in === 'query' && p.required).map((p) => `${p.name}=${p.example}`).join('&');
  const lines = [`curl${method === 'GET' || op.requestBody ? '' : ` -X ${method}`} "${API_BASE_URL}${url}${query && `?${query}`}"`, `  -H "Authorization: Bearer $R2D_TOKEN"`];
  if (op.operationId === 'uploadDirect') {
    lines.push(`  -H "X-Content-SHA256: $(openssl dgst -sha256 -r note.txt | cut -d ' ' -f 1)"`, `  -H 'Content-Type: text/plain'`, '  --upload-file note.txt');
  } else if (op.requestBody) {
    const { example } = op.requestBody.content['application/json'];
    const body = Object.keys(example).length > 1 ? JSON.stringify(example, null, 2).replace(/\n/g, '\n  ') : JSON.stringify(example);
    lines.push(`  -H 'Content-Type: application/json'`, `  --data '${body}'`);
  }
  return lines.join(' \\\n');
}

function paramsFor(op) {
  const fields = (op.parameters || []).map((p) => ({ name: p.name, where: p.in, required: p.required, text: p.description }));
  const schemaRef = op.requestBody?.content['application/json']?.schema.$ref;
  if (schemaRef) {
    const schema = openapi.components.schemas[schemaRef.split('/').pop()];
    for (const [name, prop] of Object.entries(schema.properties)) {
      const target = prop.$ref ? openapi.components.schemas[prop.$ref.split('/').pop()] : {};
      fields.push({ name, where: 'body', required: schema.required.includes(name), text: prop.description || target.description });
    }
  } else if (op.requestBody) {
    fields.push({ name: 'body', where: 'body', required: true, text: op.requestBody.description });
  }
  return fields;
}

function Endpoint({ endpoint }) {
  const { url, method, op } = endpoint;
  const [status, success] = Object.entries(op.responses).find(([s]) => s.startsWith('2'));
  const params = paramsFor(op);
  const errors = Object.entries(op.responses).filter(([s]) => !s.startsWith('2'));

  return (
    <article id={op.operationId} className="scroll-mt-20 space-y-4 border-t border-line pt-8">
      <header className="space-y-2">
        <h3 className="text-lg font-semibold">{op.summary}</h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm">
          <span className="font-semibold text-accent">{method}</span>
          <span className="break-all">{url}</span>
          <span className="font-sans text-xs text-ink-muted">{op['x-scope'] ? `Needs the ${op['x-scope']} scope` : 'Any valid token'}</span>
        </p>
      </header>
      <p className="text-ink-muted"><Rich>{op.description}</Rich></p>

      {params.length > 0 && (
        <dl className="divide-y divide-line rounded-xl border border-line text-sm">
          {params.map((p) => (
            <div key={p.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <dt>
                <code>{p.name}</code>
                <span className="ml-2 text-xs text-ink-muted sm:ml-0 sm:block">{p.where}, {p.required ? 'required' : 'optional'}</span>
              </dt>
              <dd className="text-ink-muted"><Rich>{p.text}</Rich></dd>
            </div>
          ))}
        </dl>
      )}

      <CodeBlock title="Request" code={curlFor(endpoint)} />
      <CodeBlock title={`Response ${status}`} lang="json" code={JSON.stringify(success.content['application/json'].example, null, 2)} />

      <p className="text-sm text-ink-muted">
        <span className="text-ink">Errors: </span>
        {errors.map(([s, r], i) => (
          <span key={s}>{i > 0 && ' · '}{s} <Rich>{r.description}</Rich></span>
        ))}
      </p>
    </article>
  );
}

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows }) {
  return (
    <div className="custom-scrollbar overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-surface text-xs text-ink-muted">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => <tr key={row[0]}>{row.map((cell, i) => <td key={i} className="px-4 py-2.5 align-top text-ink-muted first:text-ink"><Rich>{cell}</Rich></td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Contents() {
  return (
    <ul className="space-y-1 text-sm">
      {SECTIONS.map(([id, title]) => (
        <li key={id}>
          <a href={`#${id}`} className="block rounded-md px-2 py-1.5 text-ink-muted transition-colors hover:bg-hover hover:text-ink">{title}</a>
          {id === 'endpoints' && (
            <ul className="ml-3 border-l border-line pl-2">
              {ENDPOINTS.map(({ op }) => (
                <li key={op.operationId}><a href={`#${op.operationId}`} className="block rounded-md px-2 py-1 text-[13px] text-ink-muted transition-colors hover:bg-hover hover:text-ink">{op.summary}</a></li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function ApiDocsPage() {
  return (
    <div data-smooth-scroll className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-3 py-2.5 sm:px-4">
        <Link href="/" className="flex items-center gap-2 text-base font-semibold">
          <Image src={Logo} alt="" width={28} height={28} priority /> R2 Drive
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <a href="/api/v1/openapi.json" target="_blank" rel="noopener noreferrer" className="btn-neutral flex items-center gap-1.5 !px-3 !py-1.5">
            OpenAPI <ExternalLink size={13} aria-hidden="true" className="text-ink-muted" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <Link href="/upload/tokens" className="btn-neutral !px-3 !py-1.5">Tokens</Link>
        </nav>
      </header>

      <div className="mx-auto flex max-w-6xl gap-10 px-4 py-8 sm:py-12">
        <aside className="custom-scrollbar sticky top-20 hidden max-h-[calc(100vh-6rem)] w-56 shrink-0 self-start overflow-y-auto lg:block">
          <nav aria-label="Contents"><Contents /></nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-14 leading-relaxed">
          <div className="space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">API docs</h1>
            <p className="max-w-2xl text-ink-muted">Send files to private storage from any script, and get them back. Files are never public and never overwritten.</p>
            <p className="text-sm text-ink-muted">Base URL: <code className="break-all text-ink">{API_BASE_URL}</code></p>
            <details className="rounded-xl border border-line bg-surface p-3 lg:hidden">
              <summary className="cursor-pointer text-sm font-medium">Contents</summary>
              <nav aria-label="Contents" className="mt-2"><Contents /></nav>
            </details>
          </div>

          <Section id="quick-start" title="Quick start">
            <p className="text-ink-muted">
              First, <Link href="/upload/tokens" className="text-accent hover:underline">create a token</Link> with the upload scope and the folder <Rich>{'`backups/picloud/`'}</Rich>. You need bash, curl, jq and openssl.
            </p>
            <CodeBlock title="Terminal" code={QUICK_START} />
            <p className="text-ink-muted">The file is now in your private drive, under <Rich>{'`backups/picloud`'}</Rich>.</p>
          </Section>

          <Section id="authentication" title="Authentication">
            <p className="text-ink-muted"><Rich>{'Send the token with every request. Tokens start with `r2d_` and are shown once, when you create them. The server keeps only a hash, so a lost token must be replaced.'}</Rich></p>
            <CodeBlock title="Header" lang="http" code="Authorization: Bearer r2d_EXAMPLE_TOKEN" />
            <h3 className="font-semibold">Scopes</h3>
            <Table
              head={['Scope', 'Allows']}
              rows={[
                ['`upload`', 'Add new files. It cannot read, list, delete or replace anything.'],
                ['`list`', 'List files and read their metadata.'],
                ['`download`', 'Get download URLs.'],
                ['`delete`', 'Move files to Trash.'],
              ]}
            />
            <h3 className="font-semibold">Prefix</h3>
            <p className="text-ink-muted"><Rich>{'Each token works inside one folder. With the prefix `backups/picloud/`, the path `backups/picloud/a.enc` is allowed and `backups/other/a.enc` gets a 403. Always send the full path, prefix included.'}</Rich></p>
            <h3 className="font-semibold">Expiry and revoking</h3>
            <p className="text-ink-muted">A token can have an expiry date, and you can revoke it at any time. Either way it stops working at once. Upload and download URLs it already requested keep working until they expire.</p>
          </Section>

          <Section id="endpoints" title="Endpoints">
            <p className="text-ink-muted"><Rich>{'Requests and responses are JSON, except file contents. To upload, request a URL, PUT the file to it, then complete the upload. The examples expect your token in `$R2D_TOKEN`.'}</Rich></p>
            <CodeBlock
              title="PUT the file to the URL you received"
              code={`curl -X PUT "$url" \\
  -H 'Content-Type: application/octet-stream' \\
  -H 'If-None-Match: *' \\
  -H "x-amz-checksum-sha256: $(openssl dgst -sha256 -binary backup.tar.enc | openssl base64 -A)" \\
  --upload-file backup.tar.enc`}
            />
            <div className="space-y-10 pt-4">{ENDPOINTS.map((e) => <Endpoint key={e.op.operationId} endpoint={e} />)}</div>
          </Section>

          <Section id="script" title="Upload script">
            <p className="text-ink-muted">
              This script hashes, requests, uploads and completes, and retries when the network fails. <a href="/r2-upload.sh" className="text-accent hover:underline">Download r2-upload.sh</a>.
            </p>
            <CodeBlock title="r2-upload.sh" code={script} tall />
          </Section>

          <Section id="errors" title="Errors">
            <p className="text-ink-muted"><Rich>{'Every API error has the same shape. Use `code` in your scripts, because `message` can change. Quote `requestId` when you report a problem.'}</Rich></p>
            <CodeBlock title="Error" lang="json" code={JSON.stringify({ error: { code: 'path_exists', message: ERRORS.path_exists.message, requestId: 'req_00000000-0000-4000-8000-000000000000' } }, null, 2)} />
            <Table head={['Code', 'Status', 'Meaning']} rows={Object.entries(ERRORS).map(([code, e]) => [`\`${code}\``, String(e.status), e.message])} />
            <p className="text-ink-muted"><Rich>{'Retry 429, 500 and 503, and wait for `Retry-After` seconds if it is sent. Do not retry other errors without changing the request. The PUT to R2 is answered by R2 itself, in XML: 400 means the bytes do not match the SHA-256, 403 means the URL expired or a header is wrong, and 412 means the path is taken.'}</Rich></p>
          </Section>

          <Section id="limits" title="Limits">
            <Table
              head={['Limit', 'Value']}
              rows={[
                ['File size, normal upload', mb(LIMITS.maxFileBytes)],
                ['File size, direct upload', mb(LIMITS.directMaxBytes)],
                ['Requests per token', `${LIMITS.requestsPerMinute} per minute. Several at the same moment can get a 429 sooner.`],
                ['Upload URL lifetime', `${LIMITS.uploadUrlSeconds / 60} minutes`],
                ['Time to complete an upload', `${LIMITS.uploadIdSeconds / 3600} hours`],
                ['Download URL lifetime', `${LIMITS.downloadUrlSeconds / 60} minutes`],
                ['Path length', `${LIMITS.maxPathBytes} bytes`],
                ['Files per list page', `${LIMITS.listMax}`],
              ]}
            />
          </Section>

          <Section id="restore" title="Restore a file">
            <p className="text-ink-muted">Use a token with the download scope. Keep it off the device that makes the backups, so a stolen device cannot read them. Or sign in and download the file from your private drive.</p>
            <CodeBlock title="Terminal" code={RESTORE} />
            <p className="text-ink-muted">If the file was deleted through the API, sign in, open Trash in the private drive and restore it first. A restored file has no stored SHA-256, so step 2 cannot check it. Compare it with a checksum you saved yourself.</p>
          </Section>
        </main>
      </div>
    </div>
  );
}
