import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, ArrowUpDown, Ban, Bell, ChevronDown, ChevronLeft, ChevronRight, Clock3, Command, Copy, ExternalLink, Film, HardDrive, LayoutGrid, ListVideo, Menu, Moon, Plus, RefreshCw, Search, ShieldAlert, Sun, Table2, Tags, Trash2, Unlock, Upload, Users, UserRound, X } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import AdminCmsSection from './AdminCmsSection'
import AdminUploadCenter from './AdminUploadCenter'
import UploadDropzone from '../components/UploadDropzone'
import BulkMovieUpload from '../components/BulkMovieUpload'

const blankMovie = { title: '', type: 'Movie', year: '', rating: '', ageRating: '16+', genre: '', duration: '', poster: '', backdrop: '', video: '', trailer: '', castNames: '', crewNames: '', description: '', contentStatus: 'published', scheduledFor: '' }
const newMovieDraft = (canPublish) => ({ ...blankMovie, contentStatus: canPublish ? 'published' : 'draft' })
const matchingCategory = (value, categories) => categories.find((category) => category.toLowerCase() === String(value || '').trim().toLowerCase()) || ''
const parseGenres = (value) => {
  const seen = new Set()
  const list = []
  for (const part of String(value ?? '').split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(trimmed)
  }
  return list
}
const adminNavGroups = [
  { key: 'main', label: 'Main', items: [{ key: 'overview', label: 'Dashboard', to: '/admin', icon: Activity, permission: 'analytics.read' }] },
  { key: 'content', label: 'Content', items: [
    { key: 'content', label: 'Movies & series', to: '/admin/content', icon: Film, permission: 'catalog.read' },
    { key: 'upload', label: 'Upload center', to: '/admin/upload', icon: Upload, permission: 'media.manage' },
    { key: 'series', label: 'Seasons & episodes', to: '/admin/series', icon: ListVideo, permission: 'catalog.read' },
    { key: 'media', label: 'Media library', to: '/admin/media', icon: Upload, permission: 'media.manage' },
    { key: 'transcoding', label: 'Transcoding', to: '/admin/transcoding', icon: RefreshCw, permission: 'media.manage' },
  ] },
  { key: 'website', label: 'Website management', items: [{ key: 'homepage', label: 'Homepage builder', to: '/admin/homepage', icon: Activity, permission: 'homepage.manage' }] },
  { key: 'users', label: 'Users', items: [
    { key: 'users', label: 'User accounts', to: '/admin/users', icon: Users, permission: 'users.read' },
    { key: 'sessions', label: 'Watch sessions', to: '/admin/sessions', icon: Clock3, permission: 'analytics.read' },
  ] },
  { key: 'analytics', label: 'Analytics', items: [
    { key: 'analytics', label: 'Overview', to: '/admin/analytics', icon: Activity, permission: 'analytics.read' },
    { key: 'movie-reports', label: 'Movie reports', to: '/admin/movie-reports', icon: Film, permission: 'analytics.read' },
    { key: 'search-insights', label: 'Search insights', to: '/admin/search-insights', icon: Search, permission: 'analytics.read' },
  ] },
  { key: 'monetization', label: 'Monetization', items: [
    { key: 'plans', label: 'Plans', to: '/admin/plans', icon: Tags, permission: 'monetization.manage' },
    { key: 'subscriptions', label: 'Subscriptions', to: '/admin/subscriptions', icon: Users, permission: 'monetization.manage' },
    { key: 'ads', label: 'Ad placements', to: '/admin/ads', icon: ListVideo, permission: 'monetization.manage' },
  ] },
  { key: 'system', label: 'System', items: [
    { key: 'roles', label: 'Roles & permissions', to: '/admin/roles', icon: ShieldAlert, permission: 'roles.manage' },
    { key: 'audit', label: 'Audit log', to: '/admin/audit', icon: Clock3, permission: 'audit.read' },
  ] },
]
const minutes = (seconds) => `${Math.floor(Number(seconds || 0) / 60).toLocaleString()} min`
const watchTime = (seconds) => {
  const total = Math.max(0, Number(seconds || 0))
  return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m ${total % 60}s`
}
const dateTime = (value) => value ? new Date(value).toLocaleString() : 'Never'
const localDateTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? '' : new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const PAGE_SIZE = 12
const paginate = (items, page) => {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const current = Math.min(Math.max(1, page), pages)
  const start = (current - 1) * PAGE_SIZE
  return { page: current, pages, slice: items.slice(start, start + PAGE_SIZE), total: items.length, start }
}
const formatBytes = (bytes) => {
  const value = Number(bytes || 0)
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index += 1 }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`
}
function TablePager({ page, pages, total, start, onPage, label = 'records' }) {
  if (total <= PAGE_SIZE) return null
  return <div className="admin-pager"><span>Showing {start + 1}–{Math.min(start + PAGE_SIZE, total)} of {total.toLocaleString()} {label}</span><div className="button-row"><button type="button" className="table-action" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={14}/> Previous</button><span className="panel-badge">Page {page} / {pages}</span><button type="button" className="table-action" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next <ChevronRight size={14}/></button></div></div>
}
const exportCsv = (filename, rows) => {
  if (!rows.length) return
  const columns = Object.keys(rows[0])
  const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const csv = [columns.map(quote).join(','), ...rows.map((row) => columns.map((column) => quote(row[column])).join(','))].join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}

export default function Admin() {
  const { user, role, permissions = [], loading } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const activeSection = pathname.split('/')[2] || 'overview'
  const can = useCallback((permission) => role === 'admin' || role === 'super_admin' || permissions.includes('*') || permissions.includes(permission), [permissions, role])
  const availableNavGroups = useMemo(() => adminNavGroups.map((group) => ({ ...group, items: group.items.filter((item) => can(item.permission)) })).filter((group) => group.items.length), [can])
  const activeGroup = availableNavGroups.find((group) => group.items.some((item) => item.key === activeSection))?.key || availableNavGroups[0]?.key || 'main'
  const pageTitle = ({ overview: 'Overview', content: 'Movies & series', upload: 'Upload center', media: 'Media library', transcoding: 'Transcode jobs', series: 'Series manager', homepage: 'Homepage builder', plans: 'Subscription plans', subscriptions: 'User subscriptions', ads: 'Ad placements', roles: 'Role permissions', users: 'Users', analytics: 'Analytics', 'movie-reports': 'Movie viewing reports', 'search-insights': 'Search insights', sessions: 'Viewer sessions', audit: 'Audit log' })[activeSection] || 'Overview'
  const [analytics, setAnalytics] = useState(null)
  const [users, setUsers] = useState([])
  const [roleDrafts, setRoleDrafts] = useState({})
  const [sessions, setSessions] = useState([])
  const [movieReports, setMovieReports] = useState([])
  const [selectedReportMovieId, setSelectedReportMovieId] = useState('')
  const [movieReportViewers, setMovieReportViewers] = useState([])
  const [loadingMovieViewers, setLoadingMovieViewers] = useState(false)
  const [reportMovieFilter, setReportMovieFilter] = useState('')
  const [reportViewerFilter, setReportViewerFilter] = useState('')

  useEffect(() => {
    if (!selectedReportMovieId && movieReports.length) {
      setSelectedReportMovieId(String(movieReports[0].id))
    }
  }, [movieReports, selectedReportMovieId])

  useEffect(() => {
    if (activeSection !== 'movie-reports' || !selectedReportMovieId || !can('analytics.read')) {
      return
    }
    let cancelled = false
    setLoadingMovieViewers(true)
    apiRequest(`/admin/movie-reports?movieId=${encodeURIComponent(selectedReportMovieId)}`)
      .then((data) => {
        if (!cancelled) setMovieReportViewers(data.viewers || [])
      })
      .catch((err) => {
        if (!cancelled) {
          setMovieReportViewers([])
          setError(err.message || 'Unable to load movie viewers.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMovieViewers(false)
      })
    return () => { cancelled = true }
  }, [activeSection, selectedReportMovieId, can])
  const [searches, setSearches] = useState([])
  const [searchInsights, setSearchInsights] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [categories, setCategories] = useState([])
  const [catalog, setCatalog] = useState([])
  const [userFilter, setUserFilter] = useState('')
  const [catalogFilter, setCatalogFilter] = useState('')
  const [catalogType, setCatalogType] = useState('All')
  const [catalogGenre, setCatalogGenre] = useState('All')
  const [catalogAge, setCatalogAge] = useState('All')
  const [catalogStatus, setCatalogStatus] = useState('All')
  const [catalogPlayback, setCatalogPlayback] = useState('All')
  const [catalogSort, setCatalogSort] = useState('title')
  const [catalogView, setCatalogView] = useState('table')
  const [catalogPage, setCatalogPage] = useState(1)
  const [userPage, setUserPage] = useState(1)
  const [sessionPage, setSessionPage] = useState(1)
  const [sessionFilter, setSessionFilter] = useState('')
  const [auditPage, setAuditPage] = useState(1)
  const [auditFilter, setAuditFilter] = useState('')
  const [searchPage, setSearchPage] = useState(1)
  const [insightPage, setInsightPage] = useState(1)
  const [navOpen, setNavOpen] = useState(false)
  const [commandIndex, setCommandIndex] = useState(0)
  const [storage, setStorage] = useState(null)
  const [selectedMovies, setSelectedMovies] = useState([])
  const [globalSearch, setGlobalSearch] = useState('')
  const [commandOpen, setCommandOpen] = useState(false)
  const [commandQuery, setCommandQuery] = useState('')
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('midnightmovies-admin-theme') === 'light' ? 'light' : 'dark' } catch { return 'dark' }
  })
  const [collapsedGroups, setCollapsedGroups] = useState(() => {
    const defaults = adminNavGroups.map((group) => group.key).filter((key) => key !== activeGroup)
    try {
      const stored = JSON.parse(localStorage.getItem('midnightmovies-admin-collapsed-groups') || 'null')
      return Array.isArray(stored) ? stored.filter((key) => key !== activeGroup) : defaults
    } catch { return defaults }
  })
  const commandInputRef = useRef(null)
  const [period, setPeriod] = useState('30d')
  const [movie, setMovie] = useState(() => newMovieDraft(can('catalog.publish')))
  const [editingId, setEditingId] = useState(null)
  const [categoryName, setCategoryName] = useState('')
  const [categoryKind, setCategoryKind] = useState('genre')
  const [categoryMinimumAge, setCategoryMinimumAge] = useState('18')
  const [posterFile, setPosterFile] = useState(null)
  const [videoFile, setVideoFile] = useState(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    try { localStorage.setItem('midnightmovies-admin-theme', theme) } catch {}
  }, [theme])
  useEffect(() => {
    try { localStorage.setItem('midnightmovies-admin-collapsed-groups', JSON.stringify(collapsedGroups)) } catch {}
  }, [collapsedGroups])
  useEffect(() => {
    setCollapsedGroups((current) => current.filter((key) => key !== activeGroup))
  }, [activeGroup])
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandQuery(globalSearch)
        setCommandOpen(true)
        setQuickAddOpen(false); setActivityOpen(false); setProfileOpen(false)
      } else if (event.key === 'Escape') {
        setCommandOpen(false); setQuickAddOpen(false); setActivityOpen(false); setProfileOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [globalSearch])
  useEffect(() => {
    if (commandOpen) commandInputRef.current?.focus()
  }, [commandOpen])
  useEffect(() => { setCommandIndex(0) }, [commandQuery, commandOpen])
  useEffect(() => { setNavOpen(false) }, [pathname])
  useEffect(() => { setCatalogPage(1) }, [catalogFilter, catalogType, catalogGenre, catalogAge, catalogStatus, catalogSort, catalogPlayback])
  useEffect(() => { setUserPage(1) }, [userFilter])
  useEffect(() => { setSessionPage(1) }, [sessionFilter])
  useEffect(() => { setAuditPage(1) }, [auditFilter])

  useEffect(() => {
    const requestedPage = adminNavGroups.flatMap((group) => group.items).find((item) => item.key === activeSection)
    if (can('admin.access') && requestedPage && !can(requestedPage.permission)) {
      navigate(availableNavGroups[0]?.items[0]?.to || '/', { replace: true })
    }
  }, [activeSection, availableNavGroups, can, navigate])

  const load = useCallback(async () => {
    setLoadingData(true)
    setError('')
    try {
      const requests = [
        ['analytics', can('analytics.read'), `/admin/analytics?period=${period}`],
        ['users', can('users.read'), '/admin/users'],
        ['sessions', can('analytics.read'), '/admin/viewing-sessions'],
        ['movieReports', can('analytics.read'), '/admin/movie-reports'],
        ['searches', can('analytics.read'), '/admin/searches'],
        ['searchInsights', can('analytics.read'), '/admin/search-insights'],
        ['audit', can('audit.read'), '/admin/audit-logs'],
        ['categories', can('catalog.read'), '/admin/categories'],
        ['movies', can('catalog.read'), '/admin/movies'],
      ].filter(([, allowed]) => allowed)
      const settled = await Promise.allSettled(requests.map(([, , path]) => apiRequest(path)))
      const results = Object.fromEntries(requests.map(([key], index) => [key, settled[index].status === 'fulfilled' ? settled[index].value : null]))
      const failed = settled.find((item) => item.status === 'rejected')
      if (failed) throw failed.reason
      if (results.analytics) setAnalytics(results.analytics)
      if (results.users) setUsers(results.users.users || [])
      if (results.sessions) setSessions(results.sessions.sessions || [])
      if (results.movieReports) setMovieReports(results.movieReports.movies || [])
      if (results.searches) setSearches(results.searches.searches || [])
      if (results.searchInsights) setSearchInsights(results.searchInsights.searches || [])
      if (results.audit) setAuditLogs(results.audit.logs || [])
      const nextCategories = results.categories?.categories || []
      setCategories(nextCategories)
      const types = nextCategories.filter((category) => category.kind === 'type').map((category) => category.name)
      const genres = nextCategories.filter((category) => category.kind === 'genre').map((category) => category.name)
      const ageRatings = nextCategories.filter((category) => category.kind === 'age').map((category) => category.name)
      setMovie((current) => ({
        ...current,
        type: matchingCategory(current.type, types) || types[0] || '',
        genre: current.genre ? parseGenres(current.genre).map((g) => matchingCategory(g, genres)).filter(Boolean).join(', ') : '',
        ageRating: matchingCategory(current.ageRating, ageRatings) || ageRatings[0] || '',
      }))
      if (results.movies) setCatalog(results.movies.movies || [])
      if (can('media.manage')) {
        apiRequest('/admin/storage/usage').then(setStorage).catch(() => setStorage(null))
      }
    } catch (cause) { setError(cause.message || 'Could not load admin data.') }
    finally { setLoadingData(false) }
  }, [can, period])

  useEffect(() => { if (can('admin.access')) load() }, [can, load])

  const chart = useMemo(() => {
    const entries = analytics?.daily ?? []
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (13 - i))
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return entries.find((entry) => String(entry.day).slice(0, 10) === key) ?? { day: key, views: 0, active_seconds: 0 }
    })
    return { days, max: Math.max(1, ...days.map((day) => Number(day.views))) }
  }, [analytics])

  async function publishMovie(event) {
    event.preventDefault()
    setBusy(true); setNotice(''); setError('')
    try {
      let poster = movie.poster.trim()
      if (posterFile) {
        const formData = new FormData(); formData.append('file', posterFile)
        poster = (await apiRequest('/admin/posters', { method: 'POST', formData })).url
      }
      let video = movie.video.trim()
      if (videoFile) {
        if (!videoFile.size) throw new Error('The selected video file is empty.')
        const contentType = videoFile.type || 'video/mp4'
        const upload = await apiRequest('/admin/videos/start', { method: 'POST', body: { filename: videoFile.name, contentType, sizeBytes: videoFile.size } })
        const partSize = 8 * 1024 * 1024
        const parts = []
        try {
          const count = Math.ceil(videoFile.size / partSize)
          for (let index = 0; index < count; index += 1) {
            const chunk = videoFile.slice(index * partSize, Math.min((index + 1) * partSize, videoFile.size))
            const { signedUrl } = await apiRequest('/admin/videos/sign-part', { method: 'POST', body: { key: upload.key, uploadId: upload.uploadId, provider: upload.provider, partNumber: index + 1 } })
            const response = await fetch(signedUrl, { method: 'PUT', body: chunk })
            if (!response.ok) throw new Error(`Storage rejected video part ${index + 1} (${response.status}).`)
            const etag = response.headers.get('etag')
            if (!etag) throw new Error('Storage did not return an upload ETag. Check that the bucket exposes the ETag response header.')
            parts.push({ partNumber: index + 1, etag })
            setUploadProgress(Math.round(((index + 1) / count) * 100))
          }
          video = (await apiRequest('/admin/videos/complete', { method: 'POST', body: { key: upload.key, uploadId: upload.uploadId, provider: upload.provider, parts } })).url
        } catch (cause) {
          await apiRequest('/admin/videos/abort', { method: 'POST', body: { key: upload.key, uploadId: upload.uploadId, provider: upload.provider } }).catch(() => {})
          throw cause
        }
      }
      const body = { ...movie, video, year: movie.year === '' ? null : Number(movie.year), rating: movie.rating === '' ? null : Number(movie.rating), poster, scheduledFor: movie.scheduledFor ? new Date(movie.scheduledFor).toISOString() : null }
      const saved = editingId
        ? await apiRequest(`/admin/movies/${editingId}`, { method: 'PUT', body })
        : await apiRequest('/admin/movies', { method: 'POST', body })
      setNotice(saved.movie.content_status === 'published' ? `${saved.movie.title} is published in the catalog.` : `${saved.movie.title} was saved as ${saved.movie.content_status}.`)
      setMovie(newMovieDraft(can('catalog.publish'))); setEditingId(null); setPosterFile(null); setVideoFile(null); setUploadProgress(0)
      window.dispatchEvent(new Event('movies-updated'))
      await load()
    } catch (cause) { setError(cause.message || 'Could not save this title.') }
    finally { setBusy(false); setUploadProgress(0) }
  }

  async function deleteMovie(item) {
    if (!window.confirm(`Delete “${item.title}” from the catalog?`)) return
    try {
      await apiRequest(`/admin/movies/${item.id}`, { method: 'DELETE' })
      setNotice(`${item.title} was deleted.`); window.dispatchEvent(new Event('movies-updated')); await load()
    } catch (cause) { setError(cause.message || 'Could not delete this title.') }
  }

  async function duplicateMovie(item) {
    if (!can('catalog.write')) return
    if (!window.confirm(`Duplicate “${item.title}” as a private draft?`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      await apiRequest('/admin/movies', { method: 'POST', body: {
        title: `${item.title} (copy)`.slice(0, 180),
        type: item.type || '',
        year: item.year,
        rating: item.rating,
        ageRating: item.age_rating || '',
        genre: item.genre || '',
        duration: item.duration || '',
        poster: item.poster || '',
        backdrop: item.backdrop || '',
        video: item.video || '',
        trailer: item.trailer || '',
        castNames: item.cast_names || '',
        crewNames: item.crew_names || '',
        description: item.description || '',
        contentStatus: 'draft',
        scheduledFor: null,
      } })
      setNotice(`${item.title} was duplicated as a draft.`)
      setCatalogStatus('draft')
      window.dispatchEvent(new Event('movies-updated'))
      await load()
    } catch (cause) { setError(cause.message || 'Could not duplicate this title.') }
    finally { setBusy(false) }
  }

  function editMovie(item) {
    setMovie({ title: item.title, type: item.type || '', year: item.year == null ? '' : String(item.year), rating: item.rating == null ? '' : String(item.rating), ageRating: item.age_rating || '', genre: item.genre || '', duration: item.duration || '', poster: item.poster || '', backdrop: item.backdrop || '', video: item.video || '', trailer: item.trailer || '', castNames: item.cast_names || '', crewNames: item.crew_names || '', description: item.description || '', contentStatus: item.content_status || 'published', scheduledFor: localDateTime(item.scheduled_for) })
    setEditingId(item.id)
    setPosterFile(null)
    setVideoFile(null)
    window.setTimeout(() => document.querySelector('.publish-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40)
  }

  async function deleteSelectedMovies() {
    const selected = catalog.filter((item) => selectedMovies.includes(item.id))
    if (!selected.length || !window.confirm(`Delete ${selected.length} selected title${selected.length === 1 ? '' : 's'}? This cannot be undone.`)) return
    setBusy(true); setError('')
    try {
      for (const item of selected) await apiRequest(`/admin/movies/${item.id}`, { method: 'DELETE' })
      setSelectedMovies([]); setNotice(`${selected.length} title${selected.length === 1 ? '' : 's'} deleted.`)
      window.dispatchEvent(new Event('movies-updated')); await load()
    } catch (cause) { setError(cause.message || 'Could not delete selected titles.') }
    finally { setBusy(false) }
  }

  const visibleCatalog = useMemo(() => catalog
    .filter((item) => catalogType === 'All' || item.type === catalogType)
    .filter((item) => catalogGenre === 'All' || parseGenres(item.genre).some((g) => g.toLowerCase() === catalogGenre.toLowerCase()))
    .filter((item) => catalogAge === 'All' || item.age_rating === catalogAge)
    .filter((item) => catalogStatus === 'All' || (item.content_status || 'published') === catalogStatus)
    .filter((item) => catalogPlayback === 'All' || (catalogPlayback === 'ready' ? Boolean(item.video) : catalogPlayback === 'missing-live' ? ['published', 'scheduled'].includes(item.content_status || 'published') && !item.video : !item.video))
    .filter((item) => `${item.id} ${item.title} ${item.genre} ${item.year}`.toLowerCase().includes(catalogFilter.toLowerCase().trim()))
    .sort((a, b) => catalogSort === 'year' ? Number(b.year) - Number(a.year) : catalogSort === 'rating' ? Number(b.rating) - Number(a.rating) : a.title.localeCompare(b.title)),
  [catalog, catalogAge, catalogFilter, catalogGenre, catalogPlayback, catalogSort, catalogStatus, catalogType])
  const catalogPageData = paginate(visibleCatalog, catalogPage)
  const attention = useMemo(() => ({
    missingPlayback: catalog.filter((item) => ['published', 'scheduled'].includes(item.content_status || 'published') && !item.video).length,
    drafts: catalog.filter((item) => (item.content_status || 'published') === 'draft').length,
    scheduled: catalog.filter((item) => item.content_status === 'scheduled').length,
    archived: catalog.filter((item) => item.content_status === 'archived').length,
  }), [catalog])

  const commandResults = useMemo(() => {
    const query = commandQuery.trim().toLocaleLowerCase()
    const pages = availableNavGroups.flatMap((group) => group.items.map((item) => ({ ...item, kind: 'page', groupLabel: group.label })))
      .filter((item) => !query || `${item.label} ${item.groupLabel}`.toLocaleLowerCase().includes(query))
      .slice(0, 8)
    const titles = catalog.filter((item) => !query || `${item.id} ${item.title} ${item.genre} ${item.year}`.toLocaleLowerCase().includes(query))
      .slice(0, 6).map((item) => ({ kind: 'title', id: item.id, label: item.title, detail: `#${item.id} · ${item.type} · ${item.year}` }))
    return [...pages, ...titles]
  }, [availableNavGroups, catalog, commandQuery])

  function chooseCommandResult(result) {
    setCommandOpen(false)
    if (result.kind === 'title') {
      setGlobalSearch(result.label)
      setCatalogFilter(result.label)
      navigate('/admin/content')
      return
    }
    navigate(result.to)
  }

  async function saveCategory(event) {
    event.preventDefault()
    try { await apiRequest('/admin/categories', { method: 'POST', body: { name: categoryName, kind: categoryKind, minimumAge: Number(categoryMinimumAge) } }); setCategoryName(''); setNotice('Category created.'); await load() }
    catch (cause) { setError(cause.message || 'Could not create category.') }
  }

  async function deleteCategory(category) {
    if (!window.confirm(`Delete category “${category.name}”? Categories used by titles cannot be deleted.`)) return
    try { await apiRequest(`/admin/categories/${category.kind}/${encodeURIComponent(category.name)}`, { method: 'DELETE' }); setNotice('Category deleted.'); await load() }
    catch (cause) { setError(cause.message || 'Could not delete category.') }
  }

  async function setBlocked(person) {
    const action = person.blocked ? 'unblock' : 'block'
    if (!window.confirm(`${action === 'block' ? 'Block' : 'Unblock'} ${person.name || person.email}?`)) return
    try { await apiRequest(`/admin/users/${person.user_id}/${action}`, { method: 'POST', body: {} }); setNotice(`${person.email} was ${action}ed.`); await load() }
    catch (cause) { setError(cause.message || `Could not ${action} this user.`) }
  }

  async function setUserRole(person) {
    const nextRole = roleDrafts[person.user_id] || person.role
    if (nextRole === person.role) return
    if (!window.confirm(`Change ${person.name || person.email} from ${person.role} to ${nextRole}? This changes their admin access immediately.`)) return
    try {
      await apiRequest(`/admin/users/${person.user_id}/role`, { method: 'PUT', body: { role: nextRole } })
      setRoleDrafts((drafts) => { const next = { ...drafts }; delete next[person.user_id]; return next })
      setNotice(`${person.email} is now ${nextRole}.`)
      await load()
    } catch (cause) { setError(cause.message || 'Could not update this user role.') }
  }

  if (loading) return <main className="page-content inner-page admin-page"><p>Checking your admin access…</p></main>
  if (!user) return <main className="page-content inner-page admin-page"><div className="admin-denied"><ShieldAlert size={25}/><h1>Sign in required</h1><p>Sign in with an admin account to open the dashboard.</p><Link className="button button-primary" to="/auth">Sign in</Link></div></main>
  if (!can('admin.access')) return <main className="page-content inner-page admin-page"><div className="admin-denied"><ShieldAlert size={25}/><h1>Admin access required</h1><p>This account does not have permission to open the admin panel.</p><Link className="button button-ghost" to="/">Back to Midnight Movies</Link></div></main>

  const summary = analytics?.summary ?? { movies: 0, series: 0, published_titles: 0, draft_titles: 0, scheduled_titles: 0, archived_titles: 0, registered_users: 0, viewers: 0, views: 0, active_sessions: 0, active_seconds: 0 }
  const shownUsers = users.filter((person) => `${person.name} ${person.email} ${person.phone_number} ${person.location} ${person.role}`.toLowerCase().includes(userFilter.toLowerCase()))
  const userPageData = paginate(shownUsers, userPage)
  const shownSessions = sessions.filter((session) => `${session.movie_title} ${session.name} ${session.email}`.toLowerCase().includes(sessionFilter.toLowerCase().trim()))
  const sessionPageData = paginate(shownSessions, sessionPage)
  const shownAudit = auditLogs.filter((entry) => `${entry.action} ${entry.actor_name} ${entry.actor_email} ${entry.target_type} ${entry.target_id}`.toLowerCase().includes(auditFilter.toLowerCase().trim()))
  const auditPageData = paginate(shownAudit, auditPage)
  const insightPageData = paginate(searchInsights, insightPage)
  const searchPageData = paginate(searches, searchPage)
  const requiresPublicMetadata = movie.contentStatus === 'published' || movie.contentStatus === 'scheduled'
  return <div className="admin-workspace" data-theme={theme}>
    {navOpen && <button type="button" className="admin-nav-backdrop" aria-label="Close navigation" onClick={() => setNavOpen(false)}/>}
    <aside className={`admin-sidebar${navOpen ? ' is-open' : ''}`}>
      <Link className="admin-sidebar-brand" to="/"><span className="brand-mark"><Film size={17}/></span><span>midnight<span className="brand-accent">movies</span></span></Link>
      <span className="admin-nav-label">CONTROL CENTER</span>
      <nav aria-label="Admin navigation">
        {availableNavGroups.map((group) => {
          const collapsed = collapsedGroups.includes(group.key)
          return <section className="admin-nav-group" key={group.key}>
            <button type="button" className="admin-nav-group-toggle" aria-expanded={!collapsed} onClick={() => setCollapsedGroups((current) => collapsed ? current.filter((key) => key !== group.key) : [...current, group.key])}>
              <span>{group.label}</span><ChevronDown size={13} className={collapsed ? 'collapsed' : ''}/>
            </button>
            {!collapsed && <div className="admin-nav-group-items">{group.items.map((item) => {
              const Icon = item.icon
              return <NavLink key={item.key} end={item.key === 'overview'} to={item.to}><Icon size={15}/>{item.label}</NavLink>
            })}</div>}
          </section>
        })}
      </nav>
      <div className="admin-sidebar-bottom"><span className="admin-sidebar-status"><span className="admin-live-dot"/> Neon CMS</span><span className="admin-sidebar-role">{role.replaceAll('_', ' ')}</span></div>
    </aside>
    <main className="admin-main">
      <div className="admin-topline">
        <div className="admin-topline-title"><button type="button" className="admin-nav-toggle" aria-label="Open navigation" aria-expanded={navOpen} onClick={() => setNavOpen(true)}><Menu size={16}/></button><span><span className="admin-breadcrumb">CONTROL CENTER /</span> {pageTitle}</span></div>
        <div className="admin-top-actions">
          <label className="admin-global-search"><Search size={14}/><input aria-label="Search admin catalog" value={globalSearch} onChange={(event) => { setGlobalSearch(event.target.value); setCatalogFilter(event.target.value) }} onKeyDown={(event) => { if (event.key === 'Enter') navigate('/admin/content') }} placeholder="Find title or ID"/><kbd>Ctrl K</kbd></label>
          {(can('catalog.write') || can('media.manage') || can('homepage.manage') || can('monetization.manage')) && <div className="admin-menu-wrap">
            <button type="button" className="button button-primary admin-quick-upload" aria-expanded={quickAddOpen} onClick={() => { setQuickAddOpen((open) => !open); setActivityOpen(false); setProfileOpen(false) }}><Plus size={14}/> Quick add</button>
            {quickAddOpen && <div className="admin-popover admin-quick-menu"><strong>Quick add</strong>
              {can('catalog.write') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/content'); window.setTimeout(() => document.querySelector('.publish-panel')?.scrollIntoView({ behavior: 'smooth' }), 100) }}><Film size={14}/> Movie or series</button>}
              {can('catalog.write') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/series') }}><ListVideo size={14}/> Season or episode</button>}
              {can('media.manage') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/upload') }}><Upload size={14}/> Upload video</button>}
              {can('media.manage') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/media') }}><Upload size={14}/> Media asset</button>}
              {can('homepage.manage') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/homepage') }}><Activity size={14}/> Homepage row</button>}
              {can('monetization.manage') && <button type="button" onClick={() => { setQuickAddOpen(false); navigate('/admin/plans') }}><Tags size={14}/> Subscription plan</button>}
            </div>}
          </div>}
          {busy && videoFile && <span className="admin-upload-status" role="status">Video upload · {uploadProgress}%</span>}
          {can('audit.read') && <div className="admin-menu-wrap">
            <button type="button" className="admin-icon-action" aria-label="Recent admin activity" aria-expanded={activityOpen} onClick={() => { setActivityOpen((open) => !open); setQuickAddOpen(false); setProfileOpen(false) }}><Bell size={16}/>{auditLogs.length > 0 && <i/>}</button>
            {activityOpen && <div className="admin-popover admin-activity-menu"><div className="admin-popover-heading"><strong>Recent admin activity</strong><NavLink to="/admin/audit" onClick={() => setActivityOpen(false)}>View log</NavLink></div>
              {auditLogs.slice(0, 8).map((entry) => <article className="admin-activity-item" key={entry.id}><b>{entry.action.replaceAll('.', ' ')}</b><span>{entry.target_type}{entry.target_id ? ` · ${entry.target_id}` : ''}</span><small>{entry.actor_name || entry.actor_email || 'Administrator'} · {dateTime(entry.created_at)}</small></article>)}
              {!auditLogs.length && <p className="admin-popover-empty">No admin activity has been recorded yet.</p>}
            </div>}
          </div>}
          <button type="button" className="admin-icon-action" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={16}/> : <Moon size={16}/>}</button>
          <div className="admin-menu-wrap">
            <button type="button" className="admin-profile-trigger" aria-expanded={profileOpen} onClick={() => { setProfileOpen((open) => !open); setQuickAddOpen(false); setActivityOpen(false) }}><span className="admin-profile-avatar"><UserRound size={15}/></span><span>{user.name || user.email}</span><ChevronDown size={13}/></button>
            {profileOpen && <div className="admin-popover admin-profile-menu"><strong>{user.name || 'Administrator'}</strong><small>{user.email}</small><span className="admin-profile-role">{role.replaceAll('_', ' ')}</span><Link to="/" onClick={() => setProfileOpen(false)}><ExternalLink size={14}/> Open public site</Link>{can('audit.read') && <Link to="/admin/audit" onClick={() => setProfileOpen(false)}><Clock3 size={14}/> Admin activity</Link>}</div>}
          </div>
          <button className="button button-ghost admin-refresh" onClick={load} disabled={loadingData}><RefreshCw size={15} className={loadingData ? 'spin' : ''}/> Refresh</button>
        </div>
      </div>
    <div className="admin-heading"><div><span className="muted-kicker">MIDNIGHT MOVIES / CONTROL ROOM</span><h1>{pageTitle}<span className="red-period">.</span></h1><p>Welcome back, {user.name || user.email}. Systematic overview of your {pageTitle.toLowerCase()} workspace.</p></div><div className="admin-heading-meta">{can('catalog.read') && <span className="panel-badge">{catalog.length.toLocaleString()} titles</span>}{can('users.read') && <span className="panel-badge">{users.length.toLocaleString()} users</span>}{can('analytics.read') && <span className="panel-badge">Period: {period}</span>}</div></div>
    {error && <div className="admin-alert error">{error}</div>}{notice && <div className="admin-alert success">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={14}/></button></div>}
    {activeSection === 'overview' && (<div id="admin-overview">
      <div className="admin-stats-group">
        <div className="admin-stats-group-header"><h3>Catalog health</h3><span className="panel-badge">{Number(summary.movies) + Number(summary.series)} total titles</span></div>
        <section className="admin-stats">
          <article className="admin-stat tone-accent"><span><Film size={16}/> Movies</span><strong>{Number(summary.movies).toLocaleString()}</strong><small>feature films</small></article>
          <article className="admin-stat tone-blue"><span><ListVideo size={16}/> Series</span><strong>{Number(summary.series).toLocaleString()}</strong><small>episodic shows</small></article>
          <article className="admin-stat tone-green"><span><Film size={16}/> Published</span><strong>{Number(summary.published_titles).toLocaleString()}</strong><small>live in public catalog</small></article>
          <article className="admin-stat"><span><Clock3 size={16}/> Drafts</span><strong>{Number(summary.draft_titles).toLocaleString()}</strong><small>private in studio</small></article>
          <article className="admin-stat tone-blue"><span><Clock3 size={16}/> Scheduled</span><strong>{Number(summary.scheduled_titles).toLocaleString()}</strong><small>queued for release</small></article>
          <article className="admin-stat tone-amber"><span><Film size={16}/> Archived</span><strong>{Number(summary.archived_titles).toLocaleString()}</strong><small>hidden from catalog</small></article>
        </section>
      </div>
      <div className="admin-stats-group">
        <div className="admin-stats-group-header"><h3>Audience &amp; streaming</h3><span className="panel-badge">Last {period}</span></div>
        <section className="admin-stats admin-stats-audience">
          <article className="admin-stat tone-blue"><span><Users size={16}/> Registered users</span><strong>{Number(summary.registered_users).toLocaleString()}</strong><small>Neon Auth accounts</small></article>
          <article className="admin-stat tone-green"><span><Users size={16}/> Active viewers</span><strong>{Number(summary.viewers).toLocaleString()}</strong><small>unique in period</small></article>
          <article className="admin-stat tone-accent"><span><Activity size={16}/> Preview opens</span><strong>{Number(summary.views).toLocaleString()}</strong><small>title page sessions</small></article>
          <article className="admin-stat tone-green"><span><Clock3 size={16}/> Active sessions</span><strong>{Number(summary.active_sessions).toLocaleString()}</strong><small>heartbeat in last 5m</small></article>
          <article className="admin-stat tone-accent is-highlight"><span><Clock3 size={16}/> Total watch time</span><strong>{watchTime(summary.active_seconds)}</strong><small>cumulative in period</small></article>
        </section>
      </div>
      {can('catalog.read') && <section className="admin-panel admin-attention">
        <div className="panel-heading"><div><span className="muted-kicker">WORK QUEUE</span><h2>Needs attention</h2><p>Counts come from the titles already loaded in this studio. Open a queue to filter the catalog.</p></div></div>
        <div className="admin-attention-grid">
          <button type="button" onClick={() => { setCatalogStatus('draft'); setCatalogPlayback('All'); navigate('/admin/content') }}><AlertTriangle size={16}/><strong>{attention.drafts}</strong><span>Drafts waiting in the studio</span></button>
          <button type="button" onClick={() => { setCatalogStatus('All'); setCatalogPlayback('missing-live'); navigate('/admin/content') }}><Film size={16}/><strong>{attention.missingPlayback}</strong><span>Live or scheduled titles missing playback</span></button>
          <button type="button" onClick={() => { setCatalogStatus('scheduled'); setCatalogPlayback('All'); navigate('/admin/content') }}><Clock3 size={16}/><strong>{attention.scheduled}</strong><span>Scheduled releases</span></button>
          <button type="button" onClick={() => { setCatalogStatus('archived'); setCatalogPlayback('All'); navigate('/admin/content') }}><Tags size={16}/><strong>{attention.archived}</strong><span>Archived titles</span></button>
          {can('media.manage') && <button type="button" onClick={() => navigate('/admin/upload')}><HardDrive size={16}/><strong>{storage ? formatBytes(storage.totalAvailableBytes) : '—'}</strong><span>{storage?.preferredProvider ? `Preferred storage · ${storage.preferredProvider}` : 'Storage capacity'}</span></button>}
        </div>
      </section>}
    </div>)}

    {(activeSection === 'overview' || activeSection === 'analytics') && (    <div className="admin-columns" id="admin-analytics">
      <section className="admin-panel analytics-panel"><div className="panel-heading"><div><span className="muted-kicker">VIEWING PREVIEW SESSIONS</span><h2>Activity trend</h2></div><div className="button-row"><select className="admin-period" aria-label="Analytics date range" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="90d">90 days</option></select><span className="panel-badge">{Number(summary.views).toLocaleString()} opens</span></div></div>
        <div className="activity-chart" role="img" aria-label="Viewing sessions by day for the last 14 days">{chart.days.map((day) => <div className="chart-column" key={day.day} title={`${day.day}: ${day.views} sessions`}><span className="chart-value">{day.views || ''}</span><div className="chart-track"><i style={{ height: `${Math.max(Number(day.views) ? 8 : 2, Number(day.views) / chart.max * 100)}%` }}/></div><small>{new Date(`${day.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 1)}</small></div>)}</div>
      </section>
      <section className="admin-panel"><div className="panel-heading"><div><span className="muted-kicker">AUDIENCE FAVORITES</span><h2>Most watched</h2></div></div>
        {analytics?.popular?.length ? <div className="popular-list">{analytics.popular.slice(0, 6).map((item, index) => <article className="popular-row" key={item.id}><b className="popular-rank">{String(index + 1).padStart(2, '0')}</b><img src={item.poster} alt=""/><div className="popular-title"><strong>{item.title}</strong><small>{item.viewers} viewers · {item.views} sessions</small></div><span className="popular-minutes">{minutes(item.active_seconds)}</span></article>)}</div> : <p className="admin-empty">Viewing activity will appear here once signed-in viewers open a title.</p>}
      </section>
    </div>)}

    {activeSection === 'users' && (    <section className="admin-panel" id="admin-users"><div className="panel-heading"><div><span className="muted-kicker">ACCOUNT DIRECTORY</span><h2>Users</h2><p>Account names, email, profile details, approximate location and latest session activity.</p></div><div className="button-row"><button type="button" className="table-action" onClick={() => exportCsv('users.csv', shownUsers)}>Export CSV</button><span className="panel-badge">{users.length} accounts</span></div></div>
      <label className="admin-filter"><Search size={15}/><input value={userFilter} onChange={(event) => setUserFilter(event.target.value)} placeholder="Filter users by name, email, phone, location, or role"/></label>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Registered</th><th>Sessions</th><th>Watchlist</th><th>Gender</th><th>Phone</th><th>Approx. location</th><th>Last login</th><th>Role</th><th>Status</th>{can('roles.manage') && <th>Role action</th>}{can('users.moderate') && <th>Account action</th>}</tr></thead><tbody>{userPageData.slice.map((person) => { const roleDraft = roleDrafts[person.user_id] ?? person.role; return <tr key={person.user_id}><td>{person.name || '—'}</td><td>{person.email}</td><td>{dateTime(person.created_at)}</td><td>{person.session_count}</td><td>{person.watchlist_count}</td><td>{person.gender || '—'}</td><td>{person.phone_number || '—'}</td><td>{person.location || 'Unknown'}</td><td>{dateTime(person.last_login)}</td><td>{can('roles.manage') && person.user_id !== user.id ? <select aria-label={`Role for ${person.email}`} value={roleDraft} onChange={(event) => setRoleDrafts((drafts) => ({ ...drafts, [person.user_id]: event.target.value }))}><option value="viewer">Viewer</option><option value="content_editor">Content editor</option><option value="moderator">Moderator</option><option value="admin">Admin</option><option value="super_admin">Super admin</option></select> : <span className={`role-pill ${person.role}`}>{person.role.replaceAll('_', ' ')}</span>}</td><td><span className={`role-pill ${person.blocked ? 'blocked' : 'active'}`}>{person.blocked ? 'Blocked' : 'Active'}</span></td>{can('roles.manage') && <td>{person.user_id === user.id ? 'Current account' : <button className="table-action" disabled={roleDraft === person.role} onClick={() => setUserRole(person)}>Save role</button>}</td>}{can('users.moderate') && <td>{['admin', 'super_admin'].includes(person.role) ? 'Protected' : <button className="table-action" onClick={() => setBlocked(person)}>{person.blocked ? <Unlock size={13}/> : <Ban size={13}/>} {person.blocked ? 'Unblock' : 'Block'}</button>}</td>}</tr> })}{!shownUsers.length && <tr><td colSpan={can('roles.manage') && can('users.moderate') ? 13 : can('roles.manage') || can('users.moderate') ? 12 : 11}>No accounts match this filter.</td></tr>}</tbody></table></div>
      <TablePager page={userPageData.page} pages={userPageData.pages} total={userPageData.total} start={userPageData.start} onPage={setUserPage} label="accounts"/>
      <p className="admin-footnote">Passwords are never shown or stored in this dashboard. Account authentication remains managed by Neon.</p>
    </section>)}

    {activeSection === 'sessions' && (    <section className="admin-panel" id="admin-sessions"><div className="panel-heading"><div><span className="muted-kicker">PER TITLE</span><h2>Viewer watch sessions</h2></div><div className="button-row"><button type="button" className="table-action" onClick={() => exportCsv('sessions.csv', sessions)}>Export CSV</button><span className="panel-badge">{sessions.length} recent sessions</span></div></div>
      <label className="admin-filter"><Search size={15}/><input value={sessionFilter} onChange={(event) => setSessionFilter(event.target.value)} placeholder="Filter by title, viewer, or email"/></label>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Movie / series</th><th>User</th><th>Email</th><th>Gender</th><th>Watch time</th><th>Started</th><th>Ended</th></tr></thead><tbody>{sessionPageData.slice.map((session) => <tr key={session.id}><td>{session.movie_title}</td><td>{session.name || 'Unknown user'}</td><td>{session.email || '—'}</td><td>{session.gender || '—'}</td><td>{watchTime(session.active_seconds)}</td><td>{dateTime(session.started_at)}</td><td>{dateTime(session.ended_at)}</td></tr>)}{!shownSessions.length && <tr><td colSpan="7">No watch sessions match this filter.</td></tr>}</tbody></table></div>
      <TablePager page={sessionPageData.page} pages={sessionPageData.pages} total={sessionPageData.total} start={sessionPageData.start} onPage={setSessionPage} label="sessions"/>
    </section>)}

    {activeSection === 'movie-reports' && (() => {
      const filteredMovies = movieReports.filter((m) => {
        const q = reportMovieFilter.trim().toLowerCase()
        return !q || m.title.toLowerCase().includes(q) || (m.genre || '').toLowerCase().includes(q)
      })
      const selectedMovie = movieReports.find((m) => String(m.id) === String(selectedReportMovieId))
      const filteredViewers = movieReportViewers.filter((v) => {
        const q = reportViewerFilter.trim().toLowerCase()
        return !q || (v.name || '').toLowerCase().includes(q) || (v.email || '').toLowerCase().includes(q)
      })
      return (
        <div id="admin-movie-reports">
          <section className="admin-panel">
            <div className="panel-heading">
              <div><span className="muted-kicker">ALL MOVIES REPORT</span><h2>Movie viewing summary</h2></div>
              <div className="button-row">
                <input type="search" className="admin-search-input" placeholder="Filter movies..." value={reportMovieFilter} onChange={(e) => setReportMovieFilter(e.target.value)} aria-label="Filter movies in report" />
                <button type="button" className="table-action" onClick={() => exportCsv('movie-reports.csv', filteredMovies)}>Export CSV</button>
                <span className="panel-badge">{filteredMovies.length} titles</span>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Movie / series</th><th>Type</th><th>Unique viewers</th><th>Total views</th><th>Total watch time</th><th>Last watched</th><th>Viewers</th></tr></thead>
                <tbody>
                  {filteredMovies.map((movie) => (
                    <tr key={movie.id} className={String(movie.id) === String(selectedReportMovieId) ? 'selected-row' : ''}>
                      <td><strong>{movie.title}</strong></td>
                      <td>{movie.content_type || 'Movie'}</td>
                      <td>{movie.unique_viewers}</td>
                      <td>{movie.total_views}</td>
                      <td>{watchTime(movie.total_watch_seconds)}</td>
                      <td>{dateTime(movie.last_watched_at)}</td>
                      <td><button type="button" className="table-action" onClick={() => setSelectedReportMovieId(String(movie.id))}>{String(movie.id) === String(selectedReportMovieId) ? 'Selected' : 'Viewers'}</button></td>
                    </tr>
                  ))}
                  {!filteredMovies.length && <tr><td colSpan="7">No movies match this filter.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="admin-panel">
            <div className="panel-heading">
              <div><span className="muted-kicker">INDIVIDUAL MOVIE VIEWERS</span><h2>{selectedMovie ? selectedMovie.title : 'Select a movie'}</h2></div>
              <div className="button-row">
                <select className="admin-period" aria-label="Select movie for viewer report" value={selectedReportMovieId} onChange={(e) => setSelectedReportMovieId(e.target.value)}>
                  {movieReports.map((m) => <option key={m.id} value={m.id}>{m.title} ({m.unique_viewers} viewers)</option>)}
                </select>
                <input type="search" className="admin-search-input" placeholder="Filter viewer name..." value={reportViewerFilter} onChange={(e) => setReportViewerFilter(e.target.value)} aria-label="Filter viewers by name or email" />
                <button type="button" className="table-action" disabled={!filteredViewers.length} onClick={() => exportCsv(`movie-${selectedReportMovieId || 'all'}-viewers.csv`, filteredViewers)}>Export CSV</button>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Viewer name</th><th>Email</th><th>Gender</th><th>Times viewed</th><th>Watch time</th><th>First watched</th><th>Last watched</th></tr></thead>
                <tbody>
                  {loadingMovieViewers && <tr><td colSpan="7">Loading viewers...</td></tr>}
                  {!loadingMovieViewers && filteredViewers.map((viewer) => (
                    <tr key={viewer.user_id}>
                      <td><strong>{viewer.name || 'Unknown user'}</strong></td>
                      <td>{viewer.email || '—'}</td>
                      <td>{viewer.gender || '—'}</td>
                      <td>{viewer.view_count}</td>
                      <td>{watchTime(viewer.watch_seconds)}</td>
                      <td>{dateTime(viewer.first_watched_at)}</td>
                      <td>{dateTime(viewer.last_watched_at)}</td>
                    </tr>
                  ))}
                  {!loadingMovieViewers && !filteredViewers.length && <tr><td colSpan="7">No viewers recorded for this movie yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )
    })()}

    {activeSection === 'search-insights' && (    <section className="admin-panel" id="admin-search"><div className="panel-heading"><div><span className="muted-kicker">SEARCH TRENDS · LAST 30 DAYS</span><h2>What users search for</h2></div><div className="button-row"><button type="button" className="table-action" onClick={() => exportCsv('searches.csv', searchInsights)}>Export CSV</button><span className="panel-badge">{searchInsights.length} unique terms</span></div></div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Search term</th><th>Searches</th><th>Unique users</th><th>Catalog matches</th><th>Last searched</th></tr></thead><tbody>{insightPageData.slice.map((item) => <tr key={item.query}><td>{item.query}</td><td>{item.searches}</td><td>{item.unique_searchers}</td><td>{item.result_count}</td><td>{dateTime(item.last_searched)}</td></tr>)}{!searchInsights.length && <tr><td colSpan="5">Search insights will appear after signed-in users search the catalog.</td></tr>}</tbody></table></div>
      <TablePager page={insightPageData.page} pages={insightPageData.pages} total={insightPageData.total} start={insightPageData.start} onPage={setInsightPage} label="terms"/>
      <div className="panel-heading admin-search-detail"><div><h2>Who searched each term</h2><p>Signed-in user, email, search count, and latest search time from the last 30 days.</p></div></div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Search term</th><th>User</th><th>Email</th><th>Searches</th><th>Most recent</th></tr></thead><tbody>{searchPageData.slice.map((search, index) => <tr key={`${search.user_id}-${search.query}-${index}`}><td>{search.query}</td><td>{search.name || '—'}</td><td>{search.email}</td><td>{search.searches}</td><td>{dateTime(search.last_searched)}</td></tr>)}{!searches.length && <tr><td colSpan="5">Search trends will appear as signed-in users search the catalog.</td></tr>}</tbody></table></div>
      <TablePager page={searchPageData.page} pages={searchPageData.pages} total={searchPageData.total} start={searchPageData.start} onPage={setSearchPage} label="searches"/>
    </section>)}

    {activeSection === 'content' && (<>     <section className="admin-panel" id="admin-content"><div className="panel-heading"><div><span className="muted-kicker">DYNAMIC DROPDOWN OPTIONS</span><h2>Movie field options</h2><p>Organized by category. Click any option to filter matching titles in the Catalog below.</p></div><div className="button-row">{(catalogType !== 'All' || catalogGenre !== 'All' || catalogAge !== 'All') && <button type="button" className="table-action" onClick={() => { setCatalogType('All'); setCatalogGenre('All'); setCatalogAge('All') }}>Clear filter</button>}<span className="publish-icon"><Tags size={17}/></span></div></div>
      {can('taxonomy.manage') ? <form className="category-form" onSubmit={saveCategory}><select aria-label="Field option type" value={categoryKind} onChange={(event) => setCategoryKind(event.target.value)}><option value="type">Type</option><option value="genre">Genre</option><option value="age">Age rating</option></select><input aria-label="New category name" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Option name (e.g. Action, Romance)" maxLength={64} required/>{categoryKind === 'age' && <label className="minimum-age-field">Min age<input aria-label="Minimum age" type="number" min="0" max="120" value={categoryMinimumAge} onChange={(event) => setCategoryMinimumAge(event.target.value)} required/></label>}<button className="button button-primary"><Plus size={14}/> Add option</button></form> : <p className="admin-footnote">Field options are managed by administrators. You can edit titles using the available options.</p>}
      <div className="category-groups">
        {[
          { kind: 'type', label: 'Types', activeValue: catalogType, onPick: (name) => setCatalogType((v) => v === name ? 'All' : name) },
          { kind: 'genre', label: 'Genres', activeValue: catalogGenre, onPick: (name) => setCatalogGenre((v) => v === name ? 'All' : name) },
          { kind: 'age', label: 'Age ratings', activeValue: catalogAge, onPick: (name) => setCatalogAge((v) => v === name ? 'All' : name) },
        ].map((group) => {
          const items = categories.filter((c) => c.kind === group.kind)
          return (
            <div className="category-group" key={group.kind}>
              <div className="category-group-head">
                <h3>{group.label}</h3>
                <span className="panel-badge">{items.length}</span>
              </div>
              <div className="category-list">
                {items.map((category) => {
                  const isActive = group.activeValue === category.name
                  return (
                    <span key={`${category.kind}-${category.name}`} className={`category-chip ${isActive ? 'is-active' : ''}`}>
                      <button
                        type="button"
                        className="category-chip-filter"
                        aria-pressed={isActive}
                        title={`Filter catalog by ${group.label.toLowerCase().replace(/s$/, '')}: ${category.name}`}
                        onClick={() => {
                          group.onPick(category.name)
                          document.getElementById('admin-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                      >
                        <strong>{category.name}</strong>
                        {category.kind === 'age' && <small>{category.minimum_age}+</small>}
                        <span className="category-count">{category.movies}</span>
                      </button>
                      {can('taxonomy.manage') && (
                        <button
                          type="button"
                          className="category-chip-delete"
                          aria-label={`Delete ${category.name}`}
                          onClick={() => deleteCategory(category)}
                          disabled={Number(category.movies) > 0}
                          title={Number(category.movies) > 0 ? 'Remove this option from titles before deleting' : `Delete ${category.name}`}
                        >
                          <Trash2 size={13}/>
                        </button>
                      )}
                    </span>
                  )
                })}
                {!items.length && <small className="category-empty">No {group.label.toLowerCase()} yet.</small>}
              </div>
            </div>
          )
        })}
      </div>
    </section>

    {(can('catalog.write') || editingId) &&
    <section className="admin-panel publish-panel"><div className="panel-heading"><div><span className="muted-kicker">CATALOG MANAGEMENT</span><h2>{editingId ? 'Edit title' : 'Create a movie or series'}</h2><p>Save a draft, publish now, schedule a release, or archive a title.</p></div><span className="publish-icon"><Plus size={18}/></span></div>
      <form className="movie-form" onSubmit={publishMovie}>
        <label className="form-span-2">Title<input value={movie.title} onChange={(e) => setMovie({ ...movie, title: e.target.value })} required maxLength={180}/></label>
        <label>Type<select value={movie.type || ''} onChange={(e) => setMovie({ ...movie, type: e.target.value })} required={requiresPublicMetadata}><option value="">Choose type</option>{categories.filter((category) => category.kind === 'type').map((category) => <option key={category.name}>{category.name}</option>)}</select></label>
        <label>Publication status<select value={movie.contentStatus} onChange={(e) => setMovie({ ...movie, contentStatus: e.target.value })} disabled={!can('catalog.publish')}><option value="draft">Draft</option><option value="published">Published</option><option value="scheduled">Scheduled</option><option value="archived">Archived</option></select></label>
        {movie.contentStatus === 'scheduled' && <label>Publish at<input type="datetime-local" value={movie.scheduledFor} onChange={(e) => setMovie({ ...movie, scheduledFor: e.target.value })} required disabled={!can('catalog.publish')}/></label>}
        <label>Release year<input type="number" min="1888" max="2200" value={movie.year} onChange={(e) => setMovie({ ...movie, year: e.target.value })} required={requiresPublicMetadata}/></label>
        <label>Rating<input type="number" min="0" max="10" step="0.1" value={movie.rating} onChange={(e) => setMovie({ ...movie, rating: e.target.value })} required={requiresPublicMetadata}/></label>
        <label>Age rating<select value={movie.ageRating || ''} onChange={(e) => setMovie({ ...movie, ageRating: e.target.value })} required={requiresPublicMetadata}><option value="">Choose age rating</option>{categories.filter((category) => category.kind === 'age').map((category) => <option key={category.name}>{category.name}</option>)}</select></label>
        <div className="form-span-2 genre-multi-field">
          <span className="genre-multi-label">Genres <small>{movie.genre ? `Selected: ${movie.genre}` : 'Select one or more (stored comma-separated)'}</small></span>
          <div className="genre-chip-picker" role="group" aria-label="Select one or more genres">
            {categories.filter((category) => category.kind === 'genre').map((category) => {
              const selected = parseGenres(movie.genre)
              const isSelected = selected.some((g) => g.toLowerCase() === category.name.toLowerCase())
              return (
                <button
                  key={category.name}
                  type="button"
                  aria-pressed={isSelected}
                  className={`genre-chip ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    const next = isSelected
                      ? selected.filter((g) => g.toLowerCase() !== category.name.toLowerCase())
                      : [...selected, category.name]
                    setMovie({ ...movie, genre: next.join(', ') })
                  }}
                >
                  {category.name}
                </button>
              )
            })}
          </div>
          <input
            type="text"
            className="genre-required-proxy"
            tabIndex={-1}
            aria-hidden="true"
            value={movie.genre || ''}
            onChange={(e) => setMovie({ ...movie, genre: e.target.value })}
            required={requiresPublicMetadata}
          />
        </div>
        <label>Duration<input value={movie.duration || ''} onChange={(e) => setMovie({ ...movie, duration: e.target.value })} placeholder="2h 10m or 3 Seasons" required={requiresPublicMetadata}/></label>
        <div className="form-span-2"><UploadDropzone label="Poster image" accept="image/*" file={posterFile} currentUrl={movie.poster} previewKind="image" helper="Drop an image or browse. PNG, JPG, WebP · up to 8 MB." disabled={busy} onSelect={setPosterFile}/></div>
        <label className="form-span-2">Or poster URL<input type="url" value={movie.poster || ''} onChange={(e) => setMovie({ ...movie, poster: e.target.value })} placeholder="https://…" required={!posterFile && requiresPublicMetadata}/></label>
        <label className="form-span-2">Backdrop URL<input type="url" value={movie.backdrop} onChange={(e) => setMovie({ ...movie, backdrop: e.target.value })} placeholder="Optional"/></label>
        <label className="form-span-2">Playback link<input type="url" value={movie.video || ''} onChange={(e) => { setMovie({ ...movie, video: e.target.value }); setVideoFile(null) }} placeholder="Direct video, HLS (.m3u8), DASH (.mpd), YouTube, or Vimeo URL" required={!videoFile && requiresPublicMetadata}/><small>Direct video URLs and HLS/DASH streams use the site player. Signed URLs can include a media type hint such as ?format=mp4. Only official YouTube and Vimeo embeds are accepted; webpage links need a provider’s official embed.</small></label>
        <label>Trailer URL<input type="url" value={movie.trailer} onChange={(e) => setMovie({ ...movie, trailer: e.target.value })} placeholder="Optional trailer link"/></label>
        <label>Cast<input value={movie.castNames} onChange={(e) => setMovie({ ...movie, castNames: e.target.value })} placeholder="Names separated by commas"/></label>
        <label>Crew<input value={movie.crewNames} onChange={(e) => setMovie({ ...movie, crewNames: e.target.value })} placeholder="Director, writers, etc."/></label>
        <div className="form-span-2"><UploadDropzone label="Video file" accept="video/*,.mp4,.webm,.mov,.m4v,.ogv" file={videoFile} currentUrl={movie.video} previewKind="video" helper="Drop a video or browse. MP4 and WebM have the widest playback support." disabled={busy} progress={busy && videoFile ? uploadProgress : null} onSelect={(file) => { setVideoFile(file); if (file) setMovie((current) => ({ ...current, video: '' })); setUploadProgress(0) }}/></div>
        <label className="form-span-2">Description<textarea rows="4" value={movie.description || ''} onChange={(e) => setMovie({ ...movie, description: e.target.value })} maxLength={2000} required={requiresPublicMetadata}/></label>
        <div className="form-actions form-span-2"><span>{can('catalog.publish') ? 'Published titles appear for guests immediately. Drafts stay private; scheduled titles appear after their release time.' : 'You can create and edit drafts. Only administrators can publish or schedule titles.'}</span><div className="button-row">{editingId && <button type="button" className="button button-ghost" onClick={() => { setMovie(newMovieDraft(can('catalog.publish'))); setEditingId(null); setPosterFile(null); setVideoFile(null) }}>Cancel</button>}<button className="button button-primary" disabled={busy}>{busy ? <><RefreshCw size={15} className="spin"/> {videoFile ? `Uploading ${uploadProgress}%` : 'Saving…'}</> : movie.contentStatus === 'draft' ? 'Save draft' : movie.contentStatus === 'scheduled' ? 'Schedule title' : movie.contentStatus === 'archived' ? 'Save archived title' : editingId ? 'Save changes' : <><Plus size={15}/> Publish title</>}</button></div></div>
      </form>
    </section>}

    {can('catalog.write') && <BulkMovieUpload catalog={catalog} categories={categories} canPublish={can('catalog.publish')} onImported={load}/>}

    <section className="admin-panel" id="admin-catalog"><div className="panel-heading"><div><span className="muted-kicker">ALL TITLES</span><h2>Catalog</h2></div><div className="button-row">{can('catalog.delete') && selectedMovies.length > 0 && <button type="button" className="table-action danger" disabled={busy} onClick={deleteSelectedMovies}><Trash2 size={13}/> Delete {selectedMovies.length} selected</button>}<button type="button" className="table-action" onClick={() => exportCsv('catalog.csv', visibleCatalog)}>Export CSV</button><span className="panel-badge">{visibleCatalog.length} of {catalog.length} titles</span></div></div>
      <div className="catalog-toolbar"><label className="admin-filter"><Search size={15}/><input value={catalogFilter} onChange={(event) => { setCatalogFilter(event.target.value); setGlobalSearch(event.target.value) }} placeholder="Search by title, ID, genre, or year"/></label><select aria-label="Filter catalog by type" value={catalogType} onChange={(event) => setCatalogType(event.target.value)}><option value="All">All types</option>{categories.filter((item) => item.kind === 'type').map((item) => <option key={item.name}>{item.name}</option>)}</select><select aria-label="Filter catalog by genre" value={catalogGenre} onChange={(event) => setCatalogGenre(event.target.value)}><option value="All">All genres</option>{categories.filter((item) => item.kind === 'genre').map((item) => <option key={item.name}>{item.name}</option>)}</select><select aria-label="Filter catalog by age rating" value={catalogAge} onChange={(event) => setCatalogAge(event.target.value)}><option value="All">All ages</option>{categories.filter((item) => item.kind === 'age').map((item) => <option key={item.name}>{item.name}</option>)}</select><select aria-label="Filter catalog by status" value={catalogStatus} onChange={(event) => setCatalogStatus(event.target.value)}><option value="All">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="archived">Archived</option></select><select aria-label="Filter catalog by playback" value={catalogPlayback} onChange={(event) => setCatalogPlayback(event.target.value)}><option value="All">Any playback</option><option value="ready">Playback ready</option><option value="missing">Playback missing</option><option value="missing-live">Live titles missing playback</option></select><button className="table-action" onClick={() => setCatalogSort((value) => value === 'title' ? 'year' : value === 'year' ? 'rating' : 'title')}><ArrowUpDown size={13}/> Sort: {catalogSort}</button><div className="catalog-view-toggle" role="group" aria-label="Catalog layout"><button type="button" className={catalogView === 'table' ? 'is-active' : ''} aria-pressed={catalogView === 'table'} onClick={() => setCatalogView('table')}><Table2 size={14}/> Table</button><button type="button" className={catalogView === 'grid' ? 'is-active' : ''} aria-pressed={catalogView === 'grid'} onClick={() => setCatalogView('grid')}><LayoutGrid size={14}/> Grid</button></div></div>
      {catalogView === 'grid' ? <div className="catalog-grid">{catalogPageData.slice.map((item) => <article className="catalog-card" key={item.id}><div className="catalog-card-poster">{item.poster ? <img src={item.poster} alt=""/> : <Film size={22}/>}{can('catalog.delete') && <input type="checkbox" aria-label={`Select ${item.title}`} checked={selectedMovies.includes(item.id)} onChange={(event) => setSelectedMovies(event.target.checked ? [...selectedMovies, item.id] : selectedMovies.filter((id) => id !== item.id))}/>}</div><div className="catalog-card-body"><strong>{item.title}</strong><small>#{item.id} · {item.type || 'Title'} · {item.year || '—'}</small><span className={`role-pill ${item.content_status || 'published'}`}>{item.content_status || 'published'}</span><span className="catalog-card-meta">{item.video ? 'Playback ready' : 'Playback missing'} · {item.rating ?? '—'} rating</span><div className="button-row"><button className="table-action" onClick={() => editMovie(item)}>Edit</button>{can('catalog.write') && <button className="table-action" disabled={busy} onClick={() => duplicateMovie(item)}><Copy size={13}/> Duplicate</button>}{(item.content_status || 'published') === 'published' && <Link className="table-action" to={`/watch/${item.id}`}>Open</Link>}{can('catalog.delete') && <button className="table-action danger" onClick={() => deleteMovie(item)}><Trash2 size={13}/></button>}</div></div></article>)}{!visibleCatalog.length && <p className="admin-empty">No titles match these filters.</p>}</div> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{can('catalog.delete') && <th><input type="checkbox" aria-label="Select all titles on this page" checked={catalogPageData.slice.length > 0 && catalogPageData.slice.every((item) => selectedMovies.includes(item.id))} onChange={(event) => setSelectedMovies(event.target.checked ? [...new Set([...selectedMovies, ...catalogPageData.slice.map((item) => item.id)])] : selectedMovies.filter((id) => !catalogPageData.slice.some((item) => item.id === id)))}/></th>}<th>Title</th><th>Type</th><th>Year</th><th>Category</th><th>Status</th><th>Rating</th><th>Playback</th><th>Actions</th></tr></thead><tbody>{catalogPageData.slice.map((item) => <tr key={item.id}>{can('catalog.delete') && <td><input type="checkbox" aria-label={`Select ${item.title}`} checked={selectedMovies.includes(item.id)} onChange={(event) => setSelectedMovies(event.target.checked ? [...selectedMovies, item.id] : selectedMovies.filter((id) => id !== item.id))}/></td>}<td><span className="catalog-title-cell">{item.poster && <img src={item.poster} alt=""/>}<span>{item.title}<small>#{item.id}</small></span></span></td><td>{item.type || '—'}</td><td>{item.year || '—'}</td><td>{item.genre || '—'}</td><td><span className={`role-pill ${item.content_status || 'published'}`}>{item.content_status || 'published'}</span>{item.scheduled_for && <small>{dateTime(item.scheduled_for)}</small>}</td><td>{item.rating ?? '—'}</td><td>{item.video ? 'Ready' : 'Missing'}</td><td><div className="button-row"><button className="table-action" onClick={() => editMovie(item)}>Edit</button>{can('catalog.write') && <button className="table-action" disabled={busy} onClick={() => duplicateMovie(item)}><Copy size={13}/> Copy</button>}{(item.content_status || 'published') === 'published' && <Link className="table-action" to={`/watch/${item.id}`}>Watch</Link>}{can('catalog.delete') && <button className="table-action danger" onClick={() => deleteMovie(item)}><Trash2 size={13}/> Delete</button>}</div></td></tr>)}{!visibleCatalog.length && <tr><td colSpan={can('catalog.delete') ? 9 : 8}>No titles match these filters.</td></tr>}</tbody></table></div>}
      <TablePager page={catalogPageData.page} pages={catalogPageData.pages} total={catalogPageData.total} start={catalogPageData.start} onPage={setCatalogPage} label="titles"/>
    </section>
 </>)}
    {activeSection === 'upload' && <AdminUploadCenter catalog={catalog} categories={categories} canWrite={can('catalog.write')} canPublish={can('catalog.publish')} onImported={load}/>}
    {activeSection === 'audit' && (    <section className="admin-panel" id="admin-audit"><div className="panel-heading"><div><span className="muted-kicker">ADMIN CHANGE HISTORY</span><h2>Audit log</h2><p>Recent content, category, and user status changes performed by admins.</p></div><div className="button-row"><button type="button" className="table-action" onClick={() => exportCsv('admin-audit.csv', shownAudit)}>Export CSV</button><span className="panel-badge">{shownAudit.length} records</span></div></div><label className="admin-filter"><Search size={15}/><input value={auditFilter} onChange={(event) => setAuditFilter(event.target.value)} placeholder="Filter by action, administrator, or record"/></label><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Time</th><th>Administrator</th><th>Action</th><th>Record</th><th>Previous state</th><th>New state</th></tr></thead><tbody>{auditPageData.slice.map((entry) => <tr key={entry.id}><td>{dateTime(entry.created_at)}</td><td>{entry.actor_name || entry.actor_email || entry.actor_user_id}</td><td>{entry.action}</td><td>{entry.target_type} {entry.target_id}</td><td className="audit-json">{entry.previous_state ? JSON.stringify(entry.previous_state) : '—'}</td><td className="audit-json">{entry.new_state ? JSON.stringify(entry.new_state) : '—'}</td></tr>)}{!shownAudit.length && <tr><td colSpan="6">No recorded admin changes match this filter.</td></tr>}</tbody></table></div><TablePager page={auditPageData.page} pages={auditPageData.pages} total={auditPageData.total} start={auditPageData.start} onPage={setAuditPage} label="events"/></section>)}
    {['media', 'transcoding', 'series', 'homepage', 'plans', 'subscriptions', 'ads', 'roles'].includes(activeSection) && <AdminCmsSection section={activeSection} catalog={catalog}/>}
    <p className="analytics-note">Viewing sessions track active title page time. Embedded video providers may not expose detailed playback time.</p>
  </main>
    {commandOpen && <div className="admin-command-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCommandOpen(false) }}>
      <section className="admin-command-dialog" role="dialog" aria-modal="true" aria-label="Admin command search">
        <div className="admin-command-search"><Command size={17}/><input ref={commandInputRef} value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); setCommandIndex((index) => Math.min(commandResults.length - 1, index + 1)) }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setCommandIndex((index) => Math.max(0, index - 1)) }
          else if (event.key === 'Enter' && commandResults[commandIndex]) chooseCommandResult(commandResults[commandIndex])
        }} placeholder="Search pages, titles, or IDs…"/><kbd>ESC</kbd></div>
        <div className="admin-command-results">{commandResults.map((result, index) => {
          const Icon = result.icon || Film
          return <button type="button" className={index === commandIndex ? 'is-active' : ''} key={result.kind === 'page' ? result.to : `title-${result.id}`} onMouseEnter={() => setCommandIndex(index)} onClick={() => chooseCommandResult(result)}><Icon size={15}/><span>{result.label}<small>{result.kind === 'page' ? result.groupLabel : result.detail}</small></span><kbd>↵</kbd></button>
        })}{!commandResults.length && <p className="admin-popover-empty">No matching pages or titles.</p>}</div>
      </section>
    </div>}
  </div>
}
