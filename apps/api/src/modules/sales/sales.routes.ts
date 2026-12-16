import busboy from 'busboy';
import { Router, type RequestHandler } from 'express';
import {
  brandCreateBody,
  brandPatchBody,
  categoriesPutBody,
  crossSellOfferBody,
  crossSellRulesPutBody,
  exchangeRateBody,
  exchangeRatesQuery,
  invoiceCreateBody,
  invoiceListQuery,
  invoiceShareQuery,
  orderCancelBody,
  orderCountsQuery,
  orderCreateBody,
  orderDeliverBody,
  orderListQuery,
  orderPatchBody,
  parseListBody,
  paymentVoidBody,
  postalCalculateBody,
  priceListParams,
  productChatTextQuery,
  productCreateBody,
  productFacetsQuery,
  productPatchBody,
  productSearchQuery,
  productStockBody,
  purchasesQuery,
  quoteCreateBody,
  quoteTextBody,
  receiptListQuery,
  receiptPatchBody,
  SEGMENTS,
  warehousesPutBody,
  wholesaleBoardColumnQuery,
  wholesaleBoardQuery,
  wholesalePaymentBody,
  wholesaleStageBody,
  type Segment,
  WHOLESALE_STAGES,
} from '@azauto/shared';
import { z } from 'zod';
import { AppError, validationError } from '../../lib/errors.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import * as catalog from './catalog.service.js';
import * as crossSell from './crosssell.service.js';
import * as fx from './fx.service.js';
import * as invoices from './invoices.service.js';
import * as lifecycle from './orders.lifecycle.js';
import * as orders from './orders.service.js';
import { postalCalculate } from './postal.service.js';
import * as priceLists from './pricelists.service.js';
import * as products from './products.service.js';
import { clientPurchases } from './purchases.service.js';
import * as quotes from './quotes.service.js';
import * as receipts from './receipts.service.js';
import { setProductStock } from './stock.service.js';
import * as wholesale from './wholesale.service.js';

/** 4-modul API yo'llari (4.19). Ruxsat tekshiruvi validatsiyadan oldin (403 → 400). */

const h = (fn: RequestHandler): RequestHandler => fn;
const id = z.object({ id: z.uuid() });
const P = requirePermission;

// --- Tovarlar (4.5) ---
export const productsRouter = Router();
productsRouter.use(authenticate);
productsRouter.get(
  '/',
  P('products.read'),
  validate({ query: productSearchQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: productSearchQuery });
    res.json(await products.searchProducts(actorOf(req), query));
  }),
);
productsRouter.get(
  '/facets',
  P('products.read'),
  validate({ query: productFacetsQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: productFacetsQuery });
    res.json(await products.productFacets(query));
  }),
);
productsRouter.get(
  '/vehicle-tree',
  P('products.read'),
  h(async (_req, res) => {
    res.json(await products.vehicleTree());
  }),
);
productsRouter.get(
  '/:id',
  P('products.read'),
  validate({ params: id, query: productChatTextQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: id, query: productChatTextQuery });
    res.json(
      await products.getProduct(
        params.id,
        actorOf(req),
        query.clientId ? { clientId: query.clientId } : {},
      ),
    );
  }),
);
productsRouter.get(
  '/:id/chat-text',
  P('products.read'),
  validate({ params: id, query: productChatTextQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: id, query: productChatTextQuery });
    res.json(await products.productChatText(params.id, actorOf(req), query.clientId));
  }),
);
productsRouter.post(
  '/',
  P('products.manage'),
  validate({ body: productCreateBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: productCreateBody });
    res.status(201).json(await products.createProduct(body, actorOf(req)));
  }),
);
productsRouter.patch(
  '/:id',
  P('products.manage'),
  validate({ params: id, body: productPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: productPatchBody });
    res.json(await products.updateProduct(params.id, body, actorOf(req)));
  }),
);
productsRouter.delete(
  '/:id',
  P('products.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    await products.deleteProduct(validated(req, { params: id }).params.id, actorOf(req));
    res.status(204).end();
  }),
);
productsRouter.put(
  '/:id/stock',
  P('products.manage'),
  validate({ params: id, body: productStockBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: productStockBody });
    res.json({ items: await setProductStock(params.id, body, actorOf(req)) });
  }),
);

// --- Ma'lumotnomalar (4.5.3) ---
export const brandsRouter = Router();
brandsRouter.use(authenticate);
brandsRouter.get(
  '/',
  P('products.read'),
  h(async (_req, res) => {
    res.json({ items: await catalog.listBrands() });
  }),
);
brandsRouter.post(
  '/',
  P('products.manage'),
  validate({ body: brandCreateBody }),
  h(async (req, res) => {
    res
      .status(201)
      .json(
        await catalog.createBrand(
          validated(req, { body: brandCreateBody }).body.name,
          actorOf(req),
        ),
      );
  }),
);
brandsRouter.patch(
  '/:id',
  P('products.manage'),
  validate({ params: id, body: brandPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: brandPatchBody });
    res.json(await catalog.patchBrand(params.id, body, actorOf(req)));
  }),
);

export const categoriesRouter = Router();
categoriesRouter.use(authenticate);
categoriesRouter.get(
  '/',
  P('products.read'),
  h(async (_req, res) => {
    res.json({ items: await catalog.listCategories() });
  }),
);
categoriesRouter.put(
  '/',
  P('products.manage'),
  validate({ body: categoriesPutBody }),
  h(async (req, res) => {
    res.json({
      items: await catalog.putCategories(
        validated(req, { body: categoriesPutBody }).body,
        actorOf(req),
      ),
    });
  }),
);

export const warehousesRouter = Router();
warehousesRouter.use(authenticate);
warehousesRouter.get(
  '/',
  P('products.read'),
  h(async (_req, res) => {
    res.json({ items: await catalog.listWarehouses() });
  }),
);
warehousesRouter.put(
  '/',
  P('products.manage'),
  validate({ body: warehousesPutBody }),
  h(async (req, res) => {
    res.json({
      items: await catalog.putWarehouses(
        validated(req, { body: warehousesPutBody }).body,
        actorOf(req),
      ),
    });
  }),
);

// --- Kurs (4.4.5) ---
export const exchangeRatesRouter = Router();
exchangeRatesRouter.use(authenticate);
exchangeRatesRouter.get(
  '/current',
  P('products.read'),
  h(async (_req, res) => {
    res.json(fx.rateView(await fx.getCurrentRate()));
  }),
);
exchangeRatesRouter.get(
  '/',
  P('products.manage'),
  validate({ query: exchangeRatesQuery }),
  h(async (req, res) => {
    res.json(await fx.listRates(validated(req, { query: exchangeRatesQuery }).query));
  }),
);
exchangeRatesRouter.post(
  '/',
  requireAnyPermission('products.manage', 'payroll.manage'),
  validate({ body: exchangeRateBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: exchangeRateBody });
    const r = await fx.setRate({ rate: body.rate, source: 'MANUAL' }, actorOf(req));
    res.status(r.changed ? 201 : 200).json({ changed: r.changed, ...fx.rateView(r.rate) });
  }),
);

// --- Buyurtmalar (4.8, 4.9, 4.10) ---
const stageParams = z.object({ stage: z.enum(WHOLESALE_STAGES) });
const paymentParams = z.object({ id: z.uuid(), paymentId: z.uuid() });
const idempotencyKey = z.uuid();

export const ordersRouter = Router();
ordersRouter.use(authenticate);
ordersRouter.post(
  '/preview',
  P('orders.create'),
  validate({ body: orderCreateBody }),
  h(async (req, res) => {
    res.json(
      await orders.previewOrder(actorOf(req), validated(req, { body: orderCreateBody }).body),
    );
  }),
);
ordersRouter.post(
  '/',
  P('orders.create'),
  validate({ body: orderCreateBody }),
  h(async (req, res) => {
    const key = req.get('Idempotency-Key');
    if (!key) throw new AppError('IDEMPOTENCY_KEY_REQUIRED');
    if (!idempotencyKey.safeParse(key).success)
      throw validationError({ 'Idempotency-Key': ['INVALID'] });
    const r = await orders.createOrder(
      actorOf(req),
      validated(req, { body: orderCreateBody }).body,
      key,
    );
    res.status(r.created ? 201 : 200).json(r.order);
  }),
);
ordersRouter.get(
  '/',
  P('orders.create'),
  validate({ query: orderListQuery }),
  h(async (req, res) => {
    res.json(
      await orders.listOrders(actorOf(req), validated(req, { query: orderListQuery }).query),
    );
  }),
);
ordersRouter.get(
  '/counts',
  P('orders.create'),
  validate({ query: orderCountsQuery }),
  h(async (req, res) => {
    res.json(
      await orders.orderCounts(actorOf(req), validated(req, { query: orderCountsQuery }).query),
    );
  }),
);
ordersRouter.post(
  '/wholesale/parse-list',
  P('orders.create'),
  validate({ body: parseListBody }),
  h(async (req, res) => {
    res.json(await wholesale.parseList(actorOf(req), validated(req, { body: parseListBody }).body));
  }),
);
ordersRouter.get(
  '/wholesale/board',
  P('orders.create'),
  validate({ query: wholesaleBoardQuery }),
  h(async (req, res) => {
    res.json(
      await wholesale.getBoard(actorOf(req), validated(req, { query: wholesaleBoardQuery }).query),
    );
  }),
);
ordersRouter.get(
  '/wholesale/board/:stage',
  P('orders.create'),
  validate({ params: stageParams, query: wholesaleBoardColumnQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, {
      params: stageParams,
      query: wholesaleBoardColumnQuery,
    });
    res.json(await wholesale.getBoardColumn(actorOf(req), params.stage, query));
  }),
);
ordersRouter.get(
  '/:id',
  P('orders.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await orders.getOrder(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
ordersRouter.patch(
  '/:id',
  P('orders.create'),
  validate({ params: id, body: orderPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: orderPatchBody });
    res.json(await orders.patchOrder(actorOf(req), params.id, body));
  }),
);
ordersRouter.post(
  '/:id/deliver',
  P('orders.deliver'),
  validate({ params: id, body: orderDeliverBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: orderDeliverBody });
    res.json(await lifecycle.deliverOrder(params.id, body, actorOf(req)));
  }),
);
ordersRouter.post(
  '/:id/cancel',
  P('orders.deliver'),
  validate({ params: id, body: orderCancelBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: orderCancelBody });
    const actor = actorOf(req);
    await lifecycle.cancelOrder(params.id, body, actor);
    res.json(await orders.getOrder(actor, params.id));
  }),
);
ordersRouter.post(
  '/:id/wholesale-stage',
  P('orders.create'),
  validate({ params: id, body: wholesaleStageBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: wholesaleStageBody });
    res.json(await wholesale.changeStage(actorOf(req), params.id, body));
  }),
);
ordersRouter.get(
  '/:id/ready-message',
  P('orders.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await wholesale.readyMessage(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
ordersRouter.post(
  '/:id/payments',
  P('orders.wholesalePayments'),
  validate({ params: id, body: wholesalePaymentBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: wholesalePaymentBody });
    res.status(201).json(await wholesale.addWholesalePayment(actorOf(req), params.id, body));
  }),
);
ordersRouter.post(
  '/:id/payments/:paymentId/void',
  P('orders.deliver'),
  validate({ params: paymentParams, body: paymentVoidBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: paymentParams, body: paymentVoidBody });
    res.json(await wholesale.voidPayment(actorOf(req), params.id, params.paymentId, body.version));
  }),
);
ordersRouter.post(
  '/:id/invoices',
  P('invoices.create'),
  validate({ params: id, body: invoiceCreateBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: invoiceCreateBody });
    res.status(201).json(await invoices.createInvoices(actorOf(req), params.id, body));
  }),
);
ordersRouter.get(
  '/:id/invoices',
  P('invoices.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await invoices.orderInvoices(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
ordersRouter.get(
  '/:id/invoices/share-text',
  P('invoices.create'),
  validate({ params: id, query: invoiceShareQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: id, query: invoiceShareQuery });
    res.json(await invoices.shareText(actorOf(req), params.id, query.groupId));
  }),
);

export const invoicesRouter = Router();
invoicesRouter.use(authenticate);
invoicesRouter.get(
  '/',
  P('invoices.readAll'),
  validate({ query: invoiceListQuery }),
  h(async (req, res) => {
    res.json(
      await invoices.listInvoices(actorOf(req), validated(req, { query: invoiceListQuery }).query),
    );
  }),
);

export const paymentProvidersRouter = Router();
paymentProvidersRouter.use(authenticate);
paymentProvidersRouter.get(
  '/',
  P('invoices.create'),
  h(async (_req, res) => {
    res.json({ items: await invoices.listProviders() });
  }),
);

// --- Cheklar (4.11.4) ---
export const receiptsRouter = Router();
receiptsRouter.use(authenticate, P('receipts.manage'));
receiptsRouter.get(
  '/',
  validate({ query: receiptListQuery }),
  h(async (req, res) => {
    res.json(
      await receipts.listReceipts(actorOf(req), validated(req, { query: receiptListQuery }).query),
    );
  }),
);
receiptsRouter.get(
  '/:id',
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await receipts.getReceipt(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
receiptsRouter.patch(
  '/:id',
  validate({ params: id, body: receiptPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: receiptPatchBody });
    res.json(await receipts.patchReceipt(actorOf(req), params.id, body));
  }),
);
for (const [path, confirm] of [
  ['confirm', true],
  ['unconfirm', false],
] as const) {
  receiptsRouter.post(
    `/:id/${path}`,
    validate({ params: id }),
    h(async (req, res) => {
      res.json(
        await receipts.confirmReceipt(
          actorOf(req),
          validated(req, { params: id }).params.id,
          confirm,
        ),
      );
    }),
  );
}

// --- Takliflar (4.12.3) ---
export const quotesRouter = Router();
quotesRouter.use(authenticate, P('orders.create'));
quotesRouter.post(
  '/text',
  validate({ body: quoteTextBody }),
  h(async (req, res) => {
    res.json(await quotes.quoteText(actorOf(req), validated(req, { body: quoteTextBody }).body));
  }),
);
quotesRouter.delete(
  '/:id',
  validate({ params: id }),
  h(async (req, res) => {
    await quotes.deleteQuote(actorOf(req), validated(req, { params: id }).params.id);
    res.status(204).end();
  }),
);
quotesRouter.get(
  '/:id/order-draft',
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await quotes.orderDraft(actorOf(req), validated(req, { params: id }).params.id));
  }),
);

// --- Prays-list (4.13.2) ---
const uploadedQuery = z.object({ segment: z.enum(SEGMENTS).optional() });
export const priceListsRouter = Router();
priceListsRouter.use(authenticate);
priceListsRouter.post(
  '/uploaded',
  P('priceLists.upload'),
  validate({ query: uploadedQuery }),
  h(async (req, res) => {
    const actor = actorOf(req);
    if (!req.is('multipart/form-data')) throw validationError({ file: ['MULTIPART_REQUIRED'] });
    const fields: Record<string, string> = {};
    const result = await new Promise<Awaited<ReturnType<typeof priceLists.saveUploaded>>>(
      (resolve, reject) => {
        let started = false;
        let bb: busboy.Busboy;
        try {
          bb = busboy({ headers: req.headers, limits: { files: 1, fields: 5, fieldSize: 100 } });
        } catch {
          reject(validationError({ file: ['MULTIPART_INVALID'] }));
          return;
        }
        bb.on('field', (name, value) => {
          fields[name] = value;
        });
        bb.on('file', (name, stream, info) => {
          if (name !== 'file' || started) {
            stream.resume();
            return;
          }
          started = true;
          const seg = fields.segment ?? validated(req, { query: uploadedQuery }).query.segment;
          if (seg && !(SEGMENTS as readonly string[]).includes(seg)) {
            stream.resume();
            reject(validationError({ segment: ['INVALID'] }));
            return;
          }
          priceLists
            .saveUploaded(actor, {
              stream,
              name: info.filename || 'prays',
              segment: seg as Segment | undefined,
            })
            .then(resolve, (err: unknown) => {
              stream.resume();
              reject(err instanceof Error ? err : new Error(String(err)));
            });
        });
        bb.on('error', () => reject(validationError({ file: ['MULTIPART_INVALID'] })));
        bb.on('close', () => {
          if (!started) reject(validationError({ file: ['REQUIRED'] }));
        });
        req.pipe(bb);
      },
    );
    res.status(201).json(result);
  }),
);
priceListsRouter.get(
  '/uploaded',
  P('priceLists.create'),
  h(async (req, res) => {
    res.json({ file: await priceLists.currentUploaded(actorOf(req)) });
  }),
);
priceListsRouter.get(
  '/:id',
  P('priceLists.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await priceLists.getPriceList(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
priceListsRouter.get(
  '/:id/download',
  P('priceLists.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.redirect(
      302,
      await priceLists.downloadUrl(actorOf(req), validated(req, { params: id }).params.id),
    );
  }),
);

// --- Qo'shib sotish, pochta (4.14, 4.15) ---
export const crossSellRulesRouter = Router();
crossSellRulesRouter.use(authenticate);
crossSellRulesRouter.get(
  '/',
  P('orders.create'),
  h(async (_req, res) => {
    res.json(await crossSell.listRules());
  }),
);
crossSellRulesRouter.put(
  '/',
  P('settings.manage'),
  validate({ body: crossSellRulesPutBody }),
  h(async (req, res) => {
    res.json(
      await crossSell.putRules(actorOf(req), validated(req, { body: crossSellRulesPutBody }).body),
    );
  }),
);

export const postalRouter = Router();
postalRouter.use(authenticate);
postalRouter.post(
  '/calculate',
  P('postal.calculate'),
  validate({ body: postalCalculateBody }),
  h(async (req, res) => {
    res.json(await postalCalculate(validated(req, { body: postalCalculateBody }).body.weightGrams));
  }),
);

// --- Mijoz kartasidagi yo'llar (`/clients/:id/...`) ---
export const clientSalesRouter = Router();
clientSalesRouter.use(authenticate);
clientSalesRouter.get(
  '/:id/purchases',
  validate({ params: id, query: purchasesQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: id, query: purchasesQuery });
    res.json(await clientPurchases(actorOf(req), params.id, query));
  }),
);
clientSalesRouter.post(
  '/:id/quotes',
  P('orders.create'),
  validate({ params: id, body: quoteCreateBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: quoteCreateBody });
    res.status(201).json(await quotes.createQuote(actorOf(req), params.id, body.items));
  }),
);
clientSalesRouter.get(
  '/:id/quotes',
  P('orders.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(await quotes.listQuotes(actorOf(req), validated(req, { params: id }).params.id));
  }),
);
clientSalesRouter.post(
  '/:id/price-lists/count',
  P('priceLists.create'),
  validate({ params: id, body: priceListParams }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: priceListParams });
    res.json(await priceLists.countForClient(actorOf(req), params.id, body));
  }),
);
clientSalesRouter.post(
  '/:id/price-lists',
  P('priceLists.create'),
  validate({ params: id, body: priceListParams }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: priceListParams });
    res.status(202).json(await priceLists.requestPriceList(actorOf(req), params.id, body));
  }),
);
clientSalesRouter.get(
  '/:id/price-lists',
  P('priceLists.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(
      await priceLists.clientPriceLists(actorOf(req), validated(req, { params: id }).params.id),
    );
  }),
);
clientSalesRouter.get(
  '/:id/cross-sell',
  P('orders.create'),
  validate({ params: id }),
  h(async (req, res) => {
    res.json(
      await crossSell.crossSellPanel(actorOf(req), validated(req, { params: id }).params.id),
    );
  }),
);
clientSalesRouter.post(
  '/:id/cross-sell/offers',
  P('orders.create'),
  validate({ params: id, body: crossSellOfferBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: crossSellOfferBody });
    res.status(201).json(await crossSell.makeOffer(actorOf(req), params.id, body));
  }),
);
