// app/launches/page.tsx
import LaunchList from '@/components/sections/LaunchList';
import Particles from '@/components/Particles';
import AppHeader from '@/components/sections/AppHeader';

export const revalidate = 60;

interface Launch {
  id: string;
  slug: string;
  name: string;
  date: string;
  status: { name: string; abbrev: string; };
  image?: { image_url: string; thumbnail_url: string; };
  launch_service_provider?: { name: string; logo?: { image_url: string; }; };
  pad?: { name: string; location?: { name: string; }; };
  mission?: { name: string; description: string; };
}

async function getLaunches(): Promise<Launch[]> {
  try {
    const connectDB = (await import('../lib/db/mongodb')).default;
    const LaunchModel = (await import('../lib/db/models/Launch')).default;
    const { ensureFreshLaunches } = await import('../lib/services/launchService');

    await connectDB();
    const LOOKBACK_PERIOD = 30 * 24 * 60 * 60 * 1000; // 30 days
    const now = new Date();

    // Never waits on the upstream API when there's data: a stale manifest is
    // served as is and refreshed after the response.
    await ensureFreshLaunches();

    // Fetch both upcoming and recent past launches
    const lookbackThreshold = new Date(now.getTime() - LOOKBACK_PERIOD);

    const launches = await LaunchModel.find({
      date: { $gte: lookbackThreshold }
    })
      .sort({ date: 1 }) // Sort ascending - client will handle filtering
      .limit(100) // Increased limit to get more completed launches
      // Only what the cards read. Whole docs were ~0.7 MB of JSON (pad and
      // mission objects alone ~480 KB), all serialized into the page for the
      // client component — the page HTML was over 1 MB.
      .select(
        'id slug name date status.name status.abbrev image.image_url image.thumbnail_url launch_service_provider.name pad.name pad.location.name -_id'
      )
      .lean();

    return JSON.parse(JSON.stringify(launches)); // Ensure clean serialization
  } catch (error) {
    console.error('Error:', error);
    return [];
  }
}

export default async function LaunchesPage() {
  const launches = await getLaunches();

  return (
    <div className="relative min-h-screen bg-black overflow-hidden">

      <div className="fixed inset-0 z-0 pointer-events-none">
        <Particles
          particleColors={["#ffffff"]}
          particleCount={200}
          particleSpread={10}
          speed={0.1}
          particleBaseSize={100}
          moveParticlesOnHover
          alphaParticles={true}
          disableRotation={false}
          pixelRatio={1}
        />
      </div>

      <AppHeader />

      {/* FOREGROUND CONTENT: Relative position to sit above the background */}
      <div className="relative z-10">
        {/* Same side padding as the header, so the title lines up under "Back". */}
        <div className="mx-auto max-w-[1600px] px-4 pb-24 pt-20 md:px-8 md:pt-24">
          <LaunchList initialLaunches={launches} />
        </div>
      </div>

    </div>
  );
}