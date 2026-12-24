import { useEffect, useMemo, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import Explore from './pages/Explore'
import Watch from './pages/Watch'
import MyList from './pages/MyList'
import Auth from './pages/Auth'
import Admin from './pages/Admin'
import { apiRequest } from './lib/api'
import { useAuth } from './context/AuthContext'
import { readCache, writeCache } from './lib/cache'

export default function App() {
  const { user, loading: authLoading } = useAuth()
  const [catalog, setCatalog] = useState(() => {
    const cached = readCache('catalog-v2:public')
    return Array.isArray(cached?.movies) && Array.isArray(cached?.categories)
      ? { scope: 'public', movies: cached.movies, categories: cached.categories, loading: false }
      : { scope: 'public', movies: [], categories: [], loading: true }
  })
  const scope = user?.id || 'public'
  const currentCatalog = useMemo(() => {
    if (catalog.scope === scope) return catalog
    const cached = readCache(`catalog-v2:${scope}`)
    return Array.isArray(cached?.movies) && Array.isArray(cached?.categories)
      ? { scope, movies: cached.movies, categories: cached.categories, loading: false }
      : { scope, movies: [], categories: [], loading: true }
  }, [catalog, scope])
  const { movies, categories } = currentCatalog
  const catalogLoading = authLoading || currentCatalog.loading
  const [savedIds, setSavedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('midnightmovies-list') || '[]') } catch { return [] }
  })
  useEffect(() => {
    if (authLoading) return undefined
    let active = true
    const nextScope = user?.id || 'public'
    const cacheKey = `catalog-v2:${nextScope}`
    const cached = readCache(cacheKey)
    const hasCachedCatalog = Array.isArray(cached?.movies) && Array.isArray(cached?.categories)
    setCatalog(hasCachedCatalog
      ? { scope: nextScope, movies: cached.movies, categories: cached.categories, loading: false }
      : { scope: nextScope, movies: [], categories: [], loading: true })
    let requestSerial = 0
    const loadMovies = async () => {
      const requestId = ++requestSerial
      try {
        const result = await apiRequest('/movies', { auth: 'optional' })
        if (!active || requestId !== requestSerial) return
        const nextCatalog = {
          scope: nextScope,
          movies: Array.isArray(result.movies) ? result.movies : [],
          categories: Array.isArray(result.categories) ? result.categories : [],
          loading: false,
        }
        setCatalog(nextCatalog)
        writeCache(cacheKey, { movies: nextCatalog.movies, categories: nextCatalog.categories })
      } catch { /* Keep the cached catalog visible when the refresh request fails. */ }
      finally {
        if (active && requestId === requestSerial) setCatalog((current) => current.scope === nextScope ? { ...current, loading: false } : current)
      }
    }
    loadMovies()
    window.addEventListener('movies-updated', loadMovies)
    return () => { active = false; window.removeEventListener('movies-updated', loadMovies) }
  }, [authLoading, user?.id])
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
