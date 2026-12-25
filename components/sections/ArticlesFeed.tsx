'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { Newspaper, ArrowUpRight, Rocket, Star, Search, X } from 'lucide-react';

interface Article {
  id: number;
  title: string;
  url?: string;
  image_url?: string;
  news_site?: string;
  summary?: string;
  published_at: string | Date;
  updated_at?: string | Date;
  featured?: boolean;
  authors?: Array<{ name?: string }>;
  launches?: Array<{ launch_id?: string; provider?: string }>;
  /** Launches from `launches` that we have a page for (added server-side). */
  linkedLaunches?: Array<{ slug: string; name: string }>;
}

const PAGE_SIZE = 25;

/** News sites' own images (any host, so plain <img>): fade in once loaded instead of popping. */
function Thumb({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

function ArticleRow({ article }: { article: Article }) {
  const publishedDate = new Date(article.published_at);
  const hasLaunches = (article.launches?.length || 0) > 0;
  const authors = article.authors || [];
  const isFeatured = !!article.featured;

  const thumbnail = (
    <div className="relative w-28 sm:w-40 md:w-64 aspect-[4/3] sm:aspect-video shrink-0 overflow-hidden bg-zinc-950">
      {article.image_url ? (
        <Thumb src={article.image_url} alt="" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Newspaper className="w-8 h-8 text-zinc-800" strokeWidth={1} />
        </div>
      )}
    </div>
  );

  const content = (
    <div className="min-w-0 flex-1 flex flex-col justify-center gap-2">
      {/* Meta first: source in the accent colour, then date and byline. Wraps instead of truncating. */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
        {article.news_site && <span className="font-medium text-[#FF6B35]">{article.news_site}</span>}
        {article.news_site && <span className="text-zinc-700">/</span>}
        <span suppressHydrationWarning className="tabular-nums">
          {publishedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </span>
        {isFeatured && <Star aria-label="Featured" className="h-3 w-3 fill-[#FF6B35] text-[#FF6B35]" />}
        {hasLaunches && !(article.linkedLaunches?.length) && <Rocket aria-label="Covers a launch" className="h-3 w-3 text-zinc-400" />}
        <span className="hidden text-zinc-700 sm:inline">/</span>
        <span className="hidden normal-case tracking-normal sm:inline">
          {authors.length > 0 ? `By ${authors.map((a) => a.name).filter(Boolean).join(', ') || 'Staff'}` : 'Anonymous'}
        </span>
      </div>

      <h2 className="text-base font-semibold leading-snug tracking-[-0.015em] text-balance text-white transition-colors duration-300 group-hover:text-[#FF6B35] sm:text-lg md:text-xl">
        {article.title}
      </h2>

      {article.summary && (
        <p className="hidden max-w-[75ch] text-sm leading-relaxed text-zinc-400 sm:line-clamp-2">
          {article.summary}
        </p>
      )}
    </div>
  );

  const externalIcon = article.url && (
    <span className="hidden h-10 w-10 shrink-0 items-center justify-center self-center rounded-full border border-white/15 text-zinc-400 transition-colors duration-300 group-hover:border-[#FF6B35] group-hover:bg-[#FF6B35] group-hover:text-black md:flex">
      <ArrowUpRight className="h-4 w-4" />
    </span>
  );

  const rowClassName =
    'group flex items-start gap-4 sm:gap-5 md:gap-8 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6B35]';

  const row = article.url ? (
    <a href={article.url} target="_blank" rel="noopener noreferrer" className={rowClassName}>
      {thumbnail}
      {content}
      {externalIcon}
    </a>
  ) : (
    <div className={rowClassName}>
      {thumbnail}
      {content}
    </div>
  );

  // Launches this article covers that have a page here. Outside the row's
  // <a> (links can't nest), indented to line up with the text column.
  const linked = article.linkedLaunches ?? [];
  if (linked.length === 0) return row;

  return (
    <>
      {row}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-3 pl-32 font-mono text-[11px] uppercase tracking-[0.12em] sm:pl-45 md:pl-72">
        {linked.map((l) => (
          <Link
            key={l.slug}
            href={`/launches/${l.slug}`}
            className="inline-flex min-w-0 items-center gap-1.5 text-zinc-300 transition-colors hover:text-[#FF6B35] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B35]"
          >
            <Rocket className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{l.name}</span>
            <span aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
    </>
  );
}

export default function ArticlesFeed({ articles }: { articles: Article[] }) {
  const [query, setQuery] = useState('');
  const [loadedArticles, setLoadedArticles] = useState<Article[]>(articles);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(articles.length === PAGE_SIZE);
  const feedRef = useRef<HTMLDivElement>(null);
  // Tracks IDs of newly appended articles so we animate only them
  const newIdsRef = useRef<Set<number>>(new Set());

  // Initial scroll-triggered fade-in (runs once on mount)
  useEffect(() => {
    if (!feedRef.current) return;
    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const cards = gsap.utils.toArray<HTMLElement>('[data-article-card]');
      if (cards.length === 0) return;
      // Cards already on screen at hydration stay visible (hiding them now
      // would make them blink out and back); the rest fade in on scroll.
      const below = cards.filter((c) => c.getBoundingClientRect().top > window.innerHeight * 0.85);
      if (below.length > 0) gsap.set(below, { opacity: 0, y: 60 });

      ScrollTrigger.batch('[data-article-card]', {
        start: 'top 85%',
        onEnter: (elements) => {
          gsap.to(elements, {
            opacity: 1,
            y: 0,
            duration: 1,
            stagger: 0.08,
            ease: 'expo.out',
            overwrite: true,
          });
        },
      });
    }, feedRef);

    return () => ctx.revert();
  }, []);

  // Animate only newly-loaded cards after state update
  useEffect(() => {
    if (newIdsRef.current.size === 0) return;
    newIdsRef.current = new Set();

    // Wait one tick so the new DOM nodes are painted
    requestAnimationFrame(() => {
      const newCards = Array.from(
        feedRef.current?.querySelectorAll<HTMLElement>('[data-article-card][data-new]') ?? []
      );
      if (newCards.length === 0) return;
      gsap.fromTo(
        newCards,
        { opacity: 0, y: 50 },
        {
          opacity: 1,
          y: 0,
          duration: 1,
          stagger: 0.08,
          ease: 'expo.out',
          onComplete: () => newCards.forEach((c) => c.removeAttribute('data-new')),
        }
      );
    });
  }, [loadedArticles]);

  // Force-reveal all cards when searching (avoids stuck opacity-0)
  useEffect(() => {
    if (!query) return;
    const feed = feedRef.current;
    if (!feed) return;
    const cards = Array.from(feed.querySelectorAll<HTMLElement>('[data-article-card]'));
    if (cards.length === 0) return;
    gsap.to(cards, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', overwrite: true });
  }, [query]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await fetch(`/api/articles?limit=${PAGE_SIZE}&offset=${loadedArticles.length}`);
      if (!res.ok) throw new Error('fetch failed');
      const next: Article[] = await res.json();

      // Tag new IDs before state update so the animation effect sees them
      newIdsRef.current = new Set(next.map((a) => a.id));

      setLoadedArticles((prev) => [...prev, ...next]);
      setHasMore(next.length === PAGE_SIZE);
    } catch {
      // Silently fail — keep existing articles visible
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, loadedArticles.length]);

  const filtered = loadedArticles.filter((a) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      a.summary?.toLowerCase().includes(q) ||
      a.news_site?.toLowerCase().includes(q) ||
      a.authors?.some((au) => au.name?.toLowerCase().includes(q))
    );
  });

  return (
    <>
      {/* Header */}
      <div className="flex flex-col gap-8 pb-12 md:flex-row md:items-end md:justify-between md:pb-16">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
            Orbital news archive <span className="text-zinc-700">/</span> {filtered.length}{' '}
            {filtered.length === 1 ? 'dispatch' : 'dispatches'} <span className="text-zinc-700">/</span> sources open externally
          </p>
          <h1 className="mt-3 text-4xl font-semibold uppercase leading-[0.95] tracking-[-0.035em] text-white md:text-6xl">
            Latest Briefings<span className="text-[#FF6B35]">.</span>
          </h1>
        </div>

        <div className="relative w-full md:w-96">
          <Search
            aria-hidden
            className={`pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-300 ${query ? 'text-white' : 'text-zinc-500'}`}
          />
          <input
            type="search"
            aria-label="Search briefings"
            placeholder="Search titles, sources, authors"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-11 w-full rounded-full border border-white/15 bg-white/3 py-2.5 pl-11 pr-11 text-sm text-white transition-colors duration-300 placeholder:text-zinc-500 hover:border-white/25 focus:border-white/50 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Feed */}
      {filtered.length > 0 ? (
        <>
          <div ref={feedRef} className="border-b border-white/10">
            {filtered.map((article) => (
              <div
                key={article.id}
                className="border-t border-white/10 py-6 md:py-8"
                data-article-card
                {...(newIdsRef.current.has(article.id) ? { 'data-new': '' } : {})}
              >
                <ArticleRow article={article} />
              </div>
            ))}
          </div>

          {/* Load More — hidden while searching, hidden when nothing left */}
          {!query && hasMore && (
            <div className="mt-12 flex justify-center">
              <button
                id="articles-load-more"
                onClick={loadMore}
                disabled={isLoadingMore}
                className="rounded-full border border-white/20 px-6 py-3 text-sm font-medium text-white transition-colors duration-300 hover:bg-white hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isLoadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}

          {/* End of feed indicator — shows once fully exhausted */}
          {!query && !hasMore && loadedArticles.length > PAGE_SIZE && (
            <div className="mt-12 flex flex-col items-center gap-2">
              <div className="h-8 w-px bg-linear-to-b from-white/30 to-transparent" />
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600">
                End of Archive — {loadedArticles.length} Dispatches
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center border-t border-white/10 py-32 text-center">
          <Newspaper className="mb-6 h-10 w-10 text-zinc-700" strokeWidth={1.25} />
          {query ? (
            <>
              <p className="text-lg text-zinc-300">
                No briefings match <span className="text-white">&ldquo;{query}&rdquo;</span>
              </p>
              <p className="mt-1 text-sm text-zinc-500">Try a title, source or author.</p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-8 rounded-full border border-white/20 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-300 hover:bg-white hover:text-black"
              >
                Clear search
              </button>
            </>
          ) : (
            <p className="text-lg text-zinc-300">No articles yet. Check back shortly.</p>
          )}
        </div>
      )}
    </>
  );
}