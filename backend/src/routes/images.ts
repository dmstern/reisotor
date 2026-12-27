import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { uploadsDir } from '../uploads.js';
import { isUserRestricted } from '../registrationConfig.js';
import { requireTripParticipant } from '../tripAccess.js';
import { registerUpload } from '../uploadRegistry.js';
import { downloadRemoteImage } from '../utils/remoteImage.js';

interface ImageUploadBody {
  data: string;
  trip_id?: number;
}

// Generischer Bild-Upload für reine image_url-Felder (Trip-/Spot-/Tour-Titelbild, siehe
// components/ImageUrlInput.vue) – anders als attachments.ts braucht das hier keine
// domain/entity_id-Bindung, das Ergebnis ist am Ende nur ein URL-String im image_url-Feld der
// jeweiligen Zeile, keine eigene verknüpfte Datei-Referenz. Analog zu routes/diary.ts's eigenem
// /diary/images (dort zusätzlich an dessen Galerie-Flow gebunden) – bewusst ein eigener, schlanker
// Endpoint statt beide zusammenzulegen, um diary.ts unangetastet zu lassen.
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_IMAGE_MB = 5;
const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_BAD_GATEWAY = 502;

export const imagesRoutes: FastifyPluginAsync = async (app) => {
  // Nimmt ein bereits client-seitig (Canvas-API, siehe utils/imageCompression.ts) verkleinertes/
  // komprimiertes Bild als Data-URL entgegen und legt es als Datei ab – bewusst kein serverseitiges
  // Resizing (z. B. via sharp), das ist auf dem ressourcenschwachen Raspberry Pi 2 zu teuer.
  app.post<{ Body: ImageUploadBody }>('/images', async (req, reply) => {
    if (isUserRestricted(req.session.userId)) {
      return reply.code(403).send({ error: 'Eingeschränkter Modus - Kein Datei-Upload möglich' });
    }

    if (req.body?.trip_id != null) {
      if (!requireTripParticipant(reply, req.body.trip_id, req.session.userId)) {
        return;
      }
    }

    const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(req.body?.data ?? '');

    if (!match) {
      return reply.code(400).send({ error: 'Ungültiges Bildformat' });
    }

    const [, mimeType, base64] = match;
    const extension = ALLOWED_IMAGE_TYPES[mimeType];

    if (!extension) {
      return reply.code(400).send({ error: 'Nicht unterstützter Bildtyp' });
    }

    const buffer = Buffer.from(base64, 'base64');

    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return reply
        .code(HTTP_PAYLOAD_TOO_LARGE)
        .send({ error: 'Bild ist zu groß (max. 5 MB nach Komprimierung)' });
    }

    const filename = `${randomUUID()}.${extension}`;
    await writeFile(path.join(uploadsDir, filename), buffer);
    registerUpload(filename, req.body?.trip_id ?? null, req.session.userId!);
    reply.code(201);
    return { url: `/api/uploads/${filename}` };
  });

  // Proxy für Bildvorschläge der Web-Bildersuche: Der Browser lädt das Vorschaubild über den
  // eigenen Server, sodass seine IP-Adresse nicht an beliebige Fremdhosts geht. Gleiche
  // SSRF-/Größen-/Typprüfung wie beim Speichern (utils/remoteImage.ts). Kein serverseitiger
  // Cache, nur Browser-Cache (private, 1 Tag) – spart Speicher auf dem Raspberry Pi.
  app.get<{ Querystring: { url?: string } }>('/images/proxy', async (req, reply) => {
    const url = req.query.url;

    if (!url) {
      return reply.code(400).send({ error: 'url erforderlich' });
    }

    const image = await downloadRemoteImage(url);

    if (!image) {
      return reply.code(HTTP_BAD_GATEWAY).send({ error: 'Bild nicht abrufbar' });
    }

    return reply
      .header('Cache-Control', 'private, max-age=86400')
      .header('X-Content-Type-Options', 'nosniff')
      .type(image.mimeType)
      .send(image.buffer);
  });
};
