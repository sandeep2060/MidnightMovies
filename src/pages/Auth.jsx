import { useState } from 'react'
import { ArrowRight, Film, LoaderCircle, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { authClient } from '../lib/auth'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'

export default function Auth() {
  const navigate = useNavigate()
  const { user, role, refresh, authConfigured } = useAuth()
  const [mode, setMode] = useState('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [bootstrapCode, setBootstrapCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      if (!authConfigured) throw new Error('Neon Auth is not configured yet. Deploy the Neon services first.')
      const result = mode === 'signup'
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password })
      if (result.error) throw new Error(result.error.message || 'Could not complete authentication.')
      const nextUser = await refresh()
      navigate(nextUser ? (role === 'admin' ? '/admin' : '/') : '/', { replace: true })
    } catch (cause) {
      setMessage(cause.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function claimAdmin(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      await apiRequest('/admin/bootstrap', { method: 'POST', body: { token: bootstrapCode } })
      await refresh()
      navigate('/admin', { replace: true })
    } catch (cause) {
      setMessage(cause.message || 'Could not claim the admin role.')
    } finally {
      setBusy(false)
    }
  }

  if (user) return <main className="auth-page">
    <section className="auth-card auth-card-wide">
      <div className="auth-logo"><span className="brand-mark"><Film size={18}/></span><span>midnight<span className="brand-accent">movies</span></span></div>
      <span className="muted-kicker">ACCOUNT</span>
      <h1>Welcome back.</h1>
      <p className="auth-copy">Signed in as {user.email}. Your current role is <b>{role}</b>.</p>
      {role === 'admin' ? <Link className="button button-primary auth-submit" to="/admin">Open admin dashboard <ArrowRight size={16}/></Link> : <form className="auth-form" onSubmit={claimAdmin}>
        <div className="bootstrap-note"><ShieldCheck size={18}/><span>Use the one-time setup code from <code>.env.local</code> to make this first account the admin.</span></div>
        <label>One-time admin setup code<input value={bootstrapCode} onChange={(e) => setBootstrapCode(e.target.value)} required autoComplete="off"/></label>
        <button className="button button-primary auth-submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : 'Claim first admin role'}</button>
      </form>}
      {message && <p className="form-message form-error">{message}</p>}
      <button className="text-button" onClick={async () => { await authClient.signOut(); await refresh() }}>Sign out</button>
    </section>
  </main>

  return <main className="auth-page">
    <section className="auth-card">
      <Link to="/" className="auth-logo"><span className="brand-mark"><Film size={18}/></span><span>midnight<span className="brand-accent">movies</span></span></Link>
      <span className="muted-kicker">YOUR NEXT WATCH STARTS HERE</span>
      <h1>{mode === 'signup' ? 'Join the club.' : 'Welcome back.'}</h1>
      <p className="auth-copy">Save your list and keep your viewing activity in sync.</p>
      <div className="auth-tabs"><button className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setMessage('') }}>Sign in</button><button className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setMessage('') }}>Create account</button></div>
      <form className="auth-form" onSubmit={submit}>
        {mode === 'signup' && <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required/></label>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required/></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} required/></label>
        {message && <p className="form-message form-error">{message}</p>}
        {!authConfigured && <p className="form-message">Neon Auth will be ready after the Neon branch is deployed.</p>}
        <button className="button button-primary auth-submit" disabled={busy || !authConfigured}>{busy ? <LoaderCircle className="spin" size={16}/> : mode === 'signup' ? 'Create account' : 'Sign in'} <ArrowRight size={16}/></button>
      </form>
      <p className="auth-terms">By continuing, you agree to use Midnight Movies responsibly.</p>
    </section>
  </main>
}
