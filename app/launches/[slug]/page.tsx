// app/launches/[slug]/page.tsx
import MissionClock from '@/components/ui/MissionClock';
import HeroImage from '@/components/ui/HeroImage';
import LaunchStory from '@/components/launch-story/LaunchStory';
import AppHeader from '@/components/sections/AppHeader';
import SlugScrollAnimator from '@/components/sections/SlugScrollAnimator';
import { ensureFreshLaunches, getOrFetchLaunchDetailedBySlug, getUpcomingLaunches } from '@/app/lib/services/launchService';
import { getArticlesForLaunch } from '@/app/lib/services/articleService';
import { isLaunchLive } from '@/app/lib/launch/trajectory';
import { getLaunchObjects } from '@/app/lib/services/launchObjectsService';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, cache } from 'react';
import type { Metadata } from 'next';

// 2. Set route revalidation (replaces the fetch revalidate option)
export const revalidate = 270;

interface LaunchDetailPageProps {
  // 3. Next.js 15 requires params to be a Promise
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  // Fetch the upcoming launches during build time
  const launches = await getUpcomingLaunches(50);
  
  // Tell Next.js to pre-build a static HTML page for every slug in the database
  return launches.map((launch) => ({
    slug: launch.slug,
  }));
}

// One lookup per request, shared by generateMetadata and the page.
const loadLaunch = cache(async (slug: string) => {
  await ensureFreshLaunches();
  const launch = await getOrFetchLaunchDetailedBySlug(slug);
  return launch ? JSON.parse(JSON.stringify(launch)) : null;
});

export async function generateMetadata({ params }: LaunchDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const launch = await loadLaunch(slug);
  // Unknown slugs render app/not-found.tsx; give the tab the matching title.
  return { title: launch ? `${launch.name} · Launch Window` : 'Page not found · Launch Window' };
}

async function getLaunch(slug: string) {
  const launch = await loadLaunch(slug);
  if (!launch) notFound();
  return launch;
}

export default async function LaunchDetailPage({ params }: LaunchDetailPageProps) {
  // 5. Await the params before extracting the slug
  const { slug } = await params;
  const launch = await getLaunch(slug);
  // Independent lookups, so in parallel. Related news is keyed by the Space
  // Devs launch id (not the slug); a failure only costs the "In the News"
  // chapter. Globe link: while live (modelled trajectory), or once CelesTrak
  // has catalogued what the launch put in orbit — a flown launch with nothing
  // catalogued gets no link, the tracker would only have a guess.
  const live = isLaunchLive(launch);
  const [articles, objects] = await Promise.all([
    getArticlesForLaunch(launch.id).catch(() => []),
    live ? Promise.resolve([]) : getLaunchObjects(launch).catch(() => []),
  ]);
  const news = JSON.parse(JSON.stringify(articles));
  const inOrbit = objects.length > 0;

  const launcher = launch.rocket?.launcher_stage?.[0] || null;
  const updates = launch.updates || [];

  // Telemetry Data for the Marquee
  const telemetry = [
    { label: 'Vehicle', value: launch.rocket?.configuration?.name },
    { label: 'Orbit', value: launch.mission?.orbit?.name },
    { label: 'Launch Site', value: launch.pad?.name },
    { label: 'Provider', value: launch.launch_service_provider?.name },
    { label: 'Booster', value: launcher?.launcher?.serial_number ? `#${launcher.launcher.serial_number}` : 'NEW' },
  ].filter(t => t.value);

  return (
    <div className="min-h-screen bg-black text-zinc-300 selection:bg-[#FF6B35] selection:text-black overflow-x-hidden pb-12 md:pb-24">
      {/* Hydration guard. AppHeader and SlugScrollAnimator are client
          components sitting directly in this div; if either one's JS chunk is
          still loading when React hydrates, React suspends *this div* and, on
          retry, tries to claim it again after its cursor has already moved on
          to <header> — "Hydration failed … + <div> / - <header>", roughly 1
          load in 7 in dev. With a boundary here the suspension is caught and
          retried at the boundary instead. Nothing below suspends on data, so
          the fallback never renders. */}
      <Suspense fallback={null}>

      <AppHeader />

      {/* 1. CINEMATIC HERO HEADER */}
      <div className="relative h-svh w-full overflow-hidden group/hero">

        {launch.image?.image_url && (
          <>
            <div data-hero-bg className="absolute inset-0 hero-in-zoom">
              <HeroImage
                src={launch.image.image_url}
                alt={launch.name}
                className="h-full w-full object-cover opacity-75 md:opacity-85"
              />
            </div>

            {/* Gradient Overlays */}
            {/* Lighter than before so the photo reads: dark only where the
                text sits (centre) and where the page continues (bottom). */}
            <div data-hero-overlay className="absolute inset-0 bg-linear-to-t from-black via-black/35 to-black/25" />
            <div data-hero-overlay className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.5)_0%,rgba(0,0,0,0.15)_55%,transparent_80%)]" />
          </>
        )}

        <div className="absolute inset-0 flex flex-col justify-center items-center text-center px-6">

          <h1 data-hero-title className="hero-in-title max-w-full md:max-w-5xl text-4xl md:text-6xl font-bold uppercase tracking-tight text-white mb-4 leading-tight md:leading-16 drop-shadow-lg">
            {launch.name}
          </h1>

          <div data-hero-bar className="hero-in-bar h-1.5 w-32 bg-[#FF6B35] shadow-[0_0_20px_rgba(255,107,53,0.8)] mb-8 md:mb-12" />

          <div data-hero-clock className="hero-in-clock w-full max-w-2xl mb-8 md:mb-16 mt-8 md:mt-12">
            <MissionClock
              launchDate={new Date(launch.date)}
              status={launch.status}
              updates={updates}
              netPrecision={launch.net_precision}
            />
            {(live || inOrbit) && (
              <Link
                href={`/tracker?launch=${launch.slug}`}
                className="mt-6 inline-flex items-center gap-2 border border-[#FF6B35] bg-[#FF6B35]/10 px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF6B35] backdrop-blur-sm transition-colors hover:bg-[#FF6B35] hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18BBF7]"
              >
                <span className="relative flex h-1.5 w-1.5">
                  {live && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75 motion-reduce:animate-none" />
                  )}
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
                </span>
                {live ? 'Follow the trajectory on the globe' : 'Track it in orbit'}
              </Link>
            )}
          </div>

          {/* TELEMETRY MARQUEE */}
          <div data-hero-marquee className="hero-in-marquee w-full max-w-5xl overflow-hidden py-6">
            <div className="relative flex">
              <div className="flex animate-marquee whitespace-nowrap">
                {[...telemetry, ...telemetry].map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col px-8 md:px-12 border-r border-white/10 min-w-50 md:min-w-70"
                  >
                    <span className="text-[9px] md:text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">
                      {item.label}
                    </span>
                    <span className="text-xs md:text-base font-mono text-white leading-relaxed uppercase">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* THE STORY — mission → rocket → booster → crew → pad → window → flight plan → destination → recovery → history → watch → log */}
      {/* Same side padding as the header and the other pages. */}
      <div className="mx-auto max-w-[1600px] px-4 py-16 md:px-8 md:py-24">
        <LaunchStory launch={launch} news={news} />

        <a
          href="#chapter-watch"
          className="fixed bottom-[calc(2rem_+_env(safe-area-inset-bottom,0px))] right-[calc(1.5rem_+_env(safe-area-inset-right,0px))] z-50 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/50 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-md transition-colors duration-300 hover:border-[#FF6B35] hover:bg-[#FF6B35] hover:text-black active:bg-[#FF6B35]"
          title="Go to broadcasts"
        >
          ↓ Live broadcasts
        </a>

      </div>

      <SlugScrollAnimator />
      </Suspense>
    </div>
  );
}
