import { createRemoteJWKSet, jwtVerify } from 'jose'
import { Pool } from 'pg'
import { attachDatabasePool } from '@neon/functions'
import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client, UploadPartCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { chooseStorageProvider, storageFreeTierBytes } from '../../shared/storage.js'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
attachDatabasePool(pool)

const jwks = process.env.NEON_AUTH_JWKS_URL
  ? createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL))
  : null
const authIssuer = process.env.NEON_AUTH_BASE_URL
  ? new URL(process.env.NEON_AUTH_BASE_URL).origin
  : null
const origins = new Set((process.env.ALLOWED_ORIGINS ?? '')
  .split(',').map((origin) => origin.trim()).filter(Boolean))
const storageClients = new Map()

function normalizeBaseUrl(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.toString().replace(/\/+$/, '') : null
  } catch { return null }
}

function storageProviderConfigs() {
  const r2Endpoint = process.env.R2_ENDPOINT_URL_S3
    || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '')
  const r2Configured = Boolean(r2Endpoint && process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY)
  const neonEndpoint = process.env.AWS_ENDPOINT_URL_S3 || ''
  const neonBucket = process.env.NEON_OBJECT_STORAGE_BUCKET || 'movie-posters'
  const neonConfigured = Boolean(neonEndpoint && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)
  return [
    {
      id: 'r2', name: 'Cloudflare R2', configured: r2Configured,
      endpoint: r2Endpoint, bucket: process.env.R2_BUCKET_NAME || '', region: 'auto',
      accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      publicBaseUrl: normalizeBaseUrl(process.env.R2_PUBLIC_BASE_URL), limitBytes: storageFreeTierBytes.r2,
      freeTierLabel: '10 GB-month free',
    },
    {
      id: 'neon', name: 'Neon Object Storage', configured: neonConfigured,
      endpoint: neonEndpoint, bucket: neonBucket, region: process.env.AWS_REGION || 'us-east-2',
      accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      publicBaseUrl: normalizeBaseUrl(neonEndpoint ? `${neonEndpoint.replace(/\/+$/, '')}/${neonBucket}` : ''),
      limitBytes: storageFreeTierBytes.neon, freeTierLabel: '5 GB per project',
    },
  ]
}

function storageProvider(id) {
  const config = storageProviderConfigs().find((item) => item.id === id)
  if (!config?.configured) return null
  if (!storageClients.has(id)) {
    storageClients.set(id, new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    }))
  }
  return { ...config, client: storageClients.get(id) }
}

function publicObjectUrl(provider, key) {
  if (!provider?.publicBaseUrl) return null
  const safeKey = key.split('/').map((part) => encodeURIComponent(part)).join('/')
  return `${provider.publicBaseUrl}/${safeKey}`
}

async function storageUsageSnapshot() {
  const configured = storageProviderConfigs()
  return Promise.all(configured.map(async (config) => {
    const base = {
      id: config.id, name: config.name, configured: config.configured,
      limitBytes: config.limitBytes, freeTierLabel: config.freeTierLabel,
      usedBytes: 0, objectCount: 0, availableBytes: 0, ready: false,
      publicPlaybackReady: Boolean(config.publicBaseUrl), scope: 'app bucket',
    }
    if (!config.configured) return { ...base, status: 'not_configured' }
    if (!config.publicBaseUrl) return { ...base, status: 'needs_public_url' }
    try {
      const provider = storageProvider(config.id)
      let continuationToken
      do {
        const page = await provider.client.send(new ListObjectsV2Command({
          Bucket: provider.bucket,
          MaxKeys: 1000,
          ContinuationToken: continuationToken,
        }))
        for (const object of page.Contents || []) {
          base.usedBytes += Number(object.Size || 0)
          base.objectCount += 1
        }
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (continuationToken)
      base.availableBytes = Math.max(0, base.limitBytes - base.usedBytes)
      base.ready = base.availableBytes > 0
      base.status = base.ready ? 'ready' : 'free_tier_full'
      return base
    } catch {
      return { ...base, status: 'usage_unavailable', usageError: 'Could not read this bucket. Check the provider credentials and ListBucket permission.' }
    }
  }))
}

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers })
const error = (message, status = 400) => json({ error: message }, status)

function corsHeaders(request) {
  const origin = request.headers.get('origin')
  if (origin && !origins.has(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin ?? 'https://midnightmovies.vercel.app',
    'Access-Control-Allow-Headers': 'authorization, content-type, x-object-key, x-upload-id, x-storage-provider, x-part-number, x-is-final',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

async function getUser(request) {
  if (!jwks || !authIssuer) throw new Error('AUTH_NOT_CONFIGURED')
  const authorization = request.headers.get('authorization')
  if (!authorization?.toLowerCase().startsWith('bearer ')) return null
  try {
    const { payload } = await jwtVerify(authorization.slice(7), jwks, { issuer: authIssuer })
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

async function requireUser(request) {
  const userId = await getUser(request)
  return userId ? { userId } : null
}

async function roleFor(userId) {
  const result = await pool.query('SELECT role FROM public.app_user_roles WHERE user_id = $1', [userId])
  return result.rows[0]?.role ?? 'viewer'
}

async function requireAdmin(userId) {
  return ['admin', 'super_admin'].includes(await roleFor(userId))
}

function adminPermissionFor(path, method) {
  if (path === '/admin/role-permissions' || /^\/admin\/role-permissions\//.test(path)
    || /^\/admin\/users\/[0-9a-f-]+\/role$/i.test(path)) return 'roles.manage'
  if (path === '/admin/users') return method === 'GET' ? 'users.read' : 'users.moderate'
  if (/^\/admin\/users\/[0-9a-f-]+\/(block|unblock)$/i.test(path)) return 'users.moderate'
  if (/^\/admin\/(analytics|viewing-sessions|movie-reports|searches|search-insights)(\/|$)/.test(path)) return 'analytics.read'
  if (/^\/admin\/audit-logs(\/|$)/.test(path)) return 'audit.read'
  if (/^\/admin\/(homepage-sections)(\/|$)/.test(path)) return 'homepage.manage'
  if (/^\/admin\/(subscription-plans|subscriptions|ad-placements)(\/|$)/.test(path)) return 'monetization.manage'
  if (/^\/admin\/(media-assets|posters|videos|storage|transcode-jobs)(\/|$)/.test(path)) return 'media.manage'
  if (/^\/admin\/categories(\/|$)/.test(path)) return method === 'GET' ? 'catalog.read' : 'taxonomy.manage'
  if (/^\/admin\/movies(\/|$)/.test(path)) {
    if (method === 'GET') return 'catalog.read'
    if (method === 'DELETE') return 'catalog.delete'
    if (method === 'POST') return 'catalog.write'
    return 'catalog.write'
  }
  if (/^\/admin\/series(\/|$)/.test(path)) {
    if (method === 'GET') return 'catalog.read'
    if (method === 'DELETE') return 'catalog.delete'
    return 'catalog.write'
  }
  return 'admin.access'
}

async function hasAdminPermission(userId, permission) {
  const role = await roleFor(userId)
  if (role === 'admin' || role === 'super_admin') return true
  if (permission === 'roles.manage') return false
  const result = await pool.query(
    'SELECT 1 FROM public.app_role_permissions WHERE role = $1 AND permission = $2 LIMIT 1',
    [role, permission],
  )
  return result.rowCount > 0
}

async function permissionsFor(userId) {
  const role = await roleFor(userId)
  if (role === 'admin' || role === 'super_admin') return ['*']
  const result = await pool.query(
    'SELECT permission FROM public.app_role_permissions WHERE role = $1 ORDER BY permission',
    [role],
  )
  return result.rows.map((row) => row.permission).filter((permission) => permission !== 'roles.manage')
}

async function recordAdminAction(userId, action, targetType, targetId, previousState = null, newState = null) {
  await pool.query(`INSERT INTO public.admin_activity_logs
    (actor_user_id, action, target_type, target_id, previous_state, new_state)
    VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
  [userId, action, targetType, targetId == null ? null : String(targetId), previousState == null ? null : JSON.stringify(previousState), newState == null ? null : JSON.stringify(newState)])
}

async function readJson(request) {
  try { return await request.json() } catch { return null }
}

function movieFields() {
  return `id, title, type, year, rating::text AS rating, age_rating, genre, duration,
    poster_url AS poster, backdrop_url AS backdrop, video_url AS video, trailer_url AS trailer,
    cast_names, crew_names, description, content_status, scheduled_for, published_at, archived_at, updated_at`
}

const publicTitlePredicate = `(m.content_status = 'published' OR (m.content_status = 'scheduled' AND m.scheduled_for <= now()))`

function playbackMinimumAgeSql(movieAlias = 'm') {
  return `GREATEST(COALESCE(agecat.minimum_age, 0), CASE WHEN lower(trim(COALESCE(${movieAlias}.age_rating, ''))) IN ('adult', '18+', 'nc-17') THEN 18 ELSE 0 END)`
}

function playbackRestrictionSql(movieAlias = 'm', userParameter = '$1') {
  const minimumAge = playbackMinimumAgeSql(movieAlias)
  return `(${minimumAge} >= 18 AND NOT (${userParameter}::text IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.app_user_profiles adult_profile
    WHERE adult_profile.user_id = ${userParameter}
      AND adult_profile.birth_date <= CURRENT_DATE - make_interval(years => ${minimumAge})
  )))`
}

function validMediaUrl(value) {
  if (!value) return true
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}

function validPlaybackUrl(value) {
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
    return hints.some((hint) => /(?:mpegurl|m3u8|dash\+xml|^\.?mpd$)/.test(hint) || /^video\//.test(hint) || /^\.?[a-z0-9]+$/.test(hint) && /^(?:\.?mp4|\.?m4v|\.?webm|\.?ogv|\.?ogg|\.?mov)$/i.test(hint))
  } catch { return false }
}

const playbackSourceHelp = 'Use a direct video file, HLS (.m3u8), MPEG-DASH (.mpd), or an official YouTube/Vimeo link. Signed media URLs can include a format or MIME type hint.'

async function prepareMovieInput(body, defaultStatus = 'published', options = {}) {
  const contentStatus = body?.contentStatus ?? defaultStatus
  if (!['draft', 'published', 'scheduled', 'archived'].includes(contentStatus)) return { error: 'Choose a valid content status.' }
  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  const rawType = typeof body?.type === 'string' ? body.type.trim() : ''
  const rawYear = String(body?.year ?? '').trim()
  const year = rawYear ? Number(rawYear) : null
  const rawRating = String(body?.rating ?? '').trim()
  const rating = rawRating ? Number(rawRating) : null
  const rawAgeRating = typeof body?.ageRating === 'string' ? body.ageRating.trim() : ''
  const rawGenre = typeof body?.genre === 'string' ? body.genre.trim() : ''
  const duration = typeof body?.duration === 'string' ? body.duration.trim() : ''
  const poster = typeof body?.poster === 'string' ? body.poster.trim() : ''
  const backdrop = typeof body?.backdrop === 'string' ? body.backdrop.trim() : ''
  const video = typeof body?.video === 'string' ? body.video.trim() : ''
  const trailer = typeof body?.trailer === 'string' ? body.trailer.trim() : ''
  const description = typeof body?.description === 'string' ? body.description.trim() : ''
  const castNames = typeof body?.castNames === 'string' ? body.castNames.trim() : ''
  const crewNames = typeof body?.crewNames === 'string' ? body.crewNames.trim() : ''
  const scheduledValue = typeof body?.scheduledFor === 'string' ? body.scheduledFor.trim() : ''
  const scheduledDate = scheduledValue ? new Date(scheduledValue) : null
  const scheduledFor = contentStatus === 'scheduled' && scheduledDate && !Number.isNaN(scheduledDate.valueOf()) ? scheduledDate.toISOString() : null
  const requiresPlayback = contentStatus === 'published' || contentStatus === 'scheduled'
  if ((rawYear && (!Number.isInteger(year) || year < 1888 || year > 2200))
    || (rawRating && (!Number.isFinite(rating) || rating < 0 || rating > 10))) {
    return { error: 'Enter a valid release year and rating.' }
  }
  const missing = [
    !title && 'title',
    requiresPlayback && (!Number.isInteger(year) || year < 1888 || year > 2200) && 'release year',
    requiresPlayback && (!Number.isFinite(rating) || rating < 0 || rating > 10) && 'rating',
    requiresPlayback && !rawType && 'type',
    requiresPlayback && !rawAgeRating && 'age rating',
    requiresPlayback && !rawGenre && 'genre',
    requiresPlayback && !duration && 'duration',
    requiresPlayback && !poster && 'poster',
    requiresPlayback && !description && 'description',
    requiresPlayback && !video && 'playback source',
  ].filter(Boolean)
  if (missing.length) return { error: `Complete the required fields: ${missing.join(', ')}.` }
  if (contentStatus === 'scheduled' && (!scheduledFor || new Date(scheduledFor) <= new Date())) return { error: 'Choose a future date and time for scheduled publication.' }
  if (!validMediaUrl(video) || !validMediaUrl(trailer) || !validMediaUrl(poster) || !validMediaUrl(backdrop)) return { error: 'Artwork, playback, trailer, and backdrop links must use http or https.' }
  if (video && !validPlaybackUrl(video)) return { error: playbackSourceHelp }

  const categories = await resolveMovieCategories(rawType, rawGenre, rawAgeRating, options)
  if (categories.unmatched_genres?.length) {
    return { error: `Unknown genre${categories.unmatched_genres.length > 1 ? 's' : ''}: ${categories.unmatched_genres.map((g) => `"${g}"`).join(', ')}. Use comma-separated genres from your existing options.` }
  }
  const missingCategories = [
    (requiresPlayback || rawType) && !categories.type_name && 'type',
    (requiresPlayback || rawGenre) && !categories.genre_name && 'genre',
    (requiresPlayback || rawAgeRating) && !categories.age_name && 'age rating',
  ].filter(Boolean)
  if (missingCategories.length) return { error: `Neon could not match the selected ${missingCategories.join(', ')}. Refresh the options and retry.` }
  return { movie: {
    title, type: categories.type_name, year, rating, ageRating: categories.age_name || '16+',
    genre: categories.genre_name, duration: duration || null, poster: poster || null,
    backdrop: backdrop || null, video: video || null, trailer: trailer || null,
    castNames: castNames || null, crewNames: crewNames || null, description: description || null,
    contentStatus, scheduledFor,
  } }
}

function parseGenreList(value) {
  const seen = new Set()
  const genres = []
  for (const part of String(value ?? '').split(/[,;|]|\s+\/\s+/)) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    genres.push(trimmed)
  }
  return genres
}

async function resolveMovieCategories(type, genre, ageRating, { autoCreateGenres = false } = {}) {
  const requestedGenres = parseGenreList(genre)
  const [baseResult, genreResult] = await Promise.all([
    pool.query(`SELECT
        (SELECT name FROM public.movie_categories WHERE kind='type' AND lower(trim(name))=lower(trim($1)) LIMIT 1) AS type_name,
        (SELECT name FROM public.movie_categories WHERE kind='age' AND minimum_age IS NOT NULL AND lower(trim(name))=lower(trim($2)) LIMIT 1) AS age_name`,
    [String(type ?? ''), String(ageRating ?? '')]),
    pool.query(`SELECT name, kind FROM public.movie_categories`),
  ])
  const genreLookup = new Map(
    genreResult.rows
      .filter((row) => row.kind === 'genre')
      .map((row) => [row.name.trim().toLowerCase(), row.name])
  )
  const allNames = new Set(genreResult.rows.map((row) => row.name.trim().toLowerCase()))
  const matchedGenres = []
  const unmatchedGenres = []
  for (const item of requestedGenres) {
    const key = item.toLowerCase()
    const canonical = genreLookup.get(key)
    if (canonical) {
      matchedGenres.push(canonical)
    } else if (autoCreateGenres && item.length <= 64 && !allNames.has(key)) {
      const inserted = await pool.query(
        `INSERT INTO public.movie_categories (name, kind, minimum_age) VALUES ($1, 'genre', NULL) ON CONFLICT (name) DO NOTHING RETURNING name`,
        [item]
      )
      const savedName = inserted.rows[0]?.name || item
      genreLookup.set(key, savedName)
      allNames.add(key)
      matchedGenres.push(savedName)
    } else {
      unmatchedGenres.push(item)
    }
  }
  return {
    type_name: baseResult.rows[0]?.type_name ?? null,
    age_name: baseResult.rows[0]?.age_name ?? null,
    genre_name: requestedGenres.length > 0 && unmatchedGenres.length === 0 ? matchedGenres.join(', ') : null,
    unmatched_genres: unmatchedGenres,
  }
}

async function approximateLocation(request) {
  const candidates = [request.headers.get('cf-connecting-ip'), request.headers.get('x-real-ip'), request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()]
  const ip = candidates.find((candidate) => candidate && isIP(candidate))
  if (!ip) return { city: null, country: null }
  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,country`, { signal: AbortSignal.timeout(2500) })
    if (!response.ok) return { city: null, country: null }
    const location = await response.json()
    return location.success ? { city: location.city || null, country: location.country || null } : { city: null, country: null }
  } catch {
    return { city: null, country: null }
  }
}

async function handle(request) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/$/, '') || '/'

  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (request.method === 'GET' && path === '/health') {
    await pool.query('SELECT 1')
    return json({ ok: true, postgres: 'connected', storage: Boolean(process.env.AWS_ENDPOINT_URL_S3), auth: Boolean(jwks) })
  }

  if (request.method === 'GET' && path === '/movies') {
    const userId = jwks ? await getUser(request) : null
    const playbackRestricted = playbackRestrictionSql()
    const publicFields = movieFields().replace('video_url AS video', `CASE WHEN ${playbackRestricted} THEN NULL ELSE m.video_url END AS video`)
    const [result, filterResult] = await Promise.all([pool.query(`SELECT ${publicFields}, ${playbackRestricted} AS playback_restricted FROM public.movies m
      LEFT JOIN public.movie_categories agecat ON agecat.name = m.age_rating AND agecat.kind = 'age'
      WHERE ${publicTitlePredicate} ORDER BY m.id`, [userId]), pool.query('SELECT name, kind, minimum_age FROM public.movie_categories ORDER BY kind, lower(name)')])
    return json({ movies: result.rows, categories: filterResult.rows })
  }

  if (request.method === 'GET' && path === '/homepage-sections') {
    const viewerId = jwks ? await getUser(request) : null
    const playbackRestricted = playbackRestrictionSql('m')
    const result = await pool.query(`SELECT h.id, h.slug, h.title, h.section_type, h.sort_order,
        COALESCE(json_agg(json_build_object('id',m.id,'title',m.title,'type',m.type,'year',m.year,
          'rating',m.rating::text,'age_rating',m.age_rating,'genre',m.genre,'duration',m.duration,
          'poster',m.poster_url,'backdrop',m.backdrop_url,'video',CASE WHEN ${playbackRestricted} THEN NULL ELSE m.video_url END,'playback_restricted',${playbackRestricted},'description',m.description))
          FILTER (WHERE m.id IS NOT NULL AND (m.content_status = 'published' OR (m.content_status = 'scheduled' AND m.scheduled_for <= now()))), '[]'::json) AS movies
      FROM public.homepage_sections h LEFT JOIN public.homepage_section_movies hm ON hm.section_id=h.id
      LEFT JOIN public.movies m ON m.id=hm.movie_id
      LEFT JOIN public.movie_categories agecat ON agecat.name=m.age_rating AND agecat.kind='age'
      WHERE h.is_active=true GROUP BY h.id ORDER BY h.sort_order,h.id`, [viewerId])
    return json({ sections: result.rows })
  }

  if (request.method === 'GET' && path === '/home-feed') {
    const userId = jwks ? await getUser(request) : null
    const playbackRestricted = playbackRestrictionSql('m')
    const publicFields = `m.${movieFields().replaceAll(', ', ', m.')}`
      .replace('m.video_url AS video', `CASE WHEN ${playbackRestricted} THEN NULL ELSE m.video_url END AS video`)
    const result = await pool.query(`WITH profile AS (
        SELECT city, country FROM public.app_user_profiles WHERE user_id=$1
      ), activity AS (
        SELECT movie_id, count(*) FILTER (WHERE started_at >= now()-interval '24 hours')::integer AS views_24h,
          count(*) FILTER (WHERE started_at >= now()-interval '7 days')::integer AS views_7d,
          count(*) FILTER (WHERE started_at >= now()-interval '14 days' AND started_at < now()-interval '7 days')::integer AS views_prev7d,
          count(*)::integer AS views_all, count(DISTINCT user_id)::integer AS viewers_all,
          coalesce(sum(active_seconds),0)::integer AS watch_seconds
        FROM public.movie_view_sessions GROUP BY movie_id
      ), local_activity AS (
        SELECT v.movie_id, count(*)::integer AS nearby_views
        FROM public.movie_view_sessions v JOIN public.app_user_profiles p ON p.user_id=v.user_id CROSS JOIN profile me
        WHERE (me.city IS NOT NULL AND lower(p.city)=lower(me.city))
           OR (me.city IS NULL AND me.country IS NOT NULL AND lower(p.country)=lower(me.country))
        GROUP BY v.movie_id
      ), saved AS (
        SELECT movie_id, count(*)::integer AS saves FROM public.watchlist_items GROUP BY movie_id
      ), searched AS (
        SELECT m.id AS movie_id, count(s.id)::integer AS searches
        FROM public.movies m LEFT JOIN public.user_searches s
          ON lower(s.query) LIKE '%' || lower(m.title) || '%' OR lower(m.title) LIKE '%' || lower(s.query) || '%'
          OR lower(s.query) LIKE '%' || lower(m.genre) || '%'
        GROUP BY m.id
      ), preference AS (
        SELECT m.genre, count(*)::integer AS affinity FROM public.movie_view_sessions v
        JOIN public.movies m ON m.id=v.movie_id WHERE v.user_id=$1 GROUP BY m.genre
      ), unfinished AS (
        SELECT DISTINCT ON (movie_id) movie_id FROM public.movie_view_sessions
        WHERE user_id=$1 AND ended_at IS NULL AND last_seen_at >= now()-interval '30 days'
        ORDER BY movie_id, last_seen_at DESC
      )
      SELECT ${publicFields}, ${playbackRestricted} AS playback_restricted, coalesce(a.views_24h,0) AS views_24h, coalesce(a.views_7d,0) AS views_7d,
        coalesce(a.views_prev7d,0) AS views_prev7d, coalesce(a.views_all,0) AS views_all,
        coalesce(a.viewers_all,0) AS viewers_all, coalesce(a.watch_seconds,0) AS watch_seconds,
        coalesce(l.nearby_views,0) AS nearby_views, coalesce(s.saves,0) AS saves,
        coalesce(q.searches,0) AS searches, coalesce(p.affinity,0) AS genre_affinity,
        (u.movie_id IS NOT NULL) AS unfinished
      FROM public.movies m LEFT JOIN activity a ON a.movie_id=m.id
      LEFT JOIN local_activity l ON l.movie_id=m.id LEFT JOIN saved s ON s.movie_id=m.id
      LEFT JOIN searched q ON q.movie_id=m.id LEFT JOIN preference p ON p.genre=m.genre
      LEFT JOIN unfinished u ON u.movie_id=m.id
      LEFT JOIN public.movie_categories agecat ON agecat.name=m.age_rating AND agecat.kind='age'
      WHERE ${publicTitlePredicate}`, [userId])
    const rows = result.rows
    const max = (key) => Math.max(1, ...rows.map((movie) => Number(movie[key]) || 0))
    const maxima = Object.fromEntries(['views_24h','views_7d','views_prev7d','views_all','viewers_all','watch_seconds','nearby_views','saves','searches','genre_affinity','rating','year'].map((key) => [key, max(key)]))
    const value = (movie, key) => (Number(movie[key]) || 0) / maxima[key]
    const algorithms = {
      most_watched: (m) => value(m, 'views_all'),
      today_trending: (m) => value(m, 'views_24h'),
      weekly_trending: (m) => value(m, 'views_7d'),
      rising_fast: (m) => Math.max(0, Number(m.views_7d)-Number(m.views_prev7d)) / maxima.views_7d,
      most_clicked: (m) => value(m, 'views_all') * .65 + value(m, 'viewers_all') * .35,
      most_searched: (m) => value(m, 'searches'),
      local_favorites: (m) => value(m, 'nearby_views'),
      longest_watch_time: (m) => value(m, 'watch_seconds'),
      most_saved: (m) => value(m, 'saves'),
      continue_watching: (m) => m.unfinished ? 2 : 0,
      for_your_genre: (m) => value(m, 'genre_affinity'),
      top_rated: (m) => value(m, 'rating'),
      newest_titles: (m) => value(m, 'year'),
      discovery_mix: (m) => (value(m,'rating') + (1-value(m,'views_all')) + ((Number(m.id)*37)%101)/101) / 3,
    }
    const ranked = Object.fromEntries(Object.entries(algorithms).map(([key, score]) => [key,
      [...rows].sort((a,b) => score(b)-score(a) || Number(b.rating)-Number(a.rating)).slice(0,8)]))
    return json({ algorithms: ranked, count: rows.length })
  }

  const identity = await requireUser(request)
  if (!identity) return error(jwks ? 'Sign in to continue.' : 'Neon Auth is not configured yet.', jwks ? 401 : 503)
  const { userId } = identity

  if (request.method === 'GET' && path === '/me') {
    const account = await pool.query('SELECT banned FROM neon_auth."user" WHERE id = $1::uuid', [userId])
    return json({ userId, role: await roleFor(userId), permissions: await permissionsFor(userId), blocked: Boolean(account.rows[0]?.banned) })
  }
  const accountStatus = await pool.query('SELECT banned FROM neon_auth."user" WHERE id = $1::uuid', [userId])
  if (accountStatus.rows[0]?.banned) return error('This account has been blocked by an administrator.', 403)

  if (request.method === 'POST' && path === '/profile') {
    const body = await readJson(request)
    const birthDate = typeof body?.birthDate === 'string' ? body.birthDate : ''
    const gender = body?.gender
    const birthCalendar = body?.birthCalendar
    const phoneNumber = typeof body?.phoneNumber === 'string' ? body.phoneNumber : ''
    const parsedDate = new Date(`${birthDate}T00:00:00Z`)
    if (!['male', 'female', 'other'].includes(gender) || !['AD', 'BS'].includes(birthCalendar)
      || !/^\+[1-9]\d{7,14}$/.test(phoneNumber)
      || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(parsedDate.valueOf())
      || parsedDate.toISOString().slice(0, 10) !== birthDate || parsedDate > new Date()) {
      return error('Enter a valid gender, contact number, and date of birth.')
    }
    const location = await approximateLocation(request)
    await pool.query(`INSERT INTO public.app_user_profiles (user_id, gender, birth_date, birth_calendar, phone_number, city, country)
      VALUES ($1, $2, $3::date, $4, $5, $6, $7)
      ON CONFLICT (user_id) DO UPDATE SET gender = EXCLUDED.gender, birth_date = EXCLUDED.birth_date,
        birth_calendar = EXCLUDED.birth_calendar, phone_number = EXCLUDED.phone_number,
        city = EXCLUDED.city, country = EXCLUDED.country, updated_at = now()`,
    [userId, gender, birthDate, birthCalendar, phoneNumber, location.city, location.country])
    return json({ saved: true }, 201)
  }

  if (request.method === 'GET' && path === '/watchlist') {
    const minimumAge = playbackMinimumAgeSql('m')
    const result = await pool.query(`SELECT m.${movieFields().replaceAll(', ', ', m.')}
      FROM public.watchlist_items w
      JOIN public.movies m ON m.id = w.movie_id
      LEFT JOIN public.movie_categories agecat ON agecat.name = m.age_rating AND agecat.kind = 'age'
      WHERE w.user_id = $1 AND (${minimumAge} = 0 OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $1 AND p.birth_date <= CURRENT_DATE - make_interval(years => ${minimumAge})
      )) AND ${publicTitlePredicate}
      ORDER BY w.added_at DESC`, [userId])
    return json({ movies: result.rows })
  }

  if (request.method === 'POST' && path === '/watchlist') {
    const body = await readJson(request)
    const movieId = Number(body?.movieId)
    if (!Number.isInteger(movieId)) return error('movieId must be an integer.')
    const minimumAge = playbackMinimumAgeSql('m')
    const allowed = await pool.query(`SELECT ${minimumAge} = 0 OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $2 AND p.birth_date <= CURRENT_DATE - make_interval(years => ${minimumAge})
      ) AS allowed FROM public.movies m
      LEFT JOIN public.movie_categories agecat ON agecat.name=m.age_rating AND agecat.kind='age'
      WHERE m.id = $1 AND ${publicTitlePredicate}`, [movieId, userId])
    if (!allowed.rowCount) return error('Movie not found.', 404)
    if (!allowed.rows[0].allowed) return error('This title is only available to verified adult accounts.', 403)
    const result = await pool.query(`INSERT INTO public.watchlist_items (user_id, movie_id)
      VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING movie_id`, [userId, movieId])
    if (!result.rowCount) {
      const exists = await pool.query('SELECT 1 FROM public.movies WHERE id = $1', [movieId])
      if (!exists.rowCount) return error('Movie not found.', 404)
    }
    return json({ saved: true }, 201)
  }

  const watchlistMatch = path.match(/^\/watchlist\/(\d+)$/)
  if (request.method === 'DELETE' && watchlistMatch) {
    await pool.query('DELETE FROM public.watchlist_items WHERE user_id = $1 AND movie_id = $2', [userId, Number(watchlistMatch[1])])
    return json({ saved: false })
  }

  if (request.method === 'POST' && path === '/views/start') {
    const body = await readJson(request)
    const movieId = Number(body?.movieId)
    if (!Number.isInteger(movieId)) return error('movieId must be an integer.')
    const minimumAge = playbackMinimumAgeSql('m')
    const allowed = await pool.query(`SELECT ${minimumAge} = 0 OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $2 AND p.birth_date <= CURRENT_DATE - make_interval(years => ${minimumAge})
      ) AS allowed FROM public.movies m
      LEFT JOIN public.movie_categories agecat ON agecat.name=m.age_rating AND agecat.kind='age'
      WHERE m.id = $1 AND ${publicTitlePredicate}`, [movieId, userId])
    if (!allowed.rowCount) return error('Movie not found.', 404)
    if (!allowed.rows[0].allowed) return error('This title is only available to verified adult accounts.', 403)
    const result = await pool.query(`INSERT INTO public.movie_view_sessions (user_id, movie_id)
      VALUES ($1, $2) RETURNING id`, [userId, movieId])
    return json({ sessionId: result.rows[0].id }, 201)
  }

  if (request.method === 'POST' && path === '/searches') {
    const body = await readJson(request)
    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 120) : ''
    if (query.length < 2) return error('Search must contain at least two characters.')
    await pool.query('INSERT INTO public.user_searches (user_id, query) VALUES ($1, $2)', [userId, query])
    return json({ saved: true }, 201)
  }

  const viewMatch = path.match(/^\/views\/([0-9a-f-]+)\/(heartbeat|stop)$/i)
  if (request.method === 'POST' && viewMatch) {
    const [, sessionId, action] = viewMatch
    const result = action === 'stop'
      ? await pool.query(`UPDATE public.movie_view_sessions
          SET active_seconds = active_seconds + LEAST(60, GREATEST(0, EXTRACT(EPOCH FROM (now() - last_seen_at))::integer)),
              last_seen_at = now(), ended_at = now()
          WHERE id = $1 AND user_id = $2 AND ended_at IS NULL RETURNING id`, [sessionId, userId])
      : await pool.query(`UPDATE public.movie_view_sessions
          SET active_seconds = active_seconds + LEAST(60, GREATEST(0, EXTRACT(EPOCH FROM (now() - last_seen_at))::integer)),
              last_seen_at = now()
          WHERE id = $1 AND user_id = $2 AND ended_at IS NULL RETURNING id`, [sessionId, userId])
    return result.rowCount ? json({ ok: true }) : error('Viewing session not found.', 404)
  }

  if (path.startsWith('/admin/')) {
    const permission = adminPermissionFor(path, request.method)
    if (!(await hasAdminPermission(userId, permission))) return error(`Missing admin permission: ${permission}.`, 403)
  }

  if (request.method === 'POST' && path === '/admin/movies') {
    const body = await readJson(request)
    if (body?.contentStatus) {
      const prepared = await prepareMovieInput(body)
      if (prepared.error) return error(prepared.error)
      const movie = prepared.movie
      if (movie.contentStatus !== 'draft' && !(await hasAdminPermission(userId, 'catalog.publish'))) return error('Only an administrator can publish, schedule, or archive a title.', 403)
      const result = await pool.query(`INSERT INTO public.movies
        (title,type,year,rating,age_rating,genre,duration,poster_url,backdrop_url,video_url,trailer_url,cast_names,crew_names,description,
         content_status,scheduled_for,published_at,archived_at,created_by,updated_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
          CASE WHEN $15='published' THEN now() ELSE NULL END,
          CASE WHEN $15='archived' THEN now() ELSE NULL END,$17,$17)
        RETURNING ${movieFields()}`,
      [movie.title,movie.type,movie.year,movie.rating,movie.ageRating,movie.genre,movie.duration,movie.poster,movie.backdrop,movie.video,
        movie.trailer,movie.castNames,movie.crewNames,movie.description,movie.contentStatus,movie.scheduledFor,userId])
      await recordAdminAction(userId, movie.contentStatus === 'published' ? 'movie.created' : `movie.${movie.contentStatus}.created`, 'movie', result.rows[0].id, null, { title: movie.title, status: movie.contentStatus, scheduledFor: movie.scheduledFor })
      return json({ movie: result.rows[0] }, 201)
    }
    if (!(await hasAdminPermission(userId, 'catalog.publish'))) return error('Only an administrator can publish a title.', 403)
    const title = typeof body?.title === 'string' ? body.title.trim() : ''
    let type = body?.type
    const year = Number(body?.year)
    const rating = Number(body?.rating)
    let ageRating = body?.ageRating
    let genre = typeof body?.genre === 'string' ? body.genre.trim() : ''
    const duration = typeof body?.duration === 'string' ? body.duration.trim() : ''
    const poster = typeof body?.poster === 'string' ? body.poster.trim() : ''
    const description = typeof body?.description === 'string' ? body.description.trim() : ''
    const video = typeof body?.video === 'string' ? body.video.trim() : ''
    const trailer = typeof body?.trailer === 'string' ? body.trailer.trim() : ''
    const castNames = typeof body?.castNames === 'string' ? body.castNames.trim() : ''
    const crewNames = typeof body?.crewNames === 'string' ? body.crewNames.trim() : ''
    const missing = [!title && 'title', (!Number.isInteger(year) || year < 1888 || year > 2200) && 'release year', (!String(body?.rating ?? '').trim() || !Number.isFinite(rating) || rating < 0 || rating > 10) && 'rating', !genre && 'genre', !duration && 'duration', !poster && 'poster', !description && 'description', !video && 'playback source'].filter(Boolean)
    if (missing.length) return error(`Complete the required fields: ${missing.join(', ')}.`)
    if (!validMediaUrl(video) || !validMediaUrl(trailer) || (body.backdrop && !validMediaUrl(body.backdrop))) return error('Playback, trailer, and backdrop links must use http or https.')
    if (!validPlaybackUrl(video)) return error(playbackSourceHelp)
    const categoryValues = await resolveMovieCategories(type, genre, ageRating)
    const missingCategories = [!categoryValues.type_name && 'type', !categoryValues.genre_name && 'genre', !categoryValues.age_name && 'age rating'].filter(Boolean)
    if (missingCategories.length) return error(`Neon could not match the selected ${missingCategories.join(', ')}. Received type “${String(type ?? '')}”, genre “${genre}”, age rating “${String(ageRating ?? '')}”. Refresh the options and retry.`)
    type = categoryValues.type_name; genre = categoryValues.genre_name; ageRating = categoryValues.age_name
    const result = await pool.query(`INSERT INTO public.movies
      (title, type, year, rating, age_rating, genre, duration, poster_url, backdrop_url, video_url, trailer_url, cast_names, crew_names, description)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING ${movieFields()}`,
    [title, type, year, rating, ageRating, genre, duration, poster, body.backdrop || null, video, trailer || null, castNames || null, crewNames || null, description])
    await recordAdminAction(userId, 'movie.created', 'movie', result.rows[0].id, null, { title, type, year, genre, ageRating })
    return json({ movie: result.rows[0] }, 201)
  }

  if (request.method === 'POST' && path === '/admin/movies/bulk') {
    const body = await readJson(request)
    const rows = Array.isArray(body?.movies) ? body.movies : []
    const skipDuplicates = body?.skipDuplicates !== false
    const autoCreateGenres = body?.autoCreateGenres !== false
    if (!rows.length) return error('Upload at least one movie row to import.')
    if (rows.length > 500) return error('Bulk import supports up to 500 movies per upload.')

    const canPublish = await hasAdminPermission(userId, 'catalog.publish')
    const defaultStatus = canPublish ? 'published' : 'draft'
    const existingResult = await pool.query('SELECT lower(trim(title)) AS title_key, year FROM public.movies')
    const seen = new Set(existingResult.rows.map((row) => `${row.title_key}::${row.year ?? ''}`))

    const imported = []
    const skipped = []
    const failed = []

    for (let index = 0; index < rows.length; index += 1) {
      const raw = rows[index] || {}
      const rowNumber = Number(raw.rowNumber) || index + 2
      const rawStatus = typeof raw.contentStatus === 'string' ? raw.contentStatus.trim().toLowerCase() : ''
      const normalized = {
        title: raw.title == null ? '' : String(raw.title),
        type: raw.type == null ? '' : String(raw.type),
        year: raw.year == null ? '' : String(raw.year),
        rating: raw.rating == null ? '' : String(raw.rating),
        ageRating: raw.ageRating == null ? '' : String(raw.ageRating),
        genre: raw.genre == null ? '' : String(raw.genre),
        duration: raw.duration == null ? '' : String(raw.duration),
        poster: raw.poster == null ? '' : String(raw.poster),
        backdrop: raw.backdrop == null ? '' : String(raw.backdrop),
        video: raw.video == null ? '' : String(raw.video),
        trailer: raw.trailer == null ? '' : String(raw.trailer),
        castNames: raw.castNames == null ? '' : String(raw.castNames),
        crewNames: raw.crewNames == null ? '' : String(raw.crewNames),
        description: raw.description == null ? '' : String(raw.description),
        contentStatus: rawStatus || defaultStatus,
        scheduledFor: raw.scheduledFor == null ? '' : String(raw.scheduledFor),
      }
      const labelTitle = normalized.title.trim() || `Row ${rowNumber}`
      const prepared = await prepareMovieInput(normalized, defaultStatus, { autoCreateGenres })
      if (prepared.error) {
        failed.push({ row: rowNumber, title: labelTitle, error: prepared.error })
        continue
      }
      const movie = prepared.movie
      if (movie.contentStatus !== 'draft' && !canPublish) {
        failed.push({ row: rowNumber, title: movie.title, error: 'Only an administrator can publish, schedule, or archive a title.' })
        continue
      }
      const dedupeKey = `${movie.title.toLowerCase().trim()}::${movie.year ?? ''}`
      if (skipDuplicates && seen.has(dedupeKey)) {
        skipped.push({ row: rowNumber, title: movie.title, reason: 'Already exists in catalog (same title & year).' })
        continue
      }
      try {
        const result = await pool.query(`INSERT INTO public.movies
          (title,type,year,rating,age_rating,genre,duration,poster_url,backdrop_url,video_url,trailer_url,cast_names,crew_names,description,
           content_status,scheduled_for,published_at,archived_at,created_by,updated_by)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
            CASE WHEN $15='published' THEN now() ELSE NULL END,
            CASE WHEN $15='archived' THEN now() ELSE NULL END,$17,$17)
          RETURNING ${movieFields()}`,
        [movie.title,movie.type,movie.year,movie.rating,movie.ageRating,movie.genre,movie.duration,movie.poster,movie.backdrop,movie.video,
          movie.trailer,movie.castNames,movie.crewNames,movie.description,movie.contentStatus,movie.scheduledFor,userId])
        seen.add(dedupeKey)
        imported.push({ row: rowNumber, movie: result.rows[0] })
      } catch (err) {
        failed.push({ row: rowNumber, title: movie.title, error: err?.message || 'Database insert failed.' })
      }
    }

    const summary = { total: rows.length, imported: imported.length, skipped: skipped.length, failed: failed.length }
    await recordAdminAction(userId, 'movie.bulk_imported', 'movie', null, null, summary)
    return json({ imported, skipped, failed, summary }, imported.length ? 201 : 200)
  }

  if (request.method === 'GET' && path === '/admin/movies') {
    const result = await pool.query(`SELECT ${movieFields()} FROM public.movies ORDER BY title`)
    return json({ movies: result.rows })
  }

  const movieMatch = path.match(/^\/admin\/movies\/(\d+)$/)
  if (request.method === 'PUT' && movieMatch) {
    const body = await readJson(request)
    if (body && Object.hasOwn(body, 'contentStatus')) {
      const prior = await pool.query('SELECT title,type,year,genre,age_rating,content_status,scheduled_for FROM public.movies WHERE id=$1', [Number(movieMatch[1])])
      if (!prior.rowCount) return error('Movie not found.', 404)
      const prepared = await prepareMovieInput(body, prior.rows[0].content_status)
      if (prepared.error) return error(prepared.error)
      const movie = prepared.movie
      const statusChanged = movie.contentStatus !== prior.rows[0].content_status
      const oldSchedule = prior.rows[0].scheduled_for ? new Date(prior.rows[0].scheduled_for).valueOf() : null
      const newSchedule = movie.scheduledFor ? new Date(movie.scheduledFor).valueOf() : null
      const scheduleChanged = oldSchedule !== newSchedule
      if ((statusChanged || scheduleChanged) && !(await hasAdminPermission(userId, 'catalog.publish'))) return error('Only an administrator can change a title publication status or schedule.', 403)
      const result = await pool.query(`UPDATE public.movies SET
        title=$1,type=$2,year=$3,rating=$4,age_rating=$5,genre=$6,duration=$7,poster_url=$8,backdrop_url=$9,video_url=$10,
        trailer_url=$11,cast_names=$12,crew_names=$13,description=$14,content_status=$15,scheduled_for=$16,
        published_at=CASE WHEN $15='published' AND content_status<>'published' THEN now() WHEN $15='published' THEN coalesce(published_at,now()) ELSE published_at END,
        archived_at=CASE WHEN $15='archived' AND content_status<>'archived' THEN now() WHEN $15='archived' THEN archived_at ELSE NULL END,
        updated_at=now(),updated_by=$17 WHERE id=$18 RETURNING ${movieFields()}`,
      [movie.title,movie.type,movie.year,movie.rating,movie.ageRating,movie.genre,movie.duration,movie.poster,movie.backdrop,movie.video,
        movie.trailer,movie.castNames,movie.crewNames,movie.description,movie.contentStatus,movie.scheduledFor,userId,Number(movieMatch[1])])
      const action = statusChanged ? `movie.${movie.contentStatus}` : 'movie.updated'
      await recordAdminAction(userId, action, 'movie', movieMatch[1], prior.rows[0], { title: movie.title, status: movie.contentStatus, scheduledFor: movie.scheduledFor })
      return result.rowCount ? json({ movie: result.rows[0] }) : error('Movie not found.', 404)
    }
    const title = typeof body?.title === 'string' ? body.title.trim() : ''
    let type = body?.type
    const year = Number(body?.year)
    const rating = Number(body?.rating)
    let ageRating = body?.ageRating
    let genre = typeof body?.genre === 'string' ? body.genre.trim() : ''
    const duration = typeof body?.duration === 'string' ? body.duration.trim() : ''
    const poster = typeof body?.poster === 'string' ? body.poster.trim() : ''
    const description = typeof body?.description === 'string' ? body.description.trim() : ''
    const video = typeof body?.video === 'string' ? body.video.trim() : ''
    const trailer = typeof body?.trailer === 'string' ? body.trailer.trim() : ''
    const castNames = typeof body?.castNames === 'string' ? body.castNames.trim() : ''
    const crewNames = typeof body?.crewNames === 'string' ? body.crewNames.trim() : ''
    const missing = [!title && 'title', (!Number.isInteger(year) || year < 1888 || year > 2200) && 'release year', (!String(body?.rating ?? '').trim() || !Number.isFinite(rating) || rating < 0 || rating > 10) && 'rating', !genre && 'genre', !duration && 'duration', !poster && 'poster', !description && 'description', !video && 'playback source'].filter(Boolean)
    if (missing.length) return error(`Complete the required fields: ${missing.join(', ')}.`)
    if (!validMediaUrl(video) || !validMediaUrl(trailer) || (body.backdrop && !validMediaUrl(body.backdrop))) return error('Playback, trailer, and backdrop links must use http or https.')
    if (video && !validPlaybackUrl(video)) return error(playbackSourceHelp)
    const categoryValues = await resolveMovieCategories(type, genre, ageRating)
    const missingCategories = [!categoryValues.type_name && 'type', !categoryValues.genre_name && 'genre', !categoryValues.age_name && 'age rating'].filter(Boolean)
    if (missingCategories.length) return error(`Neon could not match the selected ${missingCategories.join(', ')}. Received type “${String(type ?? '')}”, genre “${genre}”, age rating “${String(ageRating ?? '')}”. Refresh the options and retry.`)
    type = categoryValues.type_name; genre = categoryValues.genre_name; ageRating = categoryValues.age_name
    const prior = await pool.query('SELECT title,type,year,genre,age_rating FROM public.movies WHERE id=$1', [Number(movieMatch[1])])
    if (!prior.rowCount) return error('Movie not found.', 404)
    const result = await pool.query(`UPDATE public.movies SET title=$1,type=$2,year=$3,rating=$4,age_rating=$5,genre=$6,duration=$7,poster_url=$8,backdrop_url=$9,video_url=$10,trailer_url=$11,cast_names=$12,crew_names=$13,description=$14
      WHERE id=$15 RETURNING ${movieFields()}`,
    [title, type, year, rating, ageRating, genre, duration, poster, body.backdrop || null, video, trailer || null, castNames || null, crewNames || null, description, Number(movieMatch[1])])
    await recordAdminAction(userId, 'movie.updated', 'movie', movieMatch[1], prior.rows[0], { title, type, year, genre, ageRating })
    return result.rowCount ? json({ movie: result.rows[0] }) : error('Movie not found.', 404)
  }
  if (request.method === 'DELETE' && movieMatch) {
    const prior = await pool.query('DELETE FROM public.movies WHERE id = $1 RETURNING id,title,type,genre', [Number(movieMatch[1])])
    const result = prior
    if (result.rowCount) await recordAdminAction(userId, 'movie.deleted', 'movie', result.rows[0].id, result.rows[0], null)
    return result.rowCount ? json({ deleted: true }) : error('Movie not found.', 404)
  }

  if (request.method === 'GET' && path === '/admin/categories') {
    const result = await pool.query(`SELECT c.name, c.kind, c.minimum_age,
      count(m.id)::integer AS movies FROM public.movie_categories c
      LEFT JOIN public.movies m ON (c.kind='genre' AND lower(c.name) = ANY(SELECT lower(trim(g)) FROM unnest(string_to_array(coalesce(m.genre, ''), ',')) AS g)) OR (c.kind='type' AND m.type=c.name) OR (c.kind='age' AND m.age_rating=c.name)
      GROUP BY c.name, c.kind, c.minimum_age ORDER BY c.kind, lower(c.name)`)
    return json({ categories: result.rows })
  }
  if (request.method === 'POST' && path === '/admin/categories') {
    const body = await readJson(request)
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    const kind = body?.kind
    const minimumAge = kind === 'age' ? Number(body?.minimumAge) : null
    if (!name || name.length > 64 || !['genre', 'type', 'age'].includes(kind) || (kind === 'age' && (!Number.isInteger(minimumAge) || minimumAge < 0 || minimumAge > 120))) return error('Enter a valid category name and type; age ratings need a minimum age from 0 to 120.')
    const result = await pool.query('INSERT INTO public.movie_categories(name, kind, minimum_age) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING name, kind, minimum_age', [name, kind, minimumAge])
    if (result.rowCount) await recordAdminAction(userId, 'category.created', 'category', name, null, result.rows[0])
    return result.rowCount ? json({ category: result.rows[0] }, 201) : error('That category name already exists.', 409)
  }
  const categoryMatch = path.match(/^\/admin\/categories\/(genre|type|age)\/(.+)$/)
  if (request.method === 'DELETE' && categoryMatch) {
    const [, kind, encodedName] = categoryMatch
    const name = decodeURIComponent(encodedName)
    const usage = await pool.query(`SELECT count(*)::integer AS used FROM public.movies WHERE
      ($1='genre' AND genre=$2) OR ($1='type' AND type=$2) OR ($1='age' AND age_rating=$2)`, [kind, name])
    if (Number(usage.rows[0].used)) return error('This option is used by one or more titles.', 409)
    const result = await pool.query('DELETE FROM public.movie_categories WHERE name=$1 AND kind=$2 RETURNING name', [name, kind])
    if (result.rowCount) await recordAdminAction(userId, 'category.deleted', 'category', name, { name, kind }, null)
    return result.rowCount ? json({ deleted: true }) : error('Category not found.', 404)
  }

  if (request.method === 'GET' && path === '/admin/users') {
    const result = await pool.query(`SELECT u.id::text AS user_id, u.name, u.email, u."createdAt" AS created_at,
        COALESCE(p.gender, '—') AS gender, p.phone_number,
        NULLIF(concat_ws(', ', NULLIF(p.city, ''), NULLIF(p.country, '')), '') AS location,
        COALESCE(r.role, 'viewer') AS role, u.banned AS blocked, s.last_login, s.session_count,
        COALESCE(w.watchlist_count, 0)::integer AS watchlist_count
      FROM neon_auth."user" u
      LEFT JOIN public.app_user_profiles p ON p.user_id=u.id::text
      LEFT JOIN public.app_user_roles r ON r.user_id=u.id::text
      LEFT JOIN LATERAL (SELECT max("createdAt") AS last_login, count(*)::integer AS session_count FROM neon_auth.session WHERE "userId"=u.id) s ON true
      LEFT JOIN LATERAL (SELECT count(*) AS watchlist_count FROM public.watchlist_items WHERE user_id=u.id::text) w ON true
      ORDER BY u."createdAt" DESC LIMIT 500`)
    return json({ users: result.rows })
  }

  const userRoleMatch = path.match(/^\/admin\/users\/([0-9a-f-]+)\/role$/i)
  if (request.method === 'PUT' && userRoleMatch) {
    const targetId = userRoleMatch[1]
    const nextRole = (await readJson(request))?.role
    const allowedRoles = ['viewer', 'content_editor', 'moderator', 'admin', 'super_admin']
    if (!allowedRoles.includes(nextRole)) return error('Choose a valid account role.')
    if (targetId === userId) return error('You cannot change your own admin role.', 400)
    const existing = await pool.query('SELECT role FROM public.app_user_roles WHERE user_id = $1', [targetId])
    const previousRole = existing.rows[0]?.role || 'viewer'
    if (['admin', 'super_admin'].includes(previousRole) && !['admin', 'super_admin'].includes(nextRole)) {
      const privileged = await pool.query("SELECT count(*)::integer AS total FROM public.app_user_roles WHERE role IN ('admin', 'super_admin')")
      if (Number(privileged.rows[0].total) <= 1) return error('The last full administrator cannot be demoted.', 409)
    }
    const result = await pool.query(`INSERT INTO public.app_user_roles (user_id, role)
      SELECT id::text, $2 FROM neon_auth."user" WHERE id = $1::uuid
      ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, updated_at = now()
      RETURNING user_id, role`, [targetId, nextRole])
    if (!result.rowCount) return error('User not found.', 404)
    await recordAdminAction(userId, 'user.role.updated', 'user', targetId, { role: previousRole }, { role: nextRole })
    return json({ user: result.rows[0] })
  }

  const blockMatch = path.match(/^\/admin\/users\/([0-9a-f-]+)\/(block|unblock)$/i)
  if (request.method === 'POST' && blockMatch) {
    const targetId = blockMatch[1]
    const shouldBlock = blockMatch[2] === 'block'
    if (targetId === userId) return error('You cannot block your own admin account.', 400)
    const targetRole = await roleFor(targetId)
    if (['admin', 'super_admin'].includes(targetRole)) return error('Full administrator accounts cannot be blocked here.', 403)
    const result = await pool.query(`UPDATE neon_auth."user" SET banned=$2,
        "banReason"=$3, "banExpires"=NULL WHERE id=$1::uuid RETURNING id`,
    [targetId, shouldBlock, shouldBlock ? 'Blocked by Midnight Movies administrator' : null])
    if (!result.rowCount) return error('User not found.', 404)
    if (shouldBlock) await pool.query('UPDATE neon_auth.session SET "expiresAt"=now() WHERE "userId"=$1::uuid', [targetId])
    await recordAdminAction(userId, shouldBlock ? 'user.blocked' : 'user.unblocked', 'user', targetId, { blocked: !shouldBlock }, { blocked: shouldBlock })
    return json({ blocked: shouldBlock })
  }

  if (path === '/admin/storage/usage' && request.method === 'GET') {
    const providers = await storageUsageSnapshot()
    const preferred = chooseStorageProvider(providers, 1)
    return json({ providers, preferredProvider: preferred?.id ?? null, totalAvailableBytes: providers.filter((item) => item.ready).reduce((sum, item) => sum + item.availableBytes, 0) })
  }

  if (request.method === 'POST' && path === '/admin/posters') {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File) || !file.type.startsWith('image/')) return error('Choose an image file.')
    if (file.size > 8 * 1024 * 1024) return error('Poster images must be 8 MB or smaller.')
    const snapshot = await storageUsageSnapshot()
    const selected = chooseStorageProvider(snapshot, file.size)
    if (!selected) return error('There is not enough free storage for this image. Check Storage in the admin panel.', 507)
    const provider = storageProvider(selected.id)
    const extension = file.name.match(/\.[a-z0-9]{1,8}$/i)?.[0]?.toLowerCase() ?? ''
    const key = `posters/${randomUUID()}${extension}`
    await provider.client.send(new PutObjectCommand({
      Bucket: provider.bucket,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000, immutable',
    }))
    return json({ url: publicObjectUrl(provider, key), provider: provider.id }, 201)
  }

  if (path === '/admin/videos/start' && request.method === 'POST') {
    const body = await readJson(request)
    const filename = typeof body?.filename === 'string' ? body.filename : ''
    const contentType = typeof body?.contentType === 'string' ? body.contentType : ''
    const sizeBytes = Number(body?.sizeBytes)
    if (!filename || !contentType.startsWith('video/')) return error('Choose a video file.')
    if (body?.sizeBytes !== undefined && (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1)) return error('Choose a non-empty video file with a valid size.')
    const snapshot = await storageUsageSnapshot()
    // Older open admin tabs without sizeBytes remain on Neon; current upload flows
    // choose the provider with the most available free capacity.
    const selected = body?.sizeBytes === undefined
      ? snapshot.find((item) => item.id === 'neon' && item.ready)
      : chooseStorageProvider(snapshot, sizeBytes)
    if (!selected) return error('No connected provider has enough free-tier storage for this file. Connect Cloudflare R2 or free space in Neon Object Storage.', 507)
    const provider = storageProvider(selected.id)
    const extension = filename.match(/\.[a-z0-9]{1,8}$/i)?.[0]?.toLowerCase() ?? ''
    const key = `videos/${randomUUID()}${extension}`
    const result = await provider.client.send(new CreateMultipartUploadCommand({ Bucket: provider.bucket, Key: key, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }))
    return json({ key, uploadId: result.UploadId, provider: provider.id, providerName: provider.name }, 201)
  }

  if (path === '/admin/videos/sign-part' && request.method === 'POST') {
    const body = await readJson(request)
    const key = typeof body?.key === 'string' ? body.key : ''
    const uploadId = typeof body?.uploadId === 'string' ? body.uploadId : ''
    const providerId = body?.provider || 'neon'
    const partNumber = Number(body?.partNumber)
    const provider = storageProvider(providerId)
    if (!key.startsWith('videos/') || !uploadId || !provider || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) return error('Invalid video upload part.')
    const command = new UploadPartCommand({ Bucket: provider.bucket, Key: key, UploadId: uploadId, PartNumber: partNumber })
    const signedUrl = await getSignedUrl(provider.client, command, { expiresIn: 900 })
    return json({ signedUrl, expiresIn: 900 })
  }

  if (path === '/admin/videos/part' && request.method === 'PUT') {
    const key = request.headers.get('x-object-key')
    const uploadId = request.headers.get('x-upload-id')
    const provider = storageProvider(request.headers.get('x-storage-provider') || 'neon')
    const partNumber = Number(request.headers.get('x-part-number'))
    const isFinalPart = request.headers.get('x-is-final') === 'true'
    if (!key?.startsWith('videos/') || !uploadId || !provider || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) return error('Invalid video upload part.')
    const bytes = Buffer.from(await request.arrayBuffer())
    if (!bytes.length || (bytes.length < 5 * 1024 * 1024 && !isFinalPart)) return error('Video upload chunks must be at least 5 MB, except the final chunk.')
    const result = await provider.client.send(new UploadPartCommand({ Bucket: provider.bucket, Key: key, UploadId: uploadId, PartNumber: partNumber, Body: bytes }))
    return json({ etag: result.ETag })
  }

  if (path === '/admin/videos/complete' && request.method === 'POST') {
    const body = await readJson(request)
    const provider = storageProvider(body?.provider || 'neon')
    if (!body?.key?.startsWith('videos/') || !body.uploadId || !provider || !Array.isArray(body.parts) || !body.parts.length) return error('Invalid video upload.')
    const result = await provider.client.send(new CompleteMultipartUploadCommand({ Bucket: provider.bucket, Key: body.key, UploadId: body.uploadId, MultipartUpload: { Parts: body.parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })) } }))
    return json({ url: publicObjectUrl(provider, body.key), key: body.key, provider: provider.id, etag: result.ETag }, 201)
  }

  if (path === '/admin/videos/abort' && request.method === 'POST') {
    const body = await readJson(request)
    const provider = storageProvider(body?.provider || 'neon')
    if (!body?.key?.startsWith('videos/') || !body.uploadId || !provider) return error('Invalid video upload.')
    await provider.client.send(new AbortMultipartUploadCommand({ Bucket: provider.bucket, Key: body.key, UploadId: body.uploadId }))
    return json({ aborted: true })
  }

  if (path === '/admin/videos/attach' && request.method === 'POST') {
    const body = await readJson(request)
    const movieId = Number(body?.movieId)
    const provider = storageProvider(body?.provider)
    const key = typeof body?.key === 'string' ? body.key : ''
    const label = typeof body?.filename === 'string' ? body.filename.trim().slice(0, 180) : ''
    if (!Number.isInteger(movieId) || movieId < 1 || !provider || !key.startsWith('videos/') || !label) return error('Choose a title and a completed uploaded video.')
    const assetUrl = publicObjectUrl(provider, key)
    if (!assetUrl || !validPlaybackUrl(assetUrl)) return error('The selected storage provider needs a public HTTPS playback URL.', 503)
    const object = await provider.client.send(new HeadObjectCommand({ Bucket: provider.bucket, Key: key }))
    const makePrimary = body?.makePrimary !== false
    const client = await pool.connect()
    let asset
    try {
      await client.query('BEGIN')
      const movie = await client.query('SELECT id,title,video_url FROM public.movies WHERE id=$1 FOR UPDATE', [movieId])
      if (!movie.rowCount) {
        await client.query('ROLLBACK')
        return error('Title not found.', 404)
      }
      if (makePrimary) {
        await client.query('UPDATE public.movie_media_assets SET is_default=false WHERE movie_id=$1 AND media_kind=$2', [movieId, 'video'])
        await client.query('UPDATE public.movies SET video_url=$1,updated_at=now() WHERE id=$2', [assetUrl, movieId])
      }
      const inserted = await client.query(`INSERT INTO public.movie_media_assets(movie_id,media_kind,label,asset_url,mime_type,resolution,is_default,created_by)
        VALUES($1,'video',$2,$3,$4,NULL,$5,$6) RETURNING *`, [movieId, label, assetUrl, body?.contentType || object.ContentType || null, makePrimary, userId])
      asset = inserted.rows[0]
      await client.query('COMMIT')
    } catch (cause) {
      await client.query('ROLLBACK').catch(() => {})
      throw cause
    } finally { client.release() }
    await recordAdminAction(userId, 'movie.video_uploaded', 'movie', movieId, null, { provider: provider.id, key, bytes: Number(object.ContentLength || 0), primary: makePrimary })
    return json({ asset, movieId, url: assetUrl, primary: makePrimary }, 201)
  }

  if (request.method === 'GET' && path === '/admin/analytics') {
    const period = new URL(request.url).searchParams.get('period')
    const interval = ({ '24h': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days' })[period] || '30 days'
    const [summary, daily, popular, audience] = await Promise.all([
      pool.query(`SELECT
        (SELECT count(*)::integer FROM public.movies WHERE type='Movie') AS movies,
        (SELECT count(*)::integer FROM public.movies WHERE type='Series') AS series,
        (SELECT count(*)::integer FROM public.movies WHERE content_status='published') AS published_titles,
        (SELECT count(*)::integer FROM public.movies WHERE content_status='draft') AS draft_titles,
        (SELECT count(*)::integer FROM public.movies WHERE content_status='scheduled') AS scheduled_titles,
        (SELECT count(*)::integer FROM public.movies WHERE content_status='archived') AS archived_titles,
        (SELECT count(*)::integer FROM neon_auth."user") AS registered_users,
        count(DISTINCT user_id)::integer AS viewers,
        count(*)::integer AS views,
        count(*) FILTER (WHERE ended_at IS NULL AND last_seen_at >= now()-interval '5 minutes')::integer AS active_sessions,
        COALESCE(sum(active_seconds), 0)::bigint AS active_seconds
        FROM public.movie_view_sessions WHERE started_at >= now() - $1::interval`, [interval]),
      pool.query(`SELECT date_trunc('day', started_at)::date AS day,
        count(*)::integer AS views, count(DISTINCT user_id)::integer AS viewers,
        COALESCE(sum(active_seconds), 0)::bigint AS active_seconds
        FROM public.movie_view_sessions
        WHERE started_at >= now() - $1::interval
        GROUP BY 1 ORDER BY 1`, [interval]),
      pool.query(`SELECT m.id, m.title, m.poster_url AS poster,
        count(v.id)::integer AS views, count(DISTINCT v.user_id)::integer AS viewers,
        COALESCE(sum(v.active_seconds), 0)::bigint AS active_seconds
        FROM public.movies m LEFT JOIN public.movie_view_sessions v ON v.movie_id = m.id
        AND v.started_at >= now() - $1::interval
        GROUP BY m.id ORDER BY active_seconds DESC, views DESC LIMIT 8`, [interval]),
      pool.query(`SELECT v.user_id, u.name, u.email, p.gender, p.phone_number,
        count(*)::integer AS views,
        COALESCE(sum(v.active_seconds), 0)::bigint AS active_seconds,
        max(v.last_seen_at) AS last_seen,
        COALESCE(r.role, 'viewer') AS role
        FROM public.movie_view_sessions v
        LEFT JOIN neon_auth."user" u ON u.id::text=v.user_id
        LEFT JOIN public.app_user_profiles p ON p.user_id=v.user_id
        LEFT JOIN public.app_user_roles r ON r.user_id = v.user_id
        GROUP BY v.user_id, u.name, u.email, p.gender, p.phone_number, r.role ORDER BY active_seconds DESC LIMIT 25`),
    ])
    return json({ summary: summary.rows[0], daily: daily.rows, popular: popular.rows, audience: audience.rows })
  }

  if (request.method === 'GET' && path === '/admin/viewing-sessions') {
    const result = await pool.query(`SELECT v.id, v.started_at, v.ended_at, v.active_seconds, m.title AS movie_title,
        u.id::text AS user_id, u.name, u.email, p.gender
      FROM public.movie_view_sessions v
      JOIN public.movies m ON m.id=v.movie_id
      LEFT JOIN neon_auth."user" u ON u.id::text=v.user_id
      LEFT JOIN public.app_user_profiles p ON p.user_id=v.user_id
      ORDER BY v.started_at DESC LIMIT 500`)
    return json({ sessions: result.rows })
  }

  if (request.method === 'GET' && path === '/admin/movie-reports') {
    const movieId = Number(url.searchParams.get('movieId')) || null
    const moviesResult = await pool.query(`SELECT m.id, m.title, m.poster_url AS poster, m.type AS content_type, m.genre, m.year AS release_year,
        count(v.id)::integer AS total_views,
        count(DISTINCT v.user_id)::integer AS unique_viewers,
        coalesce(sum(v.active_seconds), 0)::bigint AS total_watch_seconds,
        max(v.last_seen_at) AS last_watched_at
      FROM public.movies m
      LEFT JOIN public.movie_view_sessions v ON v.movie_id = m.id
      GROUP BY m.id
      ORDER BY total_views DESC, total_watch_seconds DESC, m.title ASC`)

    let viewers = []
    if (movieId) {
      const viewersResult = await pool.query(`SELECT v.user_id,
          coalesce(u.name, 'Unknown user') AS name,
          u.email,
          p.gender,
          count(*)::integer AS view_count,
          coalesce(sum(v.active_seconds), 0)::bigint AS watch_seconds,
          min(v.started_at) AS first_watched_at,
          max(v.last_seen_at) AS last_watched_at
        FROM public.movie_view_sessions v
        LEFT JOIN neon_auth."user" u ON u.id::text = v.user_id
        LEFT JOIN public.app_user_profiles p ON p.user_id = v.user_id
        WHERE v.movie_id = $1
        GROUP BY v.user_id, u.name, u.email, p.gender
        ORDER BY view_count DESC, watch_seconds DESC, last_watched_at DESC`, [movieId])
      viewers = viewersResult.rows
    }

    return json({ movies: moviesResult.rows, viewers })
  }

  if (request.method === 'GET' && path === '/admin/searches') {
    const result = await pool.query(`SELECT u.id::text AS user_id, u.name, u.email, s.query,
        count(*)::integer AS searches, max(s.searched_at) AS last_searched
      FROM public.user_searches s JOIN neon_auth."user" u ON u.id::text=s.user_id
      WHERE s.searched_at >= now() - interval '30 days'
      GROUP BY u.id, u.name, u.email, s.query
      ORDER BY searches DESC, last_searched DESC LIMIT 100`)
    return json({ searches: result.rows })
  }

  if (request.method === 'GET' && path === '/admin/search-insights') {
    const result = await pool.query(`WITH terms AS (
      SELECT lower(trim(query)) AS query, count(*)::integer AS searches,
        count(DISTINCT user_id)::integer AS unique_searchers,
        min(searched_at) AS first_searched, max(searched_at) AS last_searched
      FROM public.user_searches WHERE searched_at >= now() - interval '30 days'
      GROUP BY lower(trim(query))
    ) SELECT terms.*,
        (SELECT count(*)::integer FROM public.movies m
          WHERE lower(m.title) LIKE '%' || terms.query || '%'
             OR lower(m.genre) LIKE '%' || terms.query || '%') AS result_count
      FROM terms ORDER BY searches DESC, last_searched DESC LIMIT 100`)
    return json({ searches: result.rows })
  }

  if (request.method === 'GET' && path === '/admin/audit-logs') {
    const result = await pool.query(`SELECT l.id, l.actor_user_id, u.name AS actor_name, u.email AS actor_email,
        l.action, l.target_type, l.target_id, l.previous_state, l.new_state, l.created_at
      FROM public.admin_activity_logs l
      LEFT JOIN neon_auth."user" u ON u.id::text=l.actor_user_id
      ORDER BY l.created_at DESC LIMIT 500`)
    return json({ logs: result.rows })
  }

  if (path === '/admin/media-assets' && request.method === 'GET') {
    const result = await pool.query(`SELECT a.*,m.title AS movie_title FROM public.movie_media_assets a
      JOIN public.movies m ON m.id=a.movie_id ORDER BY a.created_at DESC`)
    return json({ assets: result.rows })
  }
  if (path === '/admin/media-assets' && request.method === 'POST') {
    const body = await readJson(request)
    const movieId = Number(body?.movieId)
    const kind = body?.mediaKind
    const label = typeof body?.label === 'string' ? body.label.trim() : ''
    const assetUrl = typeof body?.assetUrl === 'string' ? body.assetUrl.trim() : ''
    if (!Number.isInteger(movieId) || !['video','audio','subtitle'].includes(kind) || !label || !validMediaUrl(assetUrl) || !assetUrl) return error('Choose a title, asset type, label, and valid asset URL.')
    const result = await pool.query(`INSERT INTO public.movie_media_assets(movie_id,media_kind,label,language_code,asset_url,mime_type,resolution,is_default,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [movieId,kind,label,body.languageCode || null,assetUrl,body.mimeType || null,body.resolution || null,Boolean(body.isDefault),userId])
    await recordAdminAction(userId,'media_asset.created','media_asset',result.rows[0].id,null,result.rows[0])
    return json({ asset: result.rows[0] },201)
  }
  if(path==='/admin/transcode-jobs'&&request.method==='GET'){const result=await pool.query(`SELECT j.*,m.title AS movie_title FROM public.video_transcode_jobs j LEFT JOIN public.movies m ON m.id=j.movie_id ORDER BY j.created_at DESC LIMIT 250`);return json({jobs:result.rows})}
  if(path==='/admin/transcode-jobs'&&request.method==='POST'){const body=await readJson(request);const movieId=body?.movieId?Number(body.movieId):null;const sourceUrl=typeof body?.sourceUrl==='string'?body.sourceUrl.trim():'';if(!sourceUrl||!validMediaUrl(sourceUrl)|| (movieId!==null&&!Number.isInteger(movieId)))return error('Enter a valid source URL and optional movie.');const result=await pool.query(`INSERT INTO public.video_transcode_jobs(movie_id,source_url,provider,status,created_by) VALUES($1,$2,$3,'queued',$4) RETURNING *`,[movieId,sourceUrl,body.provider||null,userId]);await recordAdminAction(userId,'transcode.queued','transcode_job',result.rows[0].id,null,result.rows[0]);return json({job:result.rows[0]},201)}
  const transcodeMatch=path.match(/^\/admin\/transcode-jobs\/([0-9a-f-]+)$/i)
  if(transcodeMatch&&request.method==='PUT'){const body=await readJson(request);if(!['queued','processing','ready','failed','cancelled'].includes(body?.status))return error('Choose a valid transcode status.');const result=await pool.query(`UPDATE public.video_transcode_jobs SET status=$1,provider=$2,provider_job_id=$3,manifest_url=$4,renditions=$5::jsonb,error_message=$6,updated_at=now() WHERE id=$7 RETURNING *`,[body.status,body.provider||null,body.providerJobId||null,body.manifestUrl||null,JSON.stringify(Array.isArray(body.renditions)?body.renditions:[]),body.errorMessage||null,transcodeMatch[1]]);return result.rowCount?json({job:result.rows[0]}):error('Transcode job not found.',404)}
  const mediaAssetMatch = path.match(/^\/admin\/media-assets\/([0-9a-f-]+)$/i)
  if (mediaAssetMatch && request.method === 'DELETE') {
    const result = await pool.query('DELETE FROM public.movie_media_assets WHERE id=$1 RETURNING id,movie_id,label', [mediaAssetMatch[1]])
    if (result.rowCount) await recordAdminAction(userId,'media_asset.deleted','media_asset',mediaAssetMatch[1],result.rows[0],null)
    return result.rowCount ? json({ deleted: true }) : error('Media asset not found.',404)
  }

  if (path === '/admin/series' && request.method === 'GET') {
    const result = await pool.query(`SELECT s.*,m.title AS series_title,
      COALESCE((SELECT json_agg(e ORDER BY e.season_id,e.sort_order,e.episode_number) FROM public.series_episodes e WHERE e.season_id=s.id),'[]'::json) AS episodes
      FROM public.series_seasons s JOIN public.movies m ON m.id=s.series_id ORDER BY m.title,s.season_number`)
    return json({ seasons: result.rows })
  }
  if (path === '/admin/series/seasons' && request.method === 'POST') {
    const body = await readJson(request); const seriesId=Number(body?.seriesId); const seasonNumber=Number(body?.seasonNumber)
    if (!Number.isInteger(seriesId) || !Number.isInteger(seasonNumber) || seasonNumber<1) return error('Choose a series and enter a valid season number.')
    const result=await pool.query(`INSERT INTO public.series_seasons(series_id,season_number,title,synopsis,poster_url,sort_order)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[seriesId,seasonNumber,body.title||null,body.synopsis||null,body.posterUrl||null,Number(body.sortOrder)||0])
    await recordAdminAction(userId,'series.season.created','series_season',result.rows[0].id,null,result.rows[0]); return json({ season:result.rows[0] },201)
  }
  const seasonMatch=path.match(/^\/admin\/series\/seasons\/(\d+)$/)
  if (seasonMatch && request.method==='DELETE') { const result=await pool.query('DELETE FROM public.series_seasons WHERE id=$1 RETURNING id,series_id,season_number',[Number(seasonMatch[1])]); if(result.rowCount) await recordAdminAction(userId,'series.season.deleted','series_season',seasonMatch[1],result.rows[0],null); return result.rowCount?json({deleted:true}):error('Season not found.',404) }
  if (path === '/admin/series/episodes' && request.method === 'POST') {
    const body=await readJson(request); const seasonId=Number(body?.seasonId); const episodeNumber=Number(body?.episodeNumber); const title=typeof body?.title==='string'?body.title.trim():''
    if(!Number.isInteger(seasonId)||!Number.isInteger(episodeNumber)||episodeNumber<1||!title) return error('Choose a season and enter an episode number and title.')
    const videoUrl=body.videoUrl||null; if(videoUrl&&!validPlaybackUrl(videoUrl)) return error(`Episode playback URL is unsupported. ${playbackSourceHelp}`)
    const result=await pool.query(`INSERT INTO public.series_episodes(season_id,episode_number,title,synopsis,duration,poster_url,video_url,release_date,sort_order)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[seasonId,episodeNumber,title,body.synopsis||null,body.duration||null,body.posterUrl||null,videoUrl,body.releaseDate||null,Number(body.sortOrder)||0])
    await recordAdminAction(userId,'series.episode.created','series_episode',result.rows[0].id,null,result.rows[0]); return json({episode:result.rows[0]},201)
  }
  const episodeMatch=path.match(/^\/admin\/series\/episodes\/(\d+)$/)
  if(episodeMatch&&request.method==='DELETE'){const result=await pool.query('DELETE FROM public.series_episodes WHERE id=$1 RETURNING id,season_id,title',[Number(episodeMatch[1])]);if(result.rowCount)await recordAdminAction(userId,'series.episode.deleted','series_episode',episodeMatch[1],result.rows[0],null);return result.rowCount?json({deleted:true}):error('Episode not found.',404)}

  if (path === '/admin/homepage-sections' && request.method === 'GET') {
    const result=await pool.query(`SELECT h.*,COALESCE(json_agg(json_build_object('id',m.id,'title',m.title,'sort_order',hm.sort_order)) FILTER(WHERE m.id IS NOT NULL),'[]'::json) AS movies
      FROM public.homepage_sections h LEFT JOIN public.homepage_section_movies hm ON hm.section_id=h.id LEFT JOIN public.movies m ON m.id=hm.movie_id
      GROUP BY h.id ORDER BY h.sort_order,h.id`); return json({sections:result.rows})
  }
  if (path === '/admin/homepage-sections' && request.method === 'POST') {
    const body=await readJson(request); const slug=typeof body?.slug==='string'?body.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g,'-'):''; const title=typeof body?.title==='string'?body.title.trim():''
    if(!slug||!title||!['hero','carousel'].includes(body?.sectionType))return error('Enter a title, slug, and valid section type.')
    const result=await pool.query(`INSERT INTO public.homepage_sections(slug,title,section_type,sort_order,is_active) VALUES($1,$2,$3,$4,$5) RETURNING *`,[slug,title,body.sectionType,Number(body.sortOrder)||0,body.isActive!==false]); await recordAdminAction(userId,'homepage.section.created','homepage_section',result.rows[0].id,null,result.rows[0]); return json({section:result.rows[0]},201)
  }
  const homeSectionMatch=path.match(/^\/admin\/homepage-sections\/(\d+)$/)
  if(homeSectionMatch&&request.method==='PUT'){const body=await readJson(request);const result=await pool.query(`UPDATE public.homepage_sections SET title=$1,section_type=$2,sort_order=$3,is_active=$4,updated_at=now() WHERE id=$5 RETURNING *`,[String(body?.title||'').trim(),body?.sectionType,Number(body?.sortOrder)||0,Boolean(body?.isActive),Number(homeSectionMatch[1])]);return result.rowCount?json({section:result.rows[0]}):error('Section not found.',404)}
  if(homeSectionMatch&&request.method==='DELETE'){const result=await pool.query('DELETE FROM public.homepage_sections WHERE id=$1 RETURNING id,title',[Number(homeSectionMatch[1])]);if(result.rowCount)await recordAdminAction(userId,'homepage.section.deleted','homepage_section',homeSectionMatch[1],result.rows[0],null);return result.rowCount?json({deleted:true}):error('Section not found.',404)}
  const homeItemsMatch=path.match(/^\/admin\/homepage-sections\/(\d+)\/movies$/)
  if(homeItemsMatch&&request.method==='POST'){const body=await readJson(request);const movieId=Number(body?.movieId);if(!Number.isInteger(movieId))return error('Choose a title to add.');const result=await pool.query(`INSERT INTO public.homepage_section_movies(section_id,movie_id,sort_order) VALUES($1,$2,$3) ON CONFLICT(section_id,movie_id) DO UPDATE SET sort_order=EXCLUDED.sort_order RETURNING *`,[Number(homeItemsMatch[1]),movieId,Number(body?.sortOrder)||0]);return json({item:result.rows[0]},201)}
  const homeItemMatch=path.match(/^\/admin\/homepage-sections\/(\d+)\/movies\/(\d+)$/)
  if(homeItemMatch&&request.method==='DELETE'){await pool.query('DELETE FROM public.homepage_section_movies WHERE section_id=$1 AND movie_id=$2',[Number(homeItemMatch[1]),Number(homeItemMatch[2])]);return json({deleted:true})}

  if(path==='/admin/subscription-plans'&&request.method==='GET'){const result=await pool.query('SELECT * FROM public.subscription_plans ORDER BY id');return json({plans:result.rows})}
  if(path==='/admin/subscriptions'&&request.method==='GET'){const result=await pool.query(`SELECT s.*,p.name AS plan_name,u.name AS user_name,u.email FROM public.user_subscriptions s JOIN public.subscription_plans p ON p.id=s.plan_id LEFT JOIN neon_auth."user" u ON u.id::text=s.user_id ORDER BY s.created_at DESC LIMIT 500`);return json({subscriptions:result.rows})}
  if(path==='/admin/subscriptions'&&request.method==='POST'){const body=await readJson(request);const userIdValue=String(body?.userId||'');const planId=Number(body?.planId);if(!userIdValue||!Number.isInteger(planId))return error('Choose a user and subscription plan.');const result=await pool.query(`INSERT INTO public.user_subscriptions(user_id,plan_id,status,provider,ends_at) VALUES($1,$2,'active',$3,$4) RETURNING *`,[userIdValue,planId,body.provider||null,body.endsAt||null]);await recordAdminAction(userId,'subscription.created','user_subscription',result.rows[0].id,null,result.rows[0]);return json({subscription:result.rows[0]},201)}
  const subscriptionMatch=path.match(/^\/admin\/subscriptions\/(\d+)$/)
  if(subscriptionMatch&&request.method==='PUT'){const body=await readJson(request);if(!['trialing','active','past_due','cancelled','expired'].includes(body?.status))return error('Choose a valid subscription status.');const result=await pool.query(`UPDATE public.user_subscriptions SET status=$1,ends_at=$2 WHERE id=$3 RETURNING *`,[body.status,body.endsAt||null,Number(subscriptionMatch[1])]);return result.rowCount?json({subscription:result.rows[0]}):error('Subscription not found.',404)}
  if(path==='/admin/subscription-plans'&&request.method==='POST'){const body=await readJson(request);const name=String(body?.name||'').trim();const billing=body?.billingPeriod;const amount=Number(body?.priceAmount);if(!name||!['free','monthly','yearly','ppv'].includes(billing)||!Number.isFinite(amount)||amount<0)return error('Enter a plan name, billing period, and non-negative price.');const result=await pool.query(`INSERT INTO public.subscription_plans(name,billing_period,price_amount,currency_code,is_active,features) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING *`,[name,billing,amount,String(body.currencyCode||'USD').toUpperCase(),body.isActive!==false,JSON.stringify(Array.isArray(body.features)?body.features:[])]);await recordAdminAction(userId,'subscription.plan.created','subscription_plan',result.rows[0].id,null,result.rows[0]);return json({plan:result.rows[0]},201)}
  const planMatch=path.match(/^\/admin\/subscription-plans\/(\d+)$/)
  if(planMatch&&request.method==='PUT'){const body=await readJson(request);const name=String(body?.name||'').trim();const billing=body?.billingPeriod;const amount=Number(body?.priceAmount);if(!name||!['free','monthly','yearly','ppv'].includes(billing)||!Number.isFinite(amount)||amount<0)return error('Enter a valid plan.');const result=await pool.query(`UPDATE public.subscription_plans SET name=$1,billing_period=$2,price_amount=$3,currency_code=$4,is_active=$5,features=$6::jsonb,updated_at=now() WHERE id=$7 RETURNING *`,[name,billing,amount,String(body.currencyCode||'USD').toUpperCase(),Boolean(body.isActive),JSON.stringify(Array.isArray(body.features)?body.features:[]),Number(planMatch[1])]);return result.rowCount?json({plan:result.rows[0]}):error('Plan not found.',404)}
  if(planMatch&&request.method==='DELETE'){const result=await pool.query('DELETE FROM public.subscription_plans WHERE id=$1 RETURNING id,name',[Number(planMatch[1])]);if(result.rowCount)await recordAdminAction(userId,'subscription.plan.deleted','subscription_plan',planMatch[1],result.rows[0],null);return result.rowCount?json({deleted:true}):error('Plan not found.',404)}

  if(path==='/admin/ad-placements'&&request.method==='GET'){const result=await pool.query('SELECT * FROM public.ad_placements ORDER BY id');return json({placements:result.rows})}
  if(path==='/admin/ad-placements'&&request.method==='POST'){const body=await readJson(request);const name=String(body?.name||'').trim();if(!name||!['pre_roll','mid_roll','banner'].includes(body?.placement)||!validMediaUrl(body?.tagUrl))return error('Enter a name, valid placement, and http or https ad tag URL.');const result=await pool.query('INSERT INTO public.ad_placements(name,placement,tag_url,is_enabled) VALUES($1,$2,$3,$4) RETURNING *',[name,body.placement,body.tagUrl,Boolean(body.isEnabled)]);await recordAdminAction(userId,'ad.placement.created','ad_placement',result.rows[0].id,null,result.rows[0]);return json({placement:result.rows[0]},201)}
  const adMatch=path.match(/^\/admin\/ad-placements\/(\d+)$/)
  if(adMatch&&request.method==='PUT'){const body=await readJson(request);const result=await pool.query('UPDATE public.ad_placements SET is_enabled=$1,updated_at=now() WHERE id=$2 RETURNING *',[Boolean(body?.isEnabled),Number(adMatch[1])]);return result.rowCount?json({placement:result.rows[0]}):error('Ad placement not found.',404)}
  if(adMatch&&request.method==='DELETE'){const result=await pool.query('DELETE FROM public.ad_placements WHERE id=$1 RETURNING id,name',[Number(adMatch[1])]);if(result.rowCount)await recordAdminAction(userId,'ad.placement.deleted','ad_placement',adMatch[1],result.rows[0],null);return result.rowCount?json({deleted:true}):error('Ad placement not found.',404)}

  if(path==='/admin/role-permissions'&&request.method==='GET'){const result=await pool.query('SELECT role,permission FROM public.app_role_permissions ORDER BY role,permission');return json({permissions:result.rows})}
  if(path==='/admin/role-permissions'&&request.method==='POST'){const body=await readJson(request);if(!['content_editor','moderator'].includes(body?.role)||typeof body?.permission!=='string'||!body.permission.trim())return error('Choose an editor or moderator role and enter a permission.');const result=await pool.query('INSERT INTO public.app_role_permissions(role,permission) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING *',[body.role,body.permission.trim()]);if(result.rowCount)await recordAdminAction(userId,'role.permission.created','role_permission',`${body.role}:${body.permission}`,null,result.rows[0]);return json({permission:result.rows[0]||{role:body.role,permission:body.permission.trim()}},201)}
  const rolePermissionMatch=path.match(/^\/admin\/role-permissions\/([^/]+)\/(.+)$/)
  if(rolePermissionMatch&&request.method==='DELETE'){const role=decodeURIComponent(rolePermissionMatch[1]);const permission=decodeURIComponent(rolePermissionMatch[2]);const result=await pool.query('DELETE FROM public.app_role_permissions WHERE role=$1 AND permission=$2 RETURNING *',[role,permission]);if(result.rowCount)await recordAdminAction(userId,'role.permission.deleted','role_permission',`${role}:${permission}`,result.rows[0],null);return json({deleted:Boolean(result.rowCount)})}

  return error('Not found.', 404)
}

export default {
  async fetch(request) {
    const headers = corsHeaders(request)
    if (!headers) return error('Origin not allowed.', 403)
    try {
      const response = await handle(request)
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
      return response
    } catch (cause) {
      console.error('API request failed', cause)
      return json({ error: cause?.message === 'AUTH_NOT_CONFIGURED' ? 'Neon Auth is not configured yet.' : 'Request failed.' }, cause?.message === 'AUTH_NOT_CONFIGURED' ? 503 : 500, headers)
    }
  },
}
