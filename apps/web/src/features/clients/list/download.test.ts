import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveBlob } from './download';

describe('saveBlob (eksport, 1.13.4)', () => {
  afterEach(() => vi.restoreAllMocks());

  it("vaqtinchalik havola orqali fayl nomi bilan yuklaydi va URL ni bo'shatadi", async () => {
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const blob = new Blob(['a,b']);

    saveBlob(blob, 'clients.csv');

    expect(create).toHaveBeenCalledWith(blob);
    const anchor = click.mock.instances[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('clients.csv');
    expect(anchor.isConnected).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
