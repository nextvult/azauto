import {
  shopAccountPutBody,
  shopAdminOrdersQuery,
  shopBannerBody,
  shopBannerPatchBody,
  shopCartPutBody,
  shopLoginBody,
  shopMePatchBody,
  shopOrderCreateBody,
  shopOrderStatusBody,
  shopOtpRequestBody,
  shopOtpVerifyBody,
  shopPhoneVerifyBody,
  shopProductsQuery,
  shopReconciliationQuery,
} from '@azauto/shared';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { validationError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { requirePermission as P } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { trackActivity } from '../staff/activity.js';
import { readFiles } from './multipart.js';
import * as admin from './shop.admin.service.js';
import * as auth from './shop.auth.js';
import { maybeShop, shopAuth, shopEnabled, shopOf, shopOptional } from './shop.auth.js';
import * as svc from './shop.service.js';

/**
 * Mobil do'kon (8.3). `/api/v1/shop` umumiy CORS'dan oldin, o'z CORS'i (`SHOP_ORIGIN`) bilan.
 * Mijoz yo'llari `shopAuth` (alohida JWT), xodim yo'llari (`/admin`) — oddiy `authenticate`.
 */

const h = (fn: RequestHandler): RequestHandler => fn;
const id = z.object({ id: z.uuid() });

/**
 * Ro'yxat javoblari: mehmonga `public, max-age=60`, kirgan mijozga `private` (ETag Express'dan).
 * `Vary: Authorization` — umumiy kesh mehmon javobini kirgan (optom) mijozga bermasin.
 */
function cache(res: Response) {
  res.setHeader('Cache-Control', maybeShop(res) ? 'private, max-age=60' : 'public, max-age=60');
  res.vary('Authorization');
}

// Ochiq yo'llar uchun IP limiti (o'g'irlab ko'chirishdan himoya).
const publicLimit = rateLimit({ name: 'shop-public', max: 300, windowSeconds: 60 });
const authLimit = rateLimit({ name: 'shop-auth', max: 30, windowSeconds: 60 });

export const shopRouter = Router();
// CORS (A.6, S.7): mijoz yo'llari — `SHOP_ORIGIN` (standart `WEB_ORIGIN`); xodim yo'llari (`/admin`) —
// faqat CRM frontendi (`WEB_ORIGIN`): do'kon sayti xodim yo'llariga brauzerdan murojaat qila olmasin.
const shopCors = cors({
  origin: env.SHOP_ORIGIN ?? env.WEB_ORIGIN,
  credentials: true,
  exposedHeaders: ['Retry-After', 'ETag'],
});
const staffCors = cors({
  origin: env.WEB_ORIGIN,
  credentials: true,
  exposedHeaders: ['X-Request-Id', 'Retry-After'],
});
// Express yo'llari katta-kichik harfni farqlamaydi (`/ADMIN/orders` ham admin yo'li) — tekshiruv ham.
const isAdminPath = (p: string) => /^\/admin(\/|$)/i.test(p);
shopRouter.use((req, res, next) => (isAdminPath(req.path) ? staffCors : shopCors)(req, res, next));
shopRouter.use(express.json({ limit: '256kb' }));
shopRouter.use(cookieParser());

shopRouter.get(
  '/config',
  publicLimit,
  h(async (_req, res) => {
    res.json(await svc.shopConfig());
  }),
);
shopRouter.use(shopEnabled);

// --- Kirish ---
shopRouter.post(
  '/auth/otp/request',
  authLimit,
  validate({ body: shopOtpRequestBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopOtpRequestBody });
    await auth.requestOtp('login', body.phone, { ip: req.ip ?? '', deviceId: body.deviceId });
    res.status(204).end();
  }),
);
shopRouter.post(
  '/auth/otp/verify',
  authLimit,
  validate({ body: shopOtpVerifyBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopOtpVerifyBody });
    res.json(await auth.verifyLogin(req, res, body));
  }),
);
shopRouter.post(
  '/auth/login',
  authLimit,
  validate({ body: shopLoginBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopLoginBody });
    res.json(await auth.wholesaleLogin(req, res, body));
  }),
);
shopRouter.post(
  '/auth/refresh',
  authLimit,
  h(async (req, res) => {
    res.json(await auth.refresh(req, res));
  }),
);
shopRouter.post(
  '/auth/logout',
  h(async (req, res) => {
    await auth.logout(req, res);
    res.status(204).end();
  }),
);

// --- Xodim tomoni (8.3.7) — mijoz yo'llaridan oldin (`/admin/...`) ---
const adminR = Router();
// Xodim faolligi (5.7.3): `/shop` umumiy `api` routeridan tashqarida, shuning uchun shu yerda.
adminR.use(trackActivity);
adminR.use(authenticate);
adminR.get(
  '/orders',
  P('shop.orders'),
  validate({ query: shopAdminOrdersQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: shopAdminOrdersQuery });
    res.json(await admin.listOrders(actorOf(req), query));
  }),
);
adminR.get(
  '/orders/:id',
  P('shop.orders'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await admin.getOrder(actorOf(req), params.id));
  }),
);
adminR.patch(
  '/orders/:id/status',
  P('shop.orders'),
  validate({ params: id, body: shopOrderStatusBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: shopOrderStatusBody });
    res.json(await admin.setOrderStatus(actorOf(req), params.id, body));
  }),
);
adminR.get(
  '/banners',
  P('shop.manage'),
  h(async (_req, res) => {
    res.json(await admin.listBanners());
  }),
);
adminR.post(
  '/banners/image',
  P('shop.manage'),
  h(async (req, res) => {
    const { files } = await readFiles(req, { maxFiles: 1, maxBytes: 3 * 1024 * 1024 });
    const f = files[0];
    if (!f) throw validationError({ file: ['REQUIRED'] });
    res.status(201).json(await admin.uploadBannerImage(actorOf(req), f));
  }),
);
adminR.post(
  '/banners',
  P('shop.manage'),
  validate({ body: shopBannerBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopBannerBody });
    res.status(201).json(await admin.createBanner(actorOf(req), body));
  }),
);
adminR.patch(
  '/banners/:id',
  P('shop.manage'),
  validate({ params: id, body: shopBannerPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: shopBannerPatchBody });
    res.json(await admin.patchBanner(actorOf(req), params.id, body));
  }),
);
adminR.delete(
  '/banners/:id',
  P('shop.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    await admin.deleteBanner(actorOf(req), params.id);
    res.status(204).end();
  }),
);
shopRouter.use('/admin', adminR);

// --- Katalog (mehmon ham) ---
shopRouter.get(
  '/home',
  publicLimit,
  shopOptional,
  h(async (_req, res) => {
    cache(res);
    res.json(await svc.home(maybeShop(res)));
  }),
);
shopRouter.get(
  '/vehicles',
  publicLimit,
  h(async (_req, res) => {
    cache(res);
    res.json({ items: await svc.vehicles() });
  }),
);
shopRouter.get(
  '/banners',
  publicLimit,
  h(async (_req, res) => {
    cache(res);
    res.json({ items: await svc.banners() });
  }),
);
shopRouter.get(
  '/products',
  publicLimit,
  shopOptional,
  validate({ query: shopProductsQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: shopProductsQuery });
    cache(res);
    res.json(await svc.listProducts(maybeShop(res), query));
  }),
);
shopRouter.get(
  '/products/:id',
  publicLimit,
  shopOptional,
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    cache(res);
    res.json(await svc.getProduct(maybeShop(res), params.id));
  }),
);

// --- Kirgan mijoz ---
shopRouter.get(
  '/cart',
  shopAuth,
  h(async (_req, res) => {
    res.json(await svc.getCart(shopOf(res)));
  }),
);
shopRouter.put(
  '/cart',
  shopAuth,
  validate({ body: shopCartPutBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopCartPutBody });
    res.json(await svc.putCart(shopOf(res), body));
  }),
);
shopRouter.post(
  '/orders',
  shopAuth,
  validate({ body: shopOrderCreateBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopOrderCreateBody });
    res.status(201).json(await svc.createOrder(shopOf(res), req.get('idempotency-key'), body));
  }),
);
shopRouter.get(
  '/orders',
  shopAuth,
  h(async (_req, res) => {
    res.json(await svc.myOrders(shopOf(res)));
  }),
);
shopRouter.get(
  '/orders/:id',
  shopAuth,
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await svc.myOrder(shopOf(res), params.id));
  }),
);
shopRouter.post(
  '/orders/:id/cancel',
  shopAuth,
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await svc.cancelMyOrder(shopOf(res), params.id));
  }),
);
shopRouter.get(
  '/me',
  shopAuth,
  h(async (_req, res) => {
    res.json(await svc.me(shopOf(res)));
  }),
);
shopRouter.patch(
  '/me',
  shopAuth,
  validate({ body: shopMePatchBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopMePatchBody });
    res.json(await svc.patchMe(shopOf(res), body));
  }),
);
shopRouter.post(
  '/me/phone/otp',
  shopAuth,
  validate({ body: shopOtpRequestBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopOtpRequestBody });
    await auth.requestOtp(`phone:${shopOf(res).accountId}`, body.phone, {
      ip: req.ip ?? '',
      deviceId: body.deviceId,
    });
    res.status(204).end();
  }),
);
shopRouter.post(
  '/me/phone/verify',
  shopAuth,
  validate({ body: shopPhoneVerifyBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: shopPhoneVerifyBody });
    const ctx = shopOf(res);
    const phone = await auth.verifyPhoneOtp(`phone:${ctx.accountId}`, body.phone, body.code);
    res.json(await svc.changePhone(ctx, phone));
  }),
);
shopRouter.get(
  '/balance',
  shopAuth,
  h(async (_req, res) => {
    res.json(await svc.balance(shopOf(res)));
  }),
);
shopRouter.get(
  '/reconciliation',
  shopAuth,
  validate({ query: shopReconciliationQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: shopReconciliationQuery });
    res.json(await svc.reconciliation(shopOf(res), query));
  }),
);

/** `/api/v1/clients/:id/shop-account` (8.3.1, `shop.manage`). */
export const clientShopAccountRouter = Router();
clientShopAccountRouter.use('/:id/shop-account', authenticate);
clientShopAccountRouter.get(
  '/:id/shop-account',
  P('shop.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await admin.getShopAccount(actorOf(req), params.id));
  }),
);
clientShopAccountRouter.put(
  '/:id/shop-account',
  P('shop.manage'),
  validate({ params: id, body: shopAccountPutBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: shopAccountPutBody });
    res.json(await admin.putShopAccount(actorOf(req), params.id, body));
  }),
);
clientShopAccountRouter.delete(
  '/:id/shop-account',
  P('shop.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    await admin.deleteShopAccount(actorOf(req), params.id);
    res.status(204).end();
  }),
);
