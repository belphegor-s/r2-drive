import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-ink-muted">The link may be wrong, or the page may have moved.</p>
      <Link href="/" className="btn btn-primary mt-3">Go to your drive</Link>
    </main>
  );
}
