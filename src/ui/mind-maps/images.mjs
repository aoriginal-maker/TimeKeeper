import { limits } from '../../domain/mind-maps.cjs';

const maxFileBytes = 20 * 1024 * 1024;
const maxDimension = 1200;

async function checkImage(file) {
  if (file.size > maxFileBytes) throw new Error('请选择 20 MB 以内的图片。');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const fourCC = (offset) => String.fromCharCode(...header.subarray(offset, offset + 4));
  const png = header[0] === 0x89 && fourCC(1) === 'PNG\r';
  const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const webp = fourCC(0) === 'RIFF' && fourCC(8) === 'WEBP';
  if (!png && !jpeg && !webp) throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
}

export async function prepareImage(file) {
  await checkImage(file);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('无法打开这张图片。');
  }
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.65, 0.4]) {
      const encoded = canvas.toDataURL('image/webp', quality);
      const prefix = 'data:image/webp;base64,';
      if (encoded.startsWith(prefix) && (encoded.length - prefix.length) * 0.75 <= limits.imageBytes) {
        return encoded.slice(prefix.length);
      }
    }
    throw new Error('无法压缩这张图片，请先缩小尺寸。');
  } finally {
    bitmap.close();
  }
}
