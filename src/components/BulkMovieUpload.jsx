import { useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, LoaderCircle, Upload, X } from 'lucide-react'
import { apiRequest } from '../lib/api'

const TEMPLATE_COLUMNS = [
  { key: 'title', label: 'title', required: 'Always', example1: 'Midnight Horizon', example2: 'Neon Echoes (Draft)', note: 'Full title of the movie or series.' },
  { key: 'type', label: 'type', required: 'Published / Scheduled', example1: 'Movie', example2: 'Movie', note: 'Must match an existing Type option (e.g., Movie, Series).' },
  { key: 'year', label: 'year', required: 'Published / Scheduled', example1: 2026, example2: 2026, note: '4-digit release year between 1888 and 2200.' },
  { key: 'rating', label: 'rating', required: 'Published / Scheduled', example1: 8.4, example2: 7.2, note: 'Number from 0 to 10 (decimals allowed).' },
  { key: 'ageRating', label: 'ageRating', required: 'Published / Scheduled', example1: '16+', example2: '13+', note: 'Must match an existing Age Rating option.' },
  { key: 'genre', label: 'genre', required: 'Published / Scheduled', example1: 'Thriller', example2: 'Drama', note: 'Must match an existing Genre option.' },
  { key: 'duration', label: 'duration', required: 'Published / Scheduled', example1: '2h 08m', example2: '1h 45m', note: 'Display runtime, e.g., 2h 08m or 6 Episodes.' },
  { key: 'poster', label: 'poster', required: 'Published / Scheduled', example1: 'https://example.com/posters/midnight-horizon.jpg', example2: '', note: 'Public http/https URL for the poster image.' },
  { key: 'backdrop', label: 'backdrop', required: 'Optional', example1: 'https://example.com/backdrops/midnight-horizon.jpg', example2: '', note: 'Optional http/https URL for the wide banner image.' },
  { key: 'video', label: 'video', required: 'Published / Scheduled', example1: 'https://example.com/videos/midnight-horizon.mp4', example2: '', note: 'Direct MP4/WebM/HLS/DASH URL or YouTube/Vimeo link.' },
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

const findCategory = (categories, kind, value) => {
  if (!value) return ''
  const target = value.trim().toLowerCase()
  return categories.find((item) => item.kind === kind && item.name.toLowerCase() === target)?.name || ''
}

function validateParsedRow(row, index, { categories, canPublish, existingKeys, seenKeys, skipDuplicates }) {
  const errors = []
  const warnings = []
  const defaultStatus = canPublish ? 'published' : 'draft'
  const statusRaw = row.contentStatus.toLowerCase()
  const contentStatus = statusRaw || defaultStatus

  if (!['draft', 'published', 'scheduled', 'archived'].includes(contentStatus)) {
    errors.push(`Invalid contentStatus "${row.contentStatus}".`)
  }
  if (contentStatus !== 'draft' && !canPublish) {
    errors.push('Only admins with publish permission can import non-draft titles.')
  }

  const requiresPlayback = contentStatus === 'published' || contentStatus === 'scheduled'
  const yearNum = row.year ? Number(row.year) : null
  const ratingNum = row.rating ? Number(row.rating) : null

  if (!row.title) errors.push('Missing title.')
  if (row.year && (!Number.isInteger(yearNum) || yearNum < 1888 || yearNum > 2200)) errors.push('Invalid year (1888–2200).')
  if (row.rating && (!Number.isFinite(ratingNum) || ratingNum < 0 || ratingNum > 10)) errors.push('Invalid rating (0–10).')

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
    if (missing.length) errors.push(`Missing: ${missing.join(', ')}.`)
  }

  if (contentStatus === 'scheduled') {
    const date = row.scheduledFor ? new Date(row.scheduledFor) : null
    if (!date || Number.isNaN(date.valueOf()) || date <= new Date()) {
      errors.push('scheduledFor must be a future date/time.')
    }
  }

  if (!isHttpUrl(row.poster)) errors.push('Invalid poster URL.')
  if (!isHttpUrl(row.backdrop)) errors.push('Invalid backdrop URL.')
  if (!isHttpUrl(row.video)) errors.push('Invalid video URL.')
  if (!isHttpUrl(row.trailer)) errors.push('Invalid trailer URL.')

  const matchedType = categories.length && row.type ? findCategory(categories, 'type', row.type) : row.type
  const matchedGenre = categories.length && row.genre ? findCategory(categories, 'genre', row.genre) : row.genre
  const matchedAge = categories.length && row.ageRating ? findCategory(categories, 'age', row.ageRating) : row.ageRating

  if (categories.length) {
    if (row.type && !matchedType) errors.push(`Unknown type "${row.type}".`)
    if (row.genre && !matchedGenre) errors.push(`Unknown genre "${row.genre}".`)
    if (row.ageRating && !matchedAge) errors.push(`Unknown ageRating "${row.ageRating}".`)
  }

  const dedupeKey = `${row.title.toLowerCase().trim()}::${row.year ? Number(row.year) : ''}`
  let isDuplicate = false
  if (row.title && (existingKeys.has(dedupeKey) || seenKeys.has(dedupeKey))) {
    isDuplicate = true
    if (skipDuplicates) warnings.push('Duplicate title & year (will skip).')
    else warnings.push('Duplicate title & year already exists.')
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
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)

  const existingKeys = useMemo(
    () => new Set(catalog.map((item) => `${String(item.title || '').toLowerCase().trim()}::${item.year ?? ''}`)),
    [catalog]
  )

  const validatedRows = useMemo(() => {
    const seenKeys = new Set()
    return rawRows.map((row, index) => validateParsedRow(row, index, {
      categories,
      canPublish,
      existingKeys,
      seenKeys,
      skipDuplicates,
    }))
  }, [rawRows, categories, canPublish, existingKeys, skipDuplicates])

  const counts = useMemo(() => ({
    total: validatedRows.length,
    ready: validatedRows.filter((row) => row.status === 'ready').length,
    duplicate: validatedRows.filter((row) => row.status === 'duplicate').length,
    invalid: validatedRows.filter((row) => row.status === 'invalid').length,
  }), [validatedRows])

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
    infoSheet['!cols'] = [{ wch: 18 }, { wch: 24 }, { wch: 68 }]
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

  function downloadFailureCsv() {
    if (!result?.failed?.length) return
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [
      ['row', 'title', 'error'].map(quote).join(','),
      ...result.failed.map((item) => [item.row, item.title, item.error].map(quote).join(',')),
    ].join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'bulk-import-errors.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function handleFile(file) {
    if (!file) return
    setParseError('')
    setResult(null)
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setParseError('Choose an Excel (.xlsx, .xls) or CSV (.csv) file.')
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
        throw new Error('Could not find a "title" column. Download the template and keep the header names intact.')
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
      setFileName('')
      setRawRows([])
      setParseError(cause.message || 'Could not read that spreadsheet.')
    }
  }

  async function importMovies() {
    const payload = validatedRows
      .filter((row) => row.status === 'ready')
      .map(({ errors, warnings, isDuplicate, status, ...movie }) => movie)
    if (!payload.length) {
      setParseError('No valid rows are ready to import.')
      return
    }
    setImporting(true)
    setParseError('')
    setResult(null)
    try {
      const response = await apiRequest('/admin/movies/bulk', {
        method: 'POST',
        body: { movies: payload, skipDuplicates },
      })
      setResult(response)
      window.dispatchEvent(new Event('movies-updated'))
      await onImported?.()
    } catch (cause) {
      setParseError(cause.message || 'Bulk movie import failed.')
    } finally {
      setImporting(false)
    }
  }

  function clearSheet() {
    setFileName('')
    setRawRows([])
    setParseError('')
    setResult(null)
  }

  return (
    <section className="admin-panel bulk-upload-panel" id="admin-bulk-upload">
      <div className="panel-heading">
        <div>
          <span className="muted-kicker">BULK EXCEL IMPORT</span>
          <h2>Bulk upload movie links &amp; details</h2>
          <p>Download the Excel template, fill in movie details and playback/poster links, then upload `.xlsx`, `.xls`, or `.csv` to import up to 500 titles at once.</p>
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

      {parseError && <div className="admin-alert error" role="alert"><AlertCircle size={15} /> {parseError}</div>}

      {result && (
        <div className={`admin-alert ${result.summary?.failed ? 'error' : 'success'}`} role="status">
          <CheckCircle2 size={15} /> Imported <strong>{result.summary?.imported ?? 0}</strong> · Skipped <strong>{result.summary?.skipped ?? 0}</strong> · Failed <strong>{result.summary?.failed ?? 0}</strong>
          {result.failed?.length > 0 && (
            <button type="button" className="table-action" style={{ marginLeft: 10 }} onClick={downloadFailureCsv}>
              Download error report
            </button>
          )}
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
        <span>Supports `.xlsx`, `.xls`, and `.csv` · Includes title, links, metadata, and status</span>
        <div className="button-row">
          <button className="button button-primary" type="button" onClick={() => inputRef.current?.click()}>
            <Upload size={15} /> Choose spreadsheet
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
            <div className="button-row">
              <span className="panel-badge">{counts.total} rows</span>
              <span className="role-pill active">{counts.ready} ready</span>
              {counts.duplicate > 0 && <span className="role-pill">{counts.duplicate} duplicates</span>}
              {counts.invalid > 0 && <span className="role-pill blocked">{counts.invalid} invalid</span>}
            </div>
            <div className="button-row">
              <label className="cms-check">
                <input type="checkbox" checked={skipDuplicates} onChange={(event) => setSkipDuplicates(event.target.checked)} disabled={importing} />
                Skip duplicates (same title &amp; year)
              </label>
              <button
                type="button"
                className="button button-primary"
                disabled={importing || counts.ready === 0}
                onClick={importMovies}
              >
                {importing ? <><LoaderCircle size={15} className="spin" /> Importing…</> : <><Upload size={15} /> Import {counts.ready} movie{counts.ready === 1 ? '' : 's'}</>}
              </button>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Check</th>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Year</th>
                  <th>Genre</th>
                  <th>Age</th>
                  <th>Status</th>
                  <th>Poster</th>
                  <th>Video link</th>
                  <th>Issues</th>
                </tr>
              </thead>
              <tbody>
                {validatedRows.map((row) => (
                  <tr key={row.rowNumber} className={row.status === 'invalid' ? 'bulk-row-invalid' : ''}>
                    <td>{row.rowNumber}</td>
                    <td>
                      <span className={`role-pill ${row.status === 'ready' ? 'active' : row.status === 'invalid' ? 'blocked' : ''}`}>
                        {row.status}
                      </span>
                    </td>
                    <td><strong>{row.title || '—'}</strong></td>
                    <td>{row.type || '—'}</td>
                    <td>{row.year || '—'}</td>
                    <td>{row.genre || '—'}</td>
                    <td>{row.ageRating || '—'}</td>
                    <td>{row.contentStatus}</td>
                    <td className="bulk-url-cell" title={row.poster}>{row.poster ? 'OK' : '—'}</td>
                    <td className="bulk-url-cell" title={row.video}>{row.video || '—'}</td>
                    <td>{[...row.errors, ...row.warnings].join(' ') || 'Ready'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result?.failed?.length > 0 && (
        <div className="bulk-upload-errors">
          <h3>Server import errors</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Row</th><th>Title</th><th>Reason</th></tr></thead>
              <tbody>
                {result.failed.map((item) => (
                  <tr key={`${item.row}-${item.title}`}><td>{item.row}</td><td>{item.title}</td><td>{item.error}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
