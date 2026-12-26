import { createContext, useContext } from 'react'
import type { TmdbMovie } from '../types/tmdb'

export type FavoritesStatus = 'idle' | 'loading' | 'loading-more' | 'success' | 'error'

export interface FavoritesContextValue {
  favorites: TmdbMovie[]
  favoriteIds: ReadonlySet<number>
  isFavorite: (id: number) => boolean
  toggleFavorite: (movie: TmdbMovie) => Promise<void>
  status: FavoritesStatus
  error: string | null
  hasMore: boolean
  loadMore: () => void
  refresh: () => void
  isPending: (id: number) => boolean
}

export const FavoritesContext = createContext<FavoritesContextValue | null>(null)

export function useFavorites(): FavoritesContextValue {
  const value = useContext(FavoritesContext)
  if (value === null) {
    throw new Error('useFavorites must be used inside <FavoritesProvider>')
  }
  return value
}
