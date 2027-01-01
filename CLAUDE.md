# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

A single-user file manager for Cloudflare R2, personal to Ayush. Next.js 15 (App
Router, JavaScript — **no TypeScript**), React 19, Tailwind v4, framer-motion.
Deployed on Vercel.

Two independent "scopes", each backed by its own R2 bucket:

| Scope     | Bucket env                | Root prefix | Public URL                          |
| --------- | ------------------------- | ----------- | ----------------------------------- |
| `public`  | `R2_BUCKET_NAME`          | `uploads`   | `R2_PUBLIC_BASE_URL` (storage.procd.cc) |
| `private` | `R2_PRIVATE_BUCKET_NAME`  | `private`   | none — pre-signed URLs only         |

Everything routes through `/upload/public` and `/upload/private`, which both
render the same `DrivePage` component with a different `scope` prop.

**The free plan is a hard design constraint.** 10 GB storage, 1M Class A ops
(writes + LISTs) and 10M Class B ops (reads) per month. Prefer caching over
re-listing; see "Operation budget" below.

## Commands

```bash
npm run dev      # next dev --turbopack, port 3000
npm run build    # must pass clean before shipping
npm run lint
npm test         # API + note helpers, in-memory R2, no credentials
node scripts/generate-totp.mjs   # re-provision the 2FA secret
```

## Auth

NextAuth credentials provider: username + password + TOTP, all from env. There
is exactly one user. Server routes accept **either** a session **or** an
`x-api-key` header matching `INTERNAL_API_KEY` — the latter exists for scripts
and is the easiest way to exercise the API locally:

```bash
KEY=$(grep '^INTERNAL_API_KEY' .env | cut -d= -f2-)
curl -H "x-api-key: $KEY" localhost:3000/api/drive/public/list
```

- Login is two requests. `POST /api/auth/callback/password` checks the password and sets
  a signed, HttpOnly cookie valid for 5 minutes (`lib/loginStep.js`). NextAuth's
  credentials callback then takes only the code, and refuses it without that cookie.
  The cookie is never a session: nothing else may accept it.
- `lib/loginGuard.js` limits password attempts (10 per IP per 15 minutes, and 10 wrong
  codes with the right password across all IPs) and makes each 2FA code single-use.
  Its state is in `_system/login/`. Delete that folder to lift a lockout. A login
  costs about three Class A operations.
- Sessions last 7 days and carry a hash of the credentials, so changing the username,
  password or `TOTP_SECRET` ends them all. So does changing `NEXTAUTH_SECRET`.
- Compare secrets with `safeEqual`, never `===`.
- Any route that takes a key must check it with `isInsideRoot` or `ensureRootPrefixed`:
  `_system/` shares the private bucket.

Every route guards with `requireAuthAndScope(req, scopeName)` (or `requireAuth`
for scope-less routes like `/api/drive/usage`). Never add a route without one.

## Key layout

```
lib/r2/          server-only R2 primitives — no React, no 'use client'
  client.js      shared S3Client (checksums disabled; R2 rejects them on presign)
  scope.js       SCOPES map: bucket + rootPrefix + publicBase per scope
  keys.js        ALL key/prefix math + the reserved-path guards
  listing.js     paginated LIST helpers, batched delete
  transfer.js    copy/move/rename for keys and folders
  trash.js       soft delete
  usage.js       storage accounting + quota snapshot (cached)
  guard.js       auth + scope resolution for routes
  mime.js, zip.js
lib/cloudflare.js  optional Cloudflare REST/GraphQL client (billing numbers)

app/api/drive/[scope]/*   per-scope routes
app/api/drive/usage       cross-scope quota snapshot

app/lib/         client-side helpers
  driveClient.js   every fetch to /api/drive lives here — add new calls here
  shortcuts.js     THE keyboard shortcut catalogue (see below)
  fileTypes.js     category detection (client copy; server uses lib/r2/mime.js)
  dnd.js           drag-and-drop MIME constant
app/hooks/       useDriveData, useSelection, useClipboard, useStarred, useUsage,
                 usePersistentState, useKeyboardShortcuts, useContextMenu, useLongPress
app/components/drive/*    all drive UI; DrivePage.jsx is the orchestrator

assets/logo/     logo.svg (Navbar/login) + logo-maskable.svg (full-bleed, PWA)
  export/        PNG/WebP/JPG/ICO renders — `node scripts/generate-logo.mjs`,
                 which also refreshes public/favicon.ico and public/icon-*.png
assets/fonts/    woff files for OG rendering only
app/icon.svg     favicon (keep in sync with assets/logo/logo.svg)
app/opengraph-image.jsx   build-time OG card via next/og; twitter-image re-exports it
app/apple-icon.jsx, app/manifest.js
```

Metadata lives in `app/layout.js` (title template `%s · R2 Drive`); each route
layout only sets `title`. `metadataBase` comes from `NEXTAUTH_URL`, so it must be
the production origin on Vercel or OG image URLs point at localhost. The site is
`noindex` on purpose.

### Object key format

`<rootPrefix>/<folders…>/<uuid>-<filename>`

The UUID prefix is stripped for display by `basenameFromKey`. Renames keep the
UUID and swap only the readable half, so **an object's key is not stable across
renames or moves** — anything caching a key (stars, in-flight previews) must
tolerate it going away.

Folders are virtual. An empty one is materialised by a `.keep` marker object;
`isFolderMarker` filters those from listings and object counts.

Files uploaded through `/api/v1` are the exception: they are stored at the exact
path the client asked for, with **no UUID**.

## Public API (`/api/v1`)

Token-authenticated uploads into the private bucket, for scripts. Code is in
`lib/api/`; route files only map a method to a scope and a function.

- `apiRoute()` in `lib/api/handler.js` does auth, rate limiting, scopes and JSON
  errors. Never write a v1 route without it. `INTERNAL_API_KEY` is not accepted.
- Paths are **rejected, never sanitised** (`lib/api/paths.js`). Do not reuse
  `normalizePrefix` there: it rewrites input, which breaks prefix checks.
- No-overwrite rests on a signed `If-None-Match: *`. R2 also enforces the signed
  size and `x-amz-checksum-sha256`. Verified against the real bucket.
- Tokens (hash only) and rate counters are JSON objects under `_system/` in the
  private bucket, outside `private/`. Deleting them breaks every token.
- Each call costs one Class A and one or more Class B operations.
- `lib/api/openapi.js` feeds both `/api/v1/openapi.json` and `/docs/api`. Update it
  with any behaviour change; a test compares it to the routes.
- Docs code is coloured by Shiki on the server and memoised (`lib/highlight.js`). Never import it
  from a client component; it would ship the grammars to the browser.
- Copying an object (trash restore, rename, move) drops its stored SHA-256.
- Never log error messages, headers or URLs from these routes.

## Quick notes

`NoteEditor` saves a `.md` file to the current folder of either scope through the
normal `uploadEntries` path. Drafts live in localStorage per scope until saved.
`Markdown.jsx` is loaded with `next/dynamic`; keep it out of the main bundle and
do not add `rehype-raw`, which would let a note inject HTML.

## Things that will bite you

**`.trash` is reserved.** Soft-deleted items live at
`<root>/.trash/<token>/<originalRelPath>`. `token` is base64url JSON carrying
display metadata only — restore works purely by stripping the token segment, so
there is no database. Any route that lists, searches, or walks the bucket must
exclude it via `isTrashKey` / `isReservedRelPath`. Both are in `lib/r2/keys.js`.

**Trash still costs storage.** It counts toward the 10 GB. The usage endpoint
reports `trashBytes` separately and the UI says so.

**`user-select: none` does not stop double-click selection.** When Chrome
double-clicks a non-selectable element it walks up to the nearest *selectable*
ancestor and selects a range there — which is how double-clicking a file used to
highlight half the page. The selection is started by the default action of the
**second** mousedown, so `preventDoubleClickSelection` (in `app/lib/interaction.js`)
cancels only that one. Every grid tile and list row must keep that `onMouseDown`.
Cancelling the first mousedown instead would break HTML5 drag.

**Use `m.*`, never `motion.*`.** Everything under `/upload` sits in
`MotionProvider` (`LazyMotion strict`), where `motion.div` throws. Import
`* as m from 'framer-motion/m'`. Only `domAnimation` is loaded, so `layout` and
`layoutId` do nothing. Grid tiles and rows are plain elements, which is also why
their HTML5 `onDragStart` works; a motion element would swallow it.

**CSS layer order.** Component classes in `app/globals.css` live inside
`@layer components` on purpose. Unlayered CSS beats every layer, so an unlayered
`.custom-input { padding }` would silently defeat `class="custom-input pl-9"`.
Keep new component classes inside that layer.

**Every page needs a CSP nonce.** `lib/csp.mjs` builds the policy. `middleware.js`
sends a fresh nonce with each page; `next.config.mjs` sends a policy that allows no
scripts with API routes and files. Their two path patterns must stay exact
complements (tested). The root layout awaits `connection()` so no page is
prerendered; a static page has no nonce and its scripts are blocked. An inline
`<script>` needs the nonce too. Never add `unsafe-inline` to `script-src`.

**Presigned PUTs are signed with `content-type` and `content-length`** and the
client must send exactly those, or R2 returns 403. Flexible checksums are disabled in
`client.js` for the same reason.

**`usePersistentState` adopts localStorage in an effect**, not during render —
reading storage during render desyncs SSR markup and trips hydration errors.

## Deep links

A drive URL describes the whole view: `?path=<folder>&preview=<file>`, both
relative to the scope root (`app/lib/driveLinks.js` re-attaches the root prefix —
never trust one from the URL). Opening a file **pushes** the `preview` param, so
Back closes the viewer; paging through the filmstrip **replaces** it. The viewer
is rendered from the URL alone, which is what makes a pasted link reopen the file.

- A cold link whose file is not in the listing costs one HEAD via `/meta`; files
  opened in-app are seeded from the listing and cost nothing.
- A cold link without `path` syncs the folder underneath the viewer once, on
  mount, so closing the preview lands where the file lives.
- `preview` values pointing at `.trash` are dropped client-side; `/meta` and
  `/preview-url` also refuse them.
- Anything that deletes, renames, or moves the previewed object must call
  `closePreviewIfAffected` — otherwise the viewer keeps a dead key.
- `middleware.js` carries the destination through login as `?next=`; the layout's
  `getServerSession` is still the actual guard.

## Keyboard shortcuts

`app/lib/shortcuts.js` is the single source of truth. The hook
(`useKeyboardShortcuts`) and the help sheet (`ShortcutsModal`) both read it, so
they cannot drift. To add a shortcut: append to `SHORTCUTS`, then supply a
handler keyed by its `id` in `DrivePage`. A binding with no handler is inert.

- `mod` resolves to ⌘ on Apple, Ctrl elsewhere. Anything rendered at page load must
  show it with `ModKey`, not `MOD_LABEL`: the server does not know the device.
- Single-key bindings are suppressed while focus is in an input unless the entry
  sets `allowInInput`.
- Punctuation keys skip the Shift comparison (`?` *is* Shift+/), except when the
  combo names `shift` explicitly. That is why `helpAlt` (`shift+/`) is listed
  before `search` (`/`) — order decides the match.

## Thumbnails

Grid tiles, the details panel and the preview filmstrip show real content for
images and PDFs (first page), all through `useThumbnail(file, scope)`. List rows
do not, so list view never downloads originals.

| File | Source |
| --- | --- |
| Image or PDF | downscaled once to a small JPEG, stored in IndexedDB |
| Public image ≤ 64 KB, or SVG/HEIC/AVIF | its CDN URL, straight into `<img>` |
| Public image that fails to render (CORS) | falls back to its CDN URL |

**Why not just use the URL:** a presigned URL carries a different query string on
every request, so the browser HTTP cache never hits and the full original is
re-fetched on every visit. Public URLs do cache, but the first visit still pulled
and decoded every full-size photo. Revisiting a folder now downloads no originals.

- `app/lib/thumbs.js` — shared constants, the 3-job concurrency queue, and the
  canvas helpers (opaque white fill, so transparent PNGs and PDF pages do not
  composite onto black).
- `app/lib/pdfThumb.js` — lazy `import('pdfjs-dist')` (~350 KB; it must stay
  dynamic and out of the shared bundle, which is still 101 kB).
- `app/lib/imageThumb.js` — `createImageBitmap` → canvas. SVG/HEIC/AVIF are
  declared unrenderable and keep the icon.
- `app/lib/thumbStore.js` — IndexedDB cache keyed by object key and validated
  against byte size. Holds Blobs, evicts the least recently seen past 2000.
  **This is what makes the feature affordable.** Never bypass it.
- `app/hooks/useThumbnail.js` — one hook for every kind. Starts only when the tile
  is within 300px of the viewport, signs a URL on demand for the private scope
  (signing is local to the server and costs no R2 operation), and remembers
  failures for the session.
- Password-protected PDFs raise `PasswordException`; that is expected and shows a
  LOCKED badge rather than logging a warning.
- The pdf.js worker is copied to `public/pdf.worker.min.mjs` by
  `scripts/copy-pdf-worker.mjs` on **postinstall**, and is gitignored. Same-origin
  keeps it inside `worker-src 'self' blob:`. If PDF thumbnails silently stop
  working, check that file exists.

## Responsive rules

The app is used on a phone as much as a desktop. Verify changes at **390×844
with device emulation** — Chrome refuses to size a window below 500px, so a
plain window resize will not reveal mobile bugs.

- **Nothing may scroll horizontally.** Assert `documentElement.scrollWidth ===
  clientWidth`. The selection bar in particular must never gain `overflow-x`;
  when actions do not fit, they fold into its `⋯` menu instead. It lives inside
  `<main>` and sizes itself with a container query, so it never covers the sidebar.
- **Z-order:** selection bar 40 · upload toasts 50 · mobile sidebar drawer 55 ·
  preview 60 / details sheet 60 · trash 65 · palette and shortcuts 70. The
  drawer must outrank the bar, or it paints underneath.
- **Navbar** keeps the drive tabs in the exact center (equal side columns). Below
  `md` the account actions fold into one menu button; add new ones there too.
- **Details panel** is a side column at `lg+` and a bottom sheet below it, from
  one shared body. On touch it is opened from the context menu or the palette —
  the toolbar toggle is desktop-only.
- **Sidebar** mounts only when visible, because each mount costs a LIST. `B` hides
  the column on desktop (remembered) and opens the drawer on a phone.
- **Command palette** must stay reachable without a keyboard; the toolbar button
  is its only entry point on touch, and it is also how the shortcuts sheet is
  reached there.
- **Folder upload is desktop-only** — mobile Safari and Android Chrome do not
  implement `webkitdirectory`. Both the toolbar button and the palette command
  are gated (`useMediaQuery('(min-width: 640px)')`).
- **A tap opens** on touch until something is selected, then taps select. The type
  icon (grid) or checkbox (list) selects on any device. With a mouse, click selects
  and double-click opens.
- **Never read `pointerType` from a click.** iOS Safari reports a tap as `mouse`. Use
  `clickSource` or `isTouch` from `app/lib/interaction.js`.
- An `xs` breakpoint (26rem) exists for rows that are dense on small phones.

## Operation budget

Class A operations are the scarce resource; a LIST costs one per 1000 objects.

- `getUsage()` caches for 5 min and serves stale-while-revalidate for an hour.
  Mutating routes call `invalidateUsageCache()` — **do this in any new route
  that writes to R2.**
- `/recent` caches per scope for 3 min (it needs a full LIST; R2 cannot sort by
  mtime).
- Search is a full prefix LIST, capped at 500 results. The command palette is the
  only search surface (there is no search bar); it debounces 220 ms and refuses
  queries shorter than 2 characters.
- A thumbnail costs one Class B read the first time a browser sees the file, then
  nothing. Presigning is local and free.

## Cloudflare API token (optional)

`lib/cloudflare.js` upgrades the storage meter from "counted from listings" to
Cloudflare's actual billed numbers plus month-to-date Class A/B operation
counts. Without it everything still works — the meter just falls back to the S3
scan and says so.

Token resolution: `CF_API_TOKEN` env, else `./.cf_token` in dev only (gitignored,
never deployed).

Required permissions — **the current `.cf_token` has neither**, it only carries
zone read, so `usage.source` is `"s3"` today:

- Account › Workers R2 Storage › Read
- Account › Account Analytics › Read

## Conventions

- JavaScript only. Match the surrounding style; no TypeScript, no new build steps.
- All client→server calls go through `app/lib/driveClient.js`.
- Colours come from the `@theme` tokens in `globals.css` (`bg-surface`,
  `text-ink-muted`, `border-line`, `bg-accent`, …). Do not add raw hex.
- **Controls share one size scale** (`--control`, `--control-sm` in `globals.css`;
  both grow on touch). Buttons are `btn` + `btn-primary|neutral|ghost|danger`, with
  optional `btn-sm` / `btn-icon`. Never set a height, padding or icon size on one.
  Toggles are styled by `aria-pressed`, current links by `aria-current`.
- White text goes only on `accent-fill` / `danger-fill`; blue text is `accent-ink`.
  `accent` itself is for lines and rings and fails contrast behind text.
- Dropdowns go through `Select` (`app/components/Select.jsx`), never a native
  `<select>`. It keeps the native keyboard habits and opens in the top layer.
- Dialogs go through `Modal` (or `useDialog`) and menus through `useMenu`. They own
  focus trap, focus return, Escape and arrow keys. Load new dialogs with `lazyDialog`.
- The file listing is one Tab stop; arrow keys move real focus between items. Up
  and down measure the page (`app/lib/itemNav.js`), as the folder and file
  sections are separate grids.
- The app is dark-only. Tokens make a light theme feasible later, but components
  are not yet audited for it.
- Destructive actions default to reversible: delete means trash, with an Undo
  toast. Permanent delete is a separate, confirmed path.
- Verify against the real bucket with the `x-api-key` curl flow, and clean up any
  test objects you create.
