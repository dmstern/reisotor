import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_2_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TINY_WEBP_BASE64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

function parseZipEntries(zipBuffer: Buffer): { name: string; method: number }[] {
  // Aus dem Central Directory lesen (streamende ZIPs nutzen Data-Descriptors mit Größe 0 im Local Header)
  const entries: { name: string; method: number }[] = [];
  let offset = 0;

  while (offset + 46 <= zipBuffer.length) {
    const idx = zipBuffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), offset);

    if (idx === -1 || idx + 46 > zipBuffer.length) {
      break;
    }

    const method = zipBuffer.readUInt16LE(idx + 10);
    const fileNameLen = zipBuffer.readUInt16LE(idx + 28);
    const extraLen = zipBuffer.readUInt16LE(idx + 30);
    const commentLen = zipBuffer.readUInt16LE(idx + 32);
    const nameStart = idx + 46;
    const name = zipBuffer.toString('utf8', nameStart, nameStart + fileNameLen);
    entries.push({ name, method });
    offset = nameStart + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

describe('Foto-Album API (#1054 Phase 1)', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    db = built.db;
  });

  async function register(username: string, email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username, email, password: 'correct-horse' },
    });
    const setCookie = res.headers['set-cookie'];
    const cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
    return { cookie, userId: res.json().id as number };
  }

  async function createTripWithRoles(prefix: string, defaultGuestVisible = false) {
    const admin = await register(`${prefix}_admin`, `${prefix}_admin@example.com`);
    const member = await register(`${prefix}_member`, `${prefix}_member@example.com`);
    const guest = await register(`${prefix}_guest`, `${prefix}_guest@example.com`);
    const outsider = await register(`${prefix}_outsider`, `${prefix}_outsider@example.com`);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: admin.cookie },
      payload: {
        name: `Trip ${prefix}`,
        start_date: '2026-08-01',
        end_date: '2026-08-10',
        default_guest_visible: defaultGuestVisible,
      },
    });
    const tripId = tripRes.json().id as number;

    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin.cookie },
      payload: { user_id: member.userId, role: 'member' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: admin.cookie },
      payload: { user_id: guest.userId, role: 'guest' },
    });

    return { admin, member, guest, outsider, tripId };
  }

  it('Upload, Privacy-by-Default, Duplikat-Schutz, Magic-Bytes & IDOR-Schutz', async () => {
    // default_guest_visible = true darf Album-Fotos NICHT automatisch freigeben!
    const { admin, guest, outsider, tripId } = await createTripWithRoles('upload', true);

    // Outsider -> 403
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/photos?trip_id=${tripId}`,
          headers: { cookie: outsider.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Ungültige Magic Bytes -> 400
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/photos',
          headers: { cookie: admin.cookie },
          payload: {
            trip_id: tripId,
            data: `data:image/jpeg;base64,${Buffer.from('not-a-jpeg').toString('base64')}`,
            filename: 'fake.jpg',
          },
        })
      ).statusCode
    ).toBe(400);

    // Gültiger Upload mit Thumbnail & original_sha256
    const origHash = 'a'.repeat(64);
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        thumbnail_data: `data:image/webp;base64,${TINY_WEBP_BASE64}`,
        filename: 'strand.png',
        original_sha256: origHash,
        taken_at: '2026-08-03T15:00:00',
        caption: 'Sonnenuntergang',
      },
    });
    expect(uploadRes.statusCode).toBe(201);
    const photo = uploadRes.json();
    expect(photo.duplicate).toBe(false);
    expect(photo.guest_visible).toBe(0);
    expect(photo.has_thumb).toBe(true);
    expect(photo.thumb_url).not.toBe(photo.url);
    expect(photo.effective_date).toBe('2026-08-03');
    expect(photo.date_source).toBe('exif');

    // Gast darf weder Hauptbild noch Thumbnail abrufen
    expect(
      (await app.inject({ method: 'GET', url: photo.url, headers: { cookie: guest.cookie } }))
        .statusCode
    ).toBe(403);
    expect(
      (await app.inject({ method: 'GET', url: photo.thumb_url, headers: { cookie: guest.cookie } }))
        .statusCode
    ).toBe(403);

    // Duplikat über gleichen Inhalt -> 200 duplicate: true
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: 'strand-kopie.png',
      },
    });
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.json().duplicate).toBe(true);
    expect(dupRes.json().id).toBe(photo.id);

    // Duplikat über original_sha256 mit anderem Byte-Inhalt -> 200 duplicate: true
    const dupHashRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_2_BASE64}`,
        original_sha256: origHash,
        filename: 'strand-recompressed.png',
      },
    });
    expect(dupHashRes.statusCode).toBe(200);
    expect(dupHashRes.json().duplicate).toBe(true);
    expect(dupHashRes.json().id).toBe(photo.id);
  });

  it('Entwurf-Schutz für Tagebuch- & Notiz-Entwürfe inkl. /uploads, /trash und Veröffentlichung', async () => {
    const { admin, member, tripId } = await createTripWithRoles('drafts');

    // Bild als Member für einen privaten Tagebucheintrag hochladen
    const diaryImgRes = await app.inject({
      method: 'POST',
      url: '/api/diary/images',
      headers: { cookie: member.cookie },
      payload: {
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: 'draft-diary.png',
        trip_id: tripId,
      },
    });
    const diaryImgUrl = diaryImgRes.json().url as string;

    // Member legt Entwurf an
    const draftDiaryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Geheimer Entwurf',
        content: 'Privat',
        date: '2026-08-04',
        is_draft: true,
        images: [{ url: diaryImgUrl, original_name: 'draft-diary.png' }],
      },
    });
    const draftDiaryId = draftDiaryRes.json().id as number;

    // Member sieht das Foto im Album; Admin sieht es NICHT
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/photos?trip_id=${tripId}`,
          headers: { cookie: member.cookie },
        })
      ).json()
    ).toHaveLength(1);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/photos?trip_id=${tripId}`,
          headers: { cookie: admin.cookie },
        })
      ).json()
    ).toHaveLength(0);

    // Admin kann es auch nicht per /api/uploads/:file abrufen
    expect(
      (await app.inject({ method: 'GET', url: diaryImgUrl, headers: { cookie: admin.cookie } }))
        .statusCode
    ).toBe(403);

    // Nach Veröffentlichung sieht Admin es sowohl im Album als auch über /uploads
    await app.inject({
      method: 'PUT',
      url: `/api/diary/${draftDiaryId}`,
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Jetzt öffentlich',
        content: 'Hallo',
        date: '2026-08-04',
        is_draft: false,
        images: [{ url: diaryImgUrl, original_name: 'draft-diary.png' }],
      },
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/photos?trip_id=${tripId}`,
          headers: { cookie: admin.cookie },
        })
      ).json()
    ).toHaveLength(1);
    expect(
      (await app.inject({ method: 'GET', url: diaryImgUrl, headers: { cookie: admin.cookie } }))
        .statusCode
    ).toBe(200);
  });

  it('ZIP-Download-Stream (Store, Chronologie), Download-Tracking & Gast-Sperre', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('zip');

    // Admin lädt 2 Fotos hoch
    const p1 = (
      await app.inject({
        method: 'POST',
        url: '/api/photos',
        headers: { cookie: admin.cookie },
        payload: {
          trip_id: tripId,
          data: `data:image/png;base64,${TINY_PNG_BASE64}`,
          filename: 'später.png',
          taken_at: '2026-08-05T18:00:00',
        },
      })
    ).json();
    const p2 = (
      await app.inject({
        method: 'POST',
        url: '/api/photos',
        headers: { cookie: admin.cookie },
        payload: {
          trip_id: tripId,
          data: `data:image/png;base64,${TINY_PNG_2_BASE64}`,
          filename: 'früher.png',
          taken_at: '2026-08-02T09:30:00',
        },
      })
    ).json();

    // Eigene Uploads sind für den Uploader sofort als heruntergeladen markiert, für andere nicht
    expect(p1.downloaded).toBe(true);
    expect(p1.downloaded_at).toBeTruthy();
    expect(p2.downloaded).toBe(true);
    expect(p2.downloaded_at).toBeTruthy();

    const memberBeforeDownload = (
      await app.inject({
        method: 'GET',
        url: `/api/photos?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      })
    ).json();
    expect(
      memberBeforeDownload.every(
        (p: { downloaded: boolean; downloaded_at: string | null }) =>
          p.downloaded === false && p.downloaded_at === null
      )
    ).toBe(true);

    // Uploader kann das automatische Flag bei Bedarf manuell zurücksetzen
    await app.inject({
      method: 'PUT',
      url: `/api/photos/${p1.id}/downloaded`,
      headers: { cookie: admin.cookie },
      payload: { downloaded: false },
    });
    const adminAfterReset = (
      await app.inject({
        method: 'GET',
        url: `/api/photos/${p1.id}`,
        headers: { cookie: admin.cookie },
      })
    ).json();
    expect(adminAfterReset.downloaded).toBe(false);
    expect(adminAfterReset.downloaded_at).toBeNull();

    // Gast darf kein ZIP herunterladen
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/photos/download-zip',
          headers: { cookie: guest.cookie },
          payload: { trip_id: tripId, photo_ids: [p1.id] },
        })
      ).statusCode
    ).toBe(403);

    // Member lädt "Alle neuen Fotos von anderen" als ZIP
    const zipRes = await app.inject({
      method: 'POST',
      url: '/api/photos/download-zip',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, mode: 'new_from_others' },
    });
    expect(zipRes.statusCode).toBe(200);
    expect(zipRes.headers['content-type']).toBe('application/zip');
    expect(zipRes.rawPayload.readUInt32LE(0)).toBe(0x04034b50);

    const entries = parseZipEntries(zipRes.rawPayload);
    expect(entries).toHaveLength(2);
    expect(entries[0].method).toBe(0); // Store (keine Re-Kompression)
    expect(entries[1].method).toBe(0);
    expect(entries[0].name).toBe('2026-08-02_09-30-00_früher.png');
    expect(entries[1].name).toBe('2026-08-05_18-00-00_später.png');

    // Danach sind beide für Member als heruntergeladen markiert
    const memberPhotos = (
      await app.inject({
        method: 'GET',
        url: `/api/photos?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      })
    ).json();
    expect(memberPhotos.every((p: { downloaded: boolean }) => p.downloaded === true)).toBe(true);

    // Erneutes new_from_others liefert 400 (keine neuen mehr)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/photos/download-zip',
          headers: { cookie: member.cookie },
          payload: { trip_id: tripId, mode: 'new_from_others' },
        })
      ).statusCode
    ).toBe(400);

    // Manuell zurücksetzen
    await app.inject({
      method: 'PUT',
      url: `/api/photos/${p1.id}/downloaded`,
      headers: { cookie: member.cookie },
      payload: { downloaded: false },
    });
    const afterReset = (
      await app.inject({
        method: 'GET',
        url: `/api/photos/${p1.id}`,
        headers: { cookie: member.cookie },
      })
    ).json();
    expect(afterReset.downloaded).toBe(false);
    expect(p2.id).toBeTruthy();
  });

  it('Lösch-Semantik (Unlink vs Soft-Delete vs Restore vs Hard-Delete), Bulk-Freigabe & Social für Gäste', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('social');

    // Spot anlegen + Bild als Attachment hochladen
    const spotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Leuchtturm', guest_visible: true },
    });
    const spotId = spotRes.json().id as number;

    const attRes = await app.inject({
      method: 'POST',
      url: '/api/attachments',
      headers: { cookie: member.cookie },
      payload: {
        domain: 'spots',
        entity_id: spotId,
        filename: 'leuchtturm.png',
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
      },
    });
    const attId = attRes.json().id as number;
    const attUrl = attRes.json().url as string;

    // Attachment erscheint automatisch im Foto-Album mit guest_visible = 0
    const photosAfterAtt = (
      await app.inject({
        method: 'GET',
        url: `/api/photos?trip_id=${tripId}`,
        headers: { cookie: admin.cookie },
      })
    ).json();
    expect(photosAfterAtt).toHaveLength(1);
    const photoId = photosAfterAtt[0].id as number;
    expect(photosAfterAtt[0].guest_visible).toBe(0);
    expect(photosAfterAtt[0].links).toHaveLength(1);

    // Entfernen am Spot löst nur die Verknüpfung – Foto bleibt im Album erhalten!
    await app.inject({
      method: 'DELETE',
      url: `/api/attachments/${attId}`,
      headers: { cookie: member.cookie },
    });
    const photoAfterUnlink = (
      await app.inject({
        method: 'GET',
        url: `/api/photos/${photoId}`,
        headers: { cookie: admin.cookie },
      })
    ).json();
    expect(photoAfterUnlink.links).toHaveLength(0);

    // Bulk-Freigabe für Gäste
    await app.inject({
      method: 'POST',
      url: '/api/photos/bulk/guest-visibility',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, photo_ids: [photoId], guest_visible: true },
    });

    // Gast sieht Foto, darf es abrufen, liken und kommentieren
    expect(
      (await app.inject({ method: 'GET', url: attUrl, headers: { cookie: guest.cookie } }))
        .statusCode
    ).toBe(200);
    const likeRes = await app.inject({
      method: 'POST',
      url: `/api/photos/${photoId}/like`,
      headers: { cookie: guest.cookie },
    });
    expect(likeRes.json()).toEqual({ liked: true, like_count: 1 });

    const commentRes = await app.inject({
      method: 'POST',
      url: `/api/photos/${photoId}/comments`,
      headers: { cookie: guest.cookie },
      payload: { content: 'Traumhaft!' },
    });
    expect(commentRes.statusCode).toBe(201);
    const commentId = commentRes.json().id as number;

    const commentLikeRes = await app.inject({
      method: 'POST',
      url: `/api/photos/comments/${commentId}/like`,
      headers: { cookie: admin.cookie },
    });
    expect(commentLikeRes.json()).toEqual({ liked: true, like_count: 1 });

    // Gast darf nicht löschen
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Admin darf fremdes Foto soft-löschen -> landet im Papierkorb, Gast verliert Zugriff
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(204);
    expect(
      (await app.inject({ method: 'GET', url: attUrl, headers: { cookie: guest.cookie } }))
        .statusCode
    ).toBe(403);

    const trashRes = await app.inject({
      method: 'GET',
      url: `/api/trash?trip_id=${tripId}`,
      headers: { cookie: admin.cookie },
    });
    expect(
      trashRes
        .json()
        .some((e: { type: string; id: number }) => e.type === 'trip_photo' && e.id === photoId)
    ).toBe(true);

    // Restore bringt Foto zurück
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/trash/trip_photo/${photoId}/restore`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(200);

    // Push- & E-Mail-Präferenzen akzeptieren 'photos'
    const pushRes = await app.inject({
      method: 'PUT',
      url: '/api/push/preferences',
      headers: { cookie: member.cookie },
      payload: { photos: false },
    });
    expect(pushRes.statusCode).toBe(200);
    expect(pushRes.json().photos).toBe(false);

    expect(db.prepare('SELECT id FROM trip_photos WHERE id = ?').get(photoId)).toBeDefined();
  });

  it('schützt Entwurfs-Fotos beim Löschen (einzeln & bulk) vor anderen Mitgliedern/Admins', async () => {
    const { admin, member, tripId } = await createTripWithRoles('draft_del');

    const diaryImgRes = await app.inject({
      method: 'POST',
      url: '/api/diary/images',
      headers: { cookie: member.cookie },
      payload: {
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: 'secret-draft.png',
        trip_id: tripId,
      },
    });
    const diaryImgUrl = diaryImgRes.json().url as string;

    await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Nur für mich',
        content: 'Entwurf',
        date: '2026-08-04',
        is_draft: true,
        images: [{ url: diaryImgUrl, original_name: 'secret-draft.png' }],
      },
    });

    const memberPhotos = (
      await app.inject({
        method: 'GET',
        url: `/api/photos?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      })
    ).json();
    expect(memberPhotos).toHaveLength(1);
    const photoId = memberPhotos[0].id as number;

    // Admin darf fremdes Entwurfs-Foto weder einzeln noch per Bulk löschen
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(403);

    const bulkDelRes = await app.inject({
      method: 'POST',
      url: '/api/photos/bulk/delete',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, photo_ids: [photoId] },
    });
    expect(bulkDelRes.statusCode).toBe(200);
    expect(bulkDelRes.json()).toEqual({ deleted: 0, deleted_ids: [] });

    // Foto ist für Member weiterhin vorhanden
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/photos/${photoId}`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(200);
  });

  it('erzwingt Uploader/Admin-Berechtigung beim endgültigen Löschen im Papierkorb', async () => {
    const { admin, member, tripId } = await createTripWithRoles('trash_perm');

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: 'admin-photo.png',
      },
    });
    const photoId = uploadRes.json().id as number;

    // Admin soft-löscht eigenes Foto -> liegt im Papierkorb
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(204);

    // Nicht-Uploader member darf weder einzeln noch über Papierkorb leeren endgültig löschen
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/trash/trip_photo/${photoId}`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/trash?trip_id=${tripId}`,
          headers: { cookie: member.cookie },
        })
      ).statusCode
    ).toBe(200);
    expect(db.prepare('SELECT id FROM trip_photos WHERE id = ?').get(photoId)).toBeDefined();

    // Trip-Admin darf das Foto endgültig löschen
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/trash/trip_photo/${photoId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(200);
    expect(db.prepare('SELECT id FROM trip_photos WHERE id = ?').get(photoId)).toBeUndefined();
  });

  it('validiert Ziel-Objekt bei DELETE /photos/:id/links (fremde Entwürfe & andere Trips)', async () => {
    const { admin, member, tripId } = await createTripWithRoles('unlink_auth');

    const otherTripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: admin.cookie },
      payload: { name: 'Anderer Urlaub', start_date: '2026-09-01', end_date: '2026-09-05' },
    });
    const otherTripId = otherTripRes.json().id as number;

    const otherDiaryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: otherTripId,
        title: 'Fremder Trip',
        content: 'Text',
        date: '2026-09-02',
      },
    });
    const otherDiaryId = otherDiaryRes.json().id as number;

    const memberDraftDiaryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Privater Entwurf',
        content: 'Secret',
        date: '2026-08-03',
        is_draft: true,
      },
    });
    const memberDraftDiaryId = memberDraftDiaryRes.json().id as number;

    const photoRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: 'album-pic.png',
      },
    });
    const photoId = photoRes.json().id as number;

    // Verknüpfung zu fremdem Entwurf darf nicht gelöst werden
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}/links?domain=diary&entity_id=${memberDraftDiaryId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Verknüpfung zu Tagebucheintrag eines anderen Trips darf nicht gelöst werden
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/photos/${photoId}/links?domain=diary&entity_id=${otherDiaryId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode
    ).toBe(403);
  });

  it('liefert ASCII-sicheren Content-Disposition-Header bei Umlauten & Emojis im Dateinamen', async () => {
    const { admin, tripId } = await createTripWithRoles('dl_header');
    const emojiFilename = 'Münchner_🏖️_Foto.png';

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/photos',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename: emojiFilename,
      },
    });
    const photoId = uploadRes.json().id as number;

    const dlRes = await app.inject({
      method: 'GET',
      url: `/api/photos/${photoId}/download`,
      headers: { cookie: admin.cookie },
    });
    expect(dlRes.statusCode).toBe(200);
    const disposition = String(dlRes.headers['content-disposition']);
    expect(disposition).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    expect(disposition).toContain(encodeURIComponent(emojiFilename));
  });
});
