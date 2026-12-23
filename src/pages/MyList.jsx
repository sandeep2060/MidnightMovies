import { Bookmark } from 'lucide-react'
import { Link } from 'react-router-dom'
import { movies } from '../data/movies'
import MovieCard from '../components/MovieCard'

export default function MyList({ savedIds, onToggle }) {
  const saved = movies.filter(m => savedIds.includes(m.id))
  return <main className="page-content inner-page">
    <div className="page-intro"><span className="muted-kicker">YOUR COLLECTION</span><h1>My List<span className="red-period">.</span></h1><p>Keep the good stories close for later.</p></div>
    {saved.length ? <><div className="results-heading"><h2>Saved titles</h2><span>{saved.length} titles</span></div><div className="explore-grid">{saved.map(movie => <MovieCard key={movie.id} movie={movie} saved={true} onToggle={onToggle}/>)}</div></> : <div className="empty-state"><Bookmark size={30}/><h3>Your list is waiting</h3><p>Save movies and series you want to watch later.</p><Link className="button button-primary" to="/explore">Explore titles</Link></div>}
  </main>
}