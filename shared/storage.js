export const storageFreeTierBytes = Object.freeze({
  r2: 10_000_000_000,
  neon: 5_000_000_000,
})

export const uploadChunkBytes = 8 * 1024 * 1024

export function chooseStorageProvider(providers, requestedBytes) {
  if (!Number.isSafeInteger(requestedBytes) || requestedBytes < 1) return null
  return providers
    .filter((provider) => provider.ready && !provider.usageError && Number(provider.availableBytes) >= requestedBytes)
    .sort((first, second) => Number(second.availableBytes) - Number(first.availableBytes))[0] ?? null
}

export function buildChunkRanges(sizeBytes, chunkSize = uploadChunkBytes) {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || !Number.isSafeInteger(chunkSize) || chunkSize < 1) return []
  const chunks = []
  for (let start = 0; start < sizeBytes; start += chunkSize) {
    chunks.push({ start, end: Math.min(start + chunkSize, sizeBytes), partNumber: chunks.length + 1 })
  }
  return chunks
}

export function formatStorageBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1000)), units.length - 1)
  const amount = bytes / (1000 ** index)
  return `${amount >= 100 ? amount.toFixed(0) : amount >= 10 ? amount.toFixed(1) : amount.toFixed(2)} ${units[index]}`
}

export function uploadFileError(file) {
  if (!file || !Number.isSafeInteger(file.size) || file.size < 1) return 'Choose a non-empty video file.'
  const extension = String(file.name || '').split('.').at(-1)?.toLowerCase()
  const supported = file.type?.startsWith('video/') || ['mp4', 'm4v', 'webm', 'mov', 'ogv', 'ogg'].includes(extension)
  return supported ? '' : 'Choose a video file such as MP4, WebM, MOV, OGV, or OGG.'
}
