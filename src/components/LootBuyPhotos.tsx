import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogTitle, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import CloseIcon from '@mui/icons-material/Close';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import { fetchLootBuyPhotos, signLootBuyPhoto } from '../pages/reservationSupabase';
import { prepareBuyPhoto, type PendingBuyPhoto } from '../utils/buyPhotos';

export function BuyPhotoInput({ photos, onChange, disabled, onBusyChange }: {
  photos: PendingBuyPhoto[]; onChange: (photos: PendingBuyPhoto[]) => void; disabled: boolean; onBusyChange: (busy: boolean) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = photos.map((photo) => URL.createObjectURL(photo.thumbnail));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);
  const addFiles = async (input: HTMLInputElement) => {
    const selected = Array.from(input.files || []);
    input.value = '';
    setBusy(true);
    onBusyChange(true);
    setError('');
    const added: PendingBuyPhoto[] = [];
    try {
      if (photos.length + selected.length > 20) throw new Error('Add up to 20 photos per buy.');
      for (const file of selected) added.push(await prepareBuyPhoto(file));
      onChange([...photos, ...added]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to prepare photos.');
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  };
  return <Stack spacing={1.5}>
    <Typography fontWeight={700}>Buy photos</Typography>
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button startIcon={busy ? <CircularProgress size={18} /> : <CameraAltIcon />} variant="outlined" disabled={disabled || busy} onClick={() => camera.current?.click()}>Take photo</Button>
      <Button startIcon={<AddPhotoAlternateIcon />} disabled={disabled || busy} onClick={() => files.current?.click()}>Upload photos</Button>
    </Stack>
    <input hidden type="file" accept="image/jpeg,image/png,image/webp" capture="environment" ref={camera} onChange={(event) => void addFiles(event.currentTarget)} />
    <input hidden type="file" accept="image/jpeg,image/png,image/webp" multiple ref={files} onChange={(event) => void addFiles(event.currentTarget)} />
    {error && <Alert severity="error">{error}</Alert>}
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      {photos.map((photo, index) => <Box key={photo.id} sx={{ position: 'relative', width: 104, height: 104 }}>
        <Box component="img" src={previews[index]} alt={`Buy photo ${index + 1}`} sx={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 1 }} />
        <Tooltip title="Remove photo"><IconButton aria-label={`Remove photo ${index + 1}`} size="small" disabled={disabled || busy} onClick={() => onChange(photos.filter((item) => item.id !== photo.id))} sx={{ position: 'absolute', right: 0, top: 0, bgcolor: 'background.paper' }}><CloseIcon fontSize="small" /></IconButton></Tooltip>
      </Box>)}
    </Stack>
  </Stack>;
}

type LootBuyPhotosProps = { transactionId: string; legacyPhotos?: string[]; compact?: boolean; banner?: boolean };

export function LootBuyPhotos(props: LootBuyPhotosProps) {
  return <BuyPhotoGallery key={JSON.stringify([props.transactionId, props.legacyPhotos || []])} {...props} />;
}

function BuyPhotoGallery({ transactionId, legacyPhotos = [], compact = false, banner = false }: LootBuyPhotosProps) {
  const [photos, setPhotos] = useState<Array<{ id: string; thumbnail: string; path?: string; full?: string }>>([]);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [full, setFull] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const legacyKey = JSON.stringify(legacyPhotos);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const rows = await fetchLootBuyPhotos(transactionId);
        const resolved = await Promise.all(rows.map(async (row) => ({ id: row.id, thumbnail: await signLootBuyPhoto(row.thumbnail_path), path: row.image_path })));
        if (active) setPhotos([...resolved, ...(JSON.parse(legacyKey) as string[]).map((url) => ({ id: url, thumbnail: url, full: url }))]);
      } catch { if (active) setError('Unable to load buy photos.'); }
    };
    void load();
    return () => { active = false; };
  }, [transactionId, legacyKey]);
  useEffect(() => {
    let active = true;
    if (selected !== null && photos[selected]) {
      const photo = photos[selected];
      void (photo.path ? signLootBuyPhoto(photo.path) : Promise.resolve(photo.full || photo.thumbnail))
        .then((url) => { if (active) setFull(url); })
        .catch(() => { if (active) setError('Unable to open the inspection photo.'); });
    }
    return () => { active = false; };
  }, [selected, photos]);
  const selectPhoto = (index: number | null) => {
    setFull('');
    setZoom(1);
    setRotation(0);
    setError('');
    setSelected(index);
  };
  return <Box onClick={(event) => event.stopPropagation()}>
    {error && <Alert severity="error">{error}</Alert>}
    <Stack direction="row" gap={banner ? 0 : 1} flexWrap="wrap" sx={banner ? { position: 'relative', height: 88, bgcolor: 'action.hover' } : undefined}>
      {banner && photos.length === 0 && !error && <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="center" sx={{ width: '100%', color: 'text.secondary' }}><CameraAltIcon fontSize="small" /><Typography variant="caption">No photos</Typography></Stack>}
      {(compact || banner ? photos.slice(0, 1) : photos).map((photo, index) => <Button key={photo.id} aria-label={`Inspect buy photo ${index + 1}`} onClick={() => selectPhoto(index)} sx={{ p: 0, minWidth: 0, ...(banner ? { width: '100%', height: '100%', borderRadius: 0 } : {}) }}>
        <Box component="img" loading="lazy" src={photo.thumbnail} alt={`Buy photo ${index + 1}`} sx={{ width: banner ? '100%' : compact ? 120 : 80, height: banner ? '100%' : 80, objectFit: 'cover', borderRadius: banner ? 0 : 1 }} />
      </Button>)}
      {(compact || banner) && photos.length > 1 && <Typography variant="caption" sx={banner ? { position: 'absolute', bottom: 6, right: 8, bgcolor: '#111b', color: '#fff', px: 0.75, borderRadius: 1, pointerEvents: 'none' } : undefined}>+{photos.length - 1}{banner ? '' : ' photos'}</Typography>}
    </Stack>
    <Dialog open={selected !== null} fullScreen onClose={() => selectPhoto(null)}>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        Buy photo {selected === null ? '' : `${selected + 1} of ${photos.length}`}
        <IconButton aria-label="Close photo" onClick={() => selectPhoto(null)}><CloseIcon /></IconButton>
      </DialogTitle>
      <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center" alignItems="center" sx={{ py: 1 }}>
        <Button disabled={selected === 0} onClick={() => selectPhoto(Math.max(0, (selected || 0) - 1))}>Previous</Button>
        <Tooltip title="Zoom out"><span><IconButton aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((value) => value - 0.5)}><ZoomOutIcon /></IconButton></span></Tooltip>
        <Typography variant="body2">{Math.round(zoom * 100)}%</Typography>
        <Tooltip title="Zoom in"><span><IconButton aria-label="Zoom in" disabled={zoom >= 4} onClick={() => setZoom((value) => value + 0.5)}><ZoomInIcon /></IconButton></span></Tooltip>
        <Tooltip title="Rotate photo"><IconButton aria-label="Rotate photo" onClick={() => setRotation((value) => value + 90)}><RotateRightIcon /></IconButton></Tooltip>
        <Button disabled={selected === photos.length - 1} onClick={() => selectPhoto(Math.min(photos.length - 1, (selected || 0) + 1))}>Next</Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ overflow: 'auto', flex: 1, bgcolor: '#171717', p: 2 }}>
        {full ? <Box component="img" src={full} alt="Buy photo inspection" sx={{ display: 'block', mx: 'auto', width: `${zoom * 100}%`, maxWidth: 'none', transform: `rotate(${rotation}deg)` }} /> : !error && <CircularProgress aria-label="Loading inspection photo" />}
      </Box>
    </Dialog>
  </Box>;
}
