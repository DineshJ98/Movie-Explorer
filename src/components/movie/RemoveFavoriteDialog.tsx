import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'

interface RemoveFavoriteDialogProps {
  open: boolean
  movieTitle: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}

export default function RemoveFavoriteDialog({
  open,
  movieTitle,
  pending,
  onCancel,
  onConfirm,
}: RemoveFavoriteDialogProps) {
  return (
    <Dialog open={open} onClose={pending ? undefined : onCancel} fullWidth maxWidth="xs">
      <DialogTitle>Remove from favorites?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {`Remove "${movieTitle}" from your TMDB favorites?`}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button onClick={onConfirm} color="error" variant="contained" disabled={pending}>
          {pending ? 'Removing...' : 'Remove'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
