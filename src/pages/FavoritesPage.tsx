import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Stack from '@mui/material/Stack'
import { useNavigate } from 'react-router-dom'
import PageContainer from '../components/layout/PageContainer'
import EmptyState from '../components/movie/EmptyState'
import LoadMoreButton from '../components/movie/LoadMoreButton'
import MovieCard from '../components/movie/MovieCard'
import MovieGrid from '../components/movie/MovieGrid'
import { MovieCardSkeleton } from '../components/movie/MovieCardSkeleton'
import RemoveFavoriteDialog from '../components/movie/RemoveFavoriteDialog'
import { useFavorites } from '../context/favoritesContextValue'
import type { TmdbMovie } from '../types/tmdb'

export default function FavoritesPage() {
  const navigate = useNavigate()
  const { favorites, status, error, hasMore, loadMore, refresh, toggleFavorite, isPending } = useFavorites()
  const [movieToRemove, setMovieToRemove] = useState<TmdbMovie | null>(null)

  const isInitialLoading = status === 'loading' && favorites.length === 0
  const subtitle =
    favorites.length > 0
      ? `${favorites.length} saved ${favorites.length === 1 ? 'movie' : 'movies'} on your TMDB account`
      : 'Synced to your TMDB account'

  const handleConfirmRemove = async () => {
    if (!movieToRemove) return
    await toggleFavorite(movieToRemove)
    setMovieToRemove(null)
  }

  return (
    <PageContainer title="Favorites" subtitle={subtitle}>
      {error ? (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={refresh}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      {isInitialLoading ? (
        <>
          <LinearProgress sx={{ mb: 3 }} />
          <MovieGrid>
            <MovieCardSkeleton count={12} />
          </MovieGrid>
        </>
      ) : favorites.length === 0 && status === 'success' ? (
        <EmptyState
          title="No favorites yet"
          message="Save movies you want to revisit. They will stay on your TMDB account."
          actionLabel="Browse trending"
          onAction={() => navigate('/dashboard')}
        />
      ) : favorites.length === 0 && status === 'idle' ? (
        <LinearProgress sx={{ mb: 3 }} />
      ) : (
        <>
          <MovieGrid>
            {favorites.map((movie) => (
              <Stack key={movie.id} spacing={1} sx={{ minWidth: 0 }}>
                <MovieCard movie={movie} />
                <Box>
                  <Button
                    size="small"
                    color="error"
                    onClick={() => setMovieToRemove(movie)}
                    disabled={isPending(movie.id)}
                  >
                    {isPending(movie.id) ? 'Removing...' : 'Remove'}
                  </Button>
                </Box>
              </Stack>
            ))}
          </MovieGrid>
          <LoadMoreButton
            hasMore={hasMore}
            isLoading={status === 'loading-more'}
            isCapped={false}
            resultCount={favorites.length}
            onLoadMore={loadMore}
          />
        </>
      )}

      <RemoveFavoriteDialog
        open={movieToRemove !== null}
        movieTitle={movieToRemove?.title ?? 'this movie'}
        pending={movieToRemove ? isPending(movieToRemove.id) : false}
        onCancel={() => setMovieToRemove(null)}
        onConfirm={() => {
          void handleConfirmRemove()
        }}
      />
    </PageContainer>
  )
}
