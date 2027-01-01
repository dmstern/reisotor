import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('Granulare Gast-Sichtbarkeit & Upload-Autorisierung (#1027)', () => {
  let app: FastifyInstance;

  const TINY_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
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

  async function createTripWithRoles(prefix: string) {
    const admin = await register(`${prefix}_admin`, `${prefix}_admin@example.com`);
    const member = await register(`${prefix}_member`, `${prefix}_member@example.com`);
    const guest = await register(`${prefix}_guest`, `${prefix}_guest@example.com`);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie: admin.cookie },
      payload: { name: `Urlaub ${prefix}`, start_date: '2026-08-01', end_date: '2026-08-10' },
    });
    expect(tripRes.statusCode).toBe(201);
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

    return { admin, member, guest, tripId };
  }

  it('erzwingt Privacy-by-Default und respektiert trips.default_guest_visible (aber niemals für Tracks)', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('defaults');

    // Standardmäßig default_guest_visible = 0
    const initialTrip = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}`,
      headers: { cookie: admin.cookie },
    });
    expect(initialTrip.json().default_guest_visible).toBe(0);

    // Neue Einträge starten standardmäßig privat (guest_visible = 0)
    const privateSpot = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Privater Spot' },
    });
    expect(privateSpot.statusCode).toBe(201);
    expect(privateSpot.json().guest_visible).toBe(0);

    // Urlaubs-Standard auf true umstellen
    const updateTrip = await app.inject({
      method: 'PUT',
      url: `/api/trips/${tripId}`,
      headers: { cookie: admin.cookie },
      payload: { name: 'Urlaub defaults', default_guest_visible: true },
    });
    expect(updateTrip.statusCode).toBe(200);
    expect(updateTrip.json().default_guest_visible).toBe(1);

    // Neue Spots, Touren und Tagebucheinträge erben default_guest_visible = 1
    const autoSpot = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Auto-Gast Spot' },
    });
    expect(autoSpot.json().guest_visible).toBe(1);

    const autoIdea = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Auto-Gast Tour' },
    });
    expect(autoIdea.json().guest_visible).toBe(1);

    const autoDiary = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Auto-Gast Eintrag', content: 'Text' },
    });
    expect(autoDiary.json().guest_visible).toBe(1);

    // Explizites Opt-out überschreibt Urlaubs-Standard
    const explicitPrivateDiary = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Geheimer Eintrag',
        content: 'Nur wir',
        guest_visible: false,
      },
    });
    expect(explicitPrivateDiary.json().guest_visible).toBe(0);

    // GPX-Tracks starten aus Datenschutzgründen IMMER 'private'
    const autoTrack = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: member.cookie },
      payload: { trip_id: tripId, title: 'Wanderung' },
    });
    expect(autoTrack.statusCode).toBe(201);
    expect(autoTrack.json().visibility).toBe('private');

    // Gast sieht nur freigegebene Inhalte und korrekte Gast-Stats
    const guestSpots = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestSpots.json().map((s: { title: string }) => s.title)).toEqual(['Auto-Gast Spot']);

    const guestDiary = await app.inject({
      method: 'GET',
      url: `/api/diary?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestDiary.json().map((d: { title: string }) => d.title)).toEqual(['Auto-Gast Eintrag']);

    const guestTracks = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestTracks.json()).toEqual([]);

    const guestTrip = await app.inject({
      method: 'GET',
      url: `/api/trips/${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestTrip.json().stats).toEqual({
      spots: 1,
      tours: 1,
      diary: 1,
      packing_total: 0,
      packing_packed: 0,
      photos_total: 0,
      photos_not_downloaded: 0,
    });
  });

  it('filtert Fotos, Querverweise und strippt sensible Felder bei Unterkünften & An-/Abreise für Gäste', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('stripping');

    // Unterkunfts-Spot (freigegeben) mit sensiblen Feldern
    const hotelRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        title: 'Grand Hotel',
        category: 'Unterkunft',
        address: 'Seestraße 1',
        contact: 'geheim@hotel.de / +49 123',
        amount: 650,
        paid_by_user_id: admin.userId,
        guest_visible: true,
      },
    });
    expect(hotelRes.statusCode).toBe(201);
    const hotelId = hotelRes.json().id as number;

    // Privater Spot (nicht freigegeben)
    const privateSpotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Geheimer Strand', guest_visible: false },
    });
    const privateSpotId = privateSpotRes.json().id as number;

    // Anreise-Tour (freigegeben) mit Kosten & Leg-Kosten
    const arrivalRes = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        title: 'Anreise Bahn',
        role: 'arrival',
        amount: 180,
        paid_by_user_id: admin.userId,
        spot_ids: [hotelId, privateSpotId],
        legs: [
          {
            from_spot_id: hotelId,
            to_spot_id: privateSpotId,
            transport_type: 'train',
            amount: 45,
            paid_by_user_id: admin.userId,
          },
        ],
        guest_visible: true,
      },
    });
    expect(arrivalRes.statusCode).toBe(201);
    const arrivalId = arrivalRes.json().id as number;

    // Private Tour
    const privateIdeaRes = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Interne Planung', guest_visible: false },
    });
    const privateIdeaId = privateIdeaRes.json().id as number;

    // Tagebucheintrag (freigegeben) mit 2 Fotos (eins ausgeblendet) + Querverweisen auf freigegebene & private Objekte
    const diaryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Ankunftstag',
        content: 'Endlich da',
        guest_visible: true,
        images: [
          { url: '/api/uploads/public.png', original_name: 'public.png' },
          { url: '/api/uploads/hidden.png', original_name: 'hidden.png', guest_visible: false },
        ],
        spot_ids: [hotelId, privateSpotId],
        excursion_ids: [arrivalId, privateIdeaId],
      },
    });
    expect(diaryRes.statusCode).toBe(201);

    // 1. Member sieht alles inkl. sensibler Felder und ausgeblendeter Fotos
    const memberSpots = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie: member.cookie },
    });
    const memberHotel = memberSpots.json().find((s: { id: number }) => s.id === hotelId);
    expect(memberHotel.amount).toBe(650);
    expect(memberHotel.contact).toBe('geheim@hotel.de / +49 123');
    expect(memberHotel.budget_expense_id).toBeTruthy();

    const memberDiary = await app.inject({
      method: 'GET',
      url: `/api/diary?trip_id=${tripId}`,
      headers: { cookie: member.cookie },
    });
    expect(memberDiary.json()[0].images).toHaveLength(2);
    expect(memberDiary.json()[0].spot_ids).toEqual([hotelId, privateSpotId]);
    expect(memberDiary.json()[0].excursion_ids).toEqual([arrivalId, privateIdeaId]);

    // 2. Gast bekommt sensible Felder gestrippt und nur freigegebene Fotos/Querverweise
    const guestSpots = await app.inject({
      method: 'GET',
      url: `/api/spots?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestSpots.json()).toHaveLength(1);
    const guestHotel = guestSpots.json()[0];
    expect(guestHotel.title).toBe('Grand Hotel');
    expect(guestHotel.address).toBe('Seestraße 1');
    expect('amount' in guestHotel).toBe(false);
    expect('paid_by_user_id' in guestHotel).toBe(false);
    expect('budget_expense_id' in guestHotel).toBe(false);
    expect('contact' in guestHotel).toBe(false);

    const guestIdeas = await app.inject({
      method: 'GET',
      url: `/api/ideas?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestIdeas.json()).toHaveLength(1);
    const guestArrival = guestIdeas.json()[0];
    expect('amount' in guestArrival).toBe(false);
    expect('paid_by_user_id' in guestArrival).toBe(false);
    expect('budget_expense_id' in guestArrival).toBe(false);
    expect(guestArrival.spot_ids).toEqual([hotelId]);
    expect(guestArrival.legs).toHaveLength(1);
    expect('amount' in guestArrival.legs[0]).toBe(false);
    expect('paid_by_user_id' in guestArrival.legs[0]).toBe(false);
    expect('budget_expense_id' in guestArrival.legs[0]).toBe(false);

    const guestDiary = await app.inject({
      method: 'GET',
      url: `/api/diary?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestDiary.json()).toHaveLength(1);
    expect(guestDiary.json()[0].images).toEqual([
      { url: '/api/uploads/public.png', original_name: 'public.png' },
    ]);
    expect(guestDiary.json()[0].spot_ids).toEqual([hotelId]);
    expect(guestDiary.json()[0].excursion_ids).toEqual([arrivalId]);
  });

  it('erlaubt 1-Klick-Umschalter für admin & member, sperrt guest, und unterstützt 3-stufige Track-Sichtbarkeit', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('toggles');

    const spotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Aussichtspunkt' },
    });
    const spotId = spotRes.json().id as number;

    const ideaRes = await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Bootstour' },
    });
    const ideaId = ideaRes.json().id as number;

    const diaryRes = await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Tag 2', content: 'Super Wetter' },
    });
    const diaryId = diaryRes.json().id as number;

    // Member darf Gast-Sichtbarkeit umschalten
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/spots/${spotId}/guest-visibility`,
          headers: { cookie: member.cookie },
          payload: { guest_visible: true },
        })
      ).json()
    ).toEqual({ id: spotId, guest_visible: true });

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/ideas/${ideaId}/guest-visibility`,
          headers: { cookie: member.cookie },
          payload: { guest_visible: true },
        })
      ).json()
    ).toEqual({ id: ideaId, guest_visible: true });

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/diary/${diaryId}/guest-visibility`,
          headers: { cookie: member.cookie },
          payload: { guest_visible: true },
        })
      ).json()
    ).toEqual({ id: diaryId, guest_visible: true });

    // Gast darf nichts umschalten (403)
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/spots/${spotId}/guest-visibility`,
          headers: { cookie: guest.cookie },
          payload: { guest_visible: false },
        })
      ).statusCode
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/diary/${diaryId}/guest-visibility`,
          headers: { cookie: guest.cookie },
          payload: { guest_visible: false },
        })
      ).statusCode
    ).toBe(403);

    // Tracks: private -> shared -> guests
    const trackRes = await app.inject({
      method: 'POST',
      url: '/api/tracks',
      headers: { cookie: admin.cookie },
      payload: { trip_id: tripId, title: 'Küstenweg' },
    });
    const trackId = trackRes.json().id as number;

    // Member darf fremden privaten Track NICHT ändern
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/tracks/${trackId}/visibility`,
          headers: { cookie: member.cookie },
          payload: { visibility: 'guests' },
        })
      ).statusCode
    ).toBe(403);

    // Admin teilt Track für Reisegruppe ('shared') -> Gast sieht ihn noch nicht
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/tracks/${trackId}`,
          headers: { cookie: admin.cookie },
          payload: { visibility: 'shared' },
        })
      ).json().visibility
    ).toBe('shared');

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/tracks/${trackId}/points`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Member darf geteilten Track für Gäste freigeben ('shared' -> 'guests'), aber nicht auf 'private' setzen
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/tracks/${trackId}/visibility`,
          headers: { cookie: member.cookie },
          payload: { visibility: 'private' },
        })
      ).statusCode
    ).toBe(403);

    const guestTrackPatch = await app.inject({
      method: 'PATCH',
      url: `/api/tracks/${trackId}/visibility`,
      headers: { cookie: member.cookie },
      payload: { visibility: 'guests' },
    });
    expect(guestTrackPatch.statusCode).toBe(200);
    expect(guestTrackPatch.json().visibility).toBe('guests');

    // Jetzt sieht der Gast Track + Punkte
    const guestTracks = await app.inject({
      method: 'GET',
      url: `/api/tracks?trip_id=${tripId}`,
      headers: { cookie: guest.cookie },
    });
    expect(guestTracks.json().map((t: { id: number }) => t.id)).toEqual([trackId]);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/tracks/${trackId}/points`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(200);
  });

  it('autorisiert /api/uploads/* strikt für Gäste und blockt ausgeblendete Fotos sowie alle Attachments mit 403', async () => {
    const { admin, member, guest, tripId } = await createTripWithRoles('uploads');

    async function uploadImage(cookie: string) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/images',
        headers: { cookie },
        payload: { data: `data:image/png;base64,${TINY_PNG_BASE64}`, trip_id: tripId },
      });
      expect(res.statusCode).toBe(201);
      return res.json().url as string;
    }

    const tripCoverUrl = await uploadImage(admin.cookie);
    const publicSpotCoverUrl = await uploadImage(admin.cookie);
    const privateSpotCoverUrl = await uploadImage(admin.cookie);
    const publicIdeaCoverUrl = await uploadImage(admin.cookie);
    const diaryVisiblePhotoUrl = await uploadImage(member.cookie);
    const diaryHiddenPhotoUrl = await uploadImage(member.cookie);
    const privateDiaryPhotoUrl = await uploadImage(member.cookie);

    // Trip-Titelbild setzen
    await app.inject({
      method: 'PUT',
      url: `/api/trips/${tripId}`,
      headers: { cookie: admin.cookie },
      payload: { name: 'Urlaub uploads', image_url: tripCoverUrl },
    });

    // Freigegebener Spot + privater Spot
    const publicSpotRes = await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        title: 'Öffentlicher Spot',
        image_url: publicSpotCoverUrl,
        guest_visible: true,
      },
    });
    const publicSpotId = publicSpotRes.json().id as number;

    await app.inject({
      method: 'POST',
      url: '/api/spots',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        title: 'Privater Spot',
        image_url: privateSpotCoverUrl,
        guest_visible: false,
      },
    });

    // Freigegebene Tour
    await app.inject({
      method: 'POST',
      url: '/api/ideas',
      headers: { cookie: admin.cookie },
      payload: {
        trip_id: tripId,
        title: 'Öffentliche Tour',
        image_url: publicIdeaCoverUrl,
        guest_visible: true,
      },
    });

    // Freigegebener Tagebucheintrag mit 1 sichtbarem und 1 ausgeblendetem Foto
    await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Foto-Tag',
        content: 'Tolle Fotos',
        guest_visible: true,
        images: [
          { url: diaryVisiblePhotoUrl, original_name: 'ok.png' },
          { url: diaryHiddenPhotoUrl, original_name: 'privat.png', guest_visible: false },
        ],
      },
    });

    // Privater Tagebucheintrag
    await app.inject({
      method: 'POST',
      url: '/api/diary',
      headers: { cookie: member.cookie },
      payload: {
        trip_id: tripId,
        title: 'Geheimer Tag',
        content: 'Geheim',
        guest_visible: false,
        images: [{ url: privateDiaryPhotoUrl, original_name: 'geheim.png' }],
      },
    });

    // Attachment am freigegebenen Spot (muss für Gäste trotzdem 403 sein!)
    const attachmentRes = await app.inject({
      method: 'POST',
      url: '/api/attachments',
      headers: { cookie: admin.cookie },
      payload: {
        domain: 'spots',
        entity_id: publicSpotId,
        filename: 'buchung.png',
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
      },
    });
    expect(attachmentRes.statusCode).toBe(201);
    const attachmentUrl = attachmentRes.json().url as string;
    const attachmentId = attachmentRes.json().id as number;

    // Gast-Zugriffe auf erlaubte Bilder -> 200
    for (const allowedUrl of [
      tripCoverUrl,
      publicSpotCoverUrl,
      publicIdeaCoverUrl,
      diaryVisiblePhotoUrl,
    ]) {
      const res = await app.inject({
        method: 'GET',
        url: allowedUrl,
        headers: { cookie: guest.cookie },
      });
      expect(res.statusCode).toBe(200);
    }

    // Gast-Zugriffe auf gesperrte Bilder & Attachments -> 403
    for (const forbiddenUrl of [
      privateSpotCoverUrl,
      diaryHiddenPhotoUrl,
      privateDiaryPhotoUrl,
      attachmentUrl,
    ]) {
      const res = await app.inject({
        method: 'GET',
        url: forbiddenUrl,
        headers: { cookie: guest.cookie },
      });
      expect(res.statusCode).toBe(403);
    }

    // Attachments-Endpunkte selbst sind für Gäste ebenfalls 403
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/attachments?domain=spots&entity_id=${publicSpotId}`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/attachments/${attachmentId}/download`,
          headers: { cookie: guest.cookie },
        })
      ).statusCode
    ).toBe(403);

    // Member hat weiterhin Zugriff auf alle Bilder und das Attachment
    for (const memberUrl of [
      privateSpotCoverUrl,
      diaryHiddenPhotoUrl,
      privateDiaryPhotoUrl,
      attachmentUrl,
    ]) {
      const res = await app.inject({
        method: 'GET',
        url: memberUrl,
        headers: { cookie: member.cookie },
      });
      expect(res.statusCode).toBe(200);
    }
  });
});
