import { ChevronRight } from 'lucide-react'
import MovieCard from './MovieCard'

export default function MovieRow({ title, items, savedIds, onToggle }) {
  return <section className="content-section">
    <div className="section-heading"><h2>{title}</h2><span className="section-count">{items.length} titles <ChevronRight size={15}/></span></div>
    <div className="movie-grid">{items.map(movie => <MovieCard key={movie.id} movie={movie} saved={savedIds.includes(movie.id)} onToggle={onToggle}/>)}</div>
  </section>
}