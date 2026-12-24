import { useEffect, useRef, useState } from 'react'
import { FileImage, FileVideo2, UploadCloud, X } from 'lucide-react'
import { playbackSource } from '../lib/playback'

export default function UploadDropzone({ label, accept, file, currentUrl = '', previewKind, helper, disabled = false, progress = null, onSelect }) {
  const inputRef = useRef(null)
  const videoPreviewRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [fileError, setFileError] = useState('')
  useEffect(() => {
    if (!file) { setPreviewUrl(currentUrl); return undefined }
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, currentUrl])
  const playback = previewKind === 'video' && !file ? playbackSource(previewUrl) : null
  useEffect(() => {
    const video = videoPreviewRef.current
    if (!video || playback?.kind !== 'hls') return undefined
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playback.url
      return () => { video.removeAttribute('src'); video.load() }
    }
    let cancelled = false
    let player
    import('hls.js').then(({ default: Hls }) => {
      if (cancelled || !Hls.isSupported()) return
      player = new Hls({ capLevelToPlayerSize: true, startLevel: -1, maxBufferLength: 12, maxMaxBufferLength: 24 })
      player.loadSource(playback.url)
      player.attachMedia(video)
    })
    return () => { cancelled = true; player?.destroy() }
  }, [playback?.kind, playback?.url])
  const select = (nextFile) => {
    if (disabled) return
    if (nextFile) {
      const extension = nextFile.name.split('.').at(-1)?.toLowerCase() || ''
      const valid = previewKind === 'image'
        ? nextFile.type.startsWith('image/') && nextFile.size <= 8 * 1024 * 1024
        : nextFile.type.startsWith('video/') || ['mp4','webm','mov','m4v','ogv'].includes(extension)
      if (!valid) { setFileError(previewKind === 'image' ? 'Choose an image file up to 8 MB.' : 'Choose a supported video file.'); return }
    }
    setFileError('')
    onSelect(nextFile || null)
    if (inputRef.current) inputRef.current.value = ''
  }
  const handleDrop = (event) => {
    event.preventDefault(); setDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) select(dropped)
  }
  const isDirectVideo = previewKind === 'video' && (file || playback?.kind === 'video' || playback?.kind === 'hls')
  const embedUrl = playback?.kind === 'embed' ? playback.url : null
  return <div className="media-drop-field">
    <span className="media-drop-label">{label}</span>
    <div className={`media-dropzone ${dragging ? 'dragging' : ''} ${disabled ? 'is-disabled' : ''}`} onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false) }} onDrop={handleDrop}>
      <input ref={inputRef} type="file" aria-label={label} accept={accept} disabled={disabled} tabIndex={-1} onChange={(event) => select(event.target.files?.[0])}/>
      <span className="media-drop-icon">{previewKind === 'image' ? <FileImage size={19}/> : <FileVideo2 size={19}/>}</span>
      <div className="media-drop-copy"><strong>{file ? file.name : previewUrl ? 'Preview current link or choose a file' : 'Drop a file here or browse'}</strong><small>{helper}</small>{file && <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>}</div>
      <div className="media-drop-actions"><button type="button" className="table-action" disabled={disabled} onClick={() => inputRef.current?.click()}>Browse files</button>{file && <button type="button" className="table-action danger" onClick={() => select(null)} aria-label={`Remove ${label} file`}><X size={13}/></button>}</div>
      {progress !== null && <div className="media-progress-wrap" role="status" aria-label={`${label} upload progress ${progress}%`}><div className="media-progress"><i style={{ width: `${progress}%` }}/></div><small>{progress}% uploaded</small></div>}
    </div>
    {fileError && <small className="media-drop-error" role="alert">{fileError}</small>}
    {previewUrl && <div className={`media-preview ${previewKind === 'image' ? 'image-preview' : 'video-preview'}`}>
      {previewKind === 'image' ? <img src={previewUrl} alt={`${label} preview`}/> : isDirectVideo ? <video ref={videoPreviewRef} src={file || playback?.kind === 'video' ? previewUrl : undefined} controls playsInline preload="metadata">Video preview is unavailable in this browser.</video> : embedUrl ? <iframe src={embedUrl} title="Video preview" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowFullScreen/> : <div className="preview-link-fallback"><FileVideo2 size={19}/><span>Use a direct video/HLS URL or official YouTube/Vimeo link.</span></div>}
      <span className="preview-caption">{file ? 'Selected file preview' : 'Current source preview'}</span>
    </div>}
  </div>
}
