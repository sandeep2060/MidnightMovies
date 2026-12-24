const videoExtensions = /\.(mp4|m4v|webm|ogv|ogg|mov)$/i

export function playbackSource(value = '') {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    const host = url.hostname.replace(/^www\./, '').toLowerCase()

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0]
      return id ? { kind: 'embed', url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?controls=1&playsinline=1&rel=0` } : null
    }
    if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      const id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
      return id ? { kind: 'embed', url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?controls=1&playsinline=1&rel=0` } : null
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = url.pathname.match(/\/(?:video\/)?(\d+)(?:\/|$)/)?.[1]
      return id ? { kind: 'embed', url: `https://player.vimeo.com/video/${id}` } : null
    }
    if (/\.m3u8$/i.test(url.pathname)) return { kind: 'hls', url: url.href }
    if (videoExtensions.test(url.pathname)) return { kind: 'video', url: url.href }
    return null
  } catch { return null }
}

export function isDirectVideoUrl(value = '') {
  const source = playbackSource(value)
  return source?.kind === 'video' || source?.kind === 'hls'
}
