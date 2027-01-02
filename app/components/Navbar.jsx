'use client';

import { useEffect, useRef, useState } from 'react';
import { signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Globe, KeyRound, Lock, LogOut, Keyboard } from 'lucide-react';
import useMenu from '@/app/hooks/useMenu';
import Logo from '@/assets/logo/logo.svg';
import AvatarImage from '@/assets/avatar.webp';

const DRIVES = [
  { href: '/upload/private', icon: Lock, label: 'Private' },
  { href: '/upload/public', icon: Globe, label: 'Public' },
];

// Already a small WebP, so it skips the image optimizer.
function Avatar() {
  return <Image src={AvatarImage} alt="" unoptimized draggable={false} className="size-full rounded-full object-cover" />;
}

// Below `md` the account actions fold into one button, which leaves the drive
// tabs room to sit in the center of the bar.
function AccountMenu({ isTokens }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const close = () => setOpen(false);
  const menuProps = useMenu(open, close);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative flex md:hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-neutral btn-icon rounded-full" title="Account menu" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open}>
        <Avatar />
      </button>
      {open && (
        <div {...menuProps} aria-label="Account menu" className="menu overlay absolute right-0 top-full mt-2 min-w-44 rounded-xl">
          <Link href="/upload/tokens" role="menuitem" tabIndex={-1} onClick={close} className="row" aria-current={isTokens ? 'page' : undefined}>
            <KeyRound size={16} aria-hidden /> API tokens
          </Link>
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => signOut()} className="row">
            <LogOut size={16} aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

const Navbar = ({ onShowShortcuts }) => {
  const pathname = usePathname() || '';
  const isTokens = pathname.startsWith('/upload/tokens');

  return (
    <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
      <a
        href="#main"
        className="btn btn-primary absolute left-3 top-2.5 z-10 -translate-y-20 focus:translate-y-0"
      >
        Skip to content
      </a>

      <Link href="/upload/private" className="flex items-center gap-2 justify-self-start whitespace-nowrap rounded-md text-lg font-semibold">
        <Image src={Logo} alt="" width={28} height={28} priority />
        <span className="sr-only sm:not-sr-only">R2 Drive</span>
      </Link>

      <nav aria-label="Drives" className="segmented grid grid-cols-2">
        {DRIVES.map(({ href, icon: Icon, label }) => (
          <Link key={href} href={href} className="segmented-item sm:px-4" aria-current={pathname.startsWith(href) ? 'page' : undefined}>
            <Icon aria-hidden /> {label}
          </Link>
        ))}
      </nav>

      <div className="justify-self-end">
        <AccountMenu isTokens={isTokens} />
        <div className="hidden items-center gap-2 md:flex">
          <Link href="/upload/tokens" className="btn btn-neutral btn-icon" title="API tokens" aria-label="API tokens" aria-current={isTokens ? 'page' : undefined}>
            <KeyRound aria-hidden />
          </Link>
          {onShowShortcuts && (
            <button type="button" onClick={onShowShortcuts} className="btn btn-neutral btn-icon" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              <Keyboard aria-hidden />
            </button>
          )}
          <button type="button" onClick={() => signOut()} className="btn btn-neutral">
            <LogOut aria-hidden />
            Sign out
          </button>
          <span className="size-(--control) shrink-0 rounded-full border border-line-strong">
            <Avatar />
          </span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
