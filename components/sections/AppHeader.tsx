'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Menu, X } from 'lucide-react';

const SCROLL_DELTA_THRESHOLD = 8;
const ALWAYS_SHOW_BELOW = 60;

// Resolve where "back" should go based on the current URL
function resolveBackHref(pathname: string | null): string {
  if (!pathname || pathname === '/') return '/';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length <= 1) return '/';
  return '/' + segments.slice(0, -1).join('/');
}

export default function AppHeader() {
  const pathname = usePathname();
  const isHome = pathname === '/';
  const backHref = resolveBackHref(pathname);

  const [today, setToday] = useState('');
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    setToday(
      new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    );
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileOpen]);

  // Close mobile menu on route change
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  // Scroll hiding logic
  useEffect(() => {
    const handle = () => {
      if (isMobileOpen) return; // Don't hide header if menu is active
      const y = window.scrollY;
      setScrolled(y > 4);
      if (y < ALWAYS_SHOW_BELOW) {
        setHidden(false);
        lastScrollY.current = y;
        return;
      }
      const diff = y - lastScrollY.current;
      if (Math.abs(diff) > SCROLL_DELTA_THRESHOLD) {
        setHidden(diff > 0);
        lastScrollY.current = y;
      }
    };
    window.addEventListener('scroll', handle, { passive: true });
    return () => window.removeEventListener('scroll', handle);
  }, [isMobileOpen]);

  const isLaunches = pathname?.startsWith('/launches');
  const isArticles = pathname?.startsWith('/articles');
  const isStarship = pathname?.startsWith('/starship');
  const isTracker = pathname?.startsWith('/tracker');

  const visualBg = scrolled
    ? 'bg-black/50 backdrop-blur-md border-b border-white/10'
    : 'bg-transparent border-b border-transparent';

  const positionClasses = 'fixed top-0 left-0 right-0';

  return (
    <>
      <header
        data-app-header
        data-hidden={hidden && !isMobileOpen ? 'true' : 'false'}
        className={`${positionClasses} z-40 shrink-0 px-4 md:px-8 py-3 md:py-4 pt-[calc(0.75rem_+_env(safe-area-inset-top,0px))] md:pt-[calc(1rem_+_env(safe-area-inset-top,0px))] flex items-center justify-between gap-4 transition-all duration-300 ${hidden && !isMobileOpen ? '-translate-y-full' : 'translate-y-0'} ${visualBg}`}
      >
        <div className="flex items-center gap-3 md:gap-4">
          {!isHome && (
            <Link
              href={backHref}
              aria-label="Go back"
              className="group inline-flex items-center gap-1.5 text-white/40 border border-white/20 hover:border-white/50 hover:bg-white hover:text-black px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span className="hidden sm:inline">Back</span>
            </Link>
          )}

          {isHome && (
            <>
              <span className="relative flex w-2 h-2 shrink-0">
                <span className="absolute inline-flex w-full h-full bg-[#FF6B35] opacity-75 animate-ping" />
                <span className="relative inline-flex w-2 h-2 bg-[#FF6B35]" />
              </span>

              <Link
                href="/"
                className="font-mono text-[10px] md:text-xs text-white hover:text-[#18BBF7] uppercase tracking-[0.4em] font-black transition-colors"
              >
                Launch Window
              </Link>

              <span className="hidden md:inline font-mono text-[10px] text-zinc-500 uppercase tracking-widest tabular-nums">
                //{today && ` ${today} `}
              </span>
            </>
          )}
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-6 font-mono text-[10px] uppercase tracking-widest">
          <Link href="/launches" className={`transition-colors ${isLaunches ? 'text-[#18BBF7]' : 'text-zinc-300 hover:text-[#18BBF7]'}`}>
            Launches
          </Link>
          <Link href="/articles" className={`transition-colors ${isArticles ? 'text-[#18BBF7]' : 'text-zinc-300 hover:text-[#18BBF7]'}`}>
            News
          </Link>
          <Link href="/tracker" className={`flex items-center gap-1.5 transition-colors ${isTracker ? 'text-[#18BBF7]' : 'text-zinc-300 hover:text-[#18BBF7]'}`}>
            Tracker
          </Link>
          <Link href="/starship" className={`transition-colors ${isStarship ? 'text-[#FF6B35]' : 'text-zinc-300 hover:text-[#FF6B35]'}`}>
            Starship
          </Link>
        </nav>

        {/* Mobile Menu Trigger */}
        <button
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white transition-colors hover:border-white/40 md:hidden"
          onClick={() => setIsMobileOpen(true)}
          aria-label="Open menu"
          aria-expanded={isMobileOpen}
        >
          <Menu className="h-4 w-4" />
        </button>
      </header>

      {/* Mobile Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-500 md:hidden ${isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsMobileOpen(false)}
      />

      {/* Mobile menu — minimal: a label, the close button, five links. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`fixed inset-y-0 right-0 z-50 flex w-[78vw] max-w-[320px] flex-col border-l border-white/10 bg-[#0a0a0a]/95 pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-2xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:hidden ${isMobileOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex shrink-0 items-center justify-between px-6 py-4">
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">Menu</span>
          <button
            onClick={() => setIsMobileOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-zinc-300 transition-colors hover:border-white/40 hover:text-white"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex grow flex-col gap-1 overflow-y-auto overscroll-contain px-6 py-6">
          <MobileNavLink href="/" label="Home" isActive={isHome} index={0} isMobileOpen={isMobileOpen} />
          <MobileNavLink href="/launches" label="Launches" isActive={isLaunches} index={1} isMobileOpen={isMobileOpen} />
          <MobileNavLink href="/articles" label="News" isActive={isArticles} index={2} isMobileOpen={isMobileOpen} />
          <MobileNavLink href="/starship" label="Starship" isActive={isStarship} index={3} isMobileOpen={isMobileOpen} />
          <MobileNavLink href="/tracker" label="Tracker" isActive={isTracker} index={4} isMobileOpen={isMobileOpen} />
        </nav>
      </div>
    </>
  );
}

// Helpers for the mobile sidebar
function MobileNavLink({ href, label, isActive, index, isMobileOpen }: { href: string; label: string; isActive?: boolean; index: number; isMobileOpen: boolean }) {
  return (
    <Link
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={`flex items-center justify-between py-2.5 text-[22px] font-medium tracking-[-0.02em] transition-[color,transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${isActive ? 'text-white' : 'text-zinc-500 hover:text-white'} ${isMobileOpen ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'}`}
      style={{ transitionDelay: isMobileOpen ? `${80 + index * 40}ms` : '0ms' }}
    >
      {label}
      {isActive && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#FF6B35]" />}
    </Link>
  );
}
