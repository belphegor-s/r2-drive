# R2 Drive

A single-user file manager for Cloudflare R2, built with Next.js and hosted on Vercel. Public files are served from a CDN domain. Private files are only reachable through short-lived signed links.

## Run it locally

```bash
npm install
npm run dev   # http://localhost:3000
```

Put these in `.env` first:

| Variable | Purpose |
| --- | --- |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | Site origin and session signing key |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `TOTP_SECRET` | Your login. `node scripts/generate-totp.mjs` creates the 2FA secret. Changing any of them signs out every device. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | R2 credentials |
| `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Public bucket and its domain |
| `R2_PRIVATE_BUCKET_NAME` | Private bucket. Keep public access off. |
| `INTERNAL_API_KEY` | `x-api-key` for the app's own routes, not for `/api/v1`. Full drive access, so prefer a scoped token. Leave it unset to turn it off. |
| `RESEND_API_KEY` | Emails share links |

## API

Scripts can upload to the private drive with a token. Files are never public and never overwritten.

1. Sign in and create a token at `/upload/tokens`. Choose its scopes and folder.
2. Follow the quick start at [`/docs/api`](https://r2.ayushsharma.me/docs/api).

| What | Where |
| --- | --- |
| Base URL | `https://r2.ayushsharma.me/api/v1` |
| OpenAPI 3.1 | `/api/v1/openapi.json` |
| Upload script | [`public/r2-upload.sh`](public/r2-upload.sh) |
| Code | `lib/api/`, `app/api/v1/` |

Optional settings: `API_MAX_FILE_BYTES` (default 100 MB) and `API_RATE_LIMIT_PER_MINUTE` (default 60 per token).

Tokens are stored as hashes in the private bucket under `_system/`. Do not delete that folder: every token would stop working.

## Tests

```bash
npm test   # API tests against an in-memory R2, no credentials needed
```
