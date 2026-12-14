import { ROLES, type Role } from '@azauto/shared';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

/** Access token muddati: 15 daqiqa (0.6.1). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const ALG = 'HS256';

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  role: Role;
  tv: number;
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ sid: claims.sid, role: claims.role, tv: claims.tv })
    .setProtectedHeader({ alg: ALG, typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

/** Imzo va muddat tekshiruvi. Xato: `AUTH_TOKEN_EXPIRED` yoki `AUTH_TOKEN_INVALID`. */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: [ALG] });
    const { sub, sid, role, tv } = payload;
    if (
      typeof sub !== 'string' ||
      typeof sid !== 'string' ||
      typeof tv !== 'number' ||
      !ROLES.includes(role as Role)
    ) {
      throw new AppError('AUTH_TOKEN_INVALID');
    }
    return { sub, sid, role: role as Role, tv };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof joseErrors.JWTExpired) throw new AppError('AUTH_TOKEN_EXPIRED');
    throw new AppError('AUTH_TOKEN_INVALID');
  }
}
