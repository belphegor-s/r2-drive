import { escapeHtml } from '../../utils/escapeHtml.js';

const UNITS = [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];

/** 5400 -> "1 hour 30 minutes". At most two units, so it stays readable. */
export function formatDuration(seconds) {
  let rest = Math.floor(seconds);
  const parts = [];
  for (const [unit, size] of UNITS) {
    const n = Math.floor(rest / size);
    rest %= size;
    if (n) parts.push(`${n} ${unit}${n === 1 ? '' : 's'}`);
  }
  return parts.slice(0, 2).join(' ');
}

const formatTime = (date) =>
  `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(date)} UTC`;

/**
 * The email behind "Share with a signed link". Email clients need tables and inline
 * styles; the <style> block only adds dark mode, where it is supported.
 */
export function shareLinkEmail({ fileName, url, expiry, now = Date.now() }) {
  const name = fileName.replace(/\p{C}/gu, '') || 'a file';
  const expires = `This link expires in ${formatDuration(expiry)} (${formatTime(new Date(now + expiry * 1000))}).`;
  const access = 'Anyone with the link can open the file until then.';
  const ignore = "Not expecting this? You can ignore this email.";
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Ayush shared a file with you</title>
<style>
@media (prefers-color-scheme: dark) {
  .page { background: #101113 !important; }
  .card { background: #18191c !important; border-color: #2b2d31 !important; }
  .ink { color: #f2f3f5 !important; }
  .muted { color: #a3a7ae !important; }
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#f4f5f7">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(expires)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f5f7">
<tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td class="card" style="padding:32px;background:#ffffff;border:1px solid #e3e5e8;border-radius:12px;${font}">
<p class="muted" style="margin:0 0 8px;font-size:14px;line-height:20px;color:#5f646d">Ayush shared a file with you</p>
<h1 class="ink" style="margin:0 0 24px;font-size:20px;line-height:28px;font-weight:600;color:#16181b;word-break:break-word;overflow-wrap:anywhere">${escapeHtml(name)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#2563eb;border-radius:8px">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">Open file</a>
</td></tr></table>
<p class="muted" style="margin:24px 0 0;font-size:14px;line-height:21px;color:#5f646d">${escapeHtml(expires)} ${access}</p>
</td></tr>
<tr><td class="muted" align="center" style="padding:20px 16px 0;font-size:12px;line-height:18px;color:#5f646d;${font}">${ignore}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = `Ayush shared a file with you:\n${name}\n\nOpen file:\n${url}\n\n${expires} ${access}\n\n${ignore}\n`;

  return { subject: `Ayush shared “${name}” with you`, html, text };
}
