/** Any image type as PNG, no larger than the given pixels. A logo that cannot be read must not stop the document. */
export async function readLogo(url, maxWidth = 480, maxHeight = maxWidth) {
  if (!url) return undefined;
  try {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch (error) {
    console.warn('Logo tidak dapat dimuat ke dokumen.', error);
    return undefined;
  }
}
