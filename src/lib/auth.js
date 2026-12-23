import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'

export const authConfigured = Boolean(import.meta.env.VITE_NEON_AUTH_URL)
export const authClient = createAuthClient(
  import.meta.env.VITE_NEON_AUTH_URL || 'http://localhost:5173',
  { adapter: BetterAuthReactAdapter() },
)
