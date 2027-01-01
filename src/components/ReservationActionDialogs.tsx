import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { cancelOwnReservation, deleteArchivedRelease } from '../services/supabase/reservations';

export function ReservationActionDialog({ action, id, title, onClose, onSaved }: {
  action: 'cancel' | 'delete'; id: string; title: string; onClose: () => void; onSaved: () => void;
}) {
  const [confirmation, setConfirmation] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const deleting = action === 'delete';
  return <Dialog open fullWidth maxWidth="xs" onClose={() => { if (!saving) onClose(); }}>
    <DialogTitle>{deleting ? 'Delete archived release?' : 'Cancel reservation request?'}</DialogTitle>
    <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
      <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{title}</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography>{deleting ? 'This permanently deletes the release, its products, and every associated reservation. This cannot be undone.' : 'Your product requests will be canceled. The request will remain in your history.'}</Typography>
      {deleting && <TextField autoFocus label="Type DELETE to confirm" value={confirmation} disabled={saving} autoComplete="off"
        onChange={event => setConfirmation(event.target.value)} fullWidth />}
    </Stack></DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Button disabled={saving} onClick={onClose}>Keep {deleting ? 'release' : 'request'}</Button>
      <Button color="error" variant="contained" startIcon={deleting ? <DeleteOutlineIcon /> : undefined}
        disabled={saving || deleting && confirmation !== 'DELETE'} onClick={async () => {
          setSaving(true); setError('');
          try {
            if (deleting) await deleteArchivedRelease(id, confirmation); else await cancelOwnReservation(id);
            onSaved();
          } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save this action.'); }
          finally { setSaving(false); }
        }}>{saving ? 'Saving...' : deleting ? 'Delete permanently' : 'Cancel request'}</Button>
    </DialogActions>
  </Dialog>;
}
