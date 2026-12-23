import { Film, Search, Bookmark, Home, Compass, ShieldCheck, UserRound } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Navbar() {
  const navigate = useNavigate()
  const { user, role } = useAuth()
  return <header className="topbar">
    <NavLink to="/" className="brand"><span className="brand-mark"><Film size={19}/></span><span>midnight<span className="brand-accent">movies</span></span></NavLink>
    <nav className="desktop-nav">
      <NavLink to="/" end>Home</NavLink><NavLink to="/explore">Explore</NavLink><NavLink to="/my-list">My List</NavLink>{role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
    </nav>
    <div className="nav-actions">
      <button className="icon-button" aria-label="Search" onClick={() => navigate('/explore')}><Search size={19}/></button>
      <NavLink to={user ? (role === 'admin' ? '/admin' : '/auth') : '/auth'} className="nav-account" aria-label={user ? 'Account' : 'Sign in'}>{user ? <span className="avatar">{(user.name || user.email || 'U').slice(0, 1).toUpperCase()}</span> : <><UserRound size={17}/><span>Sign in</span></>}</NavLink>
    </div>
    <nav className="mobile-nav">
      <NavLink to="/" end><Home size={18}/><span>Home</span></NavLink>
      <NavLink to="/explore"><Compass size={18}/><span>Explore</span></NavLink>
      <NavLink to="/my-list"><Bookmark size={18}/><span>My List</span></NavLink>
      {role === 'admin' && <NavLink to="/admin"><ShieldCheck size={18}/><span>Admin</span></NavLink>}
    </nav>
  </header>
}
