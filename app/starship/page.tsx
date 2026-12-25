import AppHeader from '@/components/sections/AppHeader';
import Particles from '@/components/Particles';
import { getStarshipDashboard } from '@/app/lib/services/starshipService';
import StarshipClientView from './StarshipClientView';

export const revalidate = 600;

export default async function StarshipPage() {
  const data = await getStarshipDashboard();

  return (
    <div className="relative min-h-screen bg-black text-white selection:bg-[#FF6B35] selection:text-black pb-24 overflow-clip">
      <div className="fixed inset-0 z-0 pointer-events-none">
        <Particles
          particleColors={['#ffffff']}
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

      {/* Same container as /launches and /articles: header-aligned edges, same top spacing. */}
      <div className="relative z-10 mx-auto max-w-[1600px] px-4 pt-20 md:px-8 md:pt-24">
        {!data ? (
          <div className="flex items-center justify-center border-t border-white/10 py-32 text-center">
            <p className="text-lg text-zinc-400">Starship data is unavailable right now. Try again shortly.</p>
          </div>
        ) : (
          <StarshipClientView data={data} />
        )}
      </div>
    </div>
  );
}
