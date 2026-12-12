/** True when a URL/path points at a real video file (not a still image). */
export function isPlayableVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return /\.(webm|mp4|m4v|mov|ogg)$/i.test(clean);
}

/** True when URL/path is an image (including mistaken "video" jpg uploads). */
export function isImageMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return /\.(jpe?g|png|gif|webp|bmp)$/i.test(clean) || clean.startsWith('data:image/');
}
