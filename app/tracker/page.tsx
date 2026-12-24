import type { Metadata } from 'next';
import AppHeader from '../../components/sections/AppHeader';
import SatelliteScene from '../../components/sections/SatelliteScene';
import { ensureFreshTles, getTrackedSatellites } from '../lib/services/n2yoService';
import type { TrackedSatellite } from '../lib/satellites/catalog';
import { getOrFetchLaunchDetailedBySlug } from '../lib/services/launchService';
import { buildTrajectory, type Trajectory } from '../lib/launch/trajectory';
import { getLaunchObjects } from '../lib/services/launchObjectsService';

export const metadata: Metadata = {
  title: 'Launch Window',
  description: 'Live satellite tracker — orbits, ground tracks and when satellites pass over you, from N2YO.com orbital data.',
};

export const dynamic = 'force-dynamic';

export default async function TrackerPage({ searchParams }: { searchParams: Promise<{ launch?: string }> }) {
  // `?launch=<slug>` overlays that launch's modelled trajectory on the globe
  // (linked from the launch page while a launch is live, or after it reached
  // orbit). Slug in the URL; the service resolves it to the Space Devs id as
  // usual. Once CelesTrak has catalogued what the launch put up, those real
  // objects replace the modelled orbit; ascent and boosters stay modelled.
  const { launch: launchSlug } = await searchParams;
  let trajectory: Trajectory | null = null;
  let launchObjects: TrackedSatellite[] = [];
  if (launchSlug) {
    try {
      const doc = await getOrFetchLaunchDetailedBySlug(launchSlug);
      const launch = doc ? JSON.parse(JSON.stringify(doc)) : null;
      if (launch) {
        try {
          launchObjects = await getLaunchObjects(launch);
        } catch (error) {
          console.warn(`⚠️ [TRACKER_PAGE] objects for "${launchSlug}" failed: ${error instanceof Error ? error.message : 'unknown'}`);
        }
        trajectory = buildTrajectory(launch, { tracked: launchObjects.length > 0 });
      }
    } catch (error) {
      console.warn(`⚠️ [TRACKER_PAGE] trajectory for "${launchSlug}" failed: ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  // TLEs refresh every ~6 h; positions are computed in the browser from them.
  let satellites: TrackedSatellite[] = [];
  try {
    await ensureFreshTles();
  } catch (error) {
    console.warn(`⚠️ [TRACKER_PAGE] ensureFreshTles failed: ${error instanceof Error ? error.message : 'unknown'}`);
  }
  try {
    satellites = await getTrackedSatellites();
  } catch (error) {
    console.warn(`⚠️ [TRACKER_PAGE] getTrackedSatellites failed: ${error instanceof Error ? error.message : 'unknown'}`);
  }

  return (
    // A fixed full-screen layer: the globe is the whole page, so nothing
    // (like the site footer below it) should make the page scroll.
    <div className="fixed inset-0 z-30 bg-[#020810] overflow-hidden">
      {/* Site-wide header — fixed, sits on top of the canvas */}
      <AppHeader />

      {/* Three.js scene fills the full viewport; the header floats above it */}
      <SatelliteScene satellites={[...launchObjects, ...satellites]} trajectory={trajectory} />
    </div>
  );
}
