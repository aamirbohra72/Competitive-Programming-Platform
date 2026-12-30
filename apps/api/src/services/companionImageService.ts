import path from 'node:path';
import { imageSize } from 'image-size';
import { createWorker, OEM } from 'tesseract.js';
import { AppError } from '../lib/errors';

let busy = false;

export async function readCompanionImage(buffer: Buffer): Promise<string> {
  let dimensions: ReturnType<typeof imageSize>;
  try {
    dimensions = imageSize(buffer);
  } catch {
    throw new AppError('COMPANION_IMAGE_INVALID', 400, 'Upload a valid PNG or JPEG screenshot.');
  }
  if (!['png', 'jpg'].includes(dimensions.type || '') || !dimensions.width || !dimensions.height ||
      dimensions.width * dimensions.height > 4_000_000) {
    throw new AppError('COMPANION_IMAGE_INVALID', 400, 'Use a PNG or JPEG screenshot under 4 megapixels.');
  }
  if (busy) throw new AppError('COMPANION_IMAGE_BUSY', 503, 'Screenshot analysis is busy. Please retry.');
  busy = true;
  try {
    const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng')), '4.0.0_best_int');
    const worker = await createWorker('eng', OEM.LSTM_ONLY, { langPath, cacheMethod: 'none' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { data } = await Promise.race([
        worker.recognize(buffer),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Screenshot OCR timed out')), 30_000);
        }),
      ]);
      return data.text.slice(0, 8000);
    } finally {
      if (timer) clearTimeout(timer);
      await worker.terminate();
    }
  } catch (error) {
    console.error('[companion] local screenshot OCR failed:', error);
    throw new AppError('COMPANION_IMAGE_UNAVAILABLE', 503, 'Screenshot analysis failed. Please describe your question in text.');
  } finally {
    busy = false;
  }
}
