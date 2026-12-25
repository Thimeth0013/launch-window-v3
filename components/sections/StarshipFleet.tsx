'use client';

import { useMemo, useState, useSyncExternalStore, type ElementType } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { Dialog } from '@base-ui/react/dialog';
import { ChevronRight, X } from 'lucide-react';
import type { StarshipVehicle, StarshipOrbiter } from '@/app/lib/services/starshipService';
import OptimizedImage from '@/components/ui/OptimizedImage';

type FleetKind = 'ship' | 'booster';
type Tone = 'active' | 'lost' | 'neutral';

const PAGE_SIZE = 12;

const ACCENT: Record<FleetKind, string> = {
  booster: 'text-[#FF6B35]',
  ship: 'text-[#FF6B35]',
};

const TONE_PILL: Record<Tone, string> = {
  active: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
  lost: 'bg-red-500/20 text-red-300 border border-red-500/40',
  neutral: 'bg-black/60 text-zinc-300 border border-white/10',
};

const TONE_TEXT: Record<Tone, string> = {
  active: 'text-emerald-300',
  lost: 'text-red-300',
  neutral: 'text-zinc-400',
};

/** Everything the mobile row and the detail sheet need, flattened from either payload shape. */
interface FleetDetail {
  key: string;
  kind: FleetKind;
  name: string;
  config: string;
  status?: string;
  tone: Tone;
  inSpace: boolean;
  imageUrl?: string;
  thumbUrl?: string;
  description?: string;
  summary: string;
  stats: { label: string; value: string | number }[];
}

/**
 * Ships or boosters for the Starship page.
 * - Phones: a compact list (thumbnail, serial, status, key numbers). Tapping a
 *   row opens a bottom sheet with the full description and every stat, so
 *   nothing has to be squeezed into a fixed-ratio card.
 * - md+: the image cards with hover-revealed stats; clicking one opens the
 *   same sheet, since the card can only fit a few lines of the description.
 */
export default function StarshipFleet({
  kind,
  items,
  emptyText,
}: {
  kind: FleetKind;
  items: any[];
  emptyText: string;
}) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [open, setOpen] = useState(false);
  // Kept separately from `open` so the sheet keeps its content while it
  // animates out; cleared once the close transition finishes.
  const [selected, setSelected] = useState<FleetDetail | null>(null);

  const details = useMemo(
    () => items.map((raw) => (kind === 'ship' ? toShipDetail(raw) : toBoosterDetail(raw))),
    [items, kind]
  );

  if (items.length === 0) {
    return (
      <div className="py-20 text-center font-mono text-sm text-zinc-600 uppercase tracking-widest border border-dashed border-zinc-800">
        {emptyText}
      </div>
    );
  }

  const openDetail = (detail: FleetDetail) => {
    setSelected(detail);
    setOpen(true);
  };

  return (
    <div>
      {/* Phones — list rows */}
      <ul className="md:hidden divide-y divide-white/10 border-y border-white/10">
        {details.slice(0, visible).map((d) => (
          <li key={d.key}>
            <FleetRow detail={d} onOpen={() => openDetail(d)} />
          </li>
        ))}
      </ul>

      {/* md+ — cards */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-3 gap-6">
        {items.slice(0, visible).map((raw, i) =>
          kind === 'ship' ? (
            <OrbiterCard key={details[i].key} orbiter={raw} onOpen={() => openDetail(details[i])} />
          ) : (
            <VehicleCard key={details[i].key} vehicle={raw} onOpen={() => openDetail(details[i])} />
          )
        )}
      </div>

      {visible < items.length && (
        <div className="flex justify-center mt-8">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE_SIZE)}
            className="w-full rounded-full border border-white/20 px-6 py-3 text-sm font-medium text-white transition-colors duration-300 hover:bg-white hover:text-black md:w-auto"
          >
            Load more
            <span className="ml-2 text-zinc-500 tabular-nums">
              {Math.min(visible, items.length)}/{items.length}
            </span>
          </button>
        </div>
      )}

      <FleetDetailSheet
        detail={selected}
        open={open}
        onOpenChange={setOpen}
        onClosed={() => setSelected(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile row                                                          */
/* ------------------------------------------------------------------ */

function FleetRow({ detail, onOpen }: { detail: FleetDetail; onOpen: () => void }) {
  const thumb = detail.thumbUrl || detail.imageUrl;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-4 py-3 text-left active:bg-white/4 transition-colors"
    >
      <span className="relative h-16 w-16 shrink-0 overflow-hidden border border-white/5 bg-white/3">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-mono text-[8px] uppercase tracking-widest text-zinc-600">
            No img
          </span>
        )}
        {detail.inSpace && (
          <span className="absolute top-1 left-1 flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-[#FF6B35] opacity-75 animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#FF6B35]" />
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[9px] uppercase tracking-[0.2em]">
          <span className={`${ACCENT[detail.kind]} font-semibold`}>{detail.inSpace ? 'In Space' : detail.config}</span>
          {detail.status && (
            <>
              <span className="text-zinc-700"> / </span>
              <span className={TONE_TEXT[detail.tone]}>{detail.status}</span>
            </>
          )}
        </span>
        <span className="mt-0.5 block truncate text-lg font-semibold uppercase tracking-tight leading-tight">
          {detail.name}
        </span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-widest text-zinc-500">
          {detail.summary}
        </span>
      </span>

      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Detail sheet                                                        */
/* ------------------------------------------------------------------ */

type SheetProps = {
  detail: FleetDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed: () => void;
};

const DESKTOP_QUERY = '(min-width: 768px)';
const subscribeDesktop = (cb: () => void) => {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** Phones: a swipeable bottom sheet. md+: a centred dialog. Same content in both. */
function FleetDetailSheet(props: SheetProps) {
  const desktop = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false
  );
  return desktop ? <FleetDetailDialog {...props} /> : <FleetDetailDrawer {...props} />;
}

function FleetDetailDrawer({ detail, open, onOpenChange, onClosed }: SheetProps) {
  return (
    <Drawer.Root
      open={open && detail !== null}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => { if (!isOpen) onClosed(); }}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-300 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[swiping]:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup className="relative flex w-full max-h-[92dvh] flex-col bg-[#0a0a0a] text-white border-t border-white/10 shadow-[0_-20px_60px_rgba(0,0,0,0.6)] outline-none [transform:translateY(var(--drawer-swipe-movement-y,0px))] transition-transform duration-[450ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-[swiping]:transition-none data-[starting-style]:[transform:translateY(100%)] data-[ending-style]:[transform:translateY(100%)] data-[ending-style]:duration-300">
            {detail && (
              <>
                {/* Grab handle — the whole sheet is swipeable, this just says so */}
                <div className="flex shrink-0 justify-center pt-3 pb-3" aria-hidden>
                  <span className="h-1 w-10 rounded-full bg-white/25" />
                </div>
                <Drawer.Close aria-label="Close" className={CLOSE_BUTTON}>
                  <X className="h-4 w-4" />
                </Drawer.Close>
                <Drawer.Content className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
                  {detail.imageUrl ? (
                    <div className="relative mx-4 aspect-video overflow-hidden border border-white/5 bg-white/3">
                      <DetailImage detail={detail} />
                    </div>
                  ) : (
                    <div className="mx-5 flex flex-wrap items-center justify-between gap-2 pr-12">
                      <SheetConfigBadge detail={detail} />
                      <SheetStatusBadge detail={detail} />
                    </div>
                  )}
                  <div className="px-5 pt-5">
                    <DetailText detail={detail} Title={Drawer.Title} Description={Drawer.Description} />
                  </div>
                </Drawer.Content>
              </>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function FleetDetailDialog({ detail, open, onOpenChange, onClosed }: SheetProps) {
  return (
    <Dialog.Root
      open={open && detail !== null}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => { if (!isOpen) onClosed(); }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm transition-opacity duration-300 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
        <Dialog.Popup
          className={`fixed left-1/2 top-1/2 z-50 grid max-h-[min(44rem,88dvh)] w-[min(64rem,calc(100vw-4rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden border border-white/10 bg-[#0a0a0a] text-white shadow-[0_40px_120px_rgba(0,0,0,0.7)] outline-none transition-[opacity,scale] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 ${
            detail?.imageUrl ? 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : 'max-w-2xl grid-cols-1'
          }`}
        >
          {detail && (
            <>
              {detail.imageUrl && (
                <div className="relative min-h-[24rem] bg-white/3">
                  <DetailImage detail={detail} />
                </div>
              )}
              <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain p-8">
                {!detail.imageUrl && (
                  <div className="mb-5 flex flex-wrap items-center gap-2 pr-12">
                    <SheetConfigBadge detail={detail} />
                    <SheetStatusBadge detail={detail} />
                  </div>
                )}
                <DetailText detail={detail} Title={Dialog.Title} Description={Dialog.Description} />
              </div>
              <Dialog.Close aria-label="Close" className={CLOSE_BUTTON}>
                <X className="h-4 w-4" />
              </Dialog.Close>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const CLOSE_BUTTON =
  'absolute top-3 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-zinc-300 backdrop-blur transition-colors hover:border-white/40 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B35]';

function DetailImage({ detail }: { detail: FleetDetail }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={detail.imageUrl} alt={detail.name} className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-linear-to-t from-black/80 via-transparent to-transparent" />
      {/* Version + status on the bottom corners (top-right belongs to the close button) */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
        <SheetConfigBadge detail={detail} />
        <SheetStatusBadge detail={detail} />
      </div>
    </>
  );
}

/** Title, description and stats; Title/Description are the drawer's or the dialog's parts (for labelling). */
function DetailText({ detail, Title, Description }: { detail: FleetDetail; Title: ElementType; Description: ElementType }) {
  return (
    <>
      <Title className="pr-12 text-3xl font-semibold uppercase leading-none tracking-[-0.03em] md:text-4xl">{detail.name}</Title>
      <Description className="mt-4 whitespace-pre-line text-sm leading-relaxed text-zinc-300">
        {detail.description || 'No additional details on file.'}
      </Description>
      <dl className="mt-6 grid grid-cols-2 border-t border-l border-white/10 sm:grid-cols-3">
        {detail.stats.filter((s) => s.value !== '—').map((s) => (
          <div key={s.label} className="border-r border-b border-white/10 p-3">
            <dd className="font-mono text-base font-semibold tabular-nums text-white wrap-break-word">{s.value}</dd>
            <dt className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">{s.label}</dt>
          </div>
        ))}
      </dl>
    </>
  );
}

function SheetConfigBadge({ detail }: { detail: FleetDetail }) {
  if (detail.inSpace) {
    return (
      <span className="flex items-center gap-1.5 bg-[#FF6B35] px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-black">
        <span className="h-1.5 w-1.5 rounded-full bg-black animate-ping" />
        In Space · {detail.config}
      </span>
    );
  }
  return (
    <span className={`bg-black/60 backdrop-blur px-2 py-1 border border-white/10 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] ${ACCENT[detail.kind]}`}>
      {detail.config}
    </span>
  );
}

function SheetStatusBadge({ detail }: { detail: FleetDetail }) {
  if (!detail.status) return null;
  return (
    <span className={`backdrop-blur px-2 py-1 font-mono text-[9px] uppercase tracking-widest ${TONE_PILL[detail.tone]}`}>
      {detail.status}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* md+ cards                                                           */
/* ------------------------------------------------------------------ */

// A full-cover button sits on top of each card ("stretched link") so the card
// opens the sheet without nesting block content inside a <button>.
function CardOpenButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`View ${label} details`}
      className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6B35]"
    />
  );
}

function VehicleCard({ vehicle, onOpen }: { vehicle: StarshipVehicle; onOpen: () => void }) {
  const tone = boosterTone(vehicle.status?.name);
  const imageUrl = vehicle.image?.image_url;

  return (
    <article className="group relative aspect-video overflow-hidden border border-white/5 bg-black">
      {imageUrl ? (
        <OptimizedImage
          src={imageUrl}
          alt={vehicle.serial_number || 'Booster'}
          className="absolute inset-0 w-full h-full object-cover brightness-90"
        />
      ) : (
        <div className="absolute inset-0 bg-white/3" />
      )}

      <div className="absolute inset-0 bg-linear-to-t from-black via-black/60 to-black/10" />

      {/* Top badges — pinned to the top, independent of everything below */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
        <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-[#FF6B35] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
          {vehicle.launcher_config?.name || 'Super Heavy'}
        </span>
        {vehicle.status?.name && (
          <span className={`font-mono text-[9px] uppercase tracking-widest px-2 py-1 backdrop-blur ${TONE_PILL[tone]}`}>
            {vehicle.status.name}
          </span>
        )}
      </div>

      {/* Title + summary — pinned to the bottom, fades out on hover. The
          summary is clamped short enough to never run up under the badges;
          the full text lives in the sheet. */}
      <div className="absolute inset-x-0 bottom-0 p-4 transition-opacity duration-300 group-hover:opacity-0">
        <h3 className="text-xl font-semibold uppercase tracking-tight mb-1">
          {vehicle.serial_number || 'Unknown Booster'}
        </h3>
        {vehicle.details && (
          <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-3 xl:line-clamp-4">{vehicle.details}</p>
        )}
      </div>

      {/* Stat table — pinned to the same bottom edge, fades in on hover */}
      <div className="absolute inset-x-0 bottom-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300 delay-100">
        <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 font-mono">
          <Stat label="Flights" value={vehicle.flights ?? 0} />
          <Stat
            label="Landings"
            value={`${vehicle.successful_landings ?? 0}/${vehicle.attempted_landings ?? 0}`}
          />
          <Stat label="Proven" value={vehicle.flight_proven ? 'Yes' : 'No'} />
          {vehicle.last_launch_date && <Stat label="Last Flight" value={new Date(vehicle.last_launch_date).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: '2-digit' })} />}
          {vehicle.fastest_turnaround && <Stat label="Fast Turn" value={formatDuration(vehicle.fastest_turnaround)} />}
        </div>
        <DetailsHint />
      </div>

      <CardOpenButton label={vehicle.serial_number || 'booster'} onOpen={onOpen} />
    </article>
  );
}

function OrbiterCard({ orbiter, onOpen }: { orbiter: StarshipOrbiter; onOpen: () => void }) {
  const tone = shipTone(orbiter.status?.name);
  const imageUrl = orbiter.image?.image_url;

  return (
    <article className="group relative aspect-video overflow-hidden border border-white/5 bg-black">
      {imageUrl ? (
        <OptimizedImage
          src={imageUrl}
          alt={orbiter.name || 'Ship'}
          className="absolute inset-0 w-full h-full object-cover brightness-90"
        />
      ) : (
        <div className="absolute inset-0 bg-white/3" />
      )}

      <div className="absolute inset-0 bg-linear-to-t from-black via-black/60 to-black/10" />

      {/* Top badges — pinned to the top, independent of everything below */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
        {orbiter.in_space ? (
          <span className="flex items-center gap-1.5 bg-[#FF6B35] px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-black">
            <span className="w-1.5 h-1.5 bg-black rounded-full animate-ping" />
            In Space
          </span>
        ) : (
          <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-[#FF6B35] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
            {orbiter.spacecraft_config?.name || 'Starship'}
          </span>
        )}
        {orbiter.status?.name && (
          <span className={`font-mono text-[9px] uppercase tracking-widest px-2 py-1 backdrop-blur ${TONE_PILL[tone]}`}>
            {orbiter.status.name}
          </span>
        )}
      </div>

      {/* Title + summary — pinned to the bottom, fades out on hover */}
      <div className="absolute inset-x-0 bottom-0 p-4 transition-opacity duration-300 group-hover:opacity-0">
        <h3 className="text-xl font-semibold uppercase tracking-tight mb-1">
          {orbiter.name || orbiter.serial_number || 'Unknown Ship'}
        </h3>
        {orbiter.description && (
          <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-3 xl:line-clamp-4">{orbiter.description}</p>
        )}
      </div>

      {/* Stat table — pinned to the same bottom edge, fades in on hover */}
      <div className="absolute inset-x-0 bottom-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300 delay-100">
        <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 font-mono">
          <Stat label="Flights" value={orbiter.flights_count ?? 0} />
          <Stat label="In Space" value={formatDuration(orbiter.time_in_space)} />
          <Stat label="Docked" value={formatDuration(orbiter.time_docked)} />
          {(orbiter.spacecraft_config as any)?.type?.name && <Stat label="Type" value={(orbiter.spacecraft_config as any).type.name} className="col-span-2" />}
          {orbiter.mission_ends_count !== undefined && <Stat label="Mission Ends" value={orbiter.mission_ends_count} />}
        </div>
        <DetailsHint />
      </div>

      <CardOpenButton label={orbiter.name || orbiter.serial_number || 'ship'} onOpen={onOpen} />
    </article>
  );
}

function DetailsHint() {
  return (
    <div className="mt-3 flex items-center gap-1 font-mono text-[9px] uppercase tracking-widest text-zinc-500">
      Full details <ChevronRight className="h-3 w-3" aria-hidden />
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: any; className?: string }) {
  return (
    <div className={className}>
      <div className="text-sm font-semibold text-white tabular-nums truncate">
        {value ?? '—'}
      </div>
      <div className="text-[8px] text-zinc-500 uppercase tracking-widest">{label}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Payload → detail                                                    */
/* ------------------------------------------------------------------ */

function boosterTone(statusName?: string): Tone {
  const s = (statusName || '').toLowerCase();
  if (s.includes('active') || s.includes('proven')) return 'active';
  if (s.includes('lost') || s.includes('destroyed') || s.includes('scrapped')) return 'lost';
  return 'neutral';
}

function shipTone(statusName?: string): Tone {
  const s = (statusName || '').toLowerCase();
  if (s.includes('active')) return 'active';
  if (s.includes('lost') || s.includes('destroyed') || s.includes('retired')) return 'lost';
  return 'neutral';
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function toBoosterDetail(v: StarshipVehicle): FleetDetail {
  const flights = v.flights ?? 0;
  const landed = v.successful_landings ?? 0;
  const attempted = v.attempted_landings ?? 0;

  const stats: FleetDetail['stats'] = [
    { label: 'Flights', value: flights },
    { label: 'Landings', value: `${landed}/${attempted}` },
    { label: 'Flight Proven', value: v.flight_proven ? 'Yes' : 'No' },
  ];
  if (v.first_launch_date) stats.push({ label: 'First Flight', value: formatDay(v.first_launch_date) });
  if (v.last_launch_date) stats.push({ label: 'Last Flight', value: formatDay(v.last_launch_date) });
  if (v.fastest_turnaround) stats.push({ label: 'Fastest Turnaround', value: formatDurationLong(v.fastest_turnaround) });

  return {
    key: `booster-${v.id}`,
    kind: 'booster',
    name: v.serial_number || 'Unknown Booster',
    config: v.launcher_config?.name || 'Super Heavy',
    status: v.status?.name,
    tone: boosterTone(v.status?.name),
    inSpace: false,
    imageUrl: v.image?.image_url,
    thumbUrl: v.image?.thumbnail_url,
    description: v.details,
    summary: attempted > 0
      ? `${plural(flights, 'flight')} · ${landed}/${attempted} landed`
      : plural(flights, 'flight'),
    stats,
  };
}

// Ships arrive either as real orbiter records or as early prototypes (SN-, Mk,
// Starhopper) re-shelved from the vehicle list, so read both field sets.
function toShipDetail(o: StarshipOrbiter & Record<string, any>): FleetDetail {
  const flights: number = o.flights_count ?? o.flights ?? 0;
  const typeName: string | undefined = (o.spacecraft_config as { type?: { name?: string } } | undefined)?.type?.name;

  const stats: FleetDetail['stats'] = [{ label: 'Flights', value: flights }];
  if (o.time_in_space) stats.push({ label: 'Time in Space', value: formatDurationLong(o.time_in_space) });
  if (o.time_docked) stats.push({ label: 'Time Docked', value: formatDurationLong(o.time_docked) });
  if (o.mission_ends_count !== undefined) stats.push({ label: 'Mission Ends', value: o.mission_ends_count });
  if (typeName) stats.push({ label: 'Type', value: typeName });
  if (o.attempted_landings) stats.push({ label: 'Landings', value: `${o.successful_landings ?? 0}/${o.attempted_landings}` });
  if (o.first_launch_date) stats.push({ label: 'First Flight', value: formatDay(o.first_launch_date) });
  if (o.last_launch_date) stats.push({ label: 'Last Flight', value: formatDay(o.last_launch_date) });
  if (o.fastest_turnaround) stats.push({ label: 'Fastest Turnaround', value: formatDurationLong(o.fastest_turnaround) });

  const inSpaceFor = o.time_in_space ? formatDuration(o.time_in_space) : null;

  return {
    key: `ship-${o.id}`,
    kind: 'ship',
    name: o.name || o.serial_number || 'Unknown Ship',
    config: o.spacecraft_config?.name || 'Starship',
    status: o.status?.name,
    tone: shipTone(o.status?.name),
    inSpace: Boolean(o.in_space),
    imageUrl: o.image?.image_url,
    thumbUrl: o.image?.thumbnail_url,
    description: o.description,
    summary: inSpaceFor && inSpaceFor !== '—'
      ? `${plural(flights, 'flight')} · ${inSpaceFor} in space`
      : plural(flights, 'flight'),
    stats,
  };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const DURATION_RE = /P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/;

// ISO 8601 duration ("P30DT5H30M") → largest unit only ("30d").
function formatDuration(iso?: string): string {
  if (!iso) return '—';
  const match = iso.match(DURATION_RE);
  if (!match) return iso;
  const [, y, mo, d, h, mi] = match;
  if (y) return `${y}y`;
  if (mo) return `${mo}mo`;
  if (d) return `${d}d`;
  if (h) return `${h}h`;
  if (mi) return `${mi}m`;
  return '—';
}

// Same, but the two largest non-zero units ("30d 5h") — the sheet has room.
function formatDurationLong(iso?: string): string {
  if (!iso) return '—';
  const match = iso.match(DURATION_RE);
  if (!match) return iso;
  const units = ['y', 'mo', 'd', 'h', 'm', 's'];
  const parts = match
    .slice(1)
    .map((n, i) => (n && Number(n) > 0 ? `${Number(n)}${units[i]}` : null))
    .filter(Boolean)
    .slice(0, 2);
  return parts.length ? parts.join(' ') : '—';
}

function formatDay(value: string): string {
  const dt = new Date(value);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
