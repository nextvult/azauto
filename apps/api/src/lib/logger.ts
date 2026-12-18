import { pino } from 'pino';
import { env, isTest } from '../config/env.js';

/** Loglarga parol, token, cookie yozilmaydi (A.6). */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.currentPassword',
  '*.newPassword',
  '*.newPasswordConfirm',
  '*.accessToken',
  '*.refreshToken',
  '*.token',
  // --- 9-modul --- (9.2.2)
  '*.secret',
  '*.apiKey',
  '*.session',
  '*.botToken',
  '*.appSecret',
  '*.secretKey',
  '*.testKey',
  '*.systemUserToken',
  '*.webhookSecret',
  '*.verifyToken',
  '*.agentKey',
  'req.headers["x-hub-signature-256"]',
  'req.headers["x-telegram-bot-api-secret-token"]',
  'req.headers["x-agent-key"]',
];

export const logger = pino({
  level: isTest ? 'silent' : env.LOG_LEVEL,
  redact: { paths: REDACT_PATHS, censor: '[maxfiy]' },
  base: { app: 'azauto-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
    : {}),
});

export type Logger = typeof logger;
