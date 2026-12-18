import type { FastifyPluginAsync } from 'fastify';
import {
  MAX_SEARCH_LIMIT,
  normalizeSearchBounds,
  searchPlacesWithMeta,
  reverseGeocodeWithMeta,
  type BoundingBox,
  type VeganFilterMode,
  type WheelchairFilterMode,
} from '../utils/places.js';

const DEFAULT_ROUTE_LIMIT = 10;
const MAX_ROUTE_OFFSET = 100;
const BBOX_PART_COUNT = 4;

function parseBoundingBoxQueryParam(raw: unknown): BoundingBox | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const rawParts = raw.split(',').map((part) => part.trim());

  if (rawParts.length !== BBOX_PART_COUNT || rawParts.some((part) => part.length === 0)) {
    return undefined;
  }

  const parts = rawParts.map(Number);

  if (parts.some((val) => !Number.isFinite(val))) {
    return undefined;
  }

  return [parts[0], parts[1], parts[2], parts[3]];
}

function parseVeganQueryParam(raw: unknown): VeganFilterMode | undefined {
  if (raw === true) {
    return 'yes';
  }

  if (typeof raw !== 'string') {
    return undefined;
  }

  const normalized = raw.trim().toLowerCase();

  if (normalized === 'only') {
    return 'only';
  }

  if (normalized === 'yes' || normalized === 'true' || normalized === '1') {
    return 'yes';
  }

  return undefined;
}

function parseWheelchairQueryParam(raw: unknown): WheelchairFilterMode | undefined {
  if (raw === true) {
    return 'yes';
  }

  if (typeof raw !== 'string') {
    return undefined;
  }

  const normalized = raw.trim().toLowerCase();

  if (normalized === 'limited') {
    return 'limited';
  }

  if (normalized === 'yes' || normalized === 'true' || normalized === '1') {
    return 'yes';
  }

  return undefined;
}

export const placesRoutes: FastifyPluginAsync = async (app) => {
  app.get<{
    Querystring: {
      q?: string;
      lat?: string | number;
      lng?: string | number;
      bbox?: string;
      limit?: string | number;
      offset?: string | number;
      lang?: string;
      vegan?: boolean | string;
      wheelchair?: boolean | string;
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
            bbox: { type: 'string' },
            limit: { type: 'number' },
            offset: { type: 'number' },
            lang: { type: 'string' },
            vegan: { type: 'string' },
            wheelchair: { type: 'string' },
          },
        },
      },
    },
    async (req, reply) => {
      const rawQ = req.query.q;
      const query = typeof rawQ === 'string' ? rawQ.trim() : '';
      const veganMode = parseVeganQueryParam(req.query.vegan);
      const wheelchairMode = parseWheelchairQueryParam(req.query.wheelchair);
      const rawLat = req.query.lat != null ? Number(req.query.lat) : undefined;
      const rawLng = req.query.lng != null ? Number(req.query.lng) : undefined;
      const rawBbox = parseBoundingBoxQueryParam(req.query.bbox);
      const { bbox, lat, lng } = normalizeSearchBounds({
        lat: rawLat,
        lng: rawLng,
        bbox: rawBbox,
      });

      if (!query && !((veganMode || wheelchairMode) && lat !== undefined && lng !== undefined)) {
        return reply.code(400).send({ error: 'Suchbegriff erforderlich' });
      }

      let limit = req.query.limit != null ? Number(req.query.limit) : DEFAULT_ROUTE_LIMIT;

      if (!Number.isFinite(limit) || limit < 1) {
        limit = DEFAULT_ROUTE_LIMIT;
      }

      if (limit > MAX_SEARCH_LIMIT) {
        limit = MAX_SEARCH_LIMIT;
      }

      let offset = req.query.offset != null ? Number(req.query.offset) : 0;

      if (!Number.isFinite(offset) || offset < 0) {
        offset = 0;
      }

      if (offset > MAX_ROUTE_OFFSET) {
        offset = MAX_ROUTE_OFFSET;
      }

      const outcome = await searchPlacesWithMeta({
        q: query,
        lat,
        lng,
        bbox,
        limit,
        offset,
        lang: req.query.lang,
        vegan: veganMode,
        wheelchair: wheelchairMode,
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
