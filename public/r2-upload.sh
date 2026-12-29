#!/usr/bin/env bash
# Upload one file to R2 Drive: hash, request, upload, complete, with retries.
# Needs: bash, curl, jq, openssl.
#
# Usage:   R2D_TOKEN_FILE=~/.config/r2-drive/token ./r2-upload.sh FILE DESTINATION
# Example: ./r2-upload.sh backup.tar.enc backups/picloud/2026-01-31.tar.enc
set -euo pipefail

API="${R2D_API:-https://r2.ayushsharma.me/api/v1}"
TOKEN_FILE="${R2D_TOKEN_FILE:-$HOME/.config/r2-drive/token}"
MAX_TRIES="${R2D_MAX_TRIES:-5}"

die() { echo "error: $*" >&2; exit 1; }

for tool in curl jq openssl; do
  command -v "$tool" > /dev/null || die "$tool is not installed"
done
[ $# -eq 2 ] || die "usage: $0 FILE DESTINATION"
FILE=$1
DEST=$2
[ -f "$FILE" ] || die "no such file: $FILE"
[ -r "$TOKEN_FILE" ] || die "cannot read token file: $TOKEN_FILE"
TOKEN=$(tr -d '[:space:]' < "$TOKEN_FILE")

umask 077
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Seconds to wait before the next try: Retry-After if sent, else 2, 4, 8...
backoff() {
  local after
  after=$(tr -d '\r' < "$WORK/head" 2>/dev/null | awk 'tolower($1) == "retry-after:" { print $2 }' | tail -n 1)
  case $after in '' | *[!0-9]*) after=$((2 ** $1)) ;; esac
  sleep "$after"
}

# api PATH JSON: POST with retries. Leaves the response in $WORK/body.
# The token goes to curl on stdin, so it never shows up in `ps`.
api() {
  local try status
  for ((try = 1; try <= MAX_TRIES; try++)); do
    : > "$WORK/head"
    : > "$WORK/body"
    status=$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl -sS --config - \
      --connect-timeout 15 --max-time 60 \
      -H 'Content-Type: application/json' --data-binary "$2" \
      -D "$WORK/head" -o "$WORK/body" -w '%{http_code}' "$API$1") || status=000
    case $status in
      2??) return 0 ;;
      000 | 429 | 5??) echo "try $try: $1 returned $status" >&2 ;;
      *) die "$(jq -r '.error | "\(.code): \(.message) [\(.requestId)]"' "$WORK/body" 2>/dev/null || echo "HTTP $status")" ;;
    esac
    if ((try < MAX_TRIES)); then backoff "$try"; fi
  done
  die "$1 failed after $MAX_TRIES tries"
}

# 1. Hash
SIZE=$(wc -c < "$FILE" | tr -d ' ')
SHA256=$(openssl dgst -sha256 -r "$FILE" | cut -d ' ' -f 1)

# 2. Request an upload URL
api /uploads "$(jq -n --arg path "$DEST" --arg sha256 "$SHA256" --argjson size "$SIZE" \
  '{path: $path, size: $size, sha256: $sha256, contentType: "application/octet-stream"}')"
UPLOAD_ID=$(jq -r .uploadId "$WORK/body")
jq -r '.headers | to_entries[] | "\(.key): \(.value)"' "$WORK/body" > "$WORK/put-headers"
jq -r '"url = \(.url | @json)"' "$WORK/body" > "$WORK/put-url"

# 3. Upload straight to R2. 412 means an earlier try already stored the file,
#    so go on: step 4 checks that what is stored is really this file.
for ((try = 1; ; try++)); do
  : > "$WORK/head"
  STATUS=$(curl -sS --connect-timeout 15 --speed-limit 1024 --speed-time 60 \
    --config "$WORK/put-url" -H @"$WORK/put-headers" --upload-file "$FILE" \
    -D "$WORK/head" -o "$WORK/put-body" -w '%{http_code}') || STATUS=000
  case $STATUS in
    200 | 412) break ;;
    000 | 429 | 5??) echo "try $try: upload returned $STATUS" >&2 ;;
    *) die "R2 refused the upload: HTTP $STATUS" ;;
  esac
  ((try < MAX_TRIES)) || die "upload failed after $MAX_TRIES tries"
  backoff "$try"
done

# 4. Confirm the size and SHA-256 of the stored file
api /uploads/complete "$(jq -n --arg id "$UPLOAD_ID" '{uploadId: $id}')"
[ "$(jq -r .sha256 "$WORK/body")" = "$SHA256" ] || die "stored checksum does not match"
echo "uploaded $DEST ($SIZE bytes, sha256 $SHA256)"
