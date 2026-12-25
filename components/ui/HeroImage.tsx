'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * The launch page's full-bleed hero image, resized and re-encoded by Next
 * (originals run up to ~5 MB) and fetched at high priority — it's the page's
 * largest paint.
 *
 * The optimiser gives up after ~7 s, and the image host is slow enough that a
 * multi-megabyte original can miss that on a cold cache. If it does, fall back
 * to the original unresized so the hero never renders broken.
 *
 * width/height only seed the aspect ratio until the real image loads; the
 * classes decide the rendered size.
 */
export default function HeroImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      src={src}
      alt={alt}
      width={1920}
      height={1080}
      sizes="100vw"
      preload
      loading="eager"
      fetchPriority="high"
      unoptimized={failed}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
