import { z } from 'zod';
import { AI_TASK_OUTPUTS } from '@azauto/shared';
import type { AiTask } from '../../../lib/ai.js';

/** Sxemalar `packages/shared/src/ai-tasks.ts` da (9.12.1); bu yerda faqat backendga xos qism. */
export { AI_TASK_OUTPUTS, type AiTaskOutputOf } from '@azauto/shared';

// Har `AiTask` uchun sxema bor (kompilyatsiyada tekshiriladi).
export const AI_TASK_SCHEMAS: Record<AiTask, z.ZodType> = AI_TASK_OUTPUTS;

/** Vazifa ko'rsatmasi (tuzilish kodda, kompaniya matni `ai.prompts`/`ai.companyInfo`da). */
export const TASK_INSTRUCTIONS: Record<AiTask, string> = {
  REPLY_SUGGEST:
    "Sotuv menejeri uchun mijozga yuboriladigan 1-4 gaplik javob loyihasini yoz. Faqat matnni `text` maydoniga qo'y.",
  CHAT_SUMMARY:
    'Yozishmani 3 qatorda qisqacha bayon qil: mijoz istagi, kelishuv yoki bosqich, keyingi qadam.',
  EXTRACT_CLIENT_INFO:
    "Yozishmadan faqat mijoz aniq aytgan ma'lumotni ajrat: ism, telefonlar, viloyat, mashina, kerakli detal. Aytilmagan bo'lsa null.",
  RECEIPT_READ:
    "Rasm yoki hujjat to'lov cheki ekanini aniqla. Chek bo'lsa summa, valyuta, sana, kimdan, kimga, karta oxirgi 4 raqami, xizmat va to'lov muvaffaqiyatini yoz.",
  WHOLESALE_LIST_PARSE:
    "Optom buyurtma ro'yxatini qatorlarga ajrat: katalog raqami, mashina, pozitsiya, sifat, soni (yo'q bo'lsa 1).",
  STAGE_SIGNALS:
    "Yozishmada mashina aniqlanganmi va narx aytilganmi — faqat aniq dalil bo'lsa true.",
  TASK_SUGGEST:
    "Menejerga vazifa kerakmi aniqla; kerak bo'lsa qisqa matn va muddat (ISO 8601) ber.",
  CALL_SUMMARY:
    "Qo'ng'iroq matnini 3 qatorda bayon qil; mashina va viloyat aytilgan bo'lsa alohida yoz.",
  CALL_COACH:
    "Qo'ng'iroqni mezonlar bo'yicha 0-100 ball bilan bahola, kuchli tomonlar, kamchiliklar va maslahat yoz.",
  COACH_DAILY_ADVICE: "Xodimning bugungi natijalari bo'yicha qisqa amaliy maslahat yoz.",
  COACH_MORNING_STRATEGY: 'Xodim uchun bugungi kun rejasini qisqa yoz.',
  COACH_TIPS: 'Xodim uchun 3 ta qisqa amaliy maslahat yoz.',
  COACH_MONTHLY_MISTAKES: "Har xodim bo'yicha eng ko'p uchragan 3 kamchilikni sanab yoz.",
};

/** JSON sxema: har obyektda `additionalProperties: false` (structured outputs talabi). */
export function jsonSchemaOf(task: AiTask): Record<string, unknown> {
  const schema = z.toJSONSchema(AI_TASK_OUTPUTS[task]) as Record<string, unknown>;
  delete schema.$schema;
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const o = n as Record<string, unknown>;
    if (o.type === 'object') o.additionalProperties = false;
    Object.values(o).forEach(walk);
  };
  walk(schema);
  return schema;
}
