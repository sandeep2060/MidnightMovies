import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authClient, authConfigured } from '../lib/auth'
import { apiRequest } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState('viewer')
  const [permissions, setPermissions] = useState([])
  const [loading, setLoading] = useState(authConfigured)

  const refresh = useCallback(async () => {
    if (!authConfigured) { setLoading(false); return null }
    setLoading(true)
    try {
      const result = await authClient.getSession()
      const nextUser = result.data?.user ?? null
      setUser(nextUser)
      if (nextUser) {
        try {
          const profile = await apiRequest('/me')
          if (profile.blocked) {
            await authClient.signOut()
            setUser(null)
            setRole('viewer')
            setPermissions([])
            return null
          }
          setRole(profile.role || 'viewer')
          setPermissions(Array.isArray(profile.permissions) ? profile.permissions : [])
        } catch {
          setRole('viewer')
          setPermissions([])
        }
      } else { setRole('viewer'); setPermissions([]) }
      return nextUser
    } catch {
      setUser(null)
      setRole('viewer')
      setPermissions([])
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])
  const value = { user, role, permissions, loading, refresh, authConfigured }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
