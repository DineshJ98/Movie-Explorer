import { tmdbClient } from './tmdbClient'
import type { PagedResult } from '../types/pagination'
import type { TmdbMovie, TmdbMovieListResponse, TmdbPagedResponse } from '../types/tmdb'
import type { TmdbActionResult } from '../types/tmdbAuth'

interface RequestOptions {
  signal?: AbortSignal
}

function toPagedResult<T>(response: TmdbPagedResponse<T>, requestedPage: number): PagedResult<T> {
  const items = response.results ?? []
  const totalResults = response.total_results ?? items.length
  const totalPages = response.total_pages ?? 1

  return {
    page: response.page ?? requestedPage,
    totalPages,
    totalResults,
    items,
    hasMore: items.length > 0 && requestedPage < totalPages,
  }
}

export async function getFavoriteMovies(
  accountId: number,
  sessionId: string,
  page = 1,
  { signal }: RequestOptions = {},
): Promise<PagedResult<TmdbMovie>> {
  const { data } = await tmdbClient.get<TmdbMovieListResponse>(
    `/account/${accountId}/favorite/movies`,
    {
      params: {
        session_id: sessionId,
        page,
        sort_by: 'created_at.desc',
      },
      signal,
    },
  )

  return toPagedResult(data, page)
}

export async function markFavorite(
  accountId: number,
  sessionId: string,
  movieId: number,
  favorite: boolean,
  { signal }: RequestOptions = {},
): Promise<TmdbActionResult> {
  const { data } = await tmdbClient.post<TmdbActionResult>(
    `/account/${accountId}/favorite`,
    {
      media_type: 'movie',
      media_id: movieId,
      favorite,
    },
    {
      params: { session_id: sessionId },
      signal,
    },
  )

  return data
}

export async function addFavorite(
  accountId: number,
  sessionId: string,
  movieId: number,
  options: RequestOptions = {},
): Promise<TmdbActionResult> {
  return markFavorite(accountId, sessionId, movieId, true, options)
}

export async function removeFavorite(
  accountId: number,
  sessionId: string,
  movieId: number,
  options: RequestOptions = {},
): Promise<TmdbActionResult> {
  return markFavorite(accountId, sessionId, movieId, false, options)
}
