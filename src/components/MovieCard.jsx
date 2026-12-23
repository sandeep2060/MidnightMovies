import { Star, Plus, Check } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function MovieCard({ movie, saved, onToggle }) {
  return <article className="movie-card">
    <Link to={`/watch/${movie.id}`} className="poster-wrap">
      <img src={movie.poster} alt={`${movie.title} poster`} loading="lazy" />
      <span className="poster-rating"><Star size={12} fill="currentColor"/> {movie.rating}</span>
      <span className="poster-age">{movie.age_rating || '16+'}</span>
      <span className="poster-play">▶</span>
    </Link>
    <div className="card-info">
      <Link to={`/watch/${movie.id}`} className="card-title">{movie.title}</Link>
      <span className="card-meta">{movie.year} <i/> {movie.type}</span>
      <button className={`save-mini ${saved ? 'is-saved' : ''}`} onClick={() => onToggle(movie.id)} aria-label={saved ? 'Remove from list' : 'Add to list'}>{saved ? <Check size={15}/> : <Plus size={15}/>}</button>
    </div>
  </article>
}
