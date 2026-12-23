import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/lib/storage';
import { toast } from '@/ui';
import {
  autosaveFailureKind,
  clearAutosaveQueue,
  discardPendingChanges,
  flushAllAutosaves,
  getPendingChangesFor,
  handleAutosaveSessionEnd,
  hasUnsavedChanges,
  setAutosaveUser,
  useAutosave,
  type AutosaveOptions,
} from './autosave';

type Card = { name: string; region: string; note: string; vip: boolean };

const SERVER: Card = { name: 'Ali', region: 'Toshkent', note: '', vip: false };

type SaveCall = { patch: Partial<Card>; version: number; o: { keepalive?: boolean } };

/** Qo'lda boshqariladigan `save`: har chaqiruv o'z promise'ini oladi. */
function controlledSave() {
  const calls: SaveCall[] = [];
  const pending: Array<{
    resolve: (v: { version: number }) => void;
    reject: (e: unknown) => void;
  }> = [];
  const save = vi.fn((patch: Partial<Card>, version: number, o: { keepalive?: boolean }) => {
    calls.push({ patch, version, o });
    return new Promise<{ version: number }>((resolve, reject) => pending.push({ resolve, reject }));
  });
  return {
    save,
    calls,
    async resolve(i: number, version: number) {
      await act(async () => pending[i]!.resolve({ version }));
    },
    async reject(i: number, err: unknown) {
      await act(async () => pending[i]!.reject(err));
    },
  };
}

const networkError = { status: 0, code: 'NETWORK' };
const conflictError = { status: 409, code: 'CONFLICT' };

let seq = 0;
function setup(over: Partial<AutosaveOptions<Card>> = {}) {
  const ctl = controlledSave();
  const refetch = vi.fn(async () => ({ version: 10, values: SERVER }));
  const id = `c${++seq}`;
  const props: AutosaveOptions<Card> = {
    entity: 'client',
    id,
    version: 1,
    save: ctl.save,
    refetch,
    ...over,
  };
  const hook = renderHook((p: AutosaveOptions<Card>) => useAutosave<Card>(p), {
    initialProps: props,
  });
  return { ...ctl, refetch, hook, id, props };
}

const tick = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  clearAutosaveQueue();
  vi.restoreAllMocks();
});

describe('T20: debounce va ketma-ket navbat (F.11.2)', () => {
  it("T20: 5 tez o'zgarish → 400 ms jimlikdan keyin bitta save (faqat o'zgargan maydonlar + version)", async () => {
    const { hook, save, calls } = setup();
    for (const ch of ['A', 'Al', 'Ali', 'Alis', 'Alisher']) {
      act(() => hook.result.current.setField('name', ch));
      await tick(100);
    }
    act(() => hook.result.current.setField('note', 'x'));
    expect(hook.result.current.status).toBe('dirty');
    expect(hook.result.current.isDirty).toBe(true);
    await tick(399);
    expect(save).not.toHaveBeenCalled();
    await tick(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(calls[0]).toEqual({ patch: { name: 'Alisher', note: 'x' }, version: 1, o: {} });
    expect(hook.result.current.status).toBe('saving');
  });

  it("T20: yuborish paytidagi o'zgarish keyingi so'rovga navbatda turadi; version yangilanadi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Vali'));
    await tick(400);
    expect(ctl.save).toHaveBeenCalledTimes(1);

    // Birinchi so'rov hali yo'lda: yangi o'zgarishlar kutadi (bir vaqtda bitta so'rov).
    act(() => ctl.hook.result.current.setField('region', 'Samarqand'));
    act(() => ctl.hook.result.current.setField('note', 'n'));
    await tick(1000);
    expect(ctl.save).toHaveBeenCalledTimes(1);
    expect(ctl.hook.result.current.status).toBe('saving');

    await ctl.resolve(0, 2);
    expect(ctl.save).toHaveBeenCalledTimes(2);
    expect(ctl.calls[1]).toEqual({ patch: { region: 'Samarqand', note: 'n' }, version: 2, o: {} });

    await ctl.resolve(1, 3);
    expect(ctl.hook.result.current.status).toBe('saved');
    expect(ctl.hook.result.current.isDirty).toBe(false);

    // Keyingi saqlash oxirgi javobdagi version bilan.
    act(() => ctl.hook.result.current.setField('name', 'Vali2'));
    await tick(400);
    expect(ctl.calls[2]?.version).toBe(3);
  });

  it('immediate (select/checkbox/date): debounce 0, lekin navbat orqali', async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Bek'));
    act(() => ctl.hook.result.current.setField('vip', true, { immediate: true }));
    // Taymer kutilmaydi; to'plangan matn maydoni ham shu so'rovga qo'shiladi.
    expect(ctl.save).toHaveBeenCalledTimes(1);
    expect(ctl.calls[0]?.patch).toEqual({ name: 'Bek', vip: true });

    act(() => ctl.hook.result.current.setField('vip', false, { immediate: true }));
    expect(ctl.save).toHaveBeenCalledTimes(1); // oldingisi yo'lda — navbatda turadi
    await ctl.resolve(0, 2);
    expect(ctl.calls[1]).toEqual({ patch: { vip: false }, version: 2, o: {} });
  });

  it('debounceMs sozlanadi', async () => {
    const ctl = setup({ debounceMs: 50 });
    act(() => ctl.hook.result.current.setField('name', 'X'));
    await tick(50);
    expect(ctl.save).toHaveBeenCalledTimes(1);
  });

  it("flush(): debounce'ni kutmasdan yuboradi va javobgacha kutadi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Z'));
    let done = false;
    let p!: Promise<void>;
    act(() => {
      p = ctl.hook.result.current.flush().then(() => {
        done = true;
      });
    });
    expect(ctl.save).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(done).toBe(false);
    await ctl.resolve(0, 2);
    await act(async () => p);
    expect(done).toBe(true);
    // Bo'sh navbatda darhol tugaydi.
    await act(async () => ctl.hook.result.current.flush());
  });

  it("toza yozuvda keshdagi yangiroq version qabul qilinadi, tahrir paytida — yo'q", async () => {
    const ctl = setup();
    ctl.hook.rerender({ ...ctl.props, version: 5 });
    act(() => ctl.hook.result.current.setField('name', 'A'));
    ctl.hook.rerender({ ...ctl.props, version: 9 }); // dirty: e'tiborsiz
    await tick(400);
    expect(ctl.calls[0]?.version).toBe(5);
  });
});

describe('validatsiya (F.11.2)', () => {
  it('validate xato bersa yuborilmaydi, maydon xatosi chiqadi, qiymat navbatda qolmaydi', async () => {
    const validate = vi.fn((p: Partial<Card>) => (p.name === '' ? { name: 'Ism majburiy' } : null));
    const ctl = setup({ validate });
    act(() => ctl.hook.result.current.setField('name', ''));
    await tick(400);
    expect(validate).toHaveBeenCalledWith({ name: '' });
    expect(ctl.save).not.toHaveBeenCalled();
    expect(ctl.hook.result.current.fieldErrors).toEqual({ name: 'Ism majburiy' });
    expect(ctl.hook.result.current.status).toBe('error');
    expect(ctl.hook.result.current.isDirty).toBe(false);
    expect(hasUnsavedChanges()).toBe(false);

    // Xatoli maydon tashlanadi, to'g'risi yuboriladi; maydon qayta yozilsa xato o'chadi.
    act(() => ctl.hook.result.current.setField('note', 'ok'));
    await tick(400);
    expect(ctl.calls[0]?.patch).toEqual({ note: 'ok' });
    act(() => ctl.hook.result.current.setField('name', 'Ali'));
    expect(ctl.hook.result.current.fieldErrors).toEqual({});
  });

  it("aralash: xatoli maydon olib tashlanadi, qolgani shu so'rovda ketadi", async () => {
    const ctl = setup({
      validate: (p) => (p.name === '' ? { name: 'x', region: undefined } : null),
    });
    act(() => ctl.hook.result.current.setField('name', ''));
    act(() => ctl.hook.result.current.setField('region', 'Buxoro'));
    await tick(400);
    expect(ctl.calls[0]?.patch).toEqual({ region: 'Buxoro' });
    await ctl.resolve(0, 2);
    expect(ctl.hook.result.current.status).toBe('error'); // maydon xatosi hali ko'rinadi
  });
});

describe("T21: aloqa yo'q (F.11.4)", () => {
  it('T21: NETWORK → xotirada qoladi, 5 s da qayta urinadi, tiklanganda «Aloqa tiklandi — saqlandi»', async () => {
    const success = vi.spyOn(toast, 'success');
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Ali2'));
    await tick(400);
    await ctl.reject(0, networkError);
    expect(ctl.hook.result.current.status).toBe('error');
    expect(ctl.hook.result.current.isDirty).toBe(true);
    expect(hasUnsavedChanges()).toBe(true);

    // Uzilish paytidagi yangi o'zgarish ham shu navbatga qo'shiladi, lekin taymer kutiladi.
    act(() => ctl.hook.result.current.setField('note', 'yangi'));
    await tick(400);
    expect(ctl.save).toHaveBeenCalledTimes(1);

    // Xato 400-ms da keldi → qayta urinish 5400-ms da (hozir 800).
    await tick(4599);
    expect(ctl.save).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(ctl.save).toHaveBeenCalledTimes(2);
    expect(ctl.calls[1]).toEqual({ patch: { name: 'Ali2', note: 'yangi' }, version: 1, o: {} });

    // Yana xato (TIMEOUT va 5xx ham shunday): yana 5 s.
    await ctl.reject(1, { status: 0, code: 'TIMEOUT' });
    await tick(5000);
    await ctl.reject(2, { status: 503, code: 'INTERNAL' });
    await tick(5000);
    expect(ctl.save).toHaveBeenCalledTimes(4);
    expect(success).not.toHaveBeenCalled();

    await ctl.resolve(3, 2);
    expect(success).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith('Aloqa tiklandi — saqlandi');
    expect(ctl.hook.result.current.status).toBe('saved');
    expect(hasUnsavedChanges()).toBe(false);
  });

  it('flushAllAutosaves() kutayotgan navbatni taymersiz darhol qayta yuboradi («Qayta urinish»)', async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'N'));
    await tick(400);
    await ctl.reject(0, networkError);
    act(() => void flushAllAutosaves());
    expect(ctl.save).toHaveBeenCalledTimes(2);
  });

  it("boshqa 4xx → status 'error', qiymat tashlanmaydi; keyingi o'zgarish bilan qayta yuboriladi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Q'));
    await tick(400);
    await ctl.reject(0, { status: 400, code: 'VALIDATION_ERROR' });
    expect(ctl.hook.result.current.status).toBe('error');
    expect(ctl.hook.result.current.isDirty).toBe(true);
    await tick(10_000);
    expect(ctl.save).toHaveBeenCalledTimes(1); // avtomatik qayta urinish yo'q

    act(() => ctl.hook.result.current.setField('note', 'z'));
    await tick(400);
    expect(ctl.calls[1]?.patch).toEqual({ name: 'Q', note: 'z' });
  });

  it("ApiError bo'lmagan xato ham 'error' holatiga tushadi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Q'));
    await tick(400);
    await ctl.reject(0, new Error('boom'));
    expect(ctl.hook.result.current.status).toBe('error');
  });
});

describe('T22: 409 versiya ziddiyati (F.11.5)', () => {
  it("T22: farq bor → 'conflict', tanlov chiqadi; «mine» yangi version bilan qayta yuboradi", async () => {
    const ctl = setup({ values: SERVER });
    ctl.refetch.mockResolvedValue({ version: 7, values: { ...SERVER, name: 'Boshqa' } });
    act(() => ctl.hook.result.current.setField('name', 'Meniki'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.refetch).toHaveBeenCalledTimes(1);
    expect(ctl.hook.result.current.status).toBe('conflict');
    expect(ctl.hook.result.current.isDirty).toBe(true); // forma yopilmaydi, qiymat o'chmaydi
    expect(ctl.hook.result.current.conflicts).toEqual([
      { field: 'name', mine: 'Meniki', theirs: 'Boshqa' },
    ]);

    // Hal qilinmaguncha yuborilmaydi.
    await tick(10_000);
    expect(ctl.save).toHaveBeenCalledTimes(1);

    act(() => ctl.hook.result.current.resolveConflict('name', 'mine'));
    expect(ctl.save).toHaveBeenCalledTimes(2);
    expect(ctl.calls[1]).toEqual({ patch: { name: 'Meniki' }, version: 7, o: {} });
    await ctl.resolve(1, 8);
    expect(ctl.hook.result.current.status).toBe('saved');
    expect(ctl.hook.result.current.conflicts).toEqual([]);
  });

  it("T22: «theirs» mahalliy o'zgarishni tashlaydi, so'rov yuborilmaydi", async () => {
    const ctl = setup({ values: SERVER });
    ctl.refetch.mockResolvedValue({ version: 7, values: { ...SERVER, name: 'Boshqa' } });
    act(() => ctl.hook.result.current.setField('name', 'Meniki'));
    await tick(400);
    await ctl.reject(0, conflictError);
    act(() => ctl.hook.result.current.resolveConflict('name', 'theirs'));
    expect(ctl.save).toHaveBeenCalledTimes(1);
    expect(ctl.hook.result.current.status).toBe('idle');
    expect(ctl.hook.result.current.isDirty).toBe(false);
    // Noma'lum maydon uchun chaqiruv hech narsa qilmaydi.
    act(() => ctl.hook.result.current.resolveConflict('region', 'mine'));
    expect(ctl.save).toHaveBeenCalledTimes(1);
  });

  it("T22: farqsiz (boshqa xodim boshqa maydonni o'zgartirgan) → avtomatik birlashtirish, 1 marta", async () => {
    const ctl = setup({ values: SERVER });
    ctl.refetch.mockResolvedValue({ version: 4, values: { ...SERVER, region: 'Xiva' } });
    act(() => ctl.hook.result.current.setField('name', 'Meniki'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.hook.result.current.conflicts).toEqual([]);
    expect(ctl.save).toHaveBeenCalledTimes(2);
    expect(ctl.calls[1]).toEqual({ patch: { name: 'Meniki' }, version: 4, o: {} });

    // Ikkinchi 409 ham farqsiz bo'lsa — cheksiz sikl yo'q: to'xtaydi, qiymat saqlanadi.
    ctl.refetch.mockResolvedValue({ version: 5, values: { ...SERVER, region: 'Nukus' } });
    await ctl.reject(1, conflictError);
    expect(ctl.save).toHaveBeenCalledTimes(2);
    expect(ctl.hook.result.current.status).toBe('error');
    expect(ctl.hook.result.current.isDirty).toBe(true);
  });

  it('ziddiyatli maydonni qayta yozish — «mine» yangi qiymat bilan; ziddiyatsiz maydon kutib turadi', async () => {
    const ctl = setup({ values: SERVER });
    ctl.refetch.mockResolvedValue({
      version: 7,
      values: { ...SERVER, name: 'Boshqa', region: 'Xiva' },
    });
    act(() => ctl.hook.result.current.setField('name', 'Meniki'));
    act(() => ctl.hook.result.current.setField('note', 'izoh'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.hook.result.current.conflicts.map((c) => c.field)).toEqual(['name']);
    act(() => ctl.hook.result.current.setField('name', 'Meniki2'));
    expect(ctl.hook.result.current.conflicts).toEqual([]);
    await tick(400);
    expect(ctl.calls[1]).toEqual({ patch: { name: 'Meniki2', note: 'izoh' }, version: 7, o: {} });
  });

  it("values berilmasa: server qiymati biznikidan farq qilgan maydon — ziddiyat; teng bo'lsa — yo'q", async () => {
    const ctl = setup();
    ctl.refetch.mockResolvedValue({ version: 3, values: { ...SERVER, note: 'bir xil' } });
    act(() => ctl.hook.result.current.setField('name', 'Meniki'));
    act(() => ctl.hook.result.current.setField('note', 'bir xil'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.hook.result.current.conflicts).toEqual([
      { field: 'name', mine: 'Meniki', theirs: 'Ali' },
    ]);
  });

  it("muvaffaqiyatdan keyin asos yangilanadi: o'z saqlaganimiz ziddiyat bo'lib ko'rinmaydi", async () => {
    const ctl = setup({ values: SERVER });
    act(() => ctl.hook.result.current.setField('name', 'A1'));
    await tick(400);
    act(() => ctl.hook.result.current.setField('name', 'A2'));
    await ctl.resolve(0, 2); // serverda A1; A2 navbatda, asosi A1
    // Boshqa xodim region'ni o'zgartirdi → 409, name serverda A1 (bizniki) → farqsiz.
    ctl.refetch.mockResolvedValue({ version: 3, values: { ...SERVER, name: 'A1', region: 'X' } });
    await ctl.reject(1, conflictError);
    expect(ctl.hook.result.current.conflicts).toEqual([]);
    expect(ctl.calls[2]).toEqual({ patch: { name: 'A2' }, version: 3, o: {} });
  });

  it("refetch yiqilsa — 'error', qiymat saqlanadi", async () => {
    const ctl = setup();
    ctl.refetch.mockRejectedValue(networkError);
    act(() => ctl.hook.result.current.setField('name', 'Q'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.hook.result.current.status).toBe('error');
    expect(ctl.hook.result.current.isDirty).toBe(true);
  });
});

describe('oyna yopilishi (F.11.3)', () => {
  it('pagehide → navbat darhol keepalive bilan yuboriladi', async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Yopildi'));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(ctl.calls[0]).toEqual({
      patch: { name: 'Yopildi' },
      version: 1,
      o: { keepalive: true },
    });
  });

  it('visibilitychange: hidden → keepalive bilan; visible — hech narsa', async () => {
    const ctl = setup();
    const vis = vi.spyOn(document, 'visibilityState', 'get');
    act(() => ctl.hook.result.current.setField('name', 'Fon'));
    vis.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(ctl.save).not.toHaveBeenCalled();
    vis.mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(ctl.calls[0]?.o).toEqual({ keepalive: true });
  });

  it("beforeunload: saqlanmagan o'zgarish bo'lsa brauzer ogohlantiradi, bo'lmasa yo'q", async () => {
    const ctl = setup();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    act(() => ctl.hook.result.current.setField('name', 'X'));
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it("tinglovchilar oxirgi useAutosave yo'qolganda olinadi; komponent yopilsa navbat darhol yuboriladi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'Unmount'));
    expect(ctl.save).not.toHaveBeenCalled();
    ctl.hook.unmount();
    // Debounce kutilmadi: o'zgarish yo'qolmaydi.
    expect(ctl.calls[0]?.patch).toEqual({ name: 'Unmount' });
    await ctl.reject(0, networkError);
    expect(hasUnsavedChanges()).toBe(true);

    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false); // tinglovchi olingan

    // Komponentsiz ham 5 s da qayta urinadi.
    await tick(5000);
    expect(ctl.save).toHaveBeenCalledTimes(2);
  });

  it("bir nechta hook: tinglovchi bitta, oxirgisi yo'qolguncha ishlaydi", async () => {
    const a = setup();
    const b = setup();
    a.hook.unmount();
    act(() => b.hook.result.current.setField('name', 'B'));
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });
});

describe('sessiya tugashi (F.11.4, F.4.5)', () => {
  it("force → saqlanmagan o'zgarishlar sessionStorage'ga {entity, id, fields} ko'rinishida, navbat tozalanadi", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', "Yo'lda"));
    await tick(400); // yo'lda
    act(() => ctl.hook.result.current.setField('note', 'kutmoqda'));
    sessionStore.setPendingChanges([
      { entity: 'client', id: ctl.id, fields: { region: 'eski' } },
      { entity: 'vehicle', id: 'v1', fields: { plate: '01A' } },
    ]);

    act(() => handleAutosaveSessionEnd('force'));
    expect(sessionStore.getPendingChanges()).toEqual([
      { entity: 'vehicle', id: 'v1', fields: { plate: '01A' } },
      { entity: 'client', id: ctl.id, fields: { name: "Yo'lda", note: 'kutmoqda' } },
    ]);
    expect(JSON.stringify(sessionStore.getPendingChanges())).not.toMatch(/token|password/i);
    expect(hasUnsavedChanges()).toBe(false);
    expect(ctl.hook.result.current.isDirty).toBe(false);

    // Yo'ldagi so'rov javobi tozalangandan keyin e'tiborsiz qoladi.
    await ctl.resolve(0, 2);
    expect(ctl.save).toHaveBeenCalledTimes(1);
    expect(ctl.hook.result.current.status).toBe('idle');

    expect(getPendingChangesFor('client', ctl.id)).toEqual({ name: "Yo'lda", note: 'kutmoqda' });
    expect(getPendingChangesFor('client', 'yoq')).toBeNull();
    discardPendingChanges('client', ctl.id);
    expect(getPendingChangesFor('client', ctl.id)).toBeNull();
    discardPendingChanges('vehicle', 'v1');
    expect(sessionStore.getPendingChanges()).toEqual([]);
  });

  it("logout → navbat tozalanadi, sessionStorage'ga yozilMAYDI", async () => {
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('name', 'X'));
    act(() => handleAutosaveSessionEnd('logout'));
    expect(sessionStore.getPendingChanges()).toEqual([]);
    expect(hasUnsavedChanges()).toBe(false);
    await tick(1000);
    expect(ctl.save).not.toHaveBeenCalled();
  });

  it("force, lekin o'zgarish yo'q → sessionStorage'ga tegilmaydi", () => {
    setup();
    sessionStore.setPendingChanges([{ entity: 'client', id: 'x', fields: { a: 1 } }]);
    handleAutosaveSessionEnd('force');
    expect(sessionStore.getPendingChanges()).toEqual([
      { entity: 'client', id: 'x', fields: { a: 1 } },
    ]);
  });

  it("T5: force yozuvlari egasi bilan; shu tabda BOSHQA xodim kirsa — ko'rinmaydi va o'chadi", () => {
    setAutosaveUser('user-a');
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('note', 'A ning maxfiy izohi'));
    act(() => setAutosaveUser(null)); // sessiya tugadi: oxirgi xodim eslab qolinadi
    act(() => handleAutosaveSessionEnd('force'));
    expect(sessionStore.getPendingOwner()).toBe('user-a');
    expect(getPendingChangesFor('client', ctl.id)).toEqual({ note: 'A ning maxfiy izohi' });

    setAutosaveUser('user-b');
    expect(getPendingChangesFor('client', ctl.id)).toBeNull();
    expect(sessionStore.getPendingChanges()).toEqual([]);
    expect(sessionStore.getPendingOwner()).toBeNull();
  });

  it("T5: o'sha xodim qayta kirsa — yozuvlar saqlanadi", () => {
    setAutosaveUser('user-a');
    const ctl = setup();
    act(() => ctl.hook.result.current.setField('note', 'qaytadi'));
    act(() => handleAutosaveSessionEnd('force'));
    setAutosaveUser('user-a');
    expect(getPendingChangesFor('client', ctl.id)).toEqual({ note: 'qaytadi' });
  });

  it("T5: xodim o'zi chiqsa (logout) — avvalgi kiritilmagan yozuvlar ham o'chadi", () => {
    setup();
    sessionStore.setPendingChanges([{ entity: 'client', id: 'x', fields: { a: 1 } }]);
    sessionStore.setPendingOwner('user-a');
    handleAutosaveSessionEnd('logout');
    expect(sessionStore.getPendingChanges()).toEqual([]);
    expect(sessionStore.getPendingOwner()).toBeNull();
  });

  it("409 ziddiyat va 5 s taymer paytida tozalansa — kechikkan javob e'tiborsiz", async () => {
    const ctl = setup({ values: SERVER });
    let release!: (v: { version: number; values: Card }) => void;
    ctl.refetch.mockImplementation(() => new Promise((r) => (release = r)));
    act(() => ctl.hook.result.current.setField('name', 'Z'));
    await tick(400);
    await ctl.reject(0, conflictError);
    expect(ctl.hook.result.current.status).toBe('saving');
    act(() => clearAutosaveQueue());
    await act(async () => release({ version: 9, values: { ...SERVER, name: 'B' } }));
    expect(ctl.hook.result.current.conflicts).toEqual([]);
    expect(ctl.hook.result.current.status).toBe('idle');
  });
});

describe('autosaveFailureKind: «Aloqa yo`q» faqat tarmoq xatosida', () => {
  it('tarmoq, server (5xx), rad (4xx)', () => {
    expect(autosaveFailureKind({ code: 'NETWORK', status: 0 })).toBe('offline');
    expect(autosaveFailureKind({ code: 'TIMEOUT' })).toBe('offline');
    expect(autosaveFailureKind({ code: 'INTERNAL', status: 500 })).toBe('server');
    expect(autosaveFailureKind({ code: 'VALIDATION_ERROR', status: 400 })).toBe('rejected');
    expect(autosaveFailureKind(null)).toBeNull();
  });
});
