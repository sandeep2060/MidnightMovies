import { useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import Explore from './pages/Explore'
import Watch from './pages/Watch'
import MyList from './pages/MyList'

export default function App() {
  const [savedIds, setSavedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('midnightmovies-list') || '[]') } catch { return [] }
  })
  useEffect(() => localStorage.setItem('midnightmovies-list', JSON.stringify(savedIds)), [savedIds])
  const onToggle = id => setSavedIds(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id])
  return <div className="app-shell"><Navbar/><Routes>
    <Route path="/" element={<Home savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/explore" element={<Explore savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/watch/:id" element={<Watch savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="/my-list" element={<MyList savedIds={savedIds} onToggle={onToggle}/>}/>
    <Route path="*" element={<main className="page-content inner-page"><h1>Page not found</h1><a href="/">Return home</a></main>}/>
  </Routes><footer className="footer"><span className="brand footer-brand">midnight<span className="brand-accent">movies</span></span><span>Made for the love of stories.</span><span>© {new Date().getFullYear()} MidnightMovies</span></footer></div>
}