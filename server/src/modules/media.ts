import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { localMediaPath } from '../../../shared/event.js';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { HttpError, production } from '../http.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });

function hasImageSignature(bytes: Buffer) {
  return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP');
}
const mediaDirectory = () => resolve(process.env.LOCAL_MEDIA_DIR || '.eventflow-media');
export const publicMedia = Router();
publicMedia.get('/:filename', async (request, response) => {
  const url = `/api/v1/public/media/${request.params.filename}`;
  if (!localMediaPath.test(url) || (production && !process.env.LOCAL_MEDIA_DIR)) throw new HttpError(404, 'Image not found.');
  const bytes = await readFile(resolve(mediaDirectory(), request.params.filename)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') throw new HttpError(404, 'Image not found.');
    throw error;
  });
  response.type('image/webp').send(bytes);
});

export const media = Router();
media.post('/', rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { message: 'Too many uploads. Please try again shortly.' } },
}), upload.single('image'), async (request, response) => {
  if (!request.file || !hasImageSignature(request.file.buffer)) throw new HttpError(422, 'Choose a valid JPEG, PNG or WebP image.');
  if (!process.env.CLOUDINARY_URL) {
    if (production && !process.env.LOCAL_MEDIA_DIR) throw new HttpError(503, 'Image upload is unavailable. You can add an HTTPS image URL.');
    const bytes = await sharp(request.file.buffer, { limitInputPixels: 24000000, failOn: 'warning' })
      .rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer()
      .catch(() => { throw new HttpError(422, 'Choose a valid JPEG, PNG or WebP image up to 24 megapixels.'); });
    const filename = `${randomUUID()}.webp`;
    const directory = mediaDirectory();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(resolve(directory, filename), bytes, { flag: 'wx', mode: 0o600 });
    response.status(201).json({ data: { url: `/api/v1/public/media/${filename}` } });
    return;
  }
  const url = await new Promise<string>((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      resource_type: 'image', folder: 'eventflow', allowed_formats: ['jpg', 'jpeg', 'png', 'webp'], timeout: 10000,
    }, (error, result) => error || !result ? reject(new HttpError(502, 'Image upload failed. Please try again.')) : resolve(result.secure_url))
      .end(request.file!.buffer);
  });
  response.status(201).json({ data: { url } });
});
