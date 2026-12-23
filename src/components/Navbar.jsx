import { Film, Search, Bookmark, Home, Compass } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'

export default function Navbar() {
  const navigate = useNavigate()
  return <header className="topbar">
    <NavLink to="/" className="brand"><span className="brand-mark"><Film size={19}/></span><span>midnight<span className="brand-accent">movies</span></span></NavLink>
    <nav className="desktop-nav">
      <NavLink to="/" end>Home</NavLink><NavLink to="/explore">Explore</NavLink><NavLink to="/my-list">My List</NavLink>
    </nav>
    <div className="nav-actions">
      <button className="icon-button" aria-label="Search" onClick={() => navigate('/explore')}><Search size={19}/></button>
      <button className="avatar" aria-label="Profile">S</button>
    </div>
    <nav className="mobile-nav">
      <NavLink to="/" end><Home size={18}/><span>Home</span></NavLink>
      <NavLink to="/explore"><Compass size={18}/><span>Explore</span></NavLink>
      <NavLink to="/my-list"><Bookmark size={18}/><span>My List</span></NavLink>
    </nav>
  </header>
}