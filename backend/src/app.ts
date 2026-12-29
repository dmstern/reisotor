import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import session from '@fastify/session';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import './db/index.js';
import { SqliteSessionStore } from './sessionStore.js';
import { uploadsDir } from './uploads.js';
import { authRoutes } from './routes/auth.js';
import { requireAuth } from './auth.js';
import { tripsRoutes } from './routes/trips.js';
import { invitesRoutes } from './routes/invites.js';
import { scheduleRoutes } from './routes/schedule.js';
import { packingRoutes } from './routes/packing.js';
import { ideasRoutes } from './routes/ideas.js';
import { budgetRoutes } from './routes/budget.js';
import { usersRoutes } from './routes/users.js';
import { feedbackRoutes } from './routes/feedback.js';
import { backupRoutes } from './routes/backup.js';
import { shoppingRoutes } from './routes/shopping.js';
import { todosRoutes } from './routes/todos.js';
import { notesRoutes } from './routes/notes.js';
import { diaryRoutes } from './routes/diary.js';
import { spotsRoutes } from './routes/spots.js';
import {
  buildInfoRoutes,
  getEffectiveMinClientVersion,
  readBuildInfo,
} from './routes/buildInfo.js';
import { trashRoutes } from './routes/trash.js';
import { realtimeRoutes } from './routes/realtime.js';
import { pushRoutes } from './routes/push.js';
import { attachmentsRoutes } from './routes/attachments.js';
import { draftsRoutes } from './routes/drafts.js';
import { imagesRoutes } from './routes/images.js';
import { tracksRoutes } from './routes/tracks.js';
import { notificationsRoutes } from './routes/notifications.js';
import { remindersRoutes } from './routes/reminders.js';
import { tripCategoriesRoutes } from './routes/tripCategories.js';
import { routingRoutes } from './routes/routing.js';
import { placesRoutes } from './routes/places.js';
import { legalRoutes } from './routes/legal.js';
import { adminSettingsRoutes } from './routes/adminSettings.js';
import { uploadsRoutes } from './routes/uploads.js';
import { photosRoutes } from './routes/photos.js';
import { isVersionBelowMin } from './utils/clientVersion.js';

const HTTP_UPGRADE_REQUIRED = 426;
const MAX_BODY_LIMIT_MB = 20;
const SESSION_MAX_AGE_DAYS = 30;
const CLIENT_VERSION_EXEMPT_PATHS = new Set(['/api/build-info', '/api/legal']);

// Von server.ts getrennt (das nur noch buildApp() aufruft und .listen()), damit Tests eine fertig
// konfigurierte App-Instanz per Fastify .inject() ansprechen können, ohne einen echten Port zu
// binden (siehe backend/test/helpers/buildTestApp.ts).
export async function buildApp(opts: { logger?: boolean } = {}) {
  const isProd = process.env.NODE_ENV === 'production';
  const sessionSecret = process.env.SESSION_SECRET ?? 'dev-secret-please-change-me-32chars';

  // trustProxy: hinter Caddy (TLS-Terminierung) sieht Fastify sonst nur die interne
  // Klartext-Verbindung und hält request.protocol für 'http' – die Session-Cookie-Logik
  // von @fastify/session verweigert dann bei cookie.secure=true (Produktion) das Setzen
  // des Set-Cookie-Headers komplett (siehe isInsecureConnection-Check dort). Mit
  // trustProxy wertet Fastify den von Caddy gesetzten X-Forwarded-Proto-Header aus.
  // logger per Options-Override abschaltbar (Tests) - Default bleibt true, wie bisher.
  // 20 MB statt 10 MB: Datei-Anhänge (routes/attachments.ts) erlauben bis zu 15 MB Rohdateigröße,
  // Base64-Kodierung hat ~33% Overhead.
  const app = Fastify({
    logger: opts.logger ?? true,
    bodyLimit: MAX_BODY_LIMIT_MB * 1024 * 1024,
    trustProxy: true,
  });

  // CORS_ORIGIN erlaubt der e2e-Testsuite (/e2e), Backend+Frontend auf eigenen Ports parallel zum
  // normalen lokalen Dev-Server laufen zu lassen, ohne dessen Origin (Default: Vite auf 5173) zu
  // verändern. Kommagetrennt für mehrere Origins.
  const devOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()) ?? [
    'http://localhost:5173',
  ];
  await app.register(cors, {
    origin: isProd ? false : devOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
    credentials: true,
  });

  // fastifyStatic mit serve: false registrieren, damit reply.sendFile() verfügbar ist,
  // die eigentliche Auslieferung von /api/uploads/:filename aber geschützt über uploadsRoutes läuft (#629).
  await app.register(fastifyStatic, { root: uploadsDir, serve: false, cacheControl: false });

  await app.register(cookie);
  await app.register(session, {
    secret: sessionSecret,
    // Ohne eigenen store hält @fastify/session Sessions nur im Arbeitsspeicher (laut eigener
    // Dokumentation "should not be used in a production environment") – jeder Prozess-Neustart
    // (Crash, Deploy, OOM auf dem Pi) würde sonst alle Logins killen, ohne dass das Frontend das
    // bemerkt (siehe api/client.ts, das solche 401s jetzt abfängt und zur Login-Seite umleitet;
    // der persistente Store hier verhindert das Problem aber schon an der Wurzel).
    store: new SqliteSessionStore(),
    cookie: {
      secure: isProd,
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * SESSION_MAX_AGE_DAYS, // 30 Tage, "eingeloggt bleiben"
    },
  });

  app.register(
    async (api) => {
      api.addHook('onRequest', async (request, reply) => {
        const urlPath = request.url.split('?')[0];

        if (CLIENT_VERSION_EXEMPT_PATHS.has(urlPath)) {
          return;
        }

        const rawHeader = request.headers['x-client-version'];
        const clientVersion = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

        if (!clientVersion) {
          return;
        }

        const minClientVersion = getEffectiveMinClientVersion();

        if (isVersionBelowMin(clientVersion, minClientVersion)) {
          return reply.code(HTTP_UPGRADE_REQUIRED).send({
            error: 'Aktualisierung erforderlich. Bitte lade die App neu, um fortzufahren.',
            code: 'CLIENT_UPDATE_REQUIRED',
            minClientVersion,
            currentServerVersion: readBuildInfo().version,
          });
        }
      });

      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(legalRoutes);
      await api.register(feedbackRoutes);
      await api.register(buildInfoRoutes);

      await api.register(async (protectedApi) => {
        protectedApi.addHook('preHandler', requireAuth);
        await protectedApi.register(tripsRoutes);
        await protectedApi.register(invitesRoutes);
        await protectedApi.register(scheduleRoutes);
        await protectedApi.register(packingRoutes);
        await protectedApi.register(ideasRoutes);
        await protectedApi.register(budgetRoutes);
        await protectedApi.register(usersRoutes);
        await protectedApi.register(backupRoutes);
        await protectedApi.register(shoppingRoutes);
        await protectedApi.register(todosRoutes);
        await protectedApi.register(notesRoutes);
        await protectedApi.register(diaryRoutes);
        await protectedApi.register(spotsRoutes);
        await protectedApi.register(trashRoutes);
        await protectedApi.register(realtimeRoutes);
        await protectedApi.register(pushRoutes);
        await protectedApi.register(attachmentsRoutes);
        await protectedApi.register(draftsRoutes);
        await protectedApi.register(imagesRoutes);
        await protectedApi.register(tracksRoutes);
        await protectedApi.register(notificationsRoutes);
        await protectedApi.register(remindersRoutes);
        await protectedApi.register(tripCategoriesRoutes);
        await protectedApi.register(routingRoutes);
        await protectedApi.register(placesRoutes);
        await protectedApi.register(adminSettingsRoutes);
        await protectedApi.register(uploadsRoutes);
        await protectedApi.register(photosRoutes);
      });
    },
    { prefix: '/api' }
  );

  await app.ready();
  return app;
}
