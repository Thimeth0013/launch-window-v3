'use client';

import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ChevronLeft, ChevronRight, Play, Info } from 'lucide-react';
import OptimizedImage from '@/components/ui/OptimizedImage';
import { useTapReveal } from '@/app/lib/hooks/useTapReveal';

gsap.registerPlugin(ScrollTrigger, useGSAP);

interface StarshipTimelineProps {
  items: any[];
  /** False while the tab is hidden (the page keeps it mounted): the scroll pin is switched off. */
  active?: boolean;
}

interface TimelineEntry {
  item: any;
  year: string;
  isNewYear: boolean;
}

// Two layouts for the same entries, switched purely in CSS at `md` so there's
// no hydration flash:
// - md+: the pinned horizontal rail (vertical scroll drives the track sideways).
// - phones: a vertical timeline with a sticky year bar. A sideways rail of
//   tall image cards with hover-revealed text doesn't work on a small screen.
function StarshipTimeline({ items, active = true }: StarshipTimelineProps) {
  const { entries, years } = useMemo(() => {
    // Newest/upcoming first, then back through history.
    const sorted = [...items].sort((a, b) => {
      const ta = a.date ? new Date(a.date).getTime() : -Infinity;
      const tb = b.date ? new Date(b.date).getTime() : -Infinity;
      return tb - ta;
    });
    const withYear = sorted.map((item) => {
      const dt = item.date ? new Date(item.date) : null;
      const year = dt && !isNaN(dt.getTime()) ? dt.getFullYear().toString() : 'Unknown';
      return { item, year };
    });
    const entries: TimelineEntry[] = withYear.map((entry, i) => ({
      ...entry,
      isNewYear: i === 0 || entry.year !== withYear[i - 1].year,
    }));
    return { entries, years: entries.filter((e) => e.isNewYear).map((e) => e.year) };
  }, [items]);

  return (
    <>
      <DesktopTimeline entries={entries} years={years} items={items} active={active} />
      <MobileTimeline entries={entries} years={years} />
    </>
  );
}

// Memoised so a parent re-render (a tab click on the Starship page) doesn't
// re-render the timeline unless its items or visibility changed.
export default memo(StarshipTimeline);

/* ------------------------------------------------------------------ */
/* Desktop — pinned horizontal rail                                    */
/* ------------------------------------------------------------------ */

// Vertical page-scroll drives horizontal movement of the track (à la
// vanmorrison.com/music): the section pins while the track slides left by
// exactly the amount it overflows the viewport, so 1 scroll-px == 1 track-px.
// With reduced motion we skip the pin and the arrows scroll the row instead.
function DesktopTimeline({ entries, years, items, active }: { entries: TimelineEntry[]; years: string[]; items: any[]; active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const yearRefs = useRef<Record<string, HTMLElement | null>>({});
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const scrollTriggerRef = useRef<ScrollTrigger | null>(null);
  const [activeYear, setActiveYear] = useState(() => years[0] ?? '');

  useGSAP(
    () => {
      const track = trackRef.current;
      const container = containerRef.current;
      if (!track || !container) return;

      const mm = gsap.matchMedia();

      mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
        // Layout is measured only when ScrollTrigger refreshes (load, resize,
        // tab shown) — never per scroll frame: reading scrollWidth/offsetLeft
        // on every update forced a layout each frame.
        let amount = 0;
        let markers: Array<[string, number]> = [];
        const measure = () => {
          amount = Math.max(0, track.scrollWidth - container.offsetWidth);
          markers = years.map((y) => [y, yearRefs.current[y]?.offsetLeft ?? Infinity]);
          return amount;
        };
        measure();

        const tween = gsap.to(track, {
          x: () => -measure(),
          ease: 'none',
          scrollTrigger: {
            trigger: container,
            // Pin when the section is centred in the viewport rather than
            // making the section a full screen tall (that left a big empty
            // gap above it); it still sits centred while it pins.
            start: 'center center',
            end: () => `+=${measure()}`,
            scrub: 1,
            pin: true,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              const scrolled = self.progress * amount;
              let current = years[0];
              for (const [y, left] of markers) if (left <= scrolled + 60) current = y;
              setActiveYear(current);
            },
          },
        });

        scrollTriggerRef.current = tween.scrollTrigger ?? null;

        return () => {
          tween.scrollTrigger?.kill();
          tween.kill();
          scrollTriggerRef.current = null;
        };
      });

      return () => mm.revert();
    },
    { scope: containerRef, dependencies: [items] }
  );

  // Hidden tab: switch the pin off (it would otherwise keep its scroll
  // runway and fire against an invisible element); shown again: back on and
  // re-measure.
  // Tracks our own on/off state, so it also covers the timeline finishing
  // hydration while another tab is already showing.
  const pinOff = useRef(false);
  useEffect(() => {
    const st = scrollTriggerRef.current;
    if (!st) return;
    if (!active && !pinOff.current) {
      st.disable();
      pinOff.current = true;
    } else if (active && pinOff.current) {
      st.enable();
      pinOff.current = false;
      ScrollTrigger.refresh();
    }
  }, [active]);

  const jumpToYear = useCallback((year: string) => {
    const marker = yearRefs.current[year];
    if (!marker) return;

    const st = scrollTriggerRef.current;
    if (st) {
      window.scrollTo({ top: st.start + marker.offsetLeft, behavior: 'smooth' });
    } else {
      marker.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
    }
  }, []);

  // Snap to the next/previous card's left edge — one card per click, never
  // overshooting past it — instead of a fixed pixel step.
  const nudge = useCallback((direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;

    const cards = cardRefs.current.filter((c): c is HTMLElement => c !== null);
    if (!cards.length) return;

    const st = scrollTriggerRef.current;
    if (st) {
      const scrolled = window.scrollY - st.start;
      const targetLeft = direction > 0
        ? cards.find((c) => c.offsetLeft > scrolled + 4)?.offsetLeft ?? cards[cards.length - 1].offsetLeft
        : [...cards].reverse().find((c) => c.offsetLeft < scrolled - 4)?.offsetLeft ?? 0;
      const target = Math.min(st.end, Math.max(st.start, st.start + targetLeft));
      window.scrollTo({ top: target, behavior: 'smooth' });
      return;
    }

    // Unpinned (reduced motion): the track's parent is what scrolls sideways.
    const scroller = track.parentElement;
    if (!scroller) return;
    const base = scroller.getBoundingClientRect().left - scroller.scrollLeft;
    const lefts = cards.map((c) => c.getBoundingClientRect().left - base);
    const current = scroller.scrollLeft;
    const targetLeft = direction > 0
      ? lefts.find((l) => l > current + 4) ?? lefts[lefts.length - 1]
      : [...lefts].reverse().find((l) => l < current - 4) ?? 0;
    scroller.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, []);

  return (
    <section
      ref={containerRef}
      className="relative hidden md:flex flex-col"
    >
      {/* Current year — its own row, always fully in view, updates live as you scroll */}
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-2xl font-semibold text-white tracking-tighter leading-none tabular-nums">
            {activeYear}
          </span>
          <span className="font-mono text-md font-semibold text-white tracking-tighter leading-none tabular-nums uppercase">
            / Starbase Timeline
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label="Scroll timeline left"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-zinc-400 transition-colors duration-300 hover:border-white/40 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label="Scroll timeline right"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-zinc-400 transition-colors duration-300 hover:border-white/40 hover:text-white"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden">
        <div ref={trackRef} className="flex items-stretch gap-7 pr-16 w-max">
          <DesktopCards entries={entries} cardRefs={cardRefs} yearRefs={yearRefs} />
        </div>
      </div>

      {/* Jump To — horizontal, sits below the track and stays in view for the whole pin */}
      <nav className="mt-8 flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] text-zinc-600 uppercase tracking-widest mr-2 shrink-0">
          Jump To
        </span>
        {years.map((year) => {
          const isActive = activeYear === year;
          return (
            <button
              key={year}
              type="button"
              onClick={() => jumpToYear(year)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 font-mono text-xs tabular-nums transition-colors duration-300 ${
                isActive
                  ? 'border-white bg-white text-black'
                  : 'border-white/10 text-zinc-500 hover:text-white hover:border-white/30'
              }`}
            >
              {year}
            </button>
          );
        })}
      </nav>
    </section>
  );
}

/** The 150-odd cards. Memoised: the year label changing while you scroll must not re-render every card. */
const DesktopCards = memo(function DesktopCards({
  entries,
  cardRefs,
  yearRefs,
}: {
  entries: TimelineEntry[];
  cardRefs: MutableRefObject<(HTMLElement | null)[]>;
  yearRefs: MutableRefObject<Record<string, HTMLElement | null>>;
}) {
  return (
    <>
      {entries.map(({ item, year, isNewYear }, i) => (
        <TimelineEventCard
          key={`${item._bucket}-${item._type}-${item.id ?? i}`}
          item={item}
          ref={(el: HTMLElement | null) => {
            cardRefs.current[i] = el;
            if (isNewYear) yearRefs.current[year] = el;
          }}
        />
      ))}
    </>
  );
});

const TimelineEventCard = forwardRef<HTMLElement, { item: any }>(function TimelineEventCard({ item }, ref) {
  const reveal = useTapReveal();
  const dt = parseDate(item.date);
  const { typeName, typeColorClass } = getTypeMeta(item);
  const imageUrl = getImageUrl(item);
  const description = getDescription(item);
  const { videoUrl, infoUrl } = getLinks(item);

  return (
    <article ref={ref} {...reveal} className="group relative shrink-0 w-220 aspect-video overflow-hidden bg-black">
      {imageUrl ? (
        <OptimizedImage
          src={imageUrl}
          alt={item.name}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700"
        />
      ) : (
        <div className="absolute inset-0 bg-white/3" />
      )}

      {/* Base gradient — keeps meta/title legible over the image at rest */}
      <div className="absolute inset-0 bg-linear-to-t from-black via-black/50 to-black/10" />

      {/* Hover — fully darken so the description reads clearly */}
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/60 group-data-[open=true]:bg-black/60 transition-colors duration-500" />

      <div className="absolute inset-x-0 bottom-0 p-8">
        {/* Description + links — collapsed to zero height until hover */}
        <div className="grid grid-rows-[0fr] group-hover:grid-rows-[1fr] group-data-[open=true]:grid-rows-[1fr] transition-[grid-template-rows] duration-500 ease-out">
          <div className="overflow-hidden pb-4">
            <p className="text-zinc-300 text-sm leading-relaxed line-clamp-16 opacity-0 group-hover:opacity-100 group-data-[open=true]:opacity-100 transition-opacity duration-300 delay-150">
              {description}
            </p>

            {(videoUrl || infoUrl) && (
              <div className="flex flex-wrap items-center gap-3 mt-4 opacity-0 group-hover:opacity-100 group-data-[open=true]:opacity-100 transition-opacity duration-300 delay-150">
                {videoUrl && (
                  <a
                    href={videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 bg-white text-black px-3 py-1.5 font-mono text-[9px] uppercase tracking-widest font-semibold hover:bg-[#FF6B35] hover:text-white transition-colors"
                  >
                    <Play className="w-3 h-3" />
                    Watch Replay
                  </a>
                )}

                {infoUrl && (
                  <a
                    href={infoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 border border-white/20 text-white px-3 py-1.5 font-mono text-[9px] uppercase tracking-widest hover:border-white/50 transition-colors"
                  >
                    <Info className="w-3 h-3" />
                    More Info
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Meta row — always visible */}
        <div className="flex flex-wrap items-center gap-2 mb-3 font-mono text-[10px] uppercase tracking-widest">
          <span className={`${item._bucket === 'upcoming' ? 'text-[#FF6B35]' : 'text-zinc-500'} font-semibold`}>
            {item._bucket === 'upcoming' ? 'Upcoming' : 'Past'}
          </span>
          <span className="text-zinc-700">/</span>
          <span className={`px-2 py-0.5 border ${typeColorClass} font-semibold`}>
            {typeName}
          </span>
          {dt && (
            <>
              <span className="text-zinc-700">/</span>
              <span className="text-zinc-400">{formatDate(dt)}</span>
            </>
          )}
        </div>

        {/* Title — always visible */}
        <h3 className="text-3xl font-semibold uppercase tracking-tight leading-[1.1] line-clamp-2">
          {item.name}
        </h3>
      </div>
    </article>
  );
});

/* ------------------------------------------------------------------ */
/* Mobile — vertical timeline                                          */
/* ------------------------------------------------------------------ */

// Height of the fixed AppHeader on phones (py-3 + 40px row). Used to offset
// year jumps so the target lands below the header and the sticky year bar.
const MOBILE_HEADER_PX = 64;

function MobileTimeline({ entries, years }: { entries: TimelineEntry[]; years: string[] }) {
  const barRef = useRef<HTMLDivElement>(null);
  const chipRailRef = useRef<HTMLDivElement>(null);
  const yearRefs = useRef<Record<string, HTMLElement | null>>({});
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [activeYear, setActiveYear] = useState(() => years[0] ?? '');

  // The active year is the last year header that has scrolled up under the
  // sticky bar. rAF-throttled; the section is display:none on md+, where every
  // rect is zero and we bail out early.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = barRef.current;
      if (!bar || bar.offsetParent === null) return;
      const line = bar.getBoundingClientRect().bottom + 24;
      let current = years[0];
      for (const y of years) {
        const marker = yearRefs.current[y];
        if (marker && marker.getBoundingClientRect().top <= line) current = y;
      }
      setActiveYear(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [years]);

  // Keep the active chip in view inside its own rail (horizontal only, so the
  // page doesn't jump the way scrollIntoView would).
  useEffect(() => {
    const rail = chipRailRef.current;
    const chip = chipRefs.current[activeYear];
    if (!rail || !chip) return;
    rail.scrollTo({
      left: chip.offsetLeft - rail.clientWidth / 2 + chip.offsetWidth / 2,
      behavior: 'smooth',
    });
  }, [activeYear]);

  const jumpToYear = useCallback((year: string) => {
    const marker = yearRefs.current[year];
    const bar = barRef.current;
    if (!marker || !bar) return;
    const markerY = marker.getBoundingClientRect().top + window.scrollY;
    // The header hides while scrolling down and returns while scrolling up,
    // so only leave room for it when the jump goes up the page.
    const headerRoom = markerY - bar.offsetHeight < window.scrollY ? MOBILE_HEADER_PX : 0;
    window.scrollTo({ top: markerY - bar.offsetHeight - headerRoom, behavior: 'smooth' });
  }, []);

  return (
    <section className="md:hidden" aria-label="Starbase timeline">
      {/* Sticky year bar — sits under the header, slides up when it hides */}
      <div
        ref={barRef}
        className="sticky z-30 -mx-4 px-4 pt-3 pb-3 bg-black/85 backdrop-blur-md border-b border-white/10 top-[calc(4rem+env(safe-area-inset-top,0px))] header-hidden:top-[env(safe-area-inset-top,0px)] transition-[top] duration-300"
      >
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xl font-semibold text-white tracking-tighter leading-none tabular-nums">
            {activeYear}
          </span>
          <span className="font-mono text-xs font-semibold text-white tracking-tighter leading-none uppercase">
            / Starbase Timeline
          </span>
          <span className="ml-auto font-mono text-[10px] text-zinc-500 uppercase tracking-widest tabular-nums">
            {entries.length} entries
          </span>
        </div>

        <div ref={chipRailRef} className="no-scrollbar relative -mx-4 px-4 mt-3 flex gap-2 overflow-x-auto overscroll-x-contain">
          {years.map((year) => {
            const isActive = activeYear === year;
            return (
              <button
                key={year}
                ref={(el) => { chipRefs.current[year] = el; }}
                type="button"
                onClick={() => jumpToYear(year)}
                aria-current={isActive ? 'true' : undefined}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 font-mono text-xs tabular-nums transition-colors duration-300 ${
                  isActive
                    ? 'border-white bg-white text-black'
                    : 'border-white/10 text-zinc-500 active:text-white active:border-white/30'
                }`}
              >
                {year}
              </button>
            );
          })}
        </div>
      </div>

      <ol className="relative mt-2">
        {/* Spine */}
        <span aria-hidden className="absolute left-[5px] top-0 bottom-0 w-px bg-white/10" />

        <MobileRows entries={entries} yearRefs={yearRefs} />
      </ol>
    </section>
  );
}

/** Memoised for the same reason as DesktopCards. */
const MobileRows = memo(function MobileRows({
  entries,
  yearRefs,
}: {
  entries: TimelineEntry[];
  yearRefs: MutableRefObject<Record<string, HTMLElement | null>>;
}) {
  return (
    <>
      {entries.map(({ item, year, isNewYear }, i) => (
        <MobileTimelineRow
          key={`${item._bucket}-${item._type}-${item.id ?? i}`}
          item={item}
          year={isNewYear ? year : null}
          yearRef={(el) => { if (isNewYear) yearRefs.current[year] = el; }}
        />
      ))}
    </>
  );
});

function MobileTimelineRow({
  item,
  year,
  yearRef,
}: {
  item: any;
  year: string | null;
  yearRef: (el: HTMLElement | null) => void;
}) {
  const dt = parseDate(item.date);
  const isUpcoming = item._bucket === 'upcoming';
  const { typeName, typeColorClass } = getTypeMeta(item);
  const imageUrl = getImageUrl(item);
  const description = getDescription(item);
  const { videoUrl, infoUrl } = getLinks(item);

  return (
    <>
      {year && (
        <li ref={yearRef} className="relative pl-7 pt-6 pb-4">
          <span className="font-mono text-3xl font-semibold tracking-tighter tabular-nums text-white">
            {year}
          </span>
        </li>
      )}

      <li className="relative pl-7 pb-10">
        <span
          aria-hidden
          className={`absolute left-[2px] top-[7px] w-[7px] h-[7px] ${
            isUpcoming ? 'bg-[#FF6B35]' : 'bg-zinc-600'
          }`}
        />

        <article>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-mono text-[10px] uppercase tracking-widest">
            {dt && <span className="text-zinc-300 tabular-nums">{formatDate(dt)}</span>}
            <span className={`px-2 py-0.5 border ${typeColorClass} font-semibold`}>{typeName}</span>
            {isUpcoming && <span className="text-[#FF6B35] font-semibold">Upcoming</span>}
          </div>

          <h3 className="mt-2 text-xl font-semibold uppercase tracking-tight leading-[1.1]">
            {item.name}
          </h3>

          {imageUrl && (
            <div className="relative mt-3 aspect-video overflow-hidden border border-white/5 bg-white/3">
              <OptimizedImage src={imageUrl} alt={item.name} />
            </div>
          )}

          <ExpandableText text={description} />

          {(videoUrl || infoUrl) && (
            <div className="flex flex-wrap items-center gap-2 mt-4">
              {videoUrl && (
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-white text-black px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-widest font-semibold active:bg-[#FF6B35] active:text-white transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  Watch Replay
                </a>
              )}
              {infoUrl && (
                <a
                  href={infoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 border border-white/20 text-white px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-widest active:border-white/50 transition-colors"
                >
                  <Info className="w-3.5 h-3.5" />
                  More Info
                </a>
              )}
            </div>
          )}
        </article>
      </li>
    </>
  );
}

// Clamped to four lines; offers "Read more" only when the text actually
// overflows the clamp.
function ExpandableText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (!expanded) setOverflows(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <div className="mt-3">
      <p
        ref={ref}
        className={`text-sm text-zinc-400 leading-relaxed ${expanded ? '' : 'line-clamp-4'}`}
      >
        {text}
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#FF6B35]"
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function parseDate(value?: string) {
  if (!value) return null;
  const dt = new Date(value);
  return isNaN(dt.getTime()) ? null : dt;
}

// One formatter for every card — building one per call (toLocaleDateString)
// was a visible share of rendering the timeline.
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
function formatDate(dt: Date) {
  return DATE_FORMAT.format(dt);
}

function getTypeMeta(item: any) {
  const isLaunch = item._type === 'launch';
  const typeName: string = isLaunch ? 'Test Flight' : (item.type?.name || 'Event');
  const lower = typeName.toLowerCase();

  let typeColorClass = 'text-zinc-400 border-zinc-500/30 bg-zinc-500/5';
  if (isLaunch || lower.includes('flight') || lower.includes('launch')) {
    typeColorClass = 'text-[#FF6B35] border-[#FF6B35]/30 bg-[#FF6B35]/5';
  } else if (lower.includes('fire') || lower.includes('test')) {
    // One accent colour: flights take orange, tests a neutral white.
    typeColorClass = 'text-zinc-100 border-white/25 bg-white/5';
  }
  return { typeName, typeColorClass };
}

function getImageUrl(item: any): string | undefined {
  return item.image?.image_url || item.image?.thumbnail_url || item.feature_image;
}

function getDescription(item: any): string {
  return item.mission?.description || item.description || 'No additional details available.';
}

function getLinks(item: any): { videoUrl?: string; infoUrl?: string } {
  return {
    videoUrl: item.vid_urls?.[0]?.url || item.vid_url || undefined,
    infoUrl: item.info_urls?.[0]?.url || item.info_url || undefined,
  };
}
