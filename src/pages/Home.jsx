import { useEffect, useMemo, useState } from 'react'
import { Play, Plus, Check, Info, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import MovieRow from '../components/MovieRow'
import { apiRequest } from '../lib/api'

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
  const [feed, setFeed] = useState(null)
  const [feedLoading, setFeedLoading] = useState(true)
  const [mix, setMix] = useState([])
  useEffect(() => {
    let active = true
    apiRequest('/home-feed', { auth: 'optional' }).then((result) => {
      if (active) setFeed(result.algorithms)
    }).catch(() => {}).finally(() => { if (active) setFeedLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => setMix(shuffle(choices).slice(0, 4)), [])

  const resume = feed?.continue_watching?.find((movie) => movie.unfinished)
  const hero = useMemo(() => resume || (feed && mix.length ? feed[mix[0][0]]?.[Math.floor(Math.random() * Math.min(5, feed[mix[0][0]]?.length || 1))] : null)
    || (movies.length ? movies[Math.floor(Math.random() * movies.length)] : null), [resume, feed, mix, movies])
  const sections = useMemo(() => {
    if (!feed) return []
    const used = new Set([hero?.id])
    return mix.map(([key, title]) => ({
      title: key === 'continue_watching' ? 'Pick up where you left off' : title,
      items: (feed[key] || []).filter((movie) => {
        if (used.has(movie.id)) return false
        used.add(movie.id)
        return true
      }).slice(0, 6),
    })).filter((section) => section.items.length)
  }, [feed, mix, hero?.id])

  if (!hero) return <main className="page-content inner-page"><div className="empty-state"><span className="muted-kicker">MIDNIGHT MOVIES</span><h3>No titles are published yet</h3><p>The catalog is empty. Check back after an administrator publishes a movie or series.</p></div></main>

  return <>
    <section className="hero" style={{'--hero-image': `url(${hero.backdrop || hero.poster})`}}>
      <div className="hero-shade"></div>
      <div className="hero-content">
        <div className="eyebrow"><span className="live-dot"></span>{resume ? 'CONTINUE WATCHING' : 'YOUR CHANGING MIDNIGHT MIX'}</div>
        <h1>{hero.title}</h1>
        <div className="hero-meta"><span className="match">{resume ? 'Pick up where you left off' : 'Picked for tonight'}</span><span>{hero.year}</span><span className="age-tag">{hero.age_rating || '16+'}</span><span>{hero.duration}</span></div>
        <p>{hero.description}</p>
        <div className="hero-buttons"><Link className="button button-primary" to={`/watch/${hero.id}`}><Play size={17} fill="currentColor"/> {resume ? 'Continue watching' : 'Explore title'}</Link><button className="button button-ghost" onClick={() => onToggle(hero.id)}>{savedIds.includes(hero.id) ? <Check size={17}/> : <Plus size={17}/>} {savedIds.includes(hero.id) ? 'In My List' : 'My List'}</button></div>
      </div>
      <div className="hero-index"><Sparkles size={13}/> Rotates on refresh</div>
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
