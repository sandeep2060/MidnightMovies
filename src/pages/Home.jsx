import { useEffect, useMemo, useState } from 'react'
import { Play, Plus, Check, Info, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import MovieRow from '../components/MovieRow'
import { apiRequest } from '../lib/api'
import { readCache, writeCache } from '../lib/cache'
import { useAuth } from '../context/AuthContext'

const choices = [
  ['today_trending', 'Trending today'], ['weekly_trending', 'Trending this week'],
  ['rising_fast', 'Rising fast'], ['most_watched', 'Most watched'],
  ['most_clicked', 'Most opened'], ['most_searched', 'Most searched'],
  ['local_favorites', 'Popular near you'], ['longest_watch_time', 'Longest watch time'],
  ['most_saved', 'Most saved'], ['for_your_genre', 'Picked for your taste'],
  ['top_rated', 'Top rated'], ['newest_titles', 'Recent releases'], ['discovery_mix', 'A fresh mix'],
]

function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export default function Home({ movies, catalogLoading, savedIds, onToggle }) {
  const { user, loading: authLoading } = useAuth()
  const scope = user?.id || 'public'
  const [homeData, setHomeData] = useState(() => {
    const cachedFeed = readCache('home-feed-v2:public')
    const cachedSections = readCache('homepage-sections-v2:public')
    return {
      scope: 'public',
      feed: cachedFeed?.algorithms || null,
      curated: Array.isArray(cachedSections?.sections) ? cachedSections.sections : [],
      loading: !cachedFeed?.algorithms,
    }
  })
  const currentHomeData = useMemo(() => {
    if (homeData.scope === scope) return homeData
    const cachedFeed = readCache(`home-feed-v2:${scope}`)
    const cachedSections = readCache(`homepage-sections-v2:${scope}`)
    return {
      scope,
      feed: cachedFeed?.algorithms || null,
      curated: Array.isArray(cachedSections?.sections) ? cachedSections.sections : [],
      loading: !cachedFeed?.algorithms,
    }
  }, [homeData, scope])
  const { feed, curated, loading: feedLoading } = currentHomeData
  const [mix] = useState(() => shuffle(choices).slice(0, 4))
  useEffect(() => {
    if (authLoading) return undefined
    let active = true
    const nextScope = user?.id || 'public'
    const feedCacheKey = `home-feed-v2:${nextScope}`
    const sectionsCacheKey = `homepage-sections-v2:${nextScope}`
    const cachedFeed = readCache(feedCacheKey)
    const cachedSections = readCache(sectionsCacheKey)
    setHomeData({
      scope: nextScope,
      feed: cachedFeed?.algorithms || null,
      curated: Array.isArray(cachedSections?.sections) ? cachedSections.sections : [],
      loading: !cachedFeed?.algorithms,
    })
    let requestSerial = 0
    const loadHomeData = async () => {
      const requestId = ++requestSerial
      const [feedResult, sectionsResult] = await Promise.allSettled([
        apiRequest('/home-feed', { auth: 'optional' }),
        apiRequest('/homepage-sections', { auth: 'optional' }),
      ])
      if (!active || requestId !== requestSerial) return
      const latestFeed = readCache(feedCacheKey)
      const latestSections = readCache(sectionsCacheKey)
      const nextFeed = feedResult.status === 'fulfilled' && feedResult.value?.algorithms
        ? feedResult.value.algorithms
        : latestFeed?.algorithms || null
      const nextSections = sectionsResult.status === 'fulfilled' && Array.isArray(sectionsResult.value?.sections)
        ? sectionsResult.value.sections
        : Array.isArray(latestSections?.sections) ? latestSections.sections : []
      if (feedResult.status === 'fulfilled') writeCache(feedCacheKey, { algorithms: nextFeed })
      if (sectionsResult.status === 'fulfilled') writeCache(sectionsCacheKey, { sections: nextSections })
      setHomeData({ scope: nextScope, feed: nextFeed, curated: nextSections, loading: false })
    }
    loadHomeData()
    window.addEventListener('movies-updated', loadHomeData)
    window.addEventListener('homepage-updated', loadHomeData)
    return () => { active = false; window.removeEventListener('movies-updated', loadHomeData); window.removeEventListener('homepage-updated', loadHomeData) }
  }, [authLoading, user?.id])

  const resume = feed?.continue_watching?.find((movie) => movie.unfinished)
  const pinnedHero = curated.find((section) => section.section_type === 'hero')?.movies?.[0]
  const feedHeroPool = feed && mix.length ? feed[mix[0][0]] || [] : []
  const heroPool = feedHeroPool.length ? feedHeroPool : movies
  const hero = useMemo(() => pinnedHero || resume || heroPool[0] || null, [pinnedHero, resume, heroPool])
  const sections = useMemo(() => {
    if (curated.length) {
      const rows = curated.filter((section) => section.section_type === 'carousel' && section.movies?.length)
        .map((section) => ({ title: section.title, items: section.movies.filter((movie) => movie.id !== hero?.id) }))
        .filter((section) => section.items.length)
      const featuredIds = new Set([hero?.id, ...rows.flatMap((row) => row.items.map((movie) => movie.id))])
      const latest = [...movies].sort((a, b) => Number(b.id) - Number(a.id)).filter((movie) => !featuredIds.has(movie.id)).slice(0, 6)
      return latest.length ? [...rows, { title: 'Recently added', items: latest }] : rows
    }
    if (!feed) return []
    const latest = [...movies].sort((a, b) => Number(b.id) - Number(a.id)).filter((movie) => movie.id !== hero?.id).slice(0, 6)
    const used = new Set([hero?.id, ...latest.map((movie) => movie.id)])
    const mixedRows = mix.map(([key, title]) => ({
      title: key === 'continue_watching' ? 'Pick up where you left off' : title,
      items: (feed[key] || []).filter((movie) => {
        if (used.has(movie.id)) return false
        used.add(movie.id)
        return true
      }).slice(0, 6),
    })).filter((section) => section.items.length)
    return latest.length ? [...mixedRows, { title: 'Recently added', items: latest }] : mixedRows
  }, [curated, feed, mix, hero?.id, movies])

  if (authLoading || (!hero && catalogLoading)) return <>
    <section className="hero hero-loading" role="status" aria-label="Loading featured title"><div className="hero-loading-copy"><span/><b/><i/><i/><em/></div></section>
    <main className="page-content home-loading-rows"><MovieRow title="Finding your next watch" items={[]} savedIds={savedIds} onToggle={onToggle} loading/><MovieRow title="Popular picks" items={[]} savedIds={savedIds} onToggle={onToggle} loading/></main>
  </>
  if (!hero) return <main className="page-content inner-page"><div className="empty-state"><span className="muted-kicker">MIDNIGHT MOVIES</span><h3>No titles are published yet</h3><p>The catalog is empty. Check back after an administrator publishes a movie or series.</p></div></main>

  return <>
    <section className="hero" style={{'--hero-image': `url(${hero.backdrop || hero.poster})`}}>
      <div className="hero-shade"></div>
      <div className="hero-content">
        <div className="eyebrow"><span className="live-dot"></span>{pinnedHero ? 'FEATURED TONIGHT' : resume ? 'CONTINUE WATCHINGG' : 'YOUR CHANGING MIDNIGHT MIX'}</div>
        <h1>{hero.title}</h1>
        <div className="hero-meta"><span className="match">{pinnedHero ? 'Featured by Midnight Movies' : resume ? 'Pick up where you left off' : 'Picked for tonight'}</span><span>{hero.year}</span><span className="age-tag">{hero.age_rating || '16+'}</span><span>{hero.duration}</span></div>
        <p>{hero.description}</p>
        <div className="hero-buttons"><Link className="button button-primary" to={`/watch/${hero.id}`}><Play size={17} fill="currentColor"/> {resume && !pinnedHero ? 'Continue watching' : 'Explore title'}</Link><button className="button button-ghost" onClick={() => onToggle(hero.id)}>{savedIds.includes(hero.id) ? <Check size={17}/> : <Plus size={17}/>} {savedIds.includes(hero.id) ? 'In My List' : 'My List'}</button></div>
      </div>
      <div className="hero-index"><Sparkles size={13}/>{pinnedHero ? 'Featured by Midnight Movies' : 'Rotates on refresh'}</div>
    </section>
    <main className="page-content">
      <div className="welcome-line"><div><span className="muted-kicker">A NEW MIX EACH VISIT</span><h2>Stories worth staying up for<span className="red-period">.</span></h2></div><span className="today-note"><Info size={14}/> Based on activity, discovery, and nearby viewers</span></div>
      {catalogLoading || feedLoading ? <>
        <MovieRow title="Finding your next watch" items={[]} savedIds={savedIds} onToggle={onToggle} loading/>
        <MovieRow title="Popular picks" items={[]} savedIds={savedIds} onToggle={onToggle} loading/>
        <MovieRow title="More to explore" items={[]} savedIds={savedIds} onToggle={onToggle} loading/>
      </> : sections.length ? sections.map((section) => <MovieRow key={section.title} title={section.title} items={section.items} savedIds={savedIds} onToggle={onToggle}/>) : <>
        <MovieRow title="A fresh mix" items={shuffle(movies.filter((m) => m.id !== hero.id)).slice(0, 6)} savedIds={savedIds} onToggle={onToggle}/>
        <MovieRow title="Series to get lost in" items={shuffle(movies.filter((m) => m.type === 'Series'))} savedIds={savedIds} onToggle={onToggle}/>
      </>}
    </main>
  </>
}
