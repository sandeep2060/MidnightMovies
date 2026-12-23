import { ChevronRight } from 'lucide-react'
import MovieCard from './MovieCard'
import MovieGridSkeleton from './MovieGridSkeleton'

export default function MovieRow({ title, items, savedIds, onToggle, loading = false }) {
  return <section className="content-section">
    <div className="section-heading"><h2>{title}</h2><span className="section-count">{loading ? 'Loading titles' : `${items.length} titles`} {!loading && <ChevronRight size={15}/>}</span></div>
    {loading ? <MovieGridSkeleton/> : <div className="movie-grid">{items.map(movie => <MovieCard key={movie.id} movie={movie} saved={savedIds.includes(movie.id)} onToggle={onToggle}/>)}</div>}
  </section>
}
