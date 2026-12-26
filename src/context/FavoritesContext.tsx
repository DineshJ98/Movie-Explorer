import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getFavoriteMovies, markFavorite } from '../api/accountService'
import { TMDB_UNAUTHORIZED } from '../api/tmdbClient'
import { toApiMessage } from '../utils/apiErrors'
import type { TmdbMovie } from '../types/tmdb'
import { useAuth } from './authContextValue'
import {
  FavoritesContext,
  type FavoritesContextValue,
  type FavoritesStatus,
} from './favoritesContextValue'

const MAX_PAGES = 20

interface FavoritesResult {
  accountId: number | null
  items: TmdbMovie[]
  page: number
  hasMore: boolean
}

const EMPTY_RESULT: FavoritesResult = {
  accountId: null,
  items: [],
  page: 0,
  hasMore: false,
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { account, sessionId, status: authStatus, logout } = useAuth()

  const accountId = authStatus === 'authenticated' ? (account?.id ?? null) : null
  const activeSessionId = authStatus === 'authenticated' ? sessionId : null
  const canLoad = accountId !== null && activeSessionId !== null

  const [result, setResult] = useState<FavoritesResult>(EMPTY_RESULT)
  const [status, setStatus] = useState<FavoritesStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set())
  const [refreshIndex, setRefreshIndex] = useState(0)

  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const pendingIdsRef = useRef<ReadonlySet<number>>(new Set())
  const favoritesRef = useRef<TmdbMovie[]>([])

  const isCurrentAccount = useCallback(
    (id: number | null) => id !== null && id === accountId,
    [accountId],
  )

  const handleUnauthorized = useCallback(() => {
    // Local session is stale/revoked; clear it so protected routes re-auth.
    setError('Your TMDB session expired. Please sign in again.')
    void logout()
  }, [logout])

  useEffect(() => {
    if (!canLoad || accountId === null || activeSessionId === null) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    requestIdRef.current += 1
    const requestId = requestIdRef.current

    void (async () => {
      try {
        const res = await getFavoriteMovies(accountId, activeSessionId, 1, {
          signal: controller.signal,
        })

        if (requestId !== requestIdRef.current) return

        const seen = new Set<number>()
        const fresh = res.items.filter((movie) => {
          if (seen.has(movie.id)) return false
          seen.add(movie.id)
          return true
        })
        favoritesRef.current = fresh
        setResult({
          accountId,
          items: fresh,
          page: 1,
          hasMore: res.hasMore && 1 < MAX_PAGES,
        })
        setError(null)
        setStatus('success')
      } catch (e) {
        if (requestId !== requestIdRef.current) return
        if (controller.signal.aborted) return

        if (e instanceof Error && e.message === TMDB_UNAUTHORIZED) {
          handleUnauthorized()
          setStatus('error')
          return
        }

        setError(toApiMessage(e, 'Your favorites could not be loaded.'))
        setStatus('error')
      }
    })()

    return () => {
      controller.abort()
    }
  }, [accountId, activeSessionId, canLoad, handleUnauthorized, refreshIndex])

  const isActive = canLoad && isCurrentAccount(result.accountId)

  const favorites = useMemo(
    () => (isActive ? result.items : []),
    [isActive, result.items],
  )

  useEffect(() => {
    favoritesRef.current = favorites
  }, [favorites])

  const favoriteIds = useMemo(() => new Set(favorites.map((movie) => movie.id)), [favorites])

  const isFavorite = useCallback((id: number) => favoriteIds.has(id), [favoriteIds])

  const activePendingIds = useMemo(
    () => (canLoad ? pendingIds : new Set<number>()),
    [canLoad, pendingIds],
  )

  const isPending = useCallback((id: number) => activePendingIds.has(id), [activePendingIds])

  const toggleFavorite = useCallback(
    async (movie: TmdbMovie): Promise<void> => {
      if (!canLoad || accountId === null || activeSessionId === null) return
      if (pendingIdsRef.current.has(movie.id)) return

      const previous = favoritesRef.current
      const wasFavorite = previous.some((item) => item.id === movie.id)

      const pendingNext = new Set(pendingIdsRef.current)
      pendingNext.add(movie.id)
      pendingIdsRef.current = pendingNext
      setPendingIds(pendingNext)

      const exists = previous.some((item) => item.id === movie.id)
      const optimistic = wasFavorite
        ? previous.filter((item) => item.id !== movie.id)
        : exists
          ? previous
          : [movie, ...previous]
      favoritesRef.current = optimistic

      setError(null)
      setResult((prev) =>
        prev.accountId === accountId ? { ...prev, items: optimistic } : prev,
      )

      try {
        await markFavorite(accountId, activeSessionId, movie.id, !wasFavorite)
      } catch (e) {
        favoritesRef.current = previous
        setResult((prev) => (prev.accountId === accountId ? { ...prev, items: previous } : prev))

        if (e instanceof Error && e.message === TMDB_UNAUTHORIZED) {
          handleUnauthorized()
          setStatus('error')
          return
        }

        setError(toApiMessage(e, 'That favorite could not be updated.'))
      } finally {
        const pendingAfter = new Set(pendingIdsRef.current)
        pendingAfter.delete(movie.id)
        pendingIdsRef.current = pendingAfter
        setPendingIds(pendingAfter)
      }
    },
    [accountId, activeSessionId, canLoad, handleUnauthorized],
  )

  const loadMore = useCallback(() => {
    if (!canLoad || accountId === null || activeSessionId === null) return
    if (status === 'loading' || status === 'loading-more') return
    if (!result.hasMore || result.accountId !== accountId) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    requestIdRef.current += 1
    const requestId = requestIdRef.current
    const nextPage = result.page + 1

    setStatus('loading-more')
    void (async () => {
      try {
        const res = await getFavoriteMovies(accountId, activeSessionId, nextPage, {
          signal: controller.signal,
        })

        if (requestId !== requestIdRef.current) return

        setResult((prev) => {
          const base = prev.accountId === accountId ? prev.items : []
          const seen = new Set(base.map((movie) => movie.id))
          const fresh = res.items.filter((movie) => !seen.has(movie.id))
          const items = [...base, ...fresh]
          favoritesRef.current = items
          return {
            accountId,
            items,
            page: nextPage,
            hasMore: res.hasMore && nextPage < MAX_PAGES,
          }
        })
        setError(null)
        setStatus('success')
      } catch (e) {
        if (requestId !== requestIdRef.current) return
        if (controller.signal.aborted) return

        if (e instanceof Error && e.message === TMDB_UNAUTHORIZED) {
          handleUnauthorized()
          setStatus('error')
          return
        }

        setError(toApiMessage(e, 'Your favorites could not be loaded.'))
        setStatus('error')
      }
    })()
  }, [accountId, activeSessionId, canLoad, handleUnauthorized, result.accountId, result.hasMore, result.page, status])

  const refresh = useCallback(() => {
    if (!canLoad) return
    setRefreshIndex((value) => value + 1)
  }, [canLoad])

  const displayStatus: FavoritesStatus = !canLoad ? 'idle' : isActive ? status : 'loading'

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      favoriteIds,
      isFavorite,
      toggleFavorite,
      status: displayStatus,
      error: canLoad ? error : null,
      hasMore: isActive && result.hasMore,
      loadMore,
      refresh,
      isPending,
    }),
    [canLoad, displayStatus, error, favoriteIds, favorites, isActive, isFavorite, isPending, loadMore, refresh, result.hasMore, toggleFavorite],
  )

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
}
