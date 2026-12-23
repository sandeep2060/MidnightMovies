import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Clock3, Film, Plus, RefreshCw, ShieldAlert, Users, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

const blankMovie = { title: '', type: 'Movie', year: '', rating: '', ageRating: '16+', genre: '', duration: '', poster: '', backdrop: '', description: '' }
const minutes = (seconds) => `${Math.floor(Number(seconds || 0) / 60).toLocaleString()} min`

export default function Admin() {
  const { user, role, loading } = useAuth()
  const [analytics, setAnalytics] = useState(null)
  const [loadingData, setLoadingData] = useState(true)
  const [error, setError] = useState('')
  const [movie, setMovie] = useState(blankMovie)
  const [posterFile, setPosterFile] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoadingData(true)
    setError('')
    try { setAnalytics(await apiRequest('/admin/analytics')) }
    catch (cause) { setError(cause.message || 'Could not load analytics.') }
    finally { setLoadingData(false) }
  }, [])

  useEffect(() => { if (role === 'admin') load() }, [load, role])

  const chart = useMemo(() => {
    const entries = analytics?.daily ?? []
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (13 - i));
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return entries.find((entry) => String(entry.day).slice(0, 10) === key) ?? { day: key, views: 0, active_seconds: 0 }
    })
    const max = Math.max(1, ...days.map((day) => Number(day.views)))
    return { days, max }
  }, [analytics])

  async function publishMovie(event) {
    event.preventDefault()
    setPublishing(true)
    setNotice('')
    setError('')
    try {
      let poster = movie.poster.trim()
      if (posterFile) {
        const formData = new FormData()
        formData.append('file', posterFile)
        const uploaded = await apiRequest('/admin/posters', { method: 'POST', formData })
        poster = uploaded.url
      }
      const created = await apiRequest('/admin/movies', {
        method: 'POST',
        body: { ...movie, year: Number(movie.year), rating: Number(movie.rating), poster },
      })
      setMovie(blankMovie)
      setPosterFile(null)
      setNotice(`${created.movie.title} is now in the catalog.`)
      window.dispatchEvent(new Event('movies-updated'))
      await load()
    } catch (cause) {
      setError(cause.message || 'Could not publish this movie.')
    } finally {
      setPublishing(false)
    }
  }

  if (loading) return <main className="page-content inner-page admin-page"><p>Checking your admin access…</p></main>
  if (!user) return <main className="page-content inner-page admin-page"><div className="admin-denied"><ShieldAlert size={25}/><h1>Sign in required</h1><p>Sign in with an admin account to open the dashboard.</p><Link className="button button-primary" to="/auth">Sign in</Link></div></main>
  if (role !== 'admin') return <main className="page-content inner-page admin-page"><div className="admin-denied"><ShieldAlert size={25}/><h1>Admin access required</h1><p>This account does not have the admin role.</p><Link className="button button-ghost" to="/">Back to Midnight Movies</Link></div></main>

  const summary = analytics?.summary ?? { movies: 0, viewers: 0, views: 0, active_seconds: 0 }
  return <main className="page-content inner-page admin-page">
    <div className="admin-heading"><div><span className="muted-kicker">MIDNIGHT MOVIES / CONTROL ROOM</span><h1>Admin dashboard<span className="red-period">.</span></h1><p>Welcome, {user.name || user.email}. Review activity and publish titles.</p></div><button className="button button-ghost admin-refresh" onClick={load} disabled={loadingData}><RefreshCw size={15} className={loadingData ? 'spin' : ''}/> Refresh</button></div>
    {error && <div className="admin-alert error">{error}</div>}{notice && <div className="admin-alert success">{notice}</div>}
    <section className="admin-stats">
      <article className="admin-stat"><span><Film size={17}/> Catalog</span><strong>{Number(summary.movies).toLocaleString()}</strong><small>published titles</small></article>
      <article className="admin-stat"><span><Users size={17}/> Audience</span><strong>{Number(summary.viewers).toLocaleString()}</strong><small>signed-in viewers</small></article>
      <article className="admin-stat"><span><Activity size={17}/> Sessions</span><strong>{Number(summary.views).toLocaleString()}</strong><small>recorded visits</small></article>
      <article className="admin-stat"><span><Clock3 size={17}/> Engagement</span><strong>{minutes(summary.active_seconds)}</strong><small>active preview minutes</small></article>
    </section>

    <div className="admin-columns">
      <section className="admin-panel analytics-panel"><div className="panel-heading"><div><span className="muted-kicker">LAST 14 DAYS</span><h2>Viewing activity</h2></div><span className="panel-badge">{chart.days.reduce((sum, day) => sum + Number(day.views), 0)} sessions</span></div>
        <div className="activity-chart" role="img" aria-label="Viewing sessions by day for the last 14 days">{chart.days.map((day) => <div className="chart-column" key={day.day} title={`${day.day}: ${day.views} sessions`}><span className="chart-value">{day.views || ''}</span><div className="chart-track"><i style={{ height: `${Math.max(Number(day.views) ? 8 : 2, Number(day.views) / chart.max * 100)}%` }}/></div><small>{new Date(`${day.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 1)}</small></div>)}</div>
      </section>
      <section className="admin-panel"><div className="panel-heading"><div><span className="muted-kicker">AUDIENCE FAVORITES</span><h2>Most watched</h2></div></div>
        {analytics?.popular?.length ? <div className="popular-list">{analytics.popular.slice(0, 6).map((item, index) => <article className="popular-row" key={item.id}><b className="popular-rank">{String(index + 1).padStart(2, '0')}</b><img src={item.poster} alt=""/><div className="popular-title"><strong>{item.title}</strong><small>{item.viewers} viewers · {item.views} sessions</small></div><span className="popular-minutes">{minutes(item.active_seconds)}</span></article>)}</div> : <p className="admin-empty">Viewing activity will appear here once signed-in viewers open a title.</p>}
      </section>
    </div>

    <section className="admin-panel audience-panel"><div className="panel-heading"><div><span className="muted-kicker">RECENT ENGAGEMENT</span><h2>Viewer activity</h2></div><span className="panel-badge">{analytics?.audience?.length ?? 0} viewers shown</span></div>
      {analytics?.audience?.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Viewer ID</th><th>Role</th><th>Sessions</th><th>Active preview time</th><th>Last seen</th></tr></thead><tbody>{analytics.audience.map((person) => <tr key={person.user_id}><td className="viewer-id">{person.user_id}</td><td><span className={`role-pill ${person.role}`}>{person.role}</span></td><td>{person.views}</td><td>{minutes(person.active_seconds)}</td><td>{new Date(person.last_seen).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="admin-empty">No viewer sessions recorded yet.</p>}
    </section>

    <section className="admin-panel publish-panel"><div className="panel-heading"><div><span className="muted-kicker">CATALOG MANAGEMENT</span><h2>Publish a movie or series</h2><p>New titles appear in the app catalog after publishing.</p></div><span className="publish-icon"><Plus size={18}/></span></div>
      <form className="movie-form" onSubmit={publishMovie}>
        <label className="form-span-2">Title<input value={movie.title} onChange={(e) => setMovie({ ...movie, title: e.target.value })} required maxLength={180}/></label>
        <label>Type<select value={movie.type} onChange={(e) => setMovie({ ...movie, type: e.target.value })}><option>Movie</option><option>Series</option></select></label>
        <label>Release year<input type="number" min="1888" max="2200" value={movie.year} onChange={(e) => setMovie({ ...movie, year: e.target.value })} required/></label>
        <label>Rating<input type="number" min="0" max="10" step="0.1" value={movie.rating} onChange={(e) => setMovie({ ...movie, rating: e.target.value })} required/></label>
        <label>Age rating<select value={movie.ageRating} onChange={(e) => setMovie({ ...movie, ageRating: e.target.value })}><option>13+</option><option>16+</option><option>18+</option></select></label>
        <label>Genre<input value={movie.genre} onChange={(e) => setMovie({ ...movie, genre: e.target.value })} required/></label>
        <label>Duration<input value={movie.duration} onChange={(e) => setMovie({ ...movie, duration: e.target.value })} placeholder="2h 10m or 3 Seasons" required/></label>
        <label className="form-span-2">Poster image<input type="file" accept="image/*" onChange={(e) => setPosterFile(e.target.files?.[0] ?? null)}/><small>Images up to 8 MB upload to Neon Object Storage.</small></label>
        <label className="form-span-2">Or poster URL<input type="url" value={movie.poster} onChange={(e) => setMovie({ ...movie, poster: e.target.value })} placeholder="https://…" required={!posterFile}/></label>
        <label className="form-span-2">Backdrop URL<input type="url" value={movie.backdrop} onChange={(e) => setMovie({ ...movie, backdrop: e.target.value })} placeholder="Optional"/></label>
        <label className="form-span-2">Description<textarea rows="4" value={movie.description} onChange={(e) => setMovie({ ...movie, description: e.target.value })} maxLength={2000} required/></label>
        <div className="form-actions form-span-2"><span>Only administrators can publish catalog updates.</span><button className="button button-primary" disabled={publishing}>{publishing ? <RefreshCw size={15} className="spin"/> : <Plus size={15}/>} Publish title</button></div>
      </form>
    </section>
    <p className="analytics-note">Viewing time counts active time on a title page. The current player is a preview placeholder, so these figures do not represent licensed video playback time.</p>
  </main>
}
