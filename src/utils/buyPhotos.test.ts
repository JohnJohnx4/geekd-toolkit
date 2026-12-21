import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitPhoto, prepareBuyPhoto } from './buyPhotos';

describe('buy photo processing', () => {
  it('releases the temporary object URL when an image cannot be decoded',async()=>{
    const revoke=vi.fn();vi.stubGlobal('URL',{createObjectURL:()=> 'blob:broken',revokeObjectURL:revoke});
    vi.stubGlobal('Image',class{decode=async()=>{throw new Error('Corrupt image');};});
    await expect(prepareBuyPhoto(new File(['broken'],'broken.jpg',{type:'image/jpeg'}))).rejects.toThrow('Corrupt image');
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:broken');
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it('produces two JPEG versions with the reference app compression settings', async () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: revoke });
    vi.stubGlobal('Image', class { naturalWidth = 4000; naturalHeight = 3000; decode = async () => {}; });
    const sizes: Array<[number, number, string | undefined, number | undefined]> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback, type, quality) {
      sizes.push([this.width, this.height, type, quality]);
      callback(new Blob(['compressed'], { type }));
    });
    const photo = await prepareBuyPhoto(new File(['photo'], 'cards.png', { type: 'image/png' }));
    expect(sizes).toEqual([[1600, 1200, 'image/jpeg', 0.82], [120, 90, 'image/jpeg', 0.8]]);
    expect(photo.image.type).toBe('image/jpeg');
    expect(photo.thumbnail.name).toBe('thumbnail.jpg');
    expect(revoke).toHaveBeenCalledWith('blob:test');
  });
  it('fits landscape photos without changing the aspect ratio', () => {
    expect(fitPhoto(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  });
  it('fits portrait thumbnails', () => {
    expect(fitPhoto(3000, 4000, 120)).toEqual({ width: 90, height: 120 });
  });
  it('does not upscale small images or produce zero-sized dimensions', () => {
    expect(fitPhoto(80, 60, 120)).toEqual({ width: 80, height: 60 });
    expect(fitPhoto(1, 20000, 120)).toEqual({ width: 1, height: 120 });
  });
  it('rejects unsupported images and oversized uploads before decoding', async () => {
    await expect(prepareBuyPhoto(new File(['test'], 'test.svg', { type: 'image/svg+xml' }))).rejects.toThrow('JPEG');
    const oversized = new File([], 'large.jpg', { type: 'image/jpeg' });
    Object.defineProperty(oversized, 'size', { value: 31 * 1024 * 1024 });
    await expect(prepareBuyPhoto(oversized)).rejects.toThrow('30 MB');
  });
});
