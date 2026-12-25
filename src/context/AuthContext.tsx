import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  SESSION_DENIED,
  buildApprovalUrl,
  createRequestToken,
  createSession,
  deleteSession,
  getAccount,
} from '../api/authService'
import { tokenAdvice } from '../utils/apiErrors'
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContextValue'
import {
  readStoredSession,
  removeStoredSession,
  writeStoredSession,
} from '../utils/sessionStorage'
import type { TmdbAccount } from '../types/tmdbAuth'
import { TMDB_UNAUTHORIZED } from '../api/tmdbClient'

// Auth failures need more specific wording than a generic request failure.

// These are the three distinct dead ends a user can actually reach during
// sign-in, and they need different advice. Folding them into the shared
// `toApiMessage` would collapse a denied approval into "something went wrong",
// which is the mistake the 401-mapping fix in `authService` already corrected
// once from the other direction.

function toAuthMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : ''

  if (message === SESSION_DENIED) {
    return 'TMDB did not approve that sign-in. It may have expired, or already been used.'
  }
  if (message.includes('did not return a request token')) {
    return 'TMDB is not returning an approval token right now. Please try again shortly.'
  }
  if (message.includes('did not return an account')) {
    return 'That session could not be resolved to a TMDB account.'
  }
  if (message === TMDB_UNAUTHORIZED) {
    return `TMDB rejected the API token. ${tokenAdvice()}`
  }
  return 'Sign-in could not be completed. Please try again.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Read once, lazily, during the first render. localStorage is synchronous and
  // safe to touch here, and this keeps the "no stored session" case out of an
  // effect entirely: the initial status is derived, not set. An effect that
  // only calls setStatus('anonymous') triggers a cascading render that the
  // react-hooks/set-state-in-effect rule correctly rejects.

  const [stored] = useState(() => readStoredSession())

  const [status, setStatus] = useState<AuthStatus>(stored ? 'loading' : 'anonymous')
  const [account, setAccount] = useState<TmdbAccount | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!stored) return

    const controller = new AbortController()
    let cancelled = false

    const restore = async () => {
      try {
        const live = await getAccount(stored.session_id, controller.signal)
        if (cancelled) return

        writeStoredSession({
          session_id: stored.session_id,
          account_id: live.id,
          username: live.username,
          avatar_path: live.avatar?.tmdb?.avatar_path ?? null,
        })
        setAccount(live)
        setSessionId(stored.session_id)
        setStatus('authenticated')
      } catch (e) {
        if (cancelled || controller.signal.aborted) return

        removeStoredSession()
        setError(toAuthMessage(e))
        setStatus('anonymous')
      }
    }

    void restore()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [stored])

  const beginLogin = useCallback(async (): Promise<void> => {
    setError(null)

    try {
      const requestToken = await createRequestToken()
      window.location.assign(buildApprovalUrl(requestToken))
    } catch (e) {
      setError(toAuthMessage(e))
      throw e
    }
  }, [])

  const completeLogin = useCallback(async (requestToken: string): Promise<boolean> => {
    setError(null)

    try {
      const newSessionId = await createSession(requestToken)
      const live = await getAccount(newSessionId)

      writeStoredSession({
        session_id: newSessionId,
        account_id: live.id,
        username: live.username,
        avatar_path: live.avatar?.tmdb?.avatar_path ?? null,
      })
      setAccount(live)
      setSessionId(newSessionId)
      setStatus('authenticated')
      return true
    } catch (e) {
      setError(toAuthMessage(e))
      setStatus('anonymous')
      return false
    }
  }, [])

  const logout = useCallback(async () => {
    const current = sessionId
    setAccount(null)
    setSessionId(null)
    setStatus('anonymous')
    removeStoredSession()

    if (!current) return
    try {
      await deleteSession(current)
    } catch {
      // The local session is already gone. The remote one may survive until it
      // expires, which is why this must not block the sign-out.
    }
  }, [sessionId])

  const clearError = useCallback(() => setError(null), [])

  const value = useMemo<AuthContextValue>(
    () => ({ account, sessionId, status, error, beginLogin, completeLogin, logout, clearError }),
    [account, sessionId, status, error, beginLogin, completeLogin, logout, clearError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
