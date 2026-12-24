const videoExtensions = /\.(mp4|m4v|webm|ogv|ogg|mov)$/i

function directMediaKind(url) {
  const pathname = decodeURIComponent(url.pathname).toLowerCase()
  if (/\.m3u8$/.test(pathname)) return 'hls'
  if (/\.mpd$/.test(pathname)) return 'dash'
  if (videoExtensions.test(pathname)) return 'video'

  // Signed CDN URLs often hide the extension in the query string. Accept an
  // explicit media type hint without treating ordinary webpages as playable.
  const hints = [...url.searchParams.entries()]
    .filter(([key]) => /^(format|type|mime|mimetype|content-type|response-content-type)$/i.test(key))
    .map(([, value]) => value.toLowerCase())
  if (hints.some((value) => /(?:mpegurl|m3u8)/.test(value))) return 'hls'
  if (hints.some((value) => /(?:dash\+xml|^\.?mpd$)/.test(value))) return 'dash'
  if (hints.some((value) => /^video\//.test(value) || /^\.?[a-z0-9]+$/.test(value) && videoExtensions.test(`.${value.replace(/^\./, '')}`))) return 'video'
  return null
}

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
    const kind = directMediaKind(url)
    if (kind) return { kind, url: url.href }
    return null
  } catch { return null }
}

export function isDirectVideoUrl(value = '') {
  const source = playbackSource(value)
  return source?.kind === 'video' || source?.kind === 'hls' || source?.kind === 'dash'
}
