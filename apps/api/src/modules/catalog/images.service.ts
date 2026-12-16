import { CATALOG_IMAGE_MIMES, CATALOG_LIMITS } from '@azauto/shared';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import type { ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { cleanupReport } from '../../lib/registries.js';
import {
  attachFile,
  bufferStream,
  createFileFromStream,
  deleteFile,
  publicFileUrl,
} from '../files/files.service.js';

/** Katalog rasmlari (8.9.12): tarkib bo'yicha tekshiruv, `sharp` bilan qayta kodlash, PUBLIC fayllar. */

export const CLEANUP_KEY = '8.catalog.images';

/** Fayl boshidagi belgilar bo'yicha tur (kengaytma emas). */
export async function assertImage(buf: Buffer): Promise<void> {
  if (buf.length > CATALOG_LIMITS.imageBytes)
    throw new AppError('FILE_TOO_LARGE', { details: { maxBytes: CATALOG_LIMITS.imageBytes } });
  const t = await fileTypeFromBuffer(buf);
  if (!t || !(CATALOG_IMAGE_MIMES as readonly string[]).includes(t.mime)) {
    throw new AppError('CATALOG_IMAGE_INVALID', { details: { mime: t?.mime ?? null } });
  }
}

/** Saqlash: katta (≤ 1600 px) va miniatyura (320 px), webp, EXIF'siz. */
export async function storeImage(
  buf: Buffer,
  o: {
    name: string;
    actor: ServiceActor;
    userId: string;
    factoryRowId?: string;
    cardId?: string;
    position?: number;
  },
) {
  await assertImage(buf);
  let big: { data: Buffer; info: { width: number; height: number } };
  let thumb: Buffer;
  try {
    big = await sharp(buf)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    thumb = await sharp(buf)
      .rotate()
      .resize({ width: 320, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
  } catch {
    throw new AppError('CATALOG_IMAGE_INVALID');
  }
  const base = o.name.replace(/\.[^.]*$/, '') || 'image';
  const common = {
    mime: 'image/webp',
    purpose: 'CATALOG_IMAGE' as const,
    visibility: 'PUBLIC' as const,
    maxBytes: CATALOG_LIMITS.imageBytes,
    allowedMimes: [...CATALOG_IMAGE_MIMES],
    actor: o.actor,
  };
  const file = await createFileFromStream({
    ...common,
    stream: bufferStream(big.data),
    name: `${base}.webp`,
  });
  const th = await createFileFromStream({
    ...common,
    stream: bufferStream(thumb),
    name: `${base}-320.webp`,
  });
  const image = await prisma.catalogImage.create({
    data: {
      fileId: file.id,
      thumbFileId: th.id,
      width: big.info.width,
      height: big.info.height,
      bytes: big.data.length,
      uploadedById: o.userId,
      cardId: o.cardId ?? null,
      factoryRowId: o.factoryRowId ?? null,
      position: o.position ?? 0,
    },
  });
  // Biriktirilmasa 2-modul faylni 24 soatda o'chirib yuboradi (2.11.3).
  await attachFile(file.id, { ownerType: 'CatalogImage', ownerId: image.id });
  await attachFile(th.id, { ownerType: 'CatalogImage', ownerId: image.id });
  return { id: image.id, url: publicFileUrl(file.id), thumbUrl: publicFileUrl(th.id) };
}

/** `8.catalog.images` (S.2.9): biriktirilmagan, 24 soatdan eski rasmlar va ularning fayllari. */
export async function cleanupImages(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - 24 * 3600_000);
  let deleted = 0;
  try {
    const rows = await prisma.catalogImage.findMany({
      where: { cardId: null, factoryRowId: null, createdAt: { lt: before } },
      take: 1000,
    });
    for (const r of rows) {
      await deleteFile(r.fileId);
      await deleteFile(r.thumbFileId);
      await prisma.catalogImage.delete({ where: { id: r.id } });
      deleted++;
    }
    await cleanupReport(CLEANUP_KEY, { deleted });
  } catch (err) {
    logger.error({ err }, 'katalog rasmlari tozalanmadi');
    await cleanupReport(CLEANUP_KEY, { deleted, error: String(err) });
  }
  return deleted;
}
