import { useCallback, useEffect, useRef, useState } from 'react'
import { getMovieDetails } from '../api/movieService'
import { toApiMessage } from '../utils/apiErrors'
import type { TmdbMovieDetail } from '../types/tmdb'

export type DetailStatus = 'loading' | 'success' | 'error'

export interface UseMovieDetailsResult {
  movie: TmdbMovieDetail | null
  status: DetailStatus
  error: string | null
  retry: () => void
}

interface DetailState {
  id: number | null
  movie: TmdbMovieDetail | null
  error: string | null
}

export function useMovieDetails(id: number): UseMovieDetailsResult {
  const [state, setState] = useState<DetailState>({ id: null, movie: null, error: null })
  const [status, setStatus] = useState<DetailStatus>('loading')
  const [attempt, setAttempt] = useState(0)

  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    requestIdRef.current += 1
    const requestId = requestIdRef.current

    const load = async () => {
      setStatus('loading')
      try {
        const movie = await getMovieDetails(id, { signal: controller.signal })
        if (requestId !== requestIdRef.current) return

        setState({ id, movie, error: null })
        setStatus('success')
      } catch (e) {
        if (requestId !== requestIdRef.current) return
        if (controller.signal.aborted) return

        setState((prev) => ({ ...prev, id, error: toApiMessage(e, `We could not find a movie with id ${id}. It may have been removed from TMDB.`) }))
        setStatus('error')
      }
    }

    void load()

    return () => {
      controller.abort()
    }
  }, [id, attempt])

  const retry = useCallback(() => {
    setAttempt((n) => n + 1)
  }, [])

  const isFresh = state.id === id
  const movie = isFresh ? state.movie : null
  const error = isFresh ? state.error : null

  return {
    movie,
    status: isFresh ? status : 'loading',
    error,
    retry,
  }
}
