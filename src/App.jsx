import { useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import Explore from './pages/Explore'
import Watch from './pages/Watch'
import MyList from './pages/MyList'
import Auth from './pages/Auth'
import Admin from './pages/Admin'
import { movies as localMovies } from './data/movies'
import { apiRequest } from './lib/api'
import { useAuth } from './context/AuthContext'

export default function App() {
  const { user } = useAuth()
  const [movies, setMovies] = useState(localMovies)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [categories, setCategories] = useState([])
  const [savedIds, setSavedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('midnightmovies-list') || '[]') } catch { return [] }
  })
  useEffect(() => {
    const loadMovies = async () => {
      try {
        const result = await apiRequest('/movies', { auth: false })
        if (result.movies?.length) setMovies(result.movies)
        if (result.categories?.length) setCategories(result.categories)
      } catch { /* Keep the local starter catalog available while Neon is being configured. */ }
      finally { setCatalogLoading(false) }
    }
    loadMovies()
    window.addEventListener('movies-updated', loadMovies)
    return () => window.removeEventListener('movies-updated', loadMovies)
  }, [])
  useEffect(() => {
    if (user) {
      apiRequest('/watchlist').then((result) => setSavedIds(result.movies.map((item) => item.id))).catch(() => {})
    } else {
      try { setSavedIds(JSON.parse(localStorage.getItem('midnightmovies-list') || '[]')) } catch { setSavedIds([]) }
    }
  }, [user?.id])
  useEffect(() => {
    if (!user) localStorage.setItem('midnightmovies-list', JSON.stringify(savedIds))
  }, [savedIds, user])
  const onToggle = async id => {
    const removing = savedIds.includes(id)
    setSavedIds(current => removing ? current.filter(x => x !== id) : [...current, id])
    if (user) {
      try {
        await apiRequest(removing ? `/watchlist/${id}` : '/watchlist', {
          method: removing ? 'DELETE' : 'POST', body: removing ? undefined : { movieId: id },
        })
      } catch (cause) {
        setSavedIds(current => removing ? [...current, id] : current.filter(x => x !== id))
        console.error('Could not update watchlist', cause)
      }
    }
  }
  return <div className="app-shell"><Navbar/><Routes>
    <Route path="/" element={<Home movies={movies} catalogLoading={catalogLoading} savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/explore" element={<Explore movies={movies} categories={categories} catalogLoading={catalogLoading} savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/watch/:id" element={<Watch movies={movies} catalogLoading={catalogLoading} savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/my-list" element={<MyList movies={movies} catalogLoading={catalogLoading} savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/auth" element={<Auth/>}/>
    <Route path="/admin/*" element={<Admin/>}/>
    <Route path="*" element={<main className="page-content inner-page"><h1>Page not found</h1><a href="/">Return home</a></main>}/>
  </Routes><footer className="footer"><span className="brand footer-brand">midnight<span className="brand-accent">movies</span></span><span>Made for the love of stories.</span><span>© {new Date().getFullYear()} MidnightMovies</span></footer></div>
}
