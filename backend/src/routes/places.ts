import type { FastifyPluginAsync } from 'fastify';
import { searchPlacesWithMeta, reverseGeocodeWithMeta } from '../utils/places.js';

export const placesRoutes: FastifyPluginAsync = async (app) => {
  app.get<{
    Querystring: {
      q?: string;
      lat?: string | number;
      lng?: string | number;
      limit?: string | number;
      offset?: string | number;
      lang?: string;
      vegan?: boolean | string;
    };
  }>(
    '/places/search',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            q: { type: 'string' },
            lat: { type: 'number' },
            lng: { type: 'number' },
            limit: { type: 'number' },
            offset: { type: 'number' },
            lang: { type: 'string' },
            vegan: { type: 'boolean' },
          },
        },
      },
    },
    async (req, reply) => {
      const rawQ = req.query.q;
      const query = typeof rawQ === 'string' ? rawQ.trim() : '';
      const vegan = req.query.vegan === true || req.query.vegan === 'true';
      const rawLat = req.query.lat != null ? Number(req.query.lat) : undefined;
      const rawLng = req.query.lng != null ? Number(req.query.lng) : undefined;
      const lat = rawLat != null && Number.isFinite(rawLat) ? rawLat : undefined;
      const lng = rawLng != null && Number.isFinite(rawLng) ? rawLng : undefined;

      if (!query && !(vegan && lat !== undefined && lng !== undefined)) {
        return reply.code(400).send({ error: 'Suchbegriff erforderlich' });
      }

      let limit = req.query.limit != null ? Number(req.query.limit) : 10;

      if (!Number.isFinite(limit) || limit < 1) {
        limit = 10;
      }

      if (limit > 10) {
        limit = 10;
      }

      let offset = req.query.offset != null ? Number(req.query.offset) : 0;

      if (!Number.isFinite(offset) || offset < 0) {
        offset = 0;
      }

      if (offset > 100) {
        offset = 100;
      }

      const outcome = await searchPlacesWithMeta({
        q: query,
        lat,
        lng,
        limit,
        offset,
        lang: req.query.lang,
        vegan,
        onPhotonFallback: (reason) => {
          req.log.warn({ reason }, 'Photon place search failed, falling back to Nominatim');
        },
      });

      if (outcome.error) {
        reply.header('X-Places-Error', outcome.error);
      }

      return outcome.results;
    }
  );

  app.get<{
    Querystring: {
      lat?: string | number;
      lng?: string | number;
      lang?: string;
    };
  }>('/places/reverse', async (req, reply) => {
    const rawLat = req.query.lat != null ? Number(req.query.lat) : NaN;
    const rawLng = req.query.lng != null ? Number(req.query.lng) : NaN;

    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
      return reply.code(400).send({ error: 'Gültige Koordinaten (lat, lng) erforderlich' });
    }

    const outcome = await reverseGeocodeWithMeta({
      lat: rawLat,
      lng: rawLng,
      lang: req.query.lang,
      onPhotonFallback: (reason) => {
        req.log.warn({ reason }, 'Photon reverse geocode failed, falling back to Nominatim');
      },
    });

    if (outcome.error) {
      reply.header('X-Places-Error', outcome.error);
    }

    return outcome.result;
  });
};
