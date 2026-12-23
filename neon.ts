import { defineConfig } from '@neon/config/v1'

export default defineConfig({
  auth: true,
  buckets: {
    'movie-posters': { access: 'public_read' },
  },
  functions: {
    api: {
      name: 'Midnight Movies API',
      source: 'functions/api/index.js',
      env: {
        ADMIN_BOOTSTRAP_TOKEN: {
          value: process.env.ADMIN_BOOTSTRAP_TOKEN,
          required: true,
        },
        ALLOWED_ORIGINS: {
          value: process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173,https://midnightmovies.vercel.app',
          required: false,
        },
      },
    },
  },
})
