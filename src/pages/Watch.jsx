import { useEffect, useRef } from 'react'
import { ArrowLeft, Bookmark, Check, Info, Play, Star } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

export default function Watch({ movies, catalogLoading, savedIds, onToggle }) {
  const { id } = useParams()
  const { user } = useAuth()
  // PostgreSQL drivers can return IDs as strings while local starter data uses numbers.
  const movie = movies.find(m => String(m.id) === id)
  const sessionId = useRef(null)
  useEffect(() => {
    if (!user || !movie) return
    let cancelled = false
    let heartbeat
    apiRequest('/views/start', { method: 'POST', body: { movieId: movie.id } })
      .then(({ sessionId: id }) => {
        if (cancelled) {
          apiRequest(`/views/${id}/stop`, { method: 'POST' }).catch(() => {})
          return
        }
        sessionId.current = id
        heartbeat = window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            apiRequest(`/views/${id}/heartbeat`, { method: 'POST' }).catch(() => {})
          }
        }, 15000)
      }).catch(() => {})
    return () => {
      cancelled = true
      if (heartbeat) window.clearInterval(heartbeat)
      if (sessionId.current) {
        apiRequest(`/views/${sessionId.current}/stop`, { method: 'POST' }).catch(() => {})
        sessionId.current = null
      }
    }
  }, [movie?.id, user?.id])
  if (!movie && catalogLoading) return <main className="page-content inner-page"><h1>Loading title…</h1><p>Getting the latest catalog details.</p></main>
  if (!movie) return <main className="page-content inner-page"><h1>Title not found</h1><p>This title may have just been published. Refresh the catalog and try again.</p><Link to="/explore">Back to explore</Link></main>
  return <main className="page-content inner-page watch-page">
    <Link to="/explore" className="back-link"><ArrowLeft size={16}/> Back to explore</Link>
    <div className="watch-layout">
      <div className="player-shell"><div className="player-art" style={{backgroundImage:`linear-gradient(0deg,rgba(0,0,0,.75),rgba(0,0,0,.12)),url(${movie.backdrop || movie.poster})`}}><div className="player-message"><div className="play-circle"><Play size={26} fill="currentColor"/></div><h3>Ready when you are.</h3><p>Connect a licensed video source to enable playback.</p></div><span className="player-label">PREVIEW</span></div></div>
      <aside className="watch-details"><span className="muted-kicker">{movie.type.toUpperCase()} · {movie.genre.toUpperCase()}</span><h1>{movie.title}</h1><div className="hero-meta"><span>{movie.year}</span><span className="age-tag">{movie.age_rating || '16+'}</span><span>{movie.duration}</span></div><div className="rating-line"><Star size={16} fill="currentColor"/> {movie.rating} <span>TMDB rating</span></div><p>{movie.description}</p><button className="button button-ghost full-button" onClick={() => onToggle(movie.id)}>{savedIds.includes(movie.id) ? <Check size={17}/> : <Bookmark size={17}/>} {savedIds.includes(movie.id) ? 'Saved to My List' : 'Add to My List'}</button><div className="notice"><Info size={17}/><span>This project is a frontend starter. Add your own or properly licensed video URL/provider before enabling streaming.</span></div></aside>
    </div>
  </main>
}
