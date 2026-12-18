import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { appVersion } from './middleware/appVersion.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import {
  clientsRouter,
  complaintsRouter,
  customFieldsRouter,
  productRequestsRouter,
  vehiclesRouter,
} from './modules/clients/clients.routes.js';
import { dealsRouter } from './modules/deals/deals.routes.js';
import { distributionRouter } from './modules/distribution/distribution.routes.js';
import { leadSourcesRouter, publicFormsRouter } from './modules/leads/leads.routes.js';
import { pipelineRouter } from './modules/pipeline/pipeline.routes.js';
import {
  channelAccountsRouter,
  conversationsRouter,
  interventionsRouter,
  messagesRouter,
  templatesRouter,
  testChannelRouter,
} from './modules/conversations/conversations.routes.js';
import { filesRouter, publicFilesRouter } from './modules/files/files.routes.js';
import {
  brandsRouter,
  categoriesRouter,
  clientSalesRouter,
  crossSellRulesRouter,
  exchangeRatesRouter,
  invoicesRouter,
  ordersRouter,
  paymentProvidersRouter,
  priceListsRouter,
  productsRouter,
  quotesRouter,
  receiptsRouter,
  warehousesRouter,
} from './modules/sales/sales.routes.js';
import {
  badgesRouter,
  clientTasksRouter,
  notificationsRouter,
  pushRouter,
  tasksRouter,
} from './modules/tasks/tasks.routes.js';
// --- 5-modul ---
import { trackActivity } from './modules/staff/activity.js';
import {
  attendanceRouter,
  daysOffRouter,
  payrollRouter,
  schedulesRouter,
} from './modules/staff/staff.routes.js';
// --- 7-modul ---
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { backupsRouter } from './modules/backup/backup.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { dataRouter } from './modules/data/data.routes.js';
import { systemRouter } from './modules/monitor/monitor.routes.js';
import { printRouter } from './modules/print/print.routes.js';
import { searchRouter } from './modules/search/search.routes.js';
// --- 8-modul ---
import { clientShopAccountRouter, shopRouter } from './modules/shop/shop.routes.js';
// --- 6-modul ---
import {
  automationRouter,
  clientAutomationRouter,
} from './modules/automation/automation.routes.js';
// --- 9-modul ---
import {
  devRouter,
  hooksRouter,
  integrationsRouter,
} from './modules/integrations/integrations.routes.js';
import {
  clientTelegramRouter,
  telegramStaffRouter,
  userTelegramRouter,
} from './modules/integrations/telegram/index.js';
import {
  callsRouter,
  clientTelephonyRouter,
  deviceRouter,
  telephonyRouter,
} from './modules/integrations/telephony/index.js';
import { coachRouter } from './modules/integrations/coach/index.js';

export interface AppOptions {
  appVersion?: string;
  minClientVersion?: string | undefined;
}

export function createApp(opts: AppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  // X-Forwarded-For faqat TRUST_PROXY yoqilgan bo'lsa (0.6.4).
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
      // 2.11.4: imzolangan fayl havolasidagi `t` logga yozilmaydi.
      serializers: {
        req: (req: { url?: string }) => {
          if (req.url) req.url = req.url.replace(/([?&]t=)[^&]+/, '$1[maxfiy]');
          // --- 9-modul --- (9.2.3): Eskiz callback yo'lidagi sir logga tushmaydi.
          if (req.url)
            req.url = req.url.replace(/(\/api\/hooks\/eskiz\/[^/]+\/)[^/?]+/, '$1[maxfiy]');
          return req;
        },
      },
    }),
  );
  app.use(helmet());
  // 1.11.3: ochiq forma — o'z CORS (hamma manba) va tana o'qigichlari bilan, umumiy CORS'dan oldin.
  app.use('/api/public/forms', publicFormsRouter);
  // 2.11.6: ochiq fayllar (tokensiz, faqat PUBLIC).
  app.use('/api/public/files', publicFilesRouter);
  // --- 8-modul --- (8.3): mobil do'kon — o'z CORS'i (`SHOP_ORIGIN`) va shopAuth bilan.
  app.use('/api/v1/shop', shopRouter);
  // --- 9-modul --- (9.2.3): tashqi webhook'lar va qurilma yo'llari — CORS'siz, xom tana bilan
  // (`express.json` dan oldin).
  app.use('/api/hooks', hooksRouter);
  app.use('/api/device/v1', deviceRouter);
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'X-App-Version', 'X-Min-Client-Version', 'Retry-After'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(
    appVersion({
      appVersion: opts.appVersion ?? env.APP_VERSION,
      // S.2.13: standart `MIN_CLIENT_VERSION` = `APP_VERSION` (sarlavha har javobda bor).
      minClientVersion:
        'minClientVersion' in opts
          ? opts.minClientVersion
          : (env.MIN_CLIENT_VERSION ?? opts.appVersion ?? env.APP_VERSION),
      // Eskirgan klient ham sessiyani yangilay va chiqa olishi kerak.
      exempt: ['/health', '/auth/refresh', '/auth/logout'],
    }),
  );
  // --- 5-modul --- faollik (5.7.3): javob ketgach Redis'ga, routerlardan oldin ulanadi.
  api.use(trackActivity);
  api.use('/health', healthRouter);
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/settings', settingsRouter);
  api.use('/audit', auditRouter);
  // 1-modul
  api.use('/pipeline', pipelineRouter);
  api.use('/deals', dealsRouter);
  // `GET /clients/:id/tasks` (3-modul) — `clientsRouter` dan oldin.
  api.use('/clients', clientTasksRouter);
  api.use('/clients', clientSalesRouter);
  api.use('/clients', clientsRouter);
  api.use('/vehicles', vehiclesRouter);
  api.use('/complaints', complaintsRouter);
  api.use('/product-requests', productRequestsRouter);
  api.use('/custom-fields', customFieldsRouter);
  api.use('/distribution', distributionRouter);
  api.use('/lead-sources', leadSourcesRouter);
  // 2-modul
  api.use('/conversations', conversationsRouter);
  api.use('/messages', messagesRouter);
  api.use('/files', filesRouter);
  api.use('/templates', templatesRouter);
  api.use('/interventions', interventionsRouter);
  api.use('/channel-accounts', channelAccountsRouter);
  api.use('/test-channel', testChannelRouter);
  // 3-modul
  api.use('/tasks', tasksRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/push', pushRouter);
  api.use('/badges', badgesRouter);
  // 4-modul (4.19)
  api.use('/products', productsRouter);
  api.use('/brands', brandsRouter);
  api.use('/product-categories', categoriesRouter);
  api.use('/warehouses', warehousesRouter);
  api.use('/exchange-rates', exchangeRatesRouter);
  api.use('/orders', ordersRouter);
  api.use('/invoices', invoicesRouter);
  api.use('/payment-providers', paymentProvidersRouter);
  api.use('/receipts', receiptsRouter);
  api.use('/quotes', quotesRouter);
  api.use('/price-lists', priceListsRouter);
  api.use('/cross-sell-rules', crossSellRulesRouter);
  // --- 5-modul --- (5.18)
  api.use('/schedules', schedulesRouter);
  api.use('/days-off', daysOffRouter);
  api.use('/attendance', attendanceRouter);
  api.use('/payroll', payrollRouter);
  // --- 7-modul (7.16) ---
  api.use('/analytics', analyticsRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/search', searchRouter);
  api.use('/system', systemRouter);
  api.use('/backups', backupsRouter);
  api.use('/data', dataRouter);
  api.use('/print', printRouter);
  // --- 8-modul ---
  api.use('/clients', clientShopAccountRouter);
  // --- 6-modul --- (6.8)
  api.use('/automation', automationRouter);
  api.use('/clients', clientAutomationRouter);
  // --- 9-modul --- (9.23)
  api.use('/integrations', integrationsRouter);
  api.use('/dev', devRouter);
  api.use('/telegram', telegramStaffRouter);
  api.use('/clients', clientTelegramRouter);
  api.use('/clients', clientTelephonyRouter);
  api.use('/users', userTelegramRouter);
  api.use('/telephony', telephonyRouter);
  api.use('/calls', callsRouter);
  api.use('/coach', coachRouter);

  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
