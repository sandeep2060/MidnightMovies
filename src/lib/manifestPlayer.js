export function attachManifestPlayer(video, source, options = {}) {
  let cancelled = false
  let player

  if (source.kind === 'hls' && video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = source.url
    return () => {
      video.removeAttribute('src')
      video.load()
    }
  }

  const connect = async () => {
    try {
      if (source.kind === 'hls') {
        const { default: Hls } = await import('hls.js')
        if (cancelled || !Hls.isSupported()) return
        player = new Hls({
          capLevelToPlayerSize: true,
          startLevel: -1,
          maxBufferLength: options.maxBufferLength ?? 30,
          maxMaxBufferLength: options.maxMaxBufferLength ?? 60,
        })
        player.loadSource(source.url)
        player.attachMedia(video)
        return
      }

      if (source.kind === 'dash') {
        const module = await import('dashjs')
        if (cancelled) return
        const dashjs = module.default || module
        player = dashjs.MediaPlayer().create()
        player.initialize(video, source.url, false)
      }
    } catch {
      // Keep an invalid or unsupported stream inside the player surface.
      video.dataset.playbackError = 'true'
    }
  }

  connect()
  return () => {
    cancelled = true
    player?.destroy?.()
    video.removeAttribute('src')
    video.load()
  }
}
