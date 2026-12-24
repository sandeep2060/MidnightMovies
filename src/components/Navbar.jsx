import { useEffect, useState } from 'react'
import { Film, Search, Bookmark, Home, Compass, ShieldCheck, UserRound, LogOut, X } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { authClient } from '../lib/auth'

export default function Navbar() {
  const navigate = useNavigate()
  const { user, role, refresh } = useAuth()
  const [accountOpen, setAccountOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  useEffect(() => {
    if (!confirmOpen) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape' && !signingOut) setConfirmOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [confirmOpen, signingOut])
  async function confirmSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      const result = await authClient.signOut()
      if (result.error) throw new Error(result.error.message || 'Could not sign out.')
      await refresh()
      setConfirmOpen(false)
      setAccountOpen(false)
      navigate('/', { replace: true })
    } catch (cause) {
      setSignOutError(cause.message || 'Could not sign out. Please try again.')
    } finally { setSigningOut(false) }
  }
  return <header className="topbar">
    <NavLink to="/" className="brand"><span className="brand-mark"><Film size={19}/></span><span>midnight<span className="brand-accent">movies</span></span></NavLink>
    <nav className="desktop-nav">
      <NavLink to="/" end>Home</NavLink><NavLink to="/explore">Explore</NavLink><NavLink to="/my-list">My List</NavLink>{['admin', 'super_admin', 'content_editor', 'moderator'].includes(role) && <NavLink to="/admin">Admin</NavLink>}
    </nav>
    <div className="nav-actions">
      <button className="icon-button" aria-label="Search" onClick={() => navigate('/explore')}><Search size={19}/></button>
      {user ? <div className="account-menu-wrap"><button type="button" className="nav-account account-trigger" aria-label="Open profile menu" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><span className="avatar">{(user.name || user.email || 'U').slice(0, 1).toUpperCase()}</span></button>{accountOpen && <><button className="account-menu-dismiss" type="button" aria-label="Close profile menu" onClick={() => setAccountOpen(false)}/><div className="account-dropdown"><div className="account-dropdown-user"><span className="avatar">{(user.name || user.email || 'U').slice(0, 1).toUpperCase()}</span><span><b>{user.name || 'Midnight Movies user'}</b><small>{user.email}</small></span></div>{['admin', 'super_admin', 'content_editor', 'moderator'].includes(role) && <NavLink to="/admin" onClick={() => setAccountOpen(false)}>Open admin dashboard</NavLink>}<button type="button" className="account-signout" onClick={() => { setAccountOpen(false); setSignOutError(''); setConfirmOpen(true) }}><LogOut size={15}/> Sign out</button></div></>}</div> : <NavLink to="/auth" className="nav-account" aria-label="Sign in"><UserRound size={17}/><span>Sign in</span></NavLink>}
    </div>
    <nav className="mobile-nav">
      <NavLink to="/" end><Home size={18}/><span>Home</span></NavLink>
      <NavLink to="/explore"><Compass size={18}/><span>Explore</span></NavLink>
      <NavLink to="/my-list"><Bookmark size={18}/><span>My List</span></NavLink>
      {['admin', 'super_admin', 'content_editor', 'moderator'].includes(role) && <NavLink to="/admin"><ShieldCheck size={18}/><span>Admin</span></NavLink>}
    </nav>
    {confirmOpen && <div className="signout-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !signingOut) setConfirmOpen(false) }}><section className="signout-dialog" role="dialog" aria-modal="true" aria-labelledby="signout-title"><button type="button" className="signout-close" aria-label="Close confirmation" disabled={signingOut} onClick={() => setConfirmOpen(false)}><X size={17}/></button><div className="signout-icon"><LogOut size={20}/></div><span className="muted-kicker">ACCOUNT</span><h2 id="signout-title">Sign out?</h2><p>You can sign back in any time. Your saved list stays with your account.</p>{signOutError && <p className="signout-error" role="alert">{signOutError}</p>}<div className="signout-actions"><button type="button" className="button button-ghost" disabled={signingOut} onClick={() => setConfirmOpen(false)}>Stay signed in</button><button type="button" className="button button-primary" disabled={signingOut} onClick={confirmSignOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button></div></section></div>}
  </header>
}
