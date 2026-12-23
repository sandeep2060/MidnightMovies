import { createRemoteJWKSet, jwtVerify } from 'jose'
import { Pool } from 'pg'
import { attachDatabasePool } from '@neon/functions'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { randomUUID, timingSafeEqual } from 'node:crypto'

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
const bucketName = 'movie-posters'
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  forcePathStyle: true,
})

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers })
const error = (message, status = 400) => json({ error: message }, status)

function corsHeaders(request) {
  const origin = request.headers.get('origin')
  if (origin && !origins.has(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin ?? 'https://midnightmovies.vercel.app',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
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
  return (await roleFor(userId)) === 'admin'
}

async function readJson(request) {
  try { return await request.json() } catch { return null }
}

function movieFields() {
  return `id, title, type, year, rating::text AS rating, age_rating, genre, duration,
    poster_url AS poster, backdrop_url AS backdrop, description`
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
    const result = await pool.query(`SELECT ${movieFields()} FROM public.movies m
      WHERE m.age_rating <> '18+' OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $1 AND p.birth_date <= CURRENT_DATE - INTERVAL '18 years'
      ) ORDER BY m.id`, [userId])
    return json({ movies: result.rows })
  }

  const identity = await requireUser(request)
  if (!identity) return error(jwks ? 'Sign in to continue.' : 'Neon Auth is not configured yet.', jwks ? 401 : 503)
  const { userId } = identity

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
    await pool.query(`INSERT INTO public.app_user_profiles (user_id, gender, birth_date, birth_calendar, phone_number)
      VALUES ($1, $2, $3::date, $4, $5)
      ON CONFLICT (user_id) DO UPDATE SET gender = EXCLUDED.gender, birth_date = EXCLUDED.birth_date,
        birth_calendar = EXCLUDED.birth_calendar, phone_number = EXCLUDED.phone_number, updated_at = now()`, [userId, gender, birthDate, birthCalendar, phoneNumber])
    return json({ saved: true }, 201)
  }

  if (request.method === 'GET' && path === '/me') {
    return json({ userId, role: await roleFor(userId) })
  }

  if (request.method === 'POST' && path === '/admin/bootstrap') {
    const body = await readJson(request)
    const expected = Buffer.from(process.env.ADMIN_BOOTSTRAP_TOKEN ?? '')
    const supplied = Buffer.from(typeof body?.token === 'string' ? body.token : '')
    if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return error('Invalid admin bootstrap code.', 403)
    }
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('LOCK TABLE public.app_user_roles IN SHARE ROW EXCLUSIVE MODE')
      const existingAdmin = await client.query("SELECT 1 FROM public.app_user_roles WHERE role = 'admin' LIMIT 1")
      if (existingAdmin.rowCount) {
        await client.query('ROLLBACK')
        return error('An admin account has already been created.', 409)
      }
      await client.query(`INSERT INTO public.app_user_roles (user_id, role)
        VALUES ($1, 'admin')
        ON CONFLICT (user_id) DO UPDATE SET role = 'admin', updated_at = now()`, [userId])
      await client.query('COMMIT')
      return json({ role: 'admin' }, 201)
    } catch (cause) {
      await client.query('ROLLBACK')
      throw cause
    } finally {
      client.release()
    }
  }

  if (request.method === 'GET' && path === '/watchlist') {
    const result = await pool.query(`SELECT m.${movieFields().replaceAll(', ', ', m.')}
      FROM public.watchlist_items w
      JOIN public.movies m ON m.id = w.movie_id
      WHERE w.user_id = $1 AND (m.age_rating <> '18+' OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $1 AND p.birth_date <= CURRENT_DATE - INTERVAL '18 years'
      ))
      ORDER BY w.added_at DESC`, [userId])
    return json({ movies: result.rows })
  }

  if (request.method === 'POST' && path === '/watchlist') {
    const body = await readJson(request)
    const movieId = Number(body?.movieId)
    if (!Number.isInteger(movieId)) return error('movieId must be an integer.')
    const allowed = await pool.query(`SELECT m.age_rating <> '18+' OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $2 AND p.birth_date <= CURRENT_DATE - INTERVAL '18 years'
      ) AS allowed FROM public.movies m WHERE m.id = $1`, [movieId, userId])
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
    const allowed = await pool.query(`SELECT m.age_rating <> '18+' OR EXISTS (
        SELECT 1 FROM public.app_user_profiles p
        WHERE p.user_id = $2 AND p.birth_date <= CURRENT_DATE - INTERVAL '18 years'
      ) AS allowed FROM public.movies m WHERE m.id = $1`, [movieId, userId])
    if (!allowed.rowCount) return error('Movie not found.', 404)
    if (!allowed.rows[0].allowed) return error('This title is only available to verified adult accounts.', 403)
    const result = await pool.query(`INSERT INTO public.movie_view_sessions (user_id, movie_id)
      VALUES ($1, $2) RETURNING id`, [userId, movieId])
    return json({ sessionId: result.rows[0].id }, 201)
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
    if (!(await requireAdmin(userId))) return error('Admin access required.', 403)
  }

  if (request.method === 'POST' && path === '/admin/movies') {
    const body = await readJson(request)
    const title = typeof body?.title === 'string' ? body.title.trim() : ''
    const type = body?.type
    const year = Number(body?.year)
    const rating = Number(body?.rating)
    const ageRating = body?.ageRating
    const genre = typeof body?.genre === 'string' ? body.genre.trim() : ''
    const duration = typeof body?.duration === 'string' ? body.duration.trim() : ''
    const poster = typeof body?.poster === 'string' ? body.poster.trim() : ''
    const description = typeof body?.description === 'string' ? body.description.trim() : ''
    if (!title || !['Movie', 'Series'].includes(type) || !['13+', '16+', '18+'].includes(ageRating) || !Number.isInteger(year) || rating < 0 || rating > 10 || !genre || !duration || !poster || !description) {
      return error('Complete every movie field with a valid rating, year, and poster URL.')
    }
    const result = await pool.query(`INSERT INTO public.movies
      (title, type, year, rating, age_rating, genre, duration, poster_url, backdrop_url, description)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING ${movieFields()}`,
    [title, type, year, rating, ageRating, genre, duration, poster, body.backdrop || null, description])
    return json({ movie: result.rows[0] }, 201)
  }

  if (request.method === 'POST' && path === '/admin/posters') {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File) || !file.type.startsWith('image/')) return error('Choose an image file.')
    if (file.size > 8 * 1024 * 1024) return error('Poster images must be 8 MB or smaller.')
    if (!process.env.AWS_ENDPOINT_URL_S3 || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
      return error('Neon Object Storage is not configured.', 503)
    }
    const extension = file.name.match(/\.[a-z0-9]{1,8}$/i)?.[0]?.toLowerCase() ?? ''
    const key = `posters/${randomUUID()}${extension}`
    await s3.send(new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000, immutable',
    }))
    const endpoint = process.env.AWS_ENDPOINT_URL_S3.endsWith('/')
      ? process.env.AWS_ENDPOINT_URL_S3
      : `${process.env.AWS_ENDPOINT_URL_S3}/`
    return json({ url: new URL(`${bucketName}/${key}`, endpoint).toString() }, 201)
  }

  if (request.method === 'GET' && path === '/admin/analytics') {
    const [summary, daily, popular, audience] = await Promise.all([
      pool.query(`SELECT
        (SELECT count(*)::integer FROM public.movies) AS movies,
        count(DISTINCT user_id)::integer AS viewers,
        count(*)::integer AS views,
        COALESCE(sum(active_seconds), 0)::bigint AS active_seconds
        FROM public.movie_view_sessions`),
      pool.query(`SELECT date_trunc('day', started_at)::date AS day,
        count(*)::integer AS views, count(DISTINCT user_id)::integer AS viewers,
        COALESCE(sum(active_seconds), 0)::bigint AS active_seconds
        FROM public.movie_view_sessions
        WHERE started_at >= now() - interval '14 days'
        GROUP BY 1 ORDER BY 1`),
      pool.query(`SELECT m.id, m.title, m.poster_url AS poster,
        count(v.id)::integer AS views, count(DISTINCT v.user_id)::integer AS viewers,
        COALESCE(sum(v.active_seconds), 0)::bigint AS active_seconds
        FROM public.movies m LEFT JOIN public.movie_view_sessions v ON v.movie_id = m.id
        GROUP BY m.id ORDER BY active_seconds DESC, views DESC LIMIT 8`),
      pool.query(`SELECT v.user_id, count(*)::integer AS views,
        COALESCE(sum(v.active_seconds), 0)::bigint AS active_seconds,
        max(v.last_seen_at) AS last_seen,
        COALESCE(r.role, 'viewer') AS role
        FROM public.movie_view_sessions v
        LEFT JOIN public.app_user_roles r ON r.user_id = v.user_id
        GROUP BY v.user_id, r.role ORDER BY active_seconds DESC LIMIT 25`),
    ])
    return json({ summary: summary.rows[0], daily: daily.rows, popular: popular.rows, audience: audience.rows })
  }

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
