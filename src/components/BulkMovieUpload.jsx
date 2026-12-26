import { useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Filter, LoaderCircle, Upload, X, XCircle } from 'lucide-react'
import { apiRequest } from '../lib/api'

const TEMPLATE_COLUMNS = [
  { key: 'title', label: 'title', required: 'Always', example1: 'Midnight Horizon', example2: 'Neon Echoes (Draft)', note: 'Full title of the movie or series.' },
  { key: 'type', label: 'type', required: 'Published / Scheduled', example1: 'Movie', example2: 'Movie', note: 'Must match an existing Type option (e.g., Movie, Series).' },
  { key: 'year', label: 'year', required: 'Published / Scheduled', example1: 2026, example2: 2026, note: '4-digit release year between 1888 and 2200.' },
  { key: 'rating', label: 'rating', required: 'Published / Scheduled', example1: 8.4, example2: 7.2, note: 'Number from 0 to 10 (decimals allowed).' },
  { key: 'ageRating', label: 'ageRating', required: 'Published / Scheduled', example1: '16+', example2: '13+', note: 'Must match an existing Age Rating option.' },
  { key: 'genre', label: 'genre', required: 'Published / Scheduled', example1: 'Thriller, Drama, Action', example2: 'Drama', note: 'Single or multiple comma-separated genres matching your Genre options (e.g., Drama, Romantic, Action).' },
  { key: 'duration', label: 'duration', required: 'Published / Scheduled', example1: '2h 08m', example2: '1h 45m', note: 'Display runtime, e.g., 2h 08m or 6 Episodes.' },
  { key: 'poster', label: 'poster', required: 'Published / Scheduled', example1: 'https://example.com/posters/midnight-horizon.jpg', example2: '', note: 'Public http/https URL for the poster image.' },
  { key: 'backdrop', label: 'backdrop', required: 'Optional', example1: 'https://example.com/backdrops/midnight-horizon.jpg', example2: '', note: 'Optional http/https URL for the wide banner image.' },
  { key: 'video', label: 'video', required: 'Published / Scheduled', example1: 'https://example.com/videos/midnight-horizon.mp4', example2: '', note: 'Direct MP4/WebM/HLS/DASH URL or official YouTube/Vimeo link.' },
  { key: 'trailer', label: 'trailer', required: 'Optional', example1: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', example2: '', note: 'Optional http/https trailer URL.' },
  { key: 'castNames', label: 'castNames', required: 'Optional', example1: 'Aarav Sharma, Maya Rai', example2: '', note: 'Comma-separated cast list.' },
  { key: 'crewNames', label: 'crewNames', required: 'Optional', example1: 'Directed by Kiran Thapa', example2: '', note: 'Comma-separated crew/director credits.' },
  { key: 'description', label: 'description', required: 'Published / Scheduled', example1: 'A late-night radio host uncovers a signal buried beneath the city skyline.', example2: 'Work in progress title saved as draft.', note: 'Short synopsis shown on the movie page.' },
  { key: 'contentStatus', label: 'contentStatus', required: 'Optional', example1: 'published', example2: 'draft', note: 'One of: published, draft, scheduled, archived. Defaults to published (or draft if you cannot publish).' },
  { key: 'scheduledFor', label: 'scheduledFor', required: 'If scheduled', example1: '', example2: '', note: 'Future ISO date/time (e.g., 2027-01-15T18:00:00Z) when contentStatus is scheduled.' },
]

const HEADER_ALIASES = {
  title: 'title',
  movietitle: 'title',
  name: 'title',
  type: 'type',
  contenttype: 'type',
  categorytype: 'type',
  year: 'year',
  releaseyear: 'year',
  rating: 'rating',
  imdbrating: 'rating',
  score: 'rating',
  agerating: 'ageRating',
  maturity: 'ageRating',
  maturityrating: 'ageRating',
  genre: 'genre',
  category: 'genre',
  duration: 'duration',
  runtime: 'duration',
  length: 'duration',
  poster: 'poster',
  posterurl: 'poster',
  posterlink: 'poster',
  image: 'poster',
  thumbnail: 'poster',
  backdrop: 'backdrop',
  backdropurl: 'backdrop',
  backdroplink: 'backdrop',
  banner: 'backdrop',
  video: 'video',
  videourl: 'video',
  videolink: 'video',
  movielink: 'video',
  movieurl: 'video',
  playbackurl: 'video',
  playbacksource: 'video',
  streamurl: 'video',
  link: 'video',
  trailer: 'trailer',
  trailerurl: 'trailer',
  trailerlink: 'trailer',
  cast: 'castNames',
  castnames: 'castNames',
  actors: 'castNames',
  crew: 'crewNames',
  crewnames: 'crewNames',
  director: 'crewNames',
  description: 'description',
  synopsis: 'description',
  overview: 'description',
  plot: 'description',
  status: 'contentStatus',
  contentstatus: 'contentStatus',
  scheduledfor: 'scheduledFor',
  publishat: 'scheduledFor',
  releasedate: 'scheduledFor',
}

const PLAYBACK_SOURCE_HELP = 'Video link must be a direct video (.mp4, .webm, .m4v, .mov, .ogv), HLS (.m3u8), MPEG-DASH (.mpd), or official YouTube/Vimeo link.'

const normalizeHeader = (header) => HEADER_ALIASES[String(header || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')] || ''

const toCellString = (value) => {
  if (value == null) return ''
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString()
  return String(value).trim()
}

const isHttpUrl = (value) => {
  if (!value) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

// Mirrors server-side validPlaybackUrl in functions/api/index.js
const isValidPlaybackUrl = (value) => {
  if (!value) return true
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false
    const host = url.hostname.replace(/^www\./, '').toLowerCase()
    if (host === 'youtu.be') return Boolean(url.pathname.split('/').filter(Boolean)[0])
    if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      return Boolean(url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/\/(?:embed|shorts|live)\/([^/]+)/)?.[1])
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') return Boolean(url.pathname.match(/\/(?:video\/)?(\d+)(?:\/|$)/)?.[1])
    const pathname = decodeURIComponent(url.pathname).toLowerCase()
    if (/\.(mp4|m4v|webm|ogv|ogg|mov|m3u8|mpd)$/.test(pathname)) return true
    const hints = [...url.searchParams.entries()]
      .filter(([key]) => /^(format|type|mime|mimetype|content-type|response-content-type)$/i.test(key))
      .map(([, hint]) => hint.toLowerCase())
    return hints.some((hint) => /(?:mpegurl|m3u8|dash\+xml|^\.?mpd$)/.test(hint) || /^video\//.test(hint) || (/^\.?[a-z0-9]+$/.test(hint) && /^(?:\.?mp4|\.?m4v|\.?webm|\.?ogv|\.?ogg|\.?mov)$/i.test(hint)))
  } catch {
    return false
  }
}

const findCategory = (categories, kind, value) => {
  if (!value) return ''
  const target = value.trim().toLowerCase()
  return categories.find((item) => item.kind === kind && item.name.toLowerCase() === target)?.name || ''
}

const parseGenreList = (value) => {
  const seen = new Set()
  const list = []
  for (const part of String(value ?? '').split(/[,;|]|\s+\/\s+/)) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(trimmed)
  }
  return list
}

function validateParsedRow(row, index, { categories, canPublish, existingKeys, seenKeys, skipDuplicates, autoCreateGenres }) {
  const errors = []
  const warnings = []
  const defaultStatus = canPublish ? 'published' : 'draft'
  const statusRaw = row.contentStatus.toLowerCase()
  const contentStatus = statusRaw || defaultStatus

  if (!['draft', 'published', 'scheduled', 'archived'].includes(contentStatus)) {
    errors.push(`Invalid contentStatus "${row.contentStatus}". Use published, draft, scheduled, or archived.`)
  }
  if (contentStatus !== 'draft' && !canPublish) {
    errors.push('Your role can only import draft titles (contentStatus = draft).')
  }

  const requiresPlayback = contentStatus === 'published' || contentStatus === 'scheduled'
  const yearNum = row.year ? Number(row.year) : null
  const ratingNum = row.rating ? Number(row.rating) : null

  if (!row.title) errors.push('Missing title.')
  if (row.year && (!Number.isInteger(yearNum) || yearNum < 1888 || yearNum > 2200)) errors.push(`Invalid year "${row.year}" (must be 1888–2200).`)
  if (row.rating && (!Number.isFinite(ratingNum) || ratingNum < 0 || ratingNum > 10)) errors.push(`Invalid rating "${row.rating}" (must be 0–10).`)

  if (requiresPlayback) {
    const missing = [
      !row.type && 'type',
      !row.year && 'year',
      !row.rating && 'rating',
      !row.ageRating && 'ageRating',
      !row.genre && 'genre',
      !row.duration && 'duration',
      !row.poster && 'poster',
      !row.description && 'description',
      !row.video && 'video',
    ].filter(Boolean)
    if (missing.length) errors.push(`Missing required fields: ${missing.join(', ')}.`)
  }

  if (contentStatus === 'scheduled') {
    const date = row.scheduledFor ? new Date(row.scheduledFor) : null
    if (!date || Number.isNaN(date.valueOf()) || date <= new Date()) {
      errors.push('scheduledFor must be a future date/time.')
    }
  }

  if (!isHttpUrl(row.poster)) errors.push('Poster link must start with http:// or https://.')
  if (!isHttpUrl(row.backdrop)) errors.push('Backdrop link must start with http:// or https://.')
  if (!isHttpUrl(row.trailer)) errors.push('Trailer link must start with http:// or https://.')
  if (row.video && !isValidPlaybackUrl(row.video)) errors.push(PLAYBACK_SOURCE_HELP)

  const matchedType = categories.length && row.type ? findCategory(categories, 'type', row.type) : row.type
  const matchedAge = categories.length && row.ageRating ? findCategory(categories, 'age', row.ageRating) : row.ageRating
  const requestedGenres = parseGenreList(row.genre)
  const matchedGenres = []
  const newGenres = []
  const unmatchedGenres = []
  for (const item of requestedGenres) {
    const canonical = categories.length ? findCategory(categories, 'genre', item) : item
    if (canonical) {
      matchedGenres.push(canonical)
    } else if (autoCreateGenres && item.length <= 64) {
      matchedGenres.push(item)
      newGenres.push(item)
    } else {
      unmatchedGenres.push(item)
    }
  }
  const matchedGenre = unmatchedGenres.length === 0 ? matchedGenres.join(', ') : requestedGenres.join(', ')

  if (categories.length) {
    if (row.type && !matchedType) {
      const options = categories.filter((c) => c.kind === 'type').map((c) => c.name).join(', ')
      errors.push(`Unknown type "${row.type}"${options ? ` (allowed: ${options})` : ''}.`)
    }
    if (newGenres.length > 0) {
      warnings.push(`Will auto-add new genre${newGenres.length > 1 ? 's' : ''}: ${newGenres.join(', ')}.`)
    }
    if (unmatchedGenres.length > 0) {
      const options = categories.filter((c) => c.kind === 'genre').map((c) => c.name).join(', ')
      errors.push(`Unknown genre${unmatchedGenres.length > 1 ? 's' : ''} ${unmatchedGenres.map((g) => `"${g}"`).join(', ')}${options ? ` (allowed: ${options})` : ''}.`)
    }
    if (row.ageRating && !matchedAge) {
      const options = categories.filter((c) => c.kind === 'age').map((c) => c.name).join(', ')
      errors.push(`Unknown ageRating "${row.ageRating}"${options ? ` (allowed: ${options})` : ''}.`)
    }
  }

  const dedupeKey = `${row.title.toLowerCase().trim()}::${row.year ? Number(row.year) : ''}`
  let isDuplicate = false
  if (row.title && (existingKeys.has(dedupeKey) || seenKeys.has(dedupeKey))) {
    isDuplicate = true
    warnings.push(skipDuplicates ? 'Duplicate title & year (will skip).' : 'Duplicate title & year already exists.')
  }
  if (row.title) seenKeys.add(dedupeKey)

  return {
    ...row,
    rowNumber: index + 2,
    type: matchedType || row.type,
    genre: matchedGenre || row.genre,
    ageRating: matchedAge || row.ageRating,
    contentStatus,
    errors,
    warnings,
    isDuplicate,
    status: errors.length ? 'invalid' : isDuplicate && skipDuplicates ? 'duplicate' : 'ready',
  }
}

export default function BulkMovieUpload({ catalog = [], categories = [], canPublish = true, onImported }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [rawRows, setRawRows] = useState([])
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [autoCreateGenres, setAutoCreateGenres] = useState(true)
  const [rowFilter, setRowFilter] = useState('all')
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [popup, setPopup] = useState(null)

  const existingKeys = useMemo(
    () => new Set(catalog.map((item) => `${String(item.title || '').toLowerCase().trim()}::${item.year ?? ''}`)),
    [catalog]
  )

  // Map server outcomes by rowNumber so every row displays its live import outcome
  const serverOutcomeMap = useMemo(() => {
    const map = new Map()
    if (!result) return map
    for (const item of result.imported || []) {
      map.set(item.row, { status: 'imported', message: `Uploaded as #${item.movie?.id ?? ''}` })
    }
    for (const item of result.skipped || []) {
      map.set(item.row, { status: 'duplicate', message: item.reason || 'Skipped (duplicate).' })
    }
    for (const item of result.failed || []) {
      map.set(item.row, { status: 'failed', message: item.error || 'Server rejected this row.' })
    }
    return map
  }, [result])

  const validatedRows = useMemo(() => {
    const seenKeys = new Set()
    return rawRows.map((row, index) => {
      const base = validateParsedRow(row, index, {
        categories,
        canPublish,
        existingKeys,
        seenKeys,
        skipDuplicates,
        autoCreateGenres,
      })
      const serverOutcome = serverOutcomeMap.get(base.rowNumber)
      if (!serverOutcome) return base
      return {
        ...base,
        status: serverOutcome.status,
        serverMessage: serverOutcome.message,
      }
    })
  }, [rawRows, categories, canPublish, existingKeys, skipDuplicates, autoCreateGenres, serverOutcomeMap])

  const counts = useMemo(() => ({
    total: validatedRows.length,
    ready: validatedRows.filter((row) => row.status === 'ready').length,
    imported: validatedRows.filter((row) => row.status === 'imported').length,
    duplicate: validatedRows.filter((row) => row.status === 'duplicate').length,
    problem: validatedRows.filter((row) => row.status === 'invalid' || row.status === 'failed').length,
  }), [validatedRows])

  const displayedRows = useMemo(() => {
    if (rowFilter === 'ready') return validatedRows.filter((row) => row.status === 'ready')
    if (rowFilter === 'imported') return validatedRows.filter((row) => row.status === 'imported')
    if (rowFilter === 'duplicate') return validatedRows.filter((row) => row.status === 'duplicate')
    if (rowFilter === 'problem') return validatedRows.filter((row) => row.status === 'invalid' || row.status === 'failed')
    return validatedRows
  }, [validatedRows, rowFilter])

  const currentStep = result ? 3 : rawRows.length > 0 ? 2 : 1

  async function downloadExcelTemplate() {
    const XLSX = await import('xlsx')
    const headers = TEMPLATE_COLUMNS.map((col) => col.label)
    const sample1 = TEMPLATE_COLUMNS.map((col) => col.example1)
    const sample2 = TEMPLATE_COLUMNS.map((col) => col.example2)
    const types = categories.filter((c) => c.kind === 'type').map((c) => c.name)
    const genres = categories.filter((c) => c.kind === 'genre').map((c) => c.name)
    const ages = categories.filter((c) => c.kind === 'age').map((c) => c.name)

    const workbook = XLSX.utils.book_new()
    const moviesSheet = XLSX.utils.aoa_to_sheet([headers, sample1, sample2])
    moviesSheet['!cols'] = TEMPLATE_COLUMNS.map((col) => ({ wch: ['description', 'poster', 'backdrop', 'video', 'trailer'].includes(col.key) ? 38 : 18 }))
    XLSX.utils.book_append_sheet(workbook, moviesSheet, 'Movies')

    const infoRows = [
      ['Column', 'Required', 'Notes'],
      ...TEMPLATE_COLUMNS.map((col) => [col.label, col.required, col.note]),
      [],
      ['Allowed Values (from your database)'],
      ['Types', types.length ? types.join(', ') : 'Movie, Series'],
      ['Genres', genres.length ? genres.join(', ') : 'Add genres in Catalog management'],
      ['Age Ratings', ages.length ? ages.join(', ') : '13+, 16+, 18+'],
      ['contentStatus', 'published, draft, scheduled, archived'],
    ]
    const infoSheet = XLSX.utils.aoa_to_sheet(infoRows)
    infoSheet['!cols'] = [{ wch: 18 }, { wch: 24 }, { wch: 70 }]
    XLSX.utils.book_append_sheet(workbook, infoSheet, 'Instructions')

    XLSX.writeFile(workbook, 'midnight-movies-bulk-template.xlsx')
  }

  function downloadCsvTemplate() {
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const headers = TEMPLATE_COLUMNS.map((col) => col.label)
    const sample1 = TEMPLATE_COLUMNS.map((col) => col.example1)
    const sample2 = TEMPLATE_COLUMNS.map((col) => col.example2)
    const csv = [headers, sample1, sample2].map((row) => row.map(quote).join(',')).join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'midnight-movies-bulk-template.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  function downloadErrorReport(items) {
    if (!items?.length) return
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [
      ['row', 'title', 'issue'].map(quote).join(','),
      ...items.map((item) => [item.row, item.title, item.error].map(quote).join(',')),
    ].join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'bulk-import-error-report.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function handleFile(file) {
    if (!file) return
    setParseError('')
    setResult(null)
    setPopup(null)
    setRowFilter('all')
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      const message = 'Unsupported file type. Please upload an Excel (.xlsx, .xls) or CSV (.csv) spreadsheet.'
      setParseError(message)
      setPopup({ tone: 'error', title: 'Unable to read file', message, summary: null, issues: [] })
      return
    }
    try {
      const XLSX = await import('xlsx')
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
      const sheetName = workbook.SheetNames.find((name) => name.toLowerCase() === 'movies') || workbook.SheetNames[0]
      if (!sheetName) throw new Error('The spreadsheet has no readable sheets.')
      const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '' })
      if (!matrix.length) throw new Error('The spreadsheet is empty.')

      const headerRow = matrix[0].map(normalizeHeader)
      if (!headerRow.includes('title')) {
        throw new Error('Could not find a "title" column. Download the template and keep the header row intact.')
      }

      const parsed = []
      for (let i = 1; i < matrix.length; i += 1) {
        const line = matrix[i]
        if (!Array.isArray(line) || line.every((cell) => toCellString(cell) === '')) continue
        const mapped = {
          title: '', type: '', year: '', rating: '', ageRating: '', genre: '',
          duration: '', poster: '', backdrop: '', video: '', trailer: '',
          castNames: '', crewNames: '', description: '', contentStatus: '', scheduledFor: '',
        }
        headerRow.forEach((key, colIndex) => {
          if (key) mapped[key] = toCellString(line[colIndex])
        })
        parsed.push(mapped)
      }

      if (!parsed.length) throw new Error('No movie rows were found below the header row.')
      setFileName(file.name)
      setRawRows(parsed)
    } catch (cause) {
      const message = cause.message || 'Could not read that spreadsheet.'
      setFileName('')
      setRawRows([])
      setParseError(message)
      setPopup({ tone: 'error', title: 'Unable to read spreadsheet', message, summary: null, issues: [] })
    }
  }

  async function importMovies() {
    const payload = validatedRows
      .filter((row) => row.status === 'ready')
      .map(({ errors, warnings, isDuplicate, status, serverMessage, ...movie }) => movie)
    const precheckIssues = validatedRows
      .filter((row) => row.status === 'invalid')
      .map((row) => ({ row: row.rowNumber, title: row.title || `Row ${row.rowNumber}`, error: row.errors.join(' ') }))

    if (!payload.length) {
      const message = 'No valid movies are ready to upload. Fix the highlighted rows and try again.'
      setParseError(message)
      setPopup({
        tone: 'error',
        title: 'Unable to upload',
        message,
        summary: { total: validatedRows.length, imported: 0, skipped: counts.duplicate, failed: precheckIssues.length },
        issues: precheckIssues,
      })
      return
    }

    setImporting(true)
    setParseError('')
    setResult(null)
    try {
      const response = await apiRequest('/admin/movies/bulk', {
        method: 'POST',
        body: { movies: payload, skipDuplicates, autoCreateGenres },
      })
      setResult(response)

      const importedCount = response.summary?.imported ?? 0
      const skippedCount = (response.summary?.skipped ?? 0) + counts.duplicate
      const serverFailures = response.failed || []
      const allIssues = [...precheckIssues, ...serverFailures]
      const tone = importedCount > 0 && allIssues.length === 0
        ? 'success'
        : importedCount > 0
          ? 'warning'
          : 'error'
      const title = tone === 'success'
        ? 'Bulk upload successful'
        : tone === 'warning'
          ? 'Uploaded with some issues'
          : 'Unable to upload movies'
      const message = tone === 'success'
        ? `Successfully added ${importedCount} movie${importedCount === 1 ? '' : 's'} to your catalog.`
        : tone === 'warning'
          ? `Added ${importedCount} movie${importedCount === 1 ? '' : 's'}, but ${allIssues.length} item${allIssues.length === 1 ? '' : 's'} could not be uploaded. Review the exact reason for each item below.`
          : `None of the movies could be uploaded. Review the exact problem for each item below.`

      setPopup({
        tone,
        title,
        message,
        summary: { total: validatedRows.length, imported: importedCount, skipped: skippedCount, failed: allIssues.length },
        issues: allIssues,
      })

      if (allIssues.length > 0) setRowFilter('problem')
      window.dispatchEvent(new Event('movies-updated'))
      await onImported?.()
    } catch (cause) {
      const rawMessage = cause.message || 'Unknown error occurred.'
      const friendlyReason = /404|not found/i.test(rawMessage)
        ? 'The bulk upload API endpoint was not found (404). Make sure the Neon API function is deployed.'
        : /401|unauthorized|sign in/i.test(rawMessage)
          ? 'Your admin session expired (401). Please sign in again and retry.'
          : /403|forbidden|permission/i.test(rawMessage)
            ? 'Your account does not have permission to import movies (403).'
            : /failed to fetch|network|cors/i.test(rawMessage)
              ? 'Could not reach the server. Check your internet connection or CORS allowed origins.'
              : rawMessage

      setParseError(friendlyReason)
      setPopup({
        tone: 'error',
        title: 'Unable to upload',
        message: friendlyReason,
        summary: { total: validatedRows.length, imported: 0, skipped: counts.duplicate, failed: payload.length + precheckIssues.length },
        issues: [
          { row: 'API', title: 'Server request failed', error: friendlyReason },
          ...precheckIssues,
        ],
      })
    } finally {
      setImporting(false)
    }
  }

  function clearSheet() {
    setFileName('')
    setRawRows([])
    setRowFilter('all')
    setParseError('')
    setResult(null)
    setPopup(null)
  }

  return (
    <section className="admin-panel bulk-upload-panel" id="admin-bulk-upload">
      <div className="panel-heading">
        <div>
          <span className="muted-kicker">BULK EXCEL IMPORT</span>
          <h2>Bulk upload movie links &amp; details</h2>
          <p>Import up to 500 movies from Excel or CSV with automatic validation, per-row error diagnostics, and a full upload summary.</p>
        </div>
        <div className="button-row">
          <button type="button" className="table-action" onClick={downloadExcelTemplate}>
            <Download size={14} /> Excel template (.xlsx)
          </button>
          <button type="button" className="table-action" onClick={downloadCsvTemplate}>
            <Download size={14} /> CSV template
          </button>
        </div>
      </div>

      {/* Systematic 3-step workflow */}
      <ol className="bulk-stepper" aria-label="Bulk upload steps">
        <li className={currentStep >= 1 ? 'is-active' : ''}>
          <span>1</span>
          <div><strong>Download template</strong><small>Keep headers intact</small></div>
        </li>
        <li className={currentStep >= 2 ? 'is-active' : ''}>
          <span>2</span>
          <div><strong>Upload &amp; validate</strong><small>Check every row before import</small></div>
        </li>
        <li className={currentStep >= 3 ? 'is-active' : ''}>
          <span>3</span>
          <div><strong>Import &amp; report</strong><small>Review summary &amp; fix errors</small></div>
        </li>
      </ol>

      {parseError && (
        <div className="admin-alert error" role="alert">
          <span className="bulk-alert-copy"><AlertCircle size={16} /> {parseError}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setParseError('')}><X size={14} /></button>
        </div>
      )}

      {result && (
        <div className={`admin-alert ${result.summary?.failed ? 'error' : 'success'}`} role="status">
          <span className="bulk-alert-copy">
            {result.summary?.failed ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            Imported <strong>{result.summary?.imported ?? 0}</strong> · Skipped <strong>{result.summary?.skipped ?? 0}</strong> · Failed <strong>{result.summary?.failed ?? 0}</strong>
          </span>
          <div className="button-row">
            {result.failed?.length > 0 && (
              <button type="button" className="table-action" onClick={() => downloadErrorReport(result.failed)}>
                <Download size={13} /> Error CSV
              </button>
            )}
            <button type="button" className="table-action" onClick={() => setPopup((current) => current || {
              tone: result.summary?.failed ? (result.summary?.imported ? 'warning' : 'error') : 'success',
              title: result.summary?.failed ? 'Upload report' : 'Bulk upload successful',
              message: 'Latest import summary:',
              summary: result.summary,
              issues: result.failed || [],
            })}>
              View report popup
            </button>
          </div>
        </div>
      )}

      <div
        className={`upload-center-dropzone bulk-upload-dropzone ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); handleFile(event.dataTransfer.files?.[0]) }}
      >
        <input
          ref={inputRef}
          className="upload-center-input"
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
          aria-label="Upload bulk movie Excel file"
          onChange={(event) => { handleFile(event.target.files?.[0]); event.target.value = '' }}
        />
        <span className="upload-center-drop-icon"><FileSpreadsheet size={20} /></span>
        <strong>{fileName || 'Drop Excel or CSV spreadsheet here'}</strong>
        <span>Supports `.xlsx`, `.xls`, and `.csv` · Validates URLs, genres, ratings, and duplicates automatically</span>
        <div className="button-row">
          <button className="button button-primary" type="button" onClick={() => inputRef.current?.click()} disabled={importing}>
            <Upload size={15} /> {fileName ? 'Replace spreadsheet' : 'Choose spreadsheet'}
          </button>
          {rawRows.length > 0 && (
            <button className="table-action" type="button" onClick={clearSheet} disabled={importing}>
              <X size={14} /> Clear
            </button>
          )}
        </div>
      </div>

      {validatedRows.length > 0 && (
        <div className="bulk-upload-preview">
          <div className="bulk-upload-toolbar">
            <div className="button-row bulk-filter-tabs" role="tablist" aria-label="Filter rows by validation status">
              <Filter size={14} className="bulk-filter-icon" />
              <button type="button" className={`bulk-filter-tab ${rowFilter === 'all' ? 'is-active' : ''}`} onClick={() => setRowFilter('all')}>All ({counts.total})</button>
              <button type="button" className={`bulk-filter-tab ${rowFilter === 'ready' ? 'is-active' : ''}`} onClick={() => setRowFilter('ready')}>Ready ({counts.ready})</button>
              {counts.imported > 0 && <button type="button" className={`bulk-filter-tab tone-green ${rowFilter === 'imported' ? 'is-active' : ''}`} onClick={() => setRowFilter('imported')}>Imported ({counts.imported})</button>}
              {counts.duplicate > 0 && <button type="button" className={`bulk-filter-tab ${rowFilter === 'duplicate' ? 'is-active' : ''}`} onClick={() => setRowFilter('duplicate')}>Duplicates ({counts.duplicate})</button>}
              {counts.problem > 0 && <button type="button" className={`bulk-filter-tab tone-red ${rowFilter === 'problem' ? 'is-active' : ''}`} onClick={() => setRowFilter('problem')}>Errors ({counts.problem})</button>}
            </div>

            <div className="button-row">
              <label className="cms-check">
                <input type="checkbox" checked={autoCreateGenres} onChange={(event) => setAutoCreateGenres(event.target.checked)} disabled={importing} />
                Auto-add new genres
              </label>
              <label className="cms-check">
                <input type="checkbox" checked={skipDuplicates} onChange={(event) => setSkipDuplicates(event.target.checked)} disabled={importing} />
                Skip duplicates
              </label>
              <button
                type="button"
                className="button button-primary"
                disabled={importing || counts.ready === 0}
                onClick={importMovies}
              >
                {importing ? <><LoaderCircle size={15} className="spin" /> Uploading…</> : <><Upload size={15} /> Import {counts.ready} movie{counts.ready === 1 ? '' : 's'}</>}
              </button>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Status</th>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Year</th>
                  <th>Genre</th>
                  <th>Age</th>
                  <th>Visibility</th>
                  <th>Poster</th>
                  <th>Video link</th>
                  <th>Details / Why it failed</th>
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((row) => {
                  const message = row.serverMessage || [...row.errors, ...row.warnings].join(' ') || 'Valid and ready to import.'
                  const isError = row.status === 'invalid' || row.status === 'failed'
                  return (
                    <tr key={row.rowNumber} className={isError ? 'bulk-row-invalid' : ''}>
                      <td>{row.rowNumber}</td>
                      <td>
                        <span className={`role-pill ${row.status === 'ready' || row.status === 'imported' ? 'active' : isError ? 'blocked' : ''}`}>
                          {row.status}
                        </span>
                      </td>
                      <td><strong>{row.title || '—'}</strong></td>
                      <td>{row.type || '—'}</td>
                      <td>{row.year || '—'}</td>
                      <td>{row.genre || '—'}</td>
                      <td>{row.ageRating || '—'}</td>
                      <td>{row.contentStatus}</td>
                      <td className="bulk-url-cell" title={row.poster}>{row.poster ? (isHttpUrl(row.poster) ? 'Valid URL' : 'Invalid URL') : '—'}</td>
                      <td className="bulk-url-cell" title={row.video}>{row.video || '—'}</td>
                      <td className={isError ? 'bulk-issue-cell' : 'bulk-ok-cell'}>{message}</td>
                    </tr>
                  )
                })}
                {!displayedRows.length && <tr><td colSpan="11">No rows match this filter.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload Result Popup Modal */}
      {popup && (
        <div className="bulk-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setPopup(null) }}>
          <div className={`bulk-modal tone-${popup.tone}`} role="dialog" aria-modal="true" aria-labelledby="bulk-modal-title">
            <div className="bulk-modal-header">
              <span className={`bulk-modal-icon tone-${popup.tone}`}>
                {popup.tone === 'success' ? <CheckCircle2 size={24} /> : popup.tone === 'warning' ? <AlertTriangle size={24} /> : <XCircle size={24} />}
              </span>
              <div>
                <h3 id="bulk-modal-title">{popup.title}</h3>
                <p>{popup.message}</p>
              </div>
              <button type="button" className="admin-icon-action" aria-label="Close popup" onClick={() => setPopup(null)}><X size={16} /></button>
            </div>

            {popup.summary && (
              <div className="bulk-modal-stats">
                <div><span>Total</span><strong>{popup.summary.total ?? 0}</strong></div>
                <div className="tone-green"><span>Imported</span><strong>{popup.summary.imported ?? 0}</strong></div>
                <div><span>Skipped</span><strong>{popup.summary.skipped ?? 0}</strong></div>
                <div className={popup.summary.failed ? 'tone-red' : ''}><span>Failed</span><strong>{popup.summary.failed ?? 0}</strong></div>
              </div>
            )}

            {popup.issues?.length > 0 && (
              <div className="bulk-modal-issues">
                <strong>Items that could not be uploaded ({popup.issues.length})</strong>
                <ul>
                  {popup.issues.map((item, idx) => (
                    <li key={`${item.row}-${item.title}-${idx}`}>
                      <span className="bulk-issue-tag">Row {item.row}</span>
                      <div>
                        <b>{item.title}</b>
                        <small>{item.error}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="bulk-modal-actions">
              {popup.issues?.length > 0 && (
                <button type="button" className="table-action" onClick={() => downloadErrorReport(popup.issues)}>
                  <Download size={14} /> Download error report (CSV)
                </button>
              )}
              <button type="button" className="button button-primary" onClick={() => setPopup(null)}>
                {popup.tone === 'success' ? 'Done' : 'Review & fix'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
