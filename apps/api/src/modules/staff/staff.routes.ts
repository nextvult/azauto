import {
  adjustmentBody,
  adminMarkBody,
  attendanceDaysQuery,
  attendanceMarksQuery,
  attendanceSummaryQuery,
  attendanceTodayQuery,
  checkBody,
  closeBody,
  closureDeleteBody,
  closuresQuery,
  dayOffBody,
  daysOffQuery,
  fineBody,
  idParams,
  payrollCardQuery,
  payrollDetailsQuery,
  payrollListQuery,
  pingBody,
  schedulePutBody,
  userIdParams,
  zoneLocationBody,
  zoneLocationParams,
  zoneNetworkBody,
  zoneNetworkParams,
} from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import * as att from './attendance.service.js';
import * as pay from './payroll.service.js';
import * as sch from './schedule.service.js';

/** 5-modul API yo'llari (5.18). Ruxsat tekshiruvi validatsiyadan oldin (403 → 400). */

const h = (fn: RequestHandler): RequestHandler => fn;
const P = requirePermission;
const ANY = requireAnyPermission;

// --- Ish jadvali (5.3) ---
export const schedulesRouter = Router();
schedulesRouter.use(authenticate);
schedulesRouter.get(
  '/',
  P('schedule.read'),
  h(async (req, res) => {
    res.json(await sch.listSchedules(actorOf(req)));
  }),
);
schedulesRouter.get(
  '/:userId',
  P('schedule.read'),
  validate({ params: userIdParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: userIdParams });
    res.json(await sch.getSchedule(params.userId, actorOf(req)));
  }),
);
schedulesRouter.put(
  '/:userId',
  P('schedule.manage'),
  validate({ params: userIdParams, body: schedulePutBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: userIdParams, body: schedulePutBody });
    await sch.putSchedule(params.userId, body, actorOf(req));
    res.json(await sch.getSchedule(params.userId, actorOf(req)));
  }),
);

// --- Dam olish kunlari (5.4) ---
export const daysOffRouter = Router();
daysOffRouter.use(authenticate);
daysOffRouter.get(
  '/',
  P('schedule.read'),
  validate({ query: daysOffQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: daysOffQuery });
    res.json(await sch.listDaysOff(query, actorOf(req)));
  }),
);
daysOffRouter.post(
  '/',
  ANY('attendance.self', 'schedule.manage'),
  validate({ body: dayOffBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: dayOffBody });
    const actor = actorOf(req);
    const userId = body.userId ?? actor.userId;
    const source =
      userId !== actor.userId && actor.permissions.has('schedule.manage') ? 'ADMIN' : 'SELF';
    const r = await sch.setDayOffEx({ userId, date: body.date, source }, actor);
    res.status(r.created ? 201 : 200).json(r.dayOff);
  }),
);
daysOffRouter.delete(
  '/:id',
  ANY('attendance.self', 'schedule.manage'),
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    await sch.cancelDayOffById(params.id, actorOf(req));
    res.status(204).end();
  }),
);

// --- Davomat (5.6–5.10) ---
export const attendanceRouter = Router();
attendanceRouter.use(authenticate);
attendanceRouter.get(
  '/me',
  P('attendance.self'),
  h(async (req, res) => {
    res.json(await att.attendanceMe(actorOf(req)));
  }),
);
for (const kind of ['in', 'out'] as const) {
  attendanceRouter.post(
    `/check-${kind}`,
    P('attendance.self'),
    validate({ body: checkBody }),
    h(async (req, res) => {
      const { body } = validated(req, { body: checkBody });
      const actor = actorOf(req);
      const input = {
        userId: actor.userId,
        via: 'CRM' as const,
        location:
          body.lat !== undefined && body.lng !== undefined
            ? { lat: body.lat, lng: body.lng, accuracy: body.accuracyM ?? null }
            : null,
      };
      const svc = kind === 'in' ? att.attendanceService.checkIn : att.attendanceService.checkOut;
      res.status(201).json(await svc(input, actor));
    }),
  );
}
attendanceRouter.post(
  '/ping',
  P('attendance.self'),
  validate({ body: pingBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: pingBody });
    await att.ping(actorOf(req), body);
    res.status(204).end();
  }),
);
attendanceRouter.get(
  '/today',
  ANY('attendance.manage', 'attendance.self'),
  validate({ query: attendanceTodayQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: attendanceTodayQuery });
    res.json(await att.todayView(actorOf(req), query.date));
  }),
);
attendanceRouter.get(
  '/summary',
  P('attendance.manage'),
  validate({ query: attendanceSummaryQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: attendanceSummaryQuery });
    res.json(await att.attendanceSummary(actorOf(req), query.month));
  }),
);
attendanceRouter.get(
  '/days',
  ANY('attendance.manage', 'attendance.self'),
  validate({ query: attendanceDaysQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: attendanceDaysQuery });
    res.json(await att.attendanceDays(actorOf(req), query));
  }),
);
attendanceRouter.get(
  '/marks',
  ANY('attendance.manage', 'attendance.self'),
  validate({ query: attendanceMarksQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: attendanceMarksQuery });
    res.json(await att.listMarks(actorOf(req), query));
  }),
);
attendanceRouter.post(
  '/marks',
  P('attendance.manage'),
  validate({ body: adminMarkBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: adminMarkBody });
    res.status(201).json(await att.createAdminMark(actorOf(req), body));
  }),
);
attendanceRouter.delete(
  '/marks/:id',
  P('attendance.manage'),
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    await att.deleteMark(actorOf(req), params.id);
    res.status(204).end();
  }),
);
attendanceRouter.get(
  '/zone',
  P('attendance.manage'),
  h(async (req, res) => {
    res.json(await att.zoneView(actorOf(req)));
  }),
);
attendanceRouter.post(
  '/zone/networks/current',
  P('attendance.manage'),
  validate({ body: zoneNetworkBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: zoneNetworkBody });
    res.json(await att.addCurrentNetwork(actorOf(req), body.label));
  }),
);
attendanceRouter.delete(
  '/zone/networks/:ip',
  P('attendance.manage'),
  validate({ params: zoneNetworkParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: zoneNetworkParams });
    await att.removeNetwork(actorOf(req), params.ip);
    res.status(204).end();
  }),
);
attendanceRouter.post(
  '/zone/locations',
  P('attendance.manage'),
  validate({ body: zoneLocationBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: zoneLocationBody });
    res.status(201).json(await att.addLocation(actorOf(req), body));
  }),
);
attendanceRouter.delete(
  '/zone/locations/:id',
  P('attendance.manage'),
  validate({ params: zoneLocationParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: zoneLocationParams });
    await att.removeLocation(actorOf(req), params.id);
    res.status(204).end();
  }),
);

// --- Oylik (5.12–5.14) ---
export const payrollRouter = Router();
payrollRouter.use(authenticate);
const READ = ANY('payroll.readAll', 'payroll.readOwn');
payrollRouter.get(
  '/',
  P('payroll.readAll'),
  validate({ query: payrollListQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: payrollListQuery });
    res.json(await pay.listPayroll(actorOf(req), query.month));
  }),
);
payrollRouter.delete(
  '/fines/:id',
  P('payroll.manage'),
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    await pay.deleteFine(actorOf(req), params.id);
    res.status(204).end();
  }),
);
payrollRouter.get(
  '/closures/:id',
  READ,
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    res.json(await pay.getClosure(actorOf(req), params.id));
  }),
);
payrollRouter.get(
  '/closures/:id/export.csv',
  READ,
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    const csv = await pay.closureCsv(actorOf(req), params.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
    res.send(csv.body);
  }),
);
payrollRouter.delete(
  '/closures/:id',
  P('payroll.manage'),
  validate({ params: idParams, body: closureDeleteBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: idParams, body: closureDeleteBody });
    await pay.deleteClosure(actorOf(req), params.id, body.reason);
    res.status(204).end();
  }),
);
payrollRouter.get(
  '/:userId',
  READ,
  validate({ params: userIdParams, query: payrollCardQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: userIdParams, query: payrollCardQuery });
    res.json(await pay.getPayroll(actorOf(req), params.userId, query.month, { live: query.live }));
  }),
);
payrollRouter.get(
  '/:userId/details',
  READ,
  validate({ params: userIdParams, query: payrollDetailsQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: userIdParams, query: payrollDetailsQuery });
    res.json(await pay.getPayrollDetails(actorOf(req), params.userId, query));
  }),
);
payrollRouter.put(
  '/:userId/adjustment',
  P('payroll.manage'),
  validate({ params: userIdParams, body: adjustmentBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: userIdParams, body: adjustmentBody });
    res.json(await pay.putAdjustment(actorOf(req), params.userId, body));
  }),
);
payrollRouter.post(
  '/:userId/fines',
  P('payroll.manage'),
  validate({ params: userIdParams, body: fineBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: userIdParams, body: fineBody });
    res.status(201).json(await pay.addFine(actorOf(req), params.userId, body));
  }),
);
payrollRouter.post(
  '/:userId/close',
  P('payroll.manage'),
  validate({ params: userIdParams, body: closeBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: userIdParams, body: closeBody });
    res.status(201).json(await pay.closeMonth(actorOf(req), params.userId, body.month));
  }),
);
payrollRouter.get(
  '/:userId/closures',
  READ,
  validate({ params: userIdParams, query: closuresQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: userIdParams, query: closuresQuery });
    res.json(await pay.listClosures(actorOf(req), params.userId, query.all));
  }),
);
