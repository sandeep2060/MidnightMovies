import { useEffect, useMemo, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import MovieCard from '../components/MovieCard'
import MovieGridSkeleton from '../components/MovieGridSkeleton'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

export default function Explore({ movies, categories = [], catalogLoading, savedIds, onToggle }) {
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('All')
  const [type, setType] = useState('All')
  const [ageRating, setAgeRating] = useState('All')
  const categoryOptions = (kind, field) => {
    const configured = categories.filter((category) => category.kind === kind).map((category) => category.name)
    const fromMovies = movies.map((movie) => movie[field]).filter(Boolean)
    return ['All', ...new Set([...configured, ...fromMovies])]
  }
  const types = useMemo(() => categoryOptions('type', 'type'), [categories, movies])
  const genres = useMemo(() => categoryOptions('genre', 'genre'), [categories, movies])
  const ageRatings = useMemo(() => categoryOptions('age', 'age_rating'), [categories, movies])
  const results = useMemo(() => movies.filter(m => (genre === 'All' || m.genre === genre) && (type === 'All' || m.type === type) && (ageRating === 'All' || m.age_rating === ageRating) && m.title.toLowerCase().includes(query.toLowerCase())), [query, genre, type, ageRating, movies])
  useEffect(() => {
    const term = query.trim()
    if (!user || term.length < 2) return
    const timeout = setTimeout(() => apiRequest('/searches', { method: 'POST', body: { query: term } }).catch(() => {}), 800)
    return () => clearTimeout(timeout)
  }, [query, user])
  return <main className="page-content inner-page">
    <div className="page-intro"><span className="muted-kicker">THE LIBRARY</span><h1>Explore<span className="red-period">.</span></h1><p>Find something that matches your mood tonight.</p></div>
    <div className="search-bar"><Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search movies, series, titles..." /><span className="search-shortcut">⌘ K</span>{query && <button onClick={() => setQuery('')}><X size={16}/></button>}</div>
    {user && <p className="search-analytics-note">Search activity is linked to your account for service analytics.</p>}
    <div className="filter-area"><div className="filter-label"><SlidersHorizontal size={15}/> FILTER BY TYPE</div><div className="filter-row">{types.map((value) => <button key={value} onClick={() => setType(value)} className={`filter-chip ${type === value ? 'active' : ''}`}>{value === 'All' ? 'Everything' : value}</button>)}</div><div className="filter-label genre-filter-label">GENRE</div><div className="genre-row">{genres.map(g => <button key={g} className={`genre-chip ${genre === g ? 'active' : ''}`} onClick={() => setGenre(g)}>{g}</button>)}</div><div className="filter-label genre-filter-label">AGE RATING</div><div className="genre-row">{ageRatings.map((value) => <button key={value} className={`genre-chip ${ageRating === value ? 'active' : ''}`} onClick={() => setAgeRating(value)}>{value}</button>)}</div></div>
    <div className="results-heading"><h2>{query ? 'Search results' : 'Browse titles'}</h2><span>{results.length} titles found</span></div>
    {catalogLoading ? <MovieGridSkeleton variant="explore-grid"/> : results.length ? <div className="explore-grid">{results.map(movie => <MovieCard key={movie.id} movie={movie} saved={savedIds.includes(movie.id)} onToggle={onToggle}/>)}</div> : <div className="empty-state"><Search size={28}/><h3>No titles found</h3><p>Try another title or clear your filters.</p><button className="button button-ghost" onClick={() => {setQuery('');setGenre('All');setType('All');setAgeRating('All')}}>Clear filters</button></div>}
  </main>
}
