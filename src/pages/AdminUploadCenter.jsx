import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, Cloud, FileVideo2, HardDrive, LoaderCircle, RefreshCw, RotateCcw, Upload, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { buildChunkRanges, formatStorageBytes, uploadChunkBytes, uploadFileError } from '../../shared/storage.js'
import BulkMovieUpload from '../components/BulkMovieUpload'

const titleLabel = (movie) => `${movie.title}${movie.year ? ` · ${movie.year}` : ''}`
const readableEta = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 1) return 'Calculating…'
  if (seconds < 60) return `~${Math.ceil(seconds)} sec left`
  const minutes = Math.ceil(seconds / 60)
  return minutes < 60 ? `~${minutes} min left` : `~${Math.floor(minutes / 60)} hr ${minutes % 60} min left`
}

export default function AdminUploadCenter({ catalog = [], categories = [], canWrite = false, canPublish = false, onImported }) {
  const [providers, setProviders] = useState([])
  const [storageLoading, setStorageLoading] = useState(true)
  const [storageError, setStorageError] = useState('')
  const [tasks, setTasks] = useState([])
  const [defaultMovieId, setDefaultMovieId] = useState('')
  const [dragging, setDragging] = useState(false)
  const [queueRunning, setQueueRunning] = useState(false)
  const fileInput = useRef(null)
  const activeRequests = useRef(new Map())
  const running = useRef(false)

  const titles = useMemo(() => [...catalog].sort((a, b) => a.title.localeCompare(b.title)), [catalog])
  const totalAvailableBytes = providers.filter((provider) => provider.ready).reduce((sum, provider) => sum + Number(provider.availableBytes || 0), 0)

  const refreshStorage = useCallback(async () => {
    setStorageLoading(true)
    setStorageError('')
    try {
      const result = await apiRequest('/admin/storage/usage')
      setProviders(Array.isArray(result.providers) ? result.providers : [])
    } catch (cause) {
      setStorageError(cause.message || 'Could not read storage usage.')
    } finally { setStorageLoading(false) }
  }, [])

  useEffect(() => { refreshStorage() }, [refreshStorage])
  useEffect(() => {
    if (!defaultMovieId && titles.length) setDefaultMovieId(String(titles[0].id))
  }, [defaultMovieId, titles])
  useEffect(() => () => activeRequests.current.forEach((controller) => controller.abort()), [])

  const updateTask = (taskId, update) => setTasks((current) => current.map((task) => task.id === taskId ? { ...task, ...update } : task))

  function addFiles(files) {
    const next = Array.from(files || []).map((file) => {
      const validationError = uploadFileError(file)
      const movie = titles.find((item) => String(item.id) === defaultMovieId)
      return {
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        movieId: defaultMovieId,
        makePrimary: !movie?.video,
        progress: 0,
        speed: '',
        eta: '',
        status: validationError ? 'failed' : 'queued',
        error: validationError,
        completedUpload: null,
      }
    })
    setTasks((current) => [...current, ...next])
  }

  async function attachCompleted(task) {
    const upload = task.completedUpload
    if (!upload || !task.movieId) {
      updateTask(task.id, { status: 'attach_failed', error: 'Choose a title before attaching this file.' })
      return false
    }
    try {
      const attached = await apiRequest('/admin/videos/attach', {
        method: 'POST',
        body: {
          movieId: Number(task.movieId),
          provider: upload.provider,
          key: upload.key,
          filename: task.file.name,
          contentType: task.file.type || 'video/mp4',
          makePrimary: task.makePrimary,
        },
      })
      updateTask(task.id, { status: 'completed', progress: 100, error: '', url: attached.url, speed: '', eta: '' })
      window.dispatchEvent(new Event('movies-updated'))
      await refreshStorage()
      return true
    } catch (cause) {
      updateTask(task.id, { status: 'attach_failed', error: cause.message || 'Upload finished, but could not attach it to the title.' })
      return false
    }
  }

  async function uploadTask(task) {
    if (!task.movieId) {
      updateTask(task.id, { status: 'failed', error: 'Choose the title this video belongs to.' })
      return
    }
    if (task.completedUpload) {
      await attachCompleted(task)
      return
    }
    const validationError = uploadFileError(task.file)
    if (validationError) {
      updateTask(task.id, { status: 'failed', error: validationError })
      return
    }

    const controller = new AbortController()
    activeRequests.current.set(task.id, controller)
    let uploadSession
    const startedAt = performance.now()
    updateTask(task.id, { status: 'uploading', progress: 0, error: '', speed: '', eta: '' })
    try {
      const upload = await apiRequest('/admin/videos/start', {
        method: 'POST',
        body: { filename: task.file.name, contentType: task.file.type || 'video/mp4', sizeBytes: task.file.size },
      })
      uploadSession = upload
      const chunks = buildChunkRanges(task.file.size, uploadChunkBytes)
      if (chunks.length > 10000) throw new Error('This file exceeds the upload service part limit.')
      const parts = []
      for (const chunk of chunks) {
        if (controller.signal.aborted) throw new DOMException('Upload cancelled.', 'AbortError')
        const { signedUrl } = await apiRequest('/admin/videos/sign-part', {
          method: 'POST',
          body: { key: upload.key, uploadId: upload.uploadId, provider: upload.provider, partNumber: chunk.partNumber },
        })
        const response = await fetch(signedUrl, {
          method: 'PUT',
          body: task.file.slice(chunk.start, chunk.end),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(`Storage rejected part ${chunk.partNumber} (${response.status}).`)
        const etag = response.headers.get('etag')
        if (!etag) throw new Error('Storage did not return an upload ETag. Check bucket CORS exposes the ETag header.')
        parts.push({ partNumber: chunk.partNumber, etag })
        const uploadedBytes = chunk.end
        const elapsedSeconds = Math.max(0.25, (performance.now() - startedAt) / 1000)
        const bytesPerSecond = uploadedBytes / elapsedSeconds
        updateTask(task.id, {
          progress: Math.round((uploadedBytes / task.file.size) * 100),
          speed: `${formatStorageBytes(bytesPerSecond)}/s`,
          eta: readableEta((task.file.size - uploadedBytes) / bytesPerSecond),
        })
      }
      const completed = await apiRequest('/admin/videos/complete', {
        method: 'POST',
        body: { key: upload.key, uploadId: upload.uploadId, provider: upload.provider, parts },
      })
      uploadSession = null
      const finished = { key: completed.key, provider: completed.provider, url: completed.url }
      updateTask(task.id, { completedUpload: finished, progress: 100, providerName: upload.providerName, status: 'attaching' })
      await attachCompleted({ ...task, completedUpload: finished })
    } catch (cause) {
      if (uploadSession) {
        await apiRequest('/admin/videos/abort', {
          method: 'POST',
          body: { key: uploadSession.key, uploadId: uploadSession.uploadId, provider: uploadSession.provider },
        }).catch(() => {})
      }
      updateTask(task.id, {
        status: controller.signal.aborted ? 'cancelled' : 'failed',
        error: controller.signal.aborted ? 'Upload cancelled. You can retry it.' : (cause.message || 'Upload failed. Retry this file.'),
        speed: '', eta: '',
      })
    } finally {
      activeRequests.current.delete(task.id)
    }
  }

  async function uploadQueue() {
    if (running.current) return
    running.current = true
    setQueueRunning(true)
    try {
      const pending = tasks.filter((task) => ['queued', 'failed', 'cancelled', 'attach_failed'].includes(task.status))
      for (const task of pending) {
        if (task.status === 'failed' && task.error && uploadFileError(task.file)) continue
        await uploadTask(task)
      }
    } finally {
      running.current = false
      setQueueRunning(false)
    }
  }

  function cancelTask(taskId) {
    activeRequests.current.get(taskId)?.abort()
  }

  function removeTask(taskId) {
    if (activeRequests.current.has(taskId)) return
    setTasks((current) => current.filter((task) => task.id !== taskId))
  }

  function changeMovie(taskId, movieId) {
    const movie = titles.find((item) => String(item.id) === movieId)
    updateTask(taskId, { movieId, makePrimary: !movie?.video })
  }

  return <section className="upload-center">
    <div className="upload-center-intro">
      <div><span className="muted-kicker">MEDIA WORKFLOW</span><h2>Upload full movies from one place</h2><p>Drop a video, choose its title, and upload in resumable chunks. Files attach to the catalog only after storage confirms completion.</p></div>
      <button className="table-action" type="button" onClick={refreshStorage} disabled={storageLoading}><RefreshCw size={14} className={storageLoading ? 'spin' : ''}/> Refresh storage</button>
    </div>

    {storageError && <div className="admin-alert error" role="alert"><AlertCircle size={16}/>{storageError}</div>}
    <div className="upload-storage-grid" aria-label="Storage providers">
      {providers.map((provider) => {
        const used = Number(provider.usedBytes || 0)
        const limit = Number(provider.limitBytes || 0)
        const percentage = limit ? Math.min(100, used / limit * 100) : 0
        const state = provider.status === 'ready' ? 'Available' : provider.status === 'free_tier_full' ? 'Free tier full' : provider.status === 'needs_public_url' ? 'Needs public playback URL' : provider.status === 'usage_unavailable' ? 'Usage unavailable' : 'Not connected'
        return <article className="upload-storage-card" key={provider.id}>
          <div className="upload-storage-card-top"><span className="upload-storage-icon"><Cloud size={17}/></span><span className={`upload-storage-state ${provider.ready ? 'is-ready' : ''}`}>{storageLoading ? 'Checking…' : state}</span></div>
          <strong>{provider.name}</strong>
          <div className="upload-storage-usage"><span>{formatStorageBytes(used)} used</span><span>{formatStorageBytes(limit)} free tier</span></div>
          <div className="upload-storage-meter" role="meter" aria-label={`${provider.name} storage used`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(percentage)}><i style={{ width: `${percentage}%` }}/></div>
          <div className="upload-storage-foot"><span>{provider.objectCount ?? 0} objects in app bucket</span><span>{formatStorageBytes(Math.max(0, Number(provider.availableBytes || 0)))} left</span></div>
          {provider.usageError && <small className="upload-storage-warning">{provider.usageError}</small>}
          {provider.id === 'r2' && !provider.configured && <small className="upload-storage-warning">Connect R2 in the Neon Function environment to add its 10 GB free tier.</small>}
          {provider.status === 'needs_public_url' && <small className="upload-storage-warning">Set R2_PUBLIC_BASE_URL to your HTTPS custom media domain. The r2.dev URL is for development only.</small>}
        </article>
      })}
      {!providers.length && <article className="upload-storage-card upload-storage-empty"><HardDrive size={19}/><strong>Storage status unavailable</strong><span>Refresh to check provider usage.</span></article>}
      <article className="upload-storage-card upload-storage-total"><span className="muted-kicker">AVAILABLE FREE CAPACITY</span><strong>{storageLoading ? 'Checking…' : formatStorageBytes(totalAvailableBytes)}</strong><span>Automatic uploads choose the provider with the most available free space.</span></article>
    </div>

    <section className="admin-panel upload-workbench">
      <div className="panel-heading"><div><span className="muted-kicker">UPLOAD QUEUE</span><h2>Choose files and titles</h2><p>Large files upload in 8 MB chunks. The queue runs one file at a time so the storage estimate stays accurate.</p></div><span className="panel-badge">{tasks.length} queued</span></div>
      {titles.length ? <div className={`upload-center-dropzone ${dragging ? 'is-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}>
        <input ref={fileInput} className="upload-center-input" type="file" accept="video/*,.mp4,.m4v,.webm,.mov,.ogv,.ogg" multiple aria-label="Add video files" onChange={(event) => { addFiles(event.target.files); event.target.value = '' }}/>
        <span className="upload-center-drop-icon"><Upload size={20}/></span><strong>Drop video files here</strong><span>or select files from your device · MP4, WebM, MOV, OGV and OGG</span>
        <button className="button button-primary" type="button" onClick={() => fileInput.current?.click()}><FileVideo2 size={15}/> Choose videos</button>
      </div> : <div className="upload-center-no-titles"><FileVideo2 size={20}/><div><strong>Create a title before uploading</strong><p>Choose or create the catalog record first so every video can be attached and previewed.</p></div><Link className="button button-primary" to="/admin/content">Open catalog</Link></div>}

      {tasks.length > 0 && <>
        <div className="upload-queue-toolbar"><span><b>{tasks.filter((task) => task.status === 'completed').length}</b> complete · <b>{tasks.filter((task) => ['failed', 'attach_failed'].includes(task.status)).length}</b> need attention</span><div><button className="table-action" type="button" onClick={() => setTasks((current) => current.filter((task) => !['completed', 'cancelled'].includes(task.status)))} disabled={queueRunning}>Clear finished</button><button className="button button-primary" type="button" onClick={uploadQueue} disabled={queueRunning || !tasks.some((task) => ['queued', 'failed', 'cancelled', 'attach_failed'].includes(task.status))}>{queueRunning ? <><LoaderCircle size={15} className="spin"/> Uploading queue…</> : <><Upload size={15}/> Upload queue</>}</button></div></div>
        <div className="upload-task-list">
          {tasks.map((task) => <article className={`upload-task upload-task-${task.status}`} key={task.id}>
            <div className="upload-task-file"><span className="upload-task-icon">{task.status === 'completed' ? <Check size={17}/> : task.status === 'failed' || task.status === 'attach_failed' ? <AlertCircle size={17}/> : <FileVideo2 size={17}/>}</span><div><strong title={task.file.name}>{task.file.name}</strong><small>{formatStorageBytes(task.file.size)}{task.providerName ? ` · ${task.providerName}` : ''}</small></div></div>
            <label className="upload-task-title">Title<select aria-label={`Title for ${task.file.name}`} value={task.movieId} onChange={(event) => changeMovie(task.id, event.target.value)} disabled={queueRunning || task.status === 'completed'}><option value="">Choose title</option>{titles.map((movie) => <option key={movie.id} value={movie.id}>{titleLabel(movie)}</option>)}</select></label>
            <label className="upload-task-primary"><input type="checkbox" checked={task.makePrimary} onChange={(event) => updateTask(task.id, { makePrimary: event.target.checked })} disabled={queueRunning || task.status === 'completed'}/> Main playback</label>
            <div className="upload-task-progress"><div className="upload-task-progress-bar"><i style={{ width: `${task.progress}%` }}/></div><span>{task.status === 'completed' ? 'Ready' : task.status === 'attaching' ? 'Attaching to title…' : task.status === 'uploading' ? `${task.progress}% · ${task.speed} · ${task.eta}` : task.status === 'cancelled' ? 'Cancelled' : task.status === 'failed' || task.status === 'attach_failed' ? task.error : 'Ready to upload'}</span></div>
            <div className="upload-task-actions">{task.status === 'uploading' ? <button className="table-action danger" type="button" onClick={() => cancelTask(task.id)}>Cancel</button> : task.status === 'completed' ? <a className="table-action" href={task.url} target="_blank" rel="noreferrer">Preview</a> : task.status === 'failed' || task.status === 'cancelled' || task.status === 'attach_failed' ? <button className="table-action" type="button" disabled={queueRunning} onClick={() => uploadTask(task)}>{task.status === 'attach_failed' ? <><RotateCcw size={13}/> Attach again</> : <><RotateCcw size={13}/> Retry</>}</button> : <button className="table-action danger" type="button" disabled={queueRunning} onClick={() => removeTask(task.id)} aria-label={`Remove ${task.file.name}`}><X size={14}/></button>}</div>
          </article>)}
        </div>
      </>}
    </section>

    <aside className="upload-center-guidance"><HardDrive size={17}/><p><strong>Free storage routing:</strong> when connected, Cloudflare R2 (10 GB-month free) is used first when it has more room, then Neon Object Storage (5 GB on the Free plan). Usage shown here is for each app bucket; other buckets on the same provider may also use the free quota.</p></aside>
    {canWrite && <BulkMovieUpload catalog={catalog} categories={categories} canPublish={canPublish} onImported={onImported}/>}
  </section>
}
