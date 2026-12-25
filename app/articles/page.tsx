import AppHeader from '@/components/sections/AppHeader';
import ArticlesFeed from '@/components/sections/ArticlesFeed';
import Particles from '@/components/Particles';
import { attachLinkedLaunches, ensureFreshArticles, getLatestArticles } from '@/app/lib/services/articleService';

// force-dynamic so this reflects whatever ensureFreshArticles() currently has
// in Mongo on every request — that function already gates real SNAPI re-fetches
// to once per hour, so an additional ISR cache here just adds a second, looser
// staleness window that let visitors see up to a 10-minute-old article list.
export const dynamic = 'force-dynamic';

async function getArticles() {
  try {
    await ensureFreshArticles();
    // linkedLaunches: launches we have a page for, so rows can link to them.
    return await attachLinkedLaunches(await getLatestArticles(25));
  } catch (error) {
    console.error('Failed to fetch articles:', error);
    return [];
  }
}

export default async function ArticlesPage() {
  const articles = (await getArticles()) as any;

  return (
    <div className="relative min-h-screen bg-black text-white selection:bg-[#FF6B35] selection:text-black pb-24 overflow-hidden">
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
      {/* Same container as /launches: header-aligned edges, same top spacing. */}
      <div className="relative z-10 mx-auto max-w-[1600px] px-4 pb-12 pt-20 md:px-8 md:pt-24">
        <ArticlesFeed articles={articles} />
      </div>
    </div>
  );
}
