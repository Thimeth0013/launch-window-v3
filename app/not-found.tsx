import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import AppHeader from '@/components/sections/AppHeader';

// Rendered for any unknown URL, and for launch slugs that don't exist
// (`notFound()` in app/launches/[slug]/page.tsx). Static on purpose: no
// database call — a missing page should be the fastest page. The entrance
// reuses the launch hero's CSS (`hero-in-*` in globals.css).

export const metadata: Metadata = {
  title: 'Page not found · Launch Window',
};

export default function NotFound() {
  return (
    <div className="relative min-h-svh bg-black text-white selection:bg-[#FF6B35] selection:text-black">
      <AppHeader />

      <main className="mx-auto flex min-h-svh max-w-6xl flex-col justify-center px-6 py-32 md:px-12">
        <h1 className="hero-in-title font-display text-[clamp(4rem,17vw,11rem)] font-bold leading-[0.85] tracking-tighter">
          404<span className="text-[#FF6B35]">.</span>
        </h1>

        <div className="hero-in-clock mt-10">
          <p className="text-lg text-zinc-300 md:text-xl">This page isn&apos;t on any trajectory we&apos;re tracking.</p>

          <nav aria-label="Where to go next" className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/launches"
              className="inline-flex items-center gap-2 border border-[#FF6B35] bg-[#FF6B35]/10 px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF6B35] transition-colors hover:bg-[#FF6B35] hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18BBF7]"
            >
              All launches
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center border border-white/15 px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300 transition-colors hover:border-white/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18BBF7]"
            >
              Home
            </Link>
          </nav>
        </div>
      </main>
    </div>
  );
}
