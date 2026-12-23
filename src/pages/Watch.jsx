import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bookmark, Check, Info, RotateCcw, RotateCw, Star } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

function playerSource(value = '') {
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/^www\./, '').toLowerCase()
    if (host === 'youtu.be') return { kind: 'embed', url: `https://www.youtube-nocookie.com/embed/${url.pathname.slice(1).split('/')[0]}` }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
      if (id) return { kind: 'embed', url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?controls=1&playsinline=1&rel=0` }
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = url.pathname.match(/\/(?:video\/)?(\d+)/)?.[1]
      if (id) return { kind: 'embed', url: `https://player.vimeo.com/video/${id}` }
    }
    if (/\.m3u8$/i.test(url.pathname)) return { kind: 'hls', url: url.href }
    if (/\.(mp4|m4v|webm|ogv|ogg|mov)$/i.test(url.pathname)) return { kind: 'video', url: url.href }
    return { kind: 'embed', url: url.href }
  } catch { return null }
}

export default function Watch({ movies, catalogLoading, savedIds, onToggle }) {
  const { id } = useParams()
  const { user } = useAuth()
  // PostgreSQL drivers can return IDs as strings while local starter data uses numbers.
  const movie = movies.find(m => String(m.id) === id)
  const source = movie?.video ? playerSource(movie.video) : null
  const videoRef = useRef(null)
  const sessionId = useRef(null)
  const [playbackRate, setPlaybackRate] = useState(1)
  function skipVideo(seconds) {
    if (videoRef.current) videoRef.current.currentTime = Math.max(0, Math.min(videoRef.current.duration || Infinity, videoRef.current.currentTime + seconds))
  }
  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = playbackRate }, [playbackRate, source?.url])
  useEffect(() => {
    const video = videoRef.current
    if (!video || source?.kind !== 'hls') return undefined
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = source.url
      return () => { video.removeAttribute('src'); video.load() }
    }
    let cancelled = false
    let player
    import('hls.js').then(({ default: Hls }) => {
      if (cancelled || !Hls.isSupported()) return
      player = new Hls({ capLevelToPlayerSize: true, startLevel: -1, maxBufferLength: 30, maxMaxBufferLength: 60 })
      player.loadSource(source.url)
      player.attachMedia(video)
    })
    return () => { cancelled = true; player?.destroy() }
  }, [source?.kind, source?.url])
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
      <div className="player-shell">{source?.kind === 'video' || source?.kind === 'hls' ? <><video ref={videoRef} className="player-video" controls playsInline preload="metadata" poster={movie.backdrop || movie.poster} src={source.kind === 'video' ? source.url : undefined}>Your browser cannot play this video format.</video><div className="player-tool-row"><button type="button" onClick={() => skipVideo(-10)} aria-label="Skip backward 10 seconds"><RotateCcw size={16}/> <span>10s</span></button><button type="button" onClick={() => skipVideo(10)} aria-label="Skip forward 10 seconds"><RotateCw size={16}/> <span>10s</span></button><label>Speed<select aria-label="Playback speed" value={playbackRate} onChange={(event) => setPlaybackRate(Number(event.target.value))}><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">Normal</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label></div></> : source?.kind === 'embed' ? <iframe className="player-embed" src={source.url} title={`${movie.title} video`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/> : <div className="player-art" style={{backgroundImage:`linear-gradient(0deg,rgba(0,0,0,.75),rgba(0,0,0,.12)),url(${movie.backdrop || movie.poster})`}}><div className="player-message"><h3>Video source unavailable</h3><p>An administrator needs to add a playback link or upload a video.</p></div><span className="player-label">NO VIDEO</span></div>}</div>
      <aside className="watch-details"><span className="muted-kicker">{movie.type.toUpperCase()} · {movie.genre.toUpperCase()}</span><h1>{movie.title}</h1><div className="hero-meta"><span>{movie.year}</span><span className="age-tag">{movie.age_rating || '16+'}</span><span>{movie.duration}</span></div><div className="rating-line"><Star size={16} fill="currentColor"/> {movie.rating} <span>TMDB rating</span></div><p>{movie.description}</p><button className="button button-ghost full-button" onClick={() => onToggle(movie.id)}>{savedIds.includes(movie.id) ? <Check size={17}/> : <Bookmark size={17}/>} {savedIds.includes(movie.id) ? 'Saved to My List' : 'Add to My List'}</button>{source?.kind === 'embed' && <div className="notice"><Info size={17}/><span>Embedded players depend on the video provider allowing playback on this site.</span></div>}</aside>
    </div>
  </main>
}
