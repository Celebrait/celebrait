// client/src/lib/read-photo-file.ts — a chosen photo, as a data URL small
// enough to post. Lifted from the old maker's cameo step (pages/make.tsx)
// for /create's photo step, 2026-12-06.
//
// Long edge capped at 1600px: that is what the photo route's likeness
// check judges, and a phone's 12 MP original would be a 5 MB JSON body for
// no better a likeness. The orientation flag is honoured so a portrait
// shot does not arrive on its side. A file the browser cannot decode
// (a big HEIC on an old phone) is handed over as-is and the server copes.

import type { CropBounds } from '@shared/models/photos';

export async function readPhotoFile(file: File): Promise<string> {
  const asDataUrl = () => new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('read failed'));
    r.readAsDataURL(file);
  });
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size <= 1_500_000) { bmp.close(); return await asDataUrl(); }
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * scale);
    cv.height = Math.round(bmp.height * scale);
    cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close();
    return cv.toDataURL('image/jpeg', 0.9);
  } catch {
    return await asDataUrl();
  }
}

/** The crop the person drew in the crop dialog, as its own JPEG. */
export function cropToDataUrl(src: string, b: CropBounds): Promise<string> {
  return new Promise<string>((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = b.width;
      cv.height = b.height;
      cv.getContext('2d')!.drawImage(img, b.x, b.y, b.width, b.height, 0, 0, b.width, b.height);
      res(cv.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => rej(new Error('decode failed'));
    img.src = src;
  });
}
