import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import clsx from 'clsx';
import { useLocation } from '@docusaurus/router';
import { useThemeConfig } from '@docusaurus/theme-common';
import { useScrollPosition } from '@docusaurus/theme-common/internal';
import NavbarItem, { type Props as NavbarItemConfig } from '@theme/NavbarItem';
import NavbarLogo from '@theme/Navbar/Logo';
import NavbarMobileSidebarToggle from '@theme/Navbar/MobileSidebar/Toggle';
import SearchBar from '@theme/SearchBar';
import styles from './styles.module.css';

/**
 * Logo, search, button. The theme only knows a left and a right group and puts
 * the search last; here it stands in the middle, in reading and tab order too.
 * On narrow windows it is a round button that opens the field across the bar.
 */
export default function NavbarContent(): ReactNode {
  const items = useThemeConfig().navbar.items as NavbarItemConfig[];
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useScrollPosition(({ scrollY }) => setScrolled(scrollY > 0));

  const openSearch = () => {
    // Focus within the tap itself, otherwise iOS keeps the keyboard closed.
    flushSync(() => setOpen(true));
    fieldRef.current?.querySelector('input')?.focus();
  };

  const closeSearch = () => {
    flushSync(() => setOpen(false));
    openerRef.current?.focus();
  };

  return (
    <div className={clsx('navbar__inner', styles.bar, scrolled && styles.scrolled)}>
      <div className={styles.left}>
        <NavbarMobileSidebarToggle />
        <NavbarLogo />
      </div>
      <div
        ref={fieldRef}
        className={clsx(styles.search, open && styles.open)}
        onKeyDown={(e) => {
          if (open && e.key === 'Escape') closeSearch();
        }}
      >
        <SearchBar />
        <button
          type="button"
          className={clsx(styles.round, styles.close)}
          onClick={closeSearch}
          aria-label="Suche schließen"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className={styles.right}>
        <button
          ref={openerRef}
          type="button"
          className={clsx(styles.round, styles.opener)}
          onClick={openSearch}
          aria-label="Suche öffnen"
          aria-expanded={open}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0M20.5 20.5 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </button>
        {items.map((item, i) => (
          <NavbarItem key={i} {...item} />
        ))}
      </div>
    </div>
  );
}
