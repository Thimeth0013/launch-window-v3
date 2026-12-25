"use client";

import { useState, useRef, useEffect, useDeferredValue } from 'react';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { Search, Rocket, X } from 'lucide-react';
import LaunchCard from '../ui/LaunchCard';

interface LaunchListProps {
  initialLaunches: any[];
}

export default function LaunchList({ initialLaunches }: LaunchListProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  // The switch moves at once; the card grid follows in a background render.
  const listCompleted = useDeferredValue(showCompleted);
  const gridRef = useRef<HTMLDivElement>(null);

  const now = new Date();

  const filteredLaunches = initialLaunches.filter((launch) => {
    const launchDate = new Date(launch.date);
    const isCompleted = launchDate < now;

    // Filter by completed/upcoming status
    if (listCompleted && !isCompleted) return false;
    if (!listCompleted && isCompleted) return false;

    // Filter by search query
    const searchStr = searchQuery.toLowerCase();
    return (
      launch.name.toLowerCase().includes(searchStr) ||
      launch.launch_service_provider?.name?.toLowerCase().includes(searchStr) ||
      launch.pad?.location?.name?.toLowerCase().includes(searchStr)
    );
  }).sort((a, b) => {
    // Sort completed launches in descending order (most recent first)
    // Sort upcoming launches in ascending order (soonest first)
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    return listCompleted ? dateB - dateA : dateA - dateB;
  });

  const upcomingCount = initialLaunches.filter(l => new Date(l.date) >= now).length;
  const completedCount = initialLaunches.filter(l => new Date(l.date) < now).length;

  // Card entrance. First load: cards already on screen stay put (hiding them
  // after hydration made them blink); the rest fade in as they scroll into
  // view. After Upcoming/Recent: the cards on screen do a quick staggered
  // fade — hiding every card and waiting on ScrollTrigger felt sluggish.
  const shownFor = useRef(listCompleted);
  useEffect(() => {
    if (!gridRef.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const toggled = shownFor.current !== listCompleted;
    shownFor.current = listCompleted;

    const ctx = gsap.context(() => {
      const cards = gsap.utils.toArray<HTMLElement>('[data-launch-card]');
      if (cards.length === 0) return;
      const fold = window.innerHeight * 0.88;
      const inView = cards.filter((c) => c.getBoundingClientRect().top <= fold);
      const below = cards.filter((c) => c.getBoundingClientRect().top > fold);

      if (toggled && inView.length) {
        gsap.fromTo(inView, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.03, ease: 'expo.out' });
      }
      if (below.length === 0) return;
      gsap.set(below, { opacity: 0, y: 40 });
      ScrollTrigger.batch(below, {
        start: 'top 88%',
        onEnter: (elements) => {
          gsap.to(elements, { opacity: 1, y: 0, duration: 1, stagger: 0.08, ease: 'expo.out', overwrite: true });
        },
      });
    }, gridRef);

    return () => ctx.revert();
  }, [listCompleted]);

  // Searching without scrolling would otherwise leave below-fold cards stuck
  // at the pre-scroll opacity 0 — their ScrollTrigger never fired. Force-reveal
  // every currently-rendered card on each query change. Skipped when the query
  // is empty so the initial scroll-in animation on mount isn't overwritten.
  useEffect(() => {
    if (!searchQuery) return;
    const grid = gridRef.current;
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll<HTMLElement>('[data-launch-card]'));
    if (cards.length === 0) return;
    gsap.to(cards, {
      opacity: 1,
      y: 0,
      duration: 0.3,
      ease: 'power2.out',
      overwrite: true,
    });
  }, [searchQuery]);

  return (
    <>
      {/* Header */}
      <div className="flex flex-col gap-8 pb-12 md:flex-row md:items-end md:justify-between md:pb-16">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
            Global orbital manifest <span className="text-zinc-700">/</span> {filteredLaunches.length}{' '}
            {showCompleted ? 'completed' : 'tracked'}
          </p>
          <h1 className="mt-3 text-4xl font-semibold uppercase leading-[0.95] tracking-[-0.035em] text-white md:text-6xl">
            {showCompleted ? 'Recent Launches' : 'Upcoming Launches'}
            <span className="text-[#FF6B35]">.</span>
          </h1>
        </div>

        {/* Controls */}
        <div className="flex w-full flex-col gap-3 sm:flex-row md:w-auto">
          {/* Upcoming / Recent */}
          <div role="group" aria-label="Show" className="flex shrink-0 rounded-full border border-white/15 p-1">
            {([false, true] as const).map((completed) => {
              const active = showCompleted === completed;
              return (
                <button
                  key={String(completed)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setShowCompleted(completed)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B35] sm:flex-none ${
                    active ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {completed ? 'Recent' : 'Upcoming'}
                  <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-black/50' : 'text-zinc-600'}`}>
                    {completed ? completedCount : upcomingCount}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative flex-1 md:w-96">
            <Search
              aria-hidden
              className={`pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300 ${searchQuery ? 'text-white' : 'text-zinc-500'}`}
            />
            <input
              type="search"
              aria-label="Search launches"
              placeholder="Search launches, providers, sites"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-full min-h-11 w-full rounded-full border border-white/15 bg-white/3 py-2.5 pl-11 pr-11 text-sm text-white transition-colors duration-300 placeholder:text-zinc-500 hover:border-white/25 focus:border-white/50 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grid Display */}
      {filteredLaunches.length > 0 ? (
        <div ref={gridRef} className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
          {filteredLaunches.map((launch) => (
            <div key={launch.slug} data-launch-card className="h-full">
              <LaunchCard launch={launch} />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center border-t border-white/10 py-32 text-center">
          <Rocket className="mb-6 h-10 w-10 text-zinc-700" strokeWidth={1.25} />
          {searchQuery ? (
            <>
              <p className="text-lg text-zinc-300">
                No launches match <span className="text-white">&ldquo;{searchQuery}&rdquo;</span>
              </p>
              <p className="mt-1 text-sm text-zinc-500">Try a rocket, provider or launch site.</p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-8 rounded-full border border-white/20 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-300 hover:bg-white hover:text-black"
              >
                Clear search
              </button>
            </>
          ) : (
            <p className="text-lg text-zinc-300">
              {showCompleted ? 'No launches in the last 30 days.' : 'Nothing on the manifest right now.'}
            </p>
          )}
        </div>
      )}
    </>
  );
}