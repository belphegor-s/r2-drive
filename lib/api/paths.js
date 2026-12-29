import { ApiError } from './errors';
import { LIMITS } from './config';

// API paths are validated and rejected, never cleaned up. Silently rewriting a
// path (as the drive UI does) would store a file somewhere the client did not ask.

// \p{C}: control, format (zero-width, bidi), private-use and lone surrogates.
const FORBIDDEN_RE = /[\p{C}\p{Zl}\p{Zp}\\%"]/u;

function invalid(reason) {
  return new ApiError('invalid_path', `The path is not valid: ${reason}.`);
}

function checkCharacters(value) {
  if (typeof value !== 'string' || !value) throw invalid('it is required');
  if (Buffer.byteLength(value, 'utf8') > LIMITS.maxPathBytes) {
    throw invalid(`it is longer than ${LIMITS.maxPathBytes} bytes`);
  }
  if (FORBIDDEN_RE.test(value)) {
    throw invalid('it contains a control character, backslash, percent sign or double quote');
  }
  if (value !== value.normalize('NFC')) throw invalid('it must use Unicode NFC normalization');
  if (value.startsWith('/')) throw invalid('it must not start with a slash');

  // Full-width and similar lookalikes that some layer might fold into ".." or "/".
  const folded = value.normalize('NFKC');
  if (folded.includes('..')) throw invalid('it must not contain ".."');
  if (/[\\%]/.test(folded) || folded.split('/').length !== value.split('/').length) {
    throw invalid('it contains lookalike separator characters');
  }
}

function checkSegment(segment) {
  if (!segment) throw invalid('it contains an empty segment');
  if (segment === '.') throw invalid('it contains a "." segment');
  if (segment !== segment.trim()) throw invalid('a segment starts or ends with whitespace');
  const lower = segment.normalize('NFKC').toLowerCase();
  if (lower === '.trash' || lower === '.keep') throw invalid(`"${lower}" is reserved`);
}

/** Validate a complete file path, e.g. "backups/picloud/a.tar.enc". */
export function validateFilePath(path) {
  checkCharacters(path);
  path.split('/').forEach(checkSegment);
  return path;
}

/** Validate a token prefix. Always returned with one trailing slash. */
export function validateTokenPrefix(prefix) {
  checkCharacters(prefix);
  const bare = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  bare.split('/').forEach(checkSegment);
  return `${bare}/`;
}

/** Validate a list filter. Unlike a file path, the last segment may be partial or empty. */
export function validateListPrefix(prefix) {
  checkCharacters(prefix);
  prefix.split('/').slice(0, -1).forEach(checkSegment);
  return prefix;
}

// Token prefixes end in "/", so "backups/pi/" can never match "backups/pi-other/x".
export function assertInsidePrefix(path, tokenPrefix) {
  if (!tokenPrefix || !tokenPrefix.endsWith('/') || !path.startsWith(tokenPrefix)) {
    throw new ApiError('path_not_allowed');
  }
  return path;
}

export function authorizeFilePath(path, token) {
  return assertInsidePrefix(validateFilePath(path), token.prefix);
}
