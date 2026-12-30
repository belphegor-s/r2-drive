'use client';

import { signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Globe, KeyRound, Lock, LogOut, Keyboard } from 'lucide-react';
import Logo from '@/assets/logo/logo.svg';

const DRIVES = [
  { href: '/upload/private', icon: Lock, label: 'Private' },
  { href: '/upload/public', icon: Globe, label: 'Public' },
];

const Navbar = ({ onShowShortcuts }) => {
  const pathname = usePathname() || '';
  const isTokens = pathname.startsWith('/upload/tokens');

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
      <a
        href="#main"
        className="btn btn-primary absolute left-3 top-2.5 z-10 -translate-y-20 focus:translate-y-0"
      >
        Skip to content
      </a>

      <Link href="/upload/private" className="flex shrink-0 items-center gap-2 rounded-md text-lg font-semibold">
        <Image src={Logo} alt="" width={28} height={28} priority />
        <span className="sr-only sm:not-sr-only">R2 Drive</span>
      </Link>

      <nav aria-label="Drives" className="segmented">
        {DRIVES.map(({ href, icon: Icon, label }) => (
          <Link key={href} href={href} className="segmented-item sm:px-4" aria-current={pathname.startsWith(href) ? 'page' : undefined}>
            <Icon aria-hidden /> {label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-2">
        <Link href="/upload/tokens" className="btn btn-neutral btn-icon" title="API tokens" aria-label="API tokens" aria-current={isTokens ? 'page' : undefined}>
          <KeyRound aria-hidden />
        </Link>
        {onShowShortcuts && (
          <button type="button" onClick={onShowShortcuts} className="btn btn-neutral btn-icon hidden sm:inline-flex" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
            <Keyboard aria-hidden />
          </button>
        )}
        <button type="button" onClick={() => signOut()} className="btn btn-neutral w-(--control) px-0 sm:w-auto sm:px-3.5">
          <LogOut aria-hidden />
          <span className="sr-only sm:not-sr-only">Sign out</span>
        </button>
      </div>
    </header>
  );
};

export default Navbar;
