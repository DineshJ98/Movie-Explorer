import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import FavoriteIcon from '@mui/icons-material/Favorite'
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder'
import type { TmdbMovie } from '../../types/tmdb'
import { useFavorites } from '../../context/favoritesContextValue'

interface FavoriteButtonProps {
  movie: Pick<
    TmdbMovie,
    'id' | 'title' | 'poster_path' | 'backdrop_path' | 'release_date' | 'vote_average' | 'overview'
  >
}

export default function FavoriteButton({ movie }: FavoriteButtonProps) {
  const { isFavorite, isPending, toggleFavorite } = useFavorites()
  const favorite = isFavorite(movie.id)
  const pending = isPending(movie.id)

  return (
    <Button
      variant={favorite ? 'contained' : 'outlined'}
      color={favorite ? 'error' : 'primary'}
      startIcon={
        pending ? <CircularProgress size={16} color="inherit" /> : favorite ? <FavoriteIcon /> : <FavoriteBorderIcon />
      }
      disabled={pending}
      onClick={() => {
        void toggleFavorite(movie)
      }}
      aria-pressed={favorite}
      aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
    >
      {favorite ? 'Remove from favorites' : 'Add to favorites'}
    </Button>
  )
}
