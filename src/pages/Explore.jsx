import { useEffect, useMemo } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import MovieGridSkeleton from '../components/MovieGridSkeleton'
import MovieCard from '../components/MovieCard'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

const normalizeText = (value) => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase()

function filterOptions(categories, movies, kind, field) {
  const values = new Map()
  const candidates = [
    ...categories.filter((category) => category.kind === kind).map((category) => category.name),
    ...movies.map((movie) => movie[field]),
  ]
  for (const candidate of candidates) {
    const label = String(candidate ?? '').normalize('NFKC').trim()
    const key = normalizeText(label)
    if (key && key !== 'all' && !values.has(key)) values.set(key, label)
  }
  return ['All', ...[...values.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))]
}

export default function Explore({ movies, categories = [], catalogLoading, savedIds, onToggle }) {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') || ''
  const selectedValue = (key) => {
    const value = searchParams.get(key) || ''
    return !value || normalizeText(value) === 'all' ? 'All' : value
  }
  const genre = selectedValue('genre')
  const type = selectedValue('type')
  const ageRating = selectedValue('age')
  const { types, genres, ageRatings } = useMemo(() => ({
    types: filterOptions(categories, movies, 'type', 'type'),
    genres: filterOptions(categories, movies, 'genre', 'genre'),
    ageRatings: filterOptions(categories, movies, 'age', 'age_rating'),
  }), [categories, movies])
  const updateFilter = (key, value) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (!value || normalizeText(value) === 'all') next.delete(key)
      else next.set(key, value)
      return next
    }, { replace: true })
  }
  const clearFilters = () => setSearchParams({}, { replace: true })
  const hasFilters = Boolean(query.trim()) || genre !== 'All' || type !== 'All' || ageRating !== 'All'
  const results = useMemo(() => {
    const needle = normalizeText(query)
    return movies.filter((movie) => {
      const matchesGenre = genre === 'All' || normalizeText(movie.genre) === normalizeText(genre)
      const matchesType = type === 'All' || normalizeText(movie.type) === normalizeText(type)
      const matchesAge = ageRating === 'All' || normalizeText(movie.age_rating) === normalizeText(ageRating)
      const searchable = [movie.title, movie.original_title, movie.genre, movie.type, movie.description, movie.cast_names, movie.crew_names, movie.year].map(normalizeText).join(' ')
      return matchesGenre && matchesType && matchesAge && (!needle || searchable.includes(needle))
    })
  }, [query, genre, type, ageRating, movies])

  useEffect(() => {
    if (catalogLoading) return
    const next = new URLSearchParams(searchParams)
    let changed = false
    for (const [key, value, options] of [['type', type, types], ['genre', genre, genres], ['age', ageRating, ageRatings]]) {
      if (value !== 'All' && !options.some((option) => normalizeText(option) === normalizeText(value))) {
        next.delete(key)
        changed = true
      }
    }
    if (changed) setSearchParams(next, { replace: true })
  }, [ageRating, catalogLoading, genre, genres, searchParams, setSearchParams, type, types, ageRatings])

  useEffect(() => {
    const term = query.trim().replace(/\s+/g, ' ')
    if (!user || term.length < 2) return
    const timeout = setTimeout(() => apiRequest('/searches', { method: 'POST', body: { query: term } }).catch(() => {}), 800)
    return () => clearTimeout(timeout)
  }, [query, user])
  return <main className="page-content inner-page">
    <div className="page-intro"><span className="muted-kicker">THE LIBRARY</span><h1>Explore<span className="red-period">.</span></h1><p>Find something that matches your mood tonight.</p></div>
    <div className="search-bar"><Search size={19}/><input aria-label="Search movies and series" value={query} onChange={(event) => updateFilter('q', event.target.value)} placeholder="Search titles, genres, cast, or crew..." /><span className="search-shortcut">⌘ K</span>{query && <button aria-label="Clear search" onClick={() => updateFilter('q', '')}><X size={16}/></button>}</div>
    {user && <p className="search-analytics-note">Search activity is linked to your account for service analytics.</p>}
    <div className="filter-area"><div className="filter-label"><SlidersHorizontal size={15}/> FILTER BY TYPE</div><div className="filter-row">{types.map((value) => <button type="button" key={value} aria-pressed={normalizeText(type) === normalizeText(value)} onClick={() => updateFilter('type', value)} className={`filter-chip ${normalizeText(type) === normalizeText(value) ? 'active' : ''}`}>{value === 'All' ? 'Everything' : value}</button>)}</div><div className="filter-label genre-filter-label">GENRE</div><div className="genre-row">{genres.map((value) => <button type="button" key={value} aria-pressed={normalizeText(genre) === normalizeText(value)} className={`genre-chip ${normalizeText(genre) === normalizeText(value) ? 'active' : ''}`} onClick={() => updateFilter('genre', value)}>{value}</button>)}</div><div className="filter-label genre-filter-label">AGE RATING</div><div className="genre-row">{ageRatings.map((value) => <button type="button" key={value} aria-pressed={normalizeText(ageRating) === normalizeText(value)} className={`genre-chip ${normalizeText(ageRating) === normalizeText(value) ? 'active' : ''}`} onClick={() => updateFilter('age', value)}>{value}</button>)}</div></div>
    <div className="results-heading"><h2>{query ? 'Search results' : 'Browse titles'}</h2><div className="results-tools"><span aria-live="polite">{catalogLoading ? 'Loading titles…' : `${results.length} ${results.length === 1 ? 'title' : 'titles'} found`}</span>{hasFilters && <button type="button" className="clear-filters" onClick={clearFilters}>Clear filters</button>}</div></div>
    {catalogLoading ? <MovieGridSkeleton variant="explore-grid"/> : results.length ? <div className="explore-grid">{results.map(movie => <MovieCard key={movie.id} movie={movie} saved={savedIds.includes(movie.id)} onToggle={onToggle}/>)}</div> : <div className="empty-state"><Search size={28}/><h3>No titles found</h3><p>Try a different search or adjust your filters.</p>{hasFilters && <button type="button" className="button button-ghost" onClick={clearFilters}>Clear filters</button>}</div>}
  </main>
}
