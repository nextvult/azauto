import { randomUUID } from 'node:crypto';
import { prisma } from '../../../lib/prisma.js';
import { sandboxOutboundHook, type OutboundSendRequest } from '../../conversations/channels.js';

/**
 * Sinov rejimi (9.2.7): tashqariga hech narsa ketmaydi, `SandboxOutbox`ga yoziladi va
 * `sandbox:{uuid}` tashqi ID qaytadi. 2-modul `SENT` + `payload.sandbox = true` qiladi.
 */

export async function recordSandbox(input: {
  channel: string;
  integrationId?: string | null;
  messageId?: string | null;
  payload: Record<string, unknown>;
}): Promise<string> {
  const id = randomUUID();
  await prisma.sandboxOutbox.create({
    data: {
      channel: input.channel,
      integrationId: input.integrationId ?? null,
      messageId: input.messageId ?? null,
      payload: { ...input.payload, externalId: `sandbox:${id}` },
    },
  });
  return `sandbox:${id}`;
}

/** 2-modul chiquvchi oqimiga ulanish (ilova ishga tushganda). */
export function installSandboxHook(): void {
  sandboxOutboundHook.record = async (req: OutboundSendRequest) => {
    const integrationId = (req.account.config.integrationId as string | undefined) ?? null;
    return recordSandbox({
      channel: req.account.channel,
      integrationId,
      messageId: req.messageId,
      payload: {
        accountId: req.account.id,
        to: req.to.identity?.externalId ?? req.to.address ?? null,
        type: req.type,
        ...(req.text ? { text: req.text } : {}),
        ...(req.file ? { fileId: req.file.id } : {}),
      },
    });
  };
}
