import { useMemo, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { genres } from '../data/movies'
import MovieCard from '../components/MovieCard'

export default function Explore({ movies, savedIds, onToggle }) {
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('All')
  const [type, setType] = useState('All')
  const results = useMemo(() => movies.filter(m => (genre === 'All' || m.genre === genre) && (type === 'All' || m.type === type) && m.title.toLowerCase().includes(query.toLowerCase())), [query, genre, type])
  return <main className="page-content inner-page">
    <div className="page-intro"><span className="muted-kicker">THE LIBRARY</span><h1>Explore<span className="red-period">.</span></h1><p>Find something that matches your mood tonight.</p></div>
    <div className="search-bar"><Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search movies, series, titles..." /><span className="search-shortcut">⌘ K</span>{query && <button onClick={() => setQuery('')}><X size={16}/></button>}</div>
    <div className="filter-area"><div className="filter-label"><SlidersHorizontal size={15}/> FILTER BY</div><div className="filter-row">{['All', 'Movie', 'Series'].map(t => <button key={t} onClick={() => setType(t)} className={`filter-chip ${type === t ? 'active' : ''}`}>{t === 'All' ? 'Everything' : t === 'Movie' ? 'Movies' : 'Series'}</button>)}</div><div className="genre-row">{genres.map(g => <button key={g} className={`genre-chip ${genre === g ? 'active' : ''}`} onClick={() => setGenre(g)}>{g}</button>)}</div></div>
    <div className="results-heading"><h2>{query ? 'Search results' : 'Browse titles'}</h2><span>{results.length} titles found</span></div>
    {results.length ? <div className="explore-grid">{results.map(movie => <MovieCard key={movie.id} movie={movie} saved={savedIds.includes(movie.id)} onToggle={onToggle}/>)}</div> : <div className="empty-state"><Search size={28}/><h3>No titles found</h3><p>Try another title or clear your filters.</p><button className="button button-ghost" onClick={() => {setQuery('');setGenre('All');setType('All')}}>Clear filters</button></div>}
  </main>
}
