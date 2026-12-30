'use client';

import { useEffect, useRef, useState } from 'react';

// Headings stop this far from the top, just under the sticky header.
const READING_LINE = 120;

/**
 * Table of contents that keeps the section being read highlighted.
 *
 * @param {{ id: string, title: string, children?: { id: string, title: string }[] }[]} sections
 */
export default function DocsContents({ sections }) {
  const [active, setActive] = useState(sections[0].id);
  const navRef = useRef(null);

  useEffect(() => {
    const ids = sections.flatMap((s) => [s.id, ...(s.children || []).map((c) => c.id)]);
    // A chosen link stays highlighted until the reader scrolls themselves: the
    // last sections are too short to ever reach the reading line.
    let chosen = null;
    let frame = 0;

    const update = () => {
      frame = 0;
      if (chosen) {
        setActive(chosen);
        return;
      }
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= READING_LINE) current = id;
      }
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActive(atEnd ? ids[ids.length - 1] : current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const adoptHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      chosen = ids.includes(id) ? id : null;
      schedule();
    };
    const release = () => {
      chosen = null;
    };
    // Covers clicking the link of the section already in the address bar, which
    // fires no hashchange.
    const onClick = (e) => {
      const id = e.target.closest?.('a[href^="#"]')?.getAttribute('href').slice(1);
      if (!ids.includes(id)) return;
      chosen = id;
      schedule();
    };

    adoptHash();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('hashchange', adoptHash);
    document.addEventListener('click', onClick);
    const releaseOn = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
    releaseOn.forEach((type) => window.addEventListener(type, release, { passive: true }));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('hashchange', adoptHash);
      document.removeEventListener('click', onClick);
      releaseOn.forEach((type) => window.removeEventListener(type, release));
    };
  }, [sections]);

  // Follow along when the list itself is taller than the sidebar. Scrolls only
  // the sidebar; scrollIntoView would also move the page.
  useEffect(() => {
    const link = navRef.current?.querySelector('[aria-current]');
    const box = navRef.current?.closest('[data-contents-scroll]');
    if (!link || !box) return;
    const a = link.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 16;
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 16;
  }, [active]);

  const link = ({ id, title }, isOpen = false) => (
    <a
      href={`#${id}`}
      aria-current={active === id ? 'location' : undefined}
      className={`row py-1 ${active === id ? 'row-active font-medium' : isOpen ? '!text-ink' : ''}`}
    >
      {title}
    </a>
  );

  return (
    <nav ref={navRef} aria-label="Contents">
      <ul className="space-y-0.5">
        {sections.map((section) => (
          <li key={section.id}>
            {link(section, section.children?.some((c) => c.id === active))}
            {section.children && (
              <ul className="my-0.5 ml-3 space-y-0.5 border-l border-line pl-2">
                {section.children.map((child) => <li key={child.id}>{link(child)}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
