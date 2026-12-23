import { useMemo, useState } from 'react'
import { ArrowRight, CircleUserRound, Eye, EyeOff, Film, LoaderCircle, ShieldCheck, UserRound, UsersRound } from 'lucide-react'
import DateConverter from '@remotemerge/nepali-date-converter'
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
  const [phoneNumber, setPhoneNumber] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [gender, setGender] = useState('')
  const [birthCalendar, setBirthCalendar] = useState('AD')
  const [birthDate, setBirthDate] = useState('')
  const [bootstrapCode, setBootstrapCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const pairedBirthDate = useMemo(() => {
    if (!birthDate) return ''
    try {
      const converted = new DateConverter(birthDate)[birthCalendar === 'BS' ? 'toAd' : 'toBs']()
      return `${converted.year}-${String(converted.month).padStart(2, '0')}-${String(converted.date).padStart(2, '0')}`
    } catch {
      return ''
    }
  }, [birthCalendar, birthDate])

  function changeBirthCalendar(nextCalendar) {
    if (nextCalendar === birthCalendar) return
    if (!birthDate) {
      setBirthCalendar(nextCalendar)
      return
    }
    try {
      const converted = new DateConverter(birthDate)[birthCalendar === 'BS' ? 'toAd' : 'toBs']()
      setBirthDate(`${converted.year}-${String(converted.month).padStart(2, '0')}-${String(converted.date).padStart(2, '0')}`)
      setBirthCalendar(nextCalendar)
    } catch {
      setBirthCalendar(nextCalendar)
      setBirthDate('')
    }
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      if (!authConfigured) throw new Error('Neon Auth is not configured yet. Deploy the Neon services first.')
      let normalizedBirthDate
      if (mode === 'signup') {
        if (!gender || !birthDate) throw new Error('Choose a gender and enter your date of birth.')
        if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) throw new Error('Enter your contact number with country code, for example +9779812345678.')
        let date
        try {
          if (birthCalendar === 'BS') {
            const converted = new DateConverter(birthDate).toAd()
            date = `${converted.year}-${String(converted.month).padStart(2, '0')}-${String(converted.date).padStart(2, '0')}`
          } else {
            const parsed = new Date(`${birthDate}T00:00:00Z`)
            if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== birthDate) throw new Error()
            date = birthDate
          }
        } catch { throw new Error(`Enter a valid ${birthCalendar} date in YYYY-MM-DD format.`) }
        if (new Date(`${date}T00:00:00Z`) > new Date()) throw new Error('Date of birth cannot be in the future.')
        normalizedBirthDate = date
      }
      const result = mode === 'signup'
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password })
      if (result.error) throw new Error(result.error.message || 'Could not complete authentication.')
      if (mode === 'signup') await apiRequest('/profile', { method: 'POST', body: { gender, birthDate: normalizedBirthDate, birthCalendar, phoneNumber } })
      const nextUser = await refresh()
      navigate(nextUser ? (role === 'admin' ? '/admin' : '/') : '/', { replace: true })
    } catch (cause) {
      setMessage(cause instanceof TypeError && /fetch/i.test(cause.message)
        ? 'Could not reach Neon Auth. Check that this app domain is trusted in Neon Auth settings and that VITE_NEON_AUTH_URL is correct.'
        : cause.message || 'Something went wrong. Please try again.')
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
        {mode === 'signup' && <>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required/></label>
          <label>Contact number<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+9779812345678" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value.replace(/[\s()-]/g, ''))} aria-describedby="phone-number-help" required/></label>
          <p className="age-note" id="phone-number-help">Include the + sign and country code. Your number will be verified before phone sign-in is enabled.</p>
          <fieldset className="gender-field"><legend>Gender</legend><div className="gender-options">{[
            { value: 'male', label: 'Male', Icon: UserRound }, { value: 'female', label: 'Female', Icon: CircleUserRound }, { value: 'other', label: 'Other', Icon: UsersRound },
          ].map(({ value, label, Icon }) => <button type="button" key={value} className={`gender-option ${gender === value ? 'selected' : ''}`} aria-pressed={gender === value} onClick={() => setGender(value)}><Icon size={17}/>{label}</button>)}</div></fieldset>
          <div className="birth-date-heading"><label htmlFor="birth-date">Date of birth</label><select id="birth-calendar" aria-label="Birth date calendar" value={birthCalendar} onChange={(e) => changeBirthCalendar(e.target.value)}><option value="AD">AD</option><option value="BS">BS</option></select></div>
          <input id="birth-date" className="birth-date-input" aria-label={`Date of birth (${birthCalendar})`} type={birthCalendar === 'AD' ? 'date' : 'text'} inputMode={birthCalendar === 'BS' ? 'numeric' : undefined} autoComplete="bday" placeholder={birthCalendar === 'BS' ? 'YYYY-MM-DD (e.g. 2080-01-15)' : undefined} value={birthDate} onChange={(e) => {
            const value = e.target.value.replace(/[०-९]/g, (digit) => String('०१२३४५६७८९'.indexOf(digit))).replace(/[./|,]/g, '-').replace(/[^\d-]/g, '')
            setBirthDate(/^\d{8}$/.test(value) ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}` : value)
          }} required/>
          {pairedBirthDate && <p className="age-note">{birthCalendar === 'BS' ? 'AD' : 'BS'} equivalent: {pairedBirthDate}</p>}
          <p className="age-note">Your birth date is used to restrict 18+ titles to adult accounts.</p>
          <p className="age-note">Your approximate city and country may be estimated from your IP address for account administration. This can be inaccurate.</p>
        </>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required/></label>
        <label>Password<div className="password-wrap"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} required/><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((current) => !current)}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
        {message && <p className="form-message form-error">{message}</p>}
        {!authConfigured && <p className="form-message">Neon Auth will be ready after the Neon branch is deployed.</p>}
        <button className="button button-primary auth-submit" disabled={busy || !authConfigured}>{busy ? <LoaderCircle className="spin" size={16}/> : mode === 'signup' ? 'Create account' : 'Sign in'} <ArrowRight size={16}/></button>
      </form>
      <p className="auth-terms">By continuing, you agree to use Midnight Movies responsibly.</p>
    </section>
  </main>
}
