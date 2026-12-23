import { Play, Plus, Check, Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import { hero as localHero } from '../data/movies'
import MovieRow from '../components/MovieRow'

export default function Home({ movies, savedIds, onToggle }) {
  const hero = movies.find(m => m.id === localHero.id) || localHero
  const featured = movies.filter(m => m.id !== hero.id)
  return <>
    <section className="hero" style={{'--hero-image': `url(${hero.backdrop})`}}>
      <div className="hero-shade"></div>
      <div className="hero-content">
        <div className="eyebrow"><span className="live-dot"></span> THE MIDNIGHT PICK</div>
        <h1>{hero.title}</h1>
        <div className="hero-meta"><span className="match">98% Match</span><span>{hero.year}</span><span className="age-tag">{hero.age_rating || '16+'}</span><span>{hero.duration}</span></div>
        <p>{hero.description}</p>
        <div className="hero-buttons"><Link className="button button-primary" to={`/watch/${hero.id}`}><Play size={17} fill="currentColor"/> Explore title</Link><button className="button button-ghost" onClick={() => onToggle(hero.id)}>{savedIds.includes(hero.id) ? <Check size={17}/> : <Plus size={17}/>} {savedIds.includes(hero.id) ? 'In My List' : 'My List'}</button></div>
      </div>
      <div className="hero-index"><b>01</b> / 04</div>
    </section>
    <main className="page-content">
      <div className="welcome-line"><div><span className="muted-kicker">YOUR NEXT WATCH STARTS HERE</span><h2>Stories worth staying up for<span className="red-period">.</span></h2></div><span className="today-note"><Info size={14}/> Curated for movie nights</span></div>
      <MovieRow title="Trending tonight" items={featured.slice(0, 6)} savedIds={savedIds} onToggle={onToggle}/>
      <MovieRow title="Series to get lost in" items={movies.filter(m => m.type === 'Series')} savedIds={savedIds} onToggle={onToggle}/>
      <MovieRow title="More to discover" items={movies.filter(m => m.type === 'Movie').slice(2)} savedIds={savedIds} onToggle={onToggle}/>
    </main>
  </>
}
