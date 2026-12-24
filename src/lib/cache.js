const prefix = 'midnightmovies-cache:'

export function readCache(key) {
  try {
    const raw = localStorage.getItem(`${prefix}${key}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function writeCache(key, value) {
  try {
    localStorage.setItem(`${prefix}${key}`, JSON.stringify(value))
  } catch {
    // The live API remains the source of truth when browser storage is unavailable.
  }
}
