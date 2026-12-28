import { intakeRequestId } from './intakeRequestId';

export type PendingBuyPhoto = { id: string; image: File; thumbnail: File };

export const fitPhoto = (width: number, height: number, maxDimension: number) => {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

export async function prepareBuyPhoto(file: File): Promise<PendingBuyPhoto> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Use a JPEG, PNG, or WebP photo.');
  }
  if (file.size > 30 * 1024 * 1024) throw new Error('Photos must be smaller than 30 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const compress = async (maxDimension: number, quality: number, name: string) => {
      const canvas = document.createElement('canvas');
      const size = fitPhoto(image.naturalWidth, image.naturalHeight, maxDimension);
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This device could not process the photo.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(image, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error('Unable to compress this photo.')),
        'image/jpeg', quality,
      ));
      return new File([blob], name, { type: 'image/jpeg' });
    };
    return { id: intakeRequestId(), image: await compress(1600, 0.82, 'image.jpg'), thumbnail: await compress(120, 0.8, 'thumbnail.jpg') };
  } finally {
    URL.revokeObjectURL(url);
  }
}
