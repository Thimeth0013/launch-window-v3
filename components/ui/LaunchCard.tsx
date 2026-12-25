// components/LaunchCard.tsx
'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Video, Rocket } from 'lucide-react';

interface LaunchCardProps {
  launch: {
    id: string;
    slug: string;
    name: string;
    date: string;
    status: {
      name: string;
      abbrev: string;
    };
    image?: {
      image_url: string;
      thumbnail_url: string;
    };
    launch_service_provider?: {
      name: string;
      logo?: {
        image_url: string;
      };
    };
    pad?: {
      name: string;
      location?: {
        name: string;
      };
    };
    mission?: {
      name: string;
      description: string;
    };
  };
  streamCount?: number;
}

/** Status dot colour. Semantic colours stay (go / pending / failed), as small dots, not boxes. */
function statusTone(name: string, abbrev: string): string {
  if (/Success|Go|Deployed|In Flight/.test(name)) return 'bg-emerald-400';
  if (/Failure|Partial/.test(name)) return 'bg-red-400';
  if (/Hold/.test(name)) return 'bg-[#FF6B35]';
  if (name.includes('TBC') || abbrev === 'TBC') return 'bg-amber-400';
  return 'bg-zinc-500';
}

// Space Devs names are "Rocket | Mission", so the rocket becomes a small
// label and the mission the title; both wrap instead of being cut off.
const LaunchCard = ({ launch, streamCount = 0 }: LaunchCardProps) => {
  const [imageFailed, setImageFailed] = useState(false);
  // Images arrive after the card has animated in; fade them in when they've
  // loaded instead of letting them pop.
  const [imageLoaded, setImageLoaded] = useState(false);
  const launchDate = new Date(launch.date);

  const [rocket, mission] = launch.name.includes(' | ')
    ? [launch.name.slice(0, launch.name.indexOf(' | ')), launch.name.slice(launch.name.indexOf(' | ') + 3)]
    : [null, launch.name];
  const where = [launch.launch_service_provider?.name, launch.pad?.location?.name || launch.pad?.name].filter(Boolean).join(' · ');
  const status = launch.status.abbrev || launch.status.name;

  return (
    <Link
      href={`/launches/${launch.slug}`}
      // Text sits on the image. The aspect ratio is a minimum: an unusually
      // long name grows the card instead of being cut off.
      className="group relative isolate flex h-full aspect-[4/3] flex-col justify-end overflow-hidden bg-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6B35] sm:aspect-[16/11]"
    >
      {launch.image?.image_url ? (
        <Image
          src={imageFailed ? launch.image.thumbnail_url || launch.image.image_url : launch.image.image_url}
          alt=""
          fill
          className={`-z-10 object-cover brightness-90 transition-[opacity,filter] duration-700 ease-out group-hover:brightness-100 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          // Optimised: Space Devs originals run up to 6000 px / 5 MB; Next
          // serves a card-sized WebP (~4–12 KB) instead. If the optimiser
          // can't fetch the original in time (its 7 s limit — huge files on
          // a slow link), fall back to Space Devs' own 256 px thumbnail.
          unoptimized={imageFailed}
          onLoad={() => setImageLoaded(true)}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="absolute inset-0 -z-10 flex items-center justify-center">
          <Rocket className="h-10 w-10 text-zinc-800" strokeWidth={1} />
        </div>
      )}

      {/* Legibility: dark at the bottom where the text is, clear at the top. */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(0,0,0,0.95)_0%,rgba(0,0,0,0.7)_35%,rgba(0,0,0,0.1)_70%,rgba(0,0,0,0)_100%)]" />

      {/* Status */}
      <span className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-black/60 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-white backdrop-blur-md">
        <span className={`h-1.5 w-1.5 rounded-full ${statusTone(launch.status.name, launch.status.abbrev)}`} />
        {status}
      </span>

      {streamCount > 0 && (
        <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#FF0000] px-2.5 py-1 font-mono text-[10px] font-medium text-white">
          <Video className="h-3 w-3" />
          {streamCount}
        </span>
      )}

      <div className="px-4 pb-4 pt-16 md:px-5 md:pb-5">
        {rocket && <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-400">{rocket}</p>}
        <h3 className="mt-1 text-lg font-semibold uppercase leading-[1.15] tracking-[-0.02em] text-balance text-white transition-colors duration-300 group-hover:text-[#FF6B35] md:text-xl">
          {mission}
        </h3>
        {where && <p className="mt-1.5 text-[13px] leading-snug text-zinc-300/80">{where}</p>}

        {/* Local time — differs between server and browser, hence suppressHydrationWarning. */}
        <div className="mt-3 flex items-center gap-3 border-t border-white/15 pt-3 font-mono text-[11px] uppercase tracking-[0.12em] tabular-nums">
          <span suppressHydrationWarning className="text-zinc-200">
            {launchDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          <span className="h-3 w-px bg-white/20" />
          <span suppressHydrationWarning className="text-zinc-400">
            {launchDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
          </span>
        </div>
      </div>
    </Link>
  );
};

export default LaunchCard;
