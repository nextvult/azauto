import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPreferences } from '@/app/preferences';
import { storage } from '@/lib/storage';
import {
  initSoundUnlock,
  isSoundUnlocked,
  playNotificationSound,
  resetForTests,
  setSoundBackend,
  SOUND_THROTTLE_MS,
  type SoundBackend,
} from './sound';

function fakeBackend() {
  const played: string[] = [];
  const b: SoundBackend & { played: string[]; unlocks: number } = {
    played,
    unlocks: 0,
    unlock() {
      b.unlocks += 1;
    },
    play(kind) {
      played.push(kind);
    },
  };
  return b;
}

function setSound(on: boolean) {
  storage.set('sound', on);
  resetPreferences();
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  });
}

let off: () => void = () => undefined;

beforeEach(() => {
  resetForTests();
});

afterEach(() => {
  off();
  resetForTests();
  setHidden(false);
  vi.unstubAllGlobals();
});

function unlock() {
  off = initSoundUnlock();
  window.dispatchEvent(new Event('pointerdown'));
}

describe('Ovoz (F.12.3)', () => {
  it("menyuda o'chiq bo'lsa chalinmaydi", () => {
    const b = fakeBackend();
    setSoundBackend(b);
    setSound(false);
    unlock();
    expect(playNotificationSound('message')).toBe(false);
    expect(b.played).toEqual([]);
  });

  it("birinchi o'zaro ta'sirgacha chalinmaydi; bosilgach AudioContext ochiladi", () => {
    const b = fakeBackend();
    setSoundBackend(b);
    setSound(true);
    off = initSoundUnlock();
    expect(playNotificationSound('form')).toBe(false);
    expect(isSoundUnlocked()).toBe(false);

    window.dispatchEvent(new Event('keydown'));
    expect(isSoundUnlocked()).toBe(true);
    expect(b.unlocks).toBe(1);
    expect(playNotificationSound('form')).toBe(true);
    expect(b.played).toEqual(['form']);
  });

  it('bir xil signal 1,5 s ichida takrorlanmaydi (form.submitted + FORM_SUBMITTED)', () => {
    const b = fakeBackend();
    setSoundBackend(b);
    setSound(true);
    unlock();
    const t0 = 1_000_000;
    expect(playNotificationSound('form', t0)).toBe(true);
    expect(playNotificationSound('form', t0 + 100)).toBe(false);
    expect(playNotificationSound('alert', t0 + 100)).toBe(true);
    expect(playNotificationSound('form', t0 + SOUND_THROTTLE_MS)).toBe(true);
    expect(b.played).toEqual(['form', 'alert', 'form']);
  });

  it("orqa fonda va ekran bildirishnomasiga ruxsat bor — signal o'rniga bildirishnoma (F.13.6)", () => {
    const b = fakeBackend();
    setSoundBackend(b);
    setSound(true);
    unlock();
    vi.stubGlobal('Notification', { permission: 'granted' });
    setHidden(true);
    expect(playNotificationSound('message')).toBe(false);

    // Ruxsat yo'q — orqa fonda ham signal (aks holda xodim bilmay qoladi).
    vi.stubGlobal('Notification', { permission: 'default' });
    expect(playNotificationSound('message')).toBe(true);
  });

  it('standart ijro qatlami: <audio> fayli public/sounds dan, AudioContext resume', () => {
    const play = vi.fn(() => Promise.resolve());
    const resume = vi.fn(() => Promise.resolve());
    const created: string[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        preload = '';
        currentTime = 5;
        constructor(src: string) {
          created.push(src);
        }
        play = play;
      },
    );
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        destination = {};
        resume = resume;
        createMediaElementSource() {
          return { connect: () => undefined };
        }
      },
    );
    setSound(true);
    unlock();
    expect(resume).toHaveBeenCalled();
    expect(created).toEqual(['/sounds/message.wav', '/sounds/alert.wav', '/sounds/form.wav']);
    expect(playNotificationSound('alert')).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
  });
});
