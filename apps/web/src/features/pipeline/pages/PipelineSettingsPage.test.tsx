import type { Permission } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import { API, apiError, apiErrorOf, http, HttpResponse, makeStage, makeUser, server } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { pipelineRoutes } from '../routes';
import { createStagesServer } from '../testing/handlers';
import PipelineSettingsPage from './PipelineSettingsPage';

const ROUTE = '/settings/pipeline';

function stages(segment: 'RETAIL' | 'WHOLESALE') {
  return [
    makeStage({
      segment,
      position: 1,
      nameUz: "Yangi so'rov",
      nameRu: 'Новый',
      role: 'NEW',
      color: '#3b82f6',
    }),
    makeStage({ segment, position: 2, nameUz: 'Qiziqmoqda', nameRu: null, role: 'INTERESTED' }),
    makeStage({ segment, position: 3, nameUz: 'Narx berildi', nameRu: 'Цена', role: null }),
  ];
}

function setup(opts: { permissions?: string[]; putError?: () => Response | null } = {}) {
  const s = createStagesServer(
    {
      RETAIL: stages('RETAIL'),
      WHOLESALE: [makeStage({ segment: 'WHOLESALE', nameUz: 'Prays yuborildi' })],
    },
    { putError: opts.putError ?? (() => null) },
  );
  server.use(...s.handlers);
  const view = renderWithProviders(<PipelineSettingsPage />, {
    route: ROUTE,
    permissions: (opts.permissions ?? ['settings.manage']) as Permission[],
  });
  return { ...view, s };
}

const nameInputs = () => screen.getAllByLabelText<HTMLInputElement>(/^Nomi \(o'zbekcha\)/);
const ready = () => screen.findByLabelText("Nomi (o'zbekcha) 1");

describe('PipelineSettingsPage', () => {
  it("bosqichlar yuklanadi: nom, rang, vazifa; doimiy bosqichlar ko'rinadi", async () => {
    setup();
    await ready();
    expect(nameInputs().map((i) => i.value)).toEqual([
      "Yangi so'rov",
      'Qiziqmoqda',
      'Narx berildi',
    ]);
    expect(screen.getByLabelText('Rang 1')).toHaveValue('#3b82f6');
    expect(screen.getByLabelText('Vazifasi 2')).toHaveValue('INTERESTED');
    expect(screen.getByText('Sotildi')).toBeInTheDocument();
    expect(screen.getByText('Olmadi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
  });

  it("tartibni o'zgartirish va butun ro'yxat bilan PUT; muvaffaqiyatda qayta yuklanadi", async () => {
    const { user, s } = setup();
    await ready();
    const before = s.state.RETAIL.map((x) => x.id);
    await user.click(screen.getByRole('button', { name: '3-bosqichni yuqoriga' }));
    expect(nameInputs().map((i) => i.value)).toEqual([
      "Yangi so'rov",
      'Narx berildi',
      'Qiziqmoqda',
    ]);
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText('Voronka saqlandi')).toBeInTheDocument();
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]!.segment).toBe('RETAIL');
    expect(s.calls[0]!.body.stages.map((x) => x.id)).toEqual([before[0], before[2], before[1]]);
    expect(s.calls[0]!.body.stages[0]).toEqual({
      id: before[0],
      nameUz: "Yangi so'rov",
      nameRu: 'Новый',
      color: '#3b82f6',
      role: 'NEW',
    });
    // nameRu bo'sh bo'lsa null yuboriladi
    expect(s.calls[0]!.body.stages[2]!.nameRu).toBeNull();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
    expect(s.gets.length).toBeGreaterThanOrEqual(2); // pipelineKeys.all bekor qilindi
  });

  it("yuqoridagi/pastdagi chekka tugmalar o'chiq", async () => {
    setup();
    await ready();
    expect(screen.getByRole('button', { name: '1-bosqichni yuqoriga' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3-bosqichni pastga' })).toBeDisabled();
  });

  it("bosqich qo'shish: kulrang, «Yangi bosqich», id siz yuboriladi", async () => {
    const { user, s } = setup();
    await ready();
    await user.click(screen.getByRole('button', { name: "Bosqich qo'shish" }));
    expect(nameInputs()).toHaveLength(4);
    expect(nameInputs()[3]!.value).toBe('Yangi bosqich');
    // E-08: fokus yangi qator nomida, matn belgilangan (yozish uni almashtiradi)
    await waitFor(() => expect(nameInputs()[3]).toHaveFocus());
    await user.keyboard('Tayyor');
    expect(nameInputs()[3]!.value).toBe('Tayyor');
    expect(screen.getByLabelText('Rang 4')).toHaveValue('#888888');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Voronka saqlandi');
    const sent = s.calls[0]!.body.stages;
    expect(sent).toHaveLength(4);
    expect(sent[3]).toEqual({
      nameUz: 'Tayyor',
      nameRu: null,
      color: '#888888',
      role: null,
    });
  });

  it("o'chirish: ro'yxatsiz yuboriladi; oxirgi bosqichni o'chirib bo'lmaydi", async () => {
    const { user, s } = setup();
    await ready();
    await user.click(screen.getByRole('button', { name: "3-bosqichni o'chirish" }));
    await user.click(screen.getByRole('button', { name: "2-bosqichni o'chirish" }));
    expect(nameInputs()).toHaveLength(1);
    expect(screen.getByRole('button', { name: "1-bosqichni o'chirish" })).toBeDisabled();
    expect(screen.getByText('Kamida bitta bosqich qolishi shart.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Voronka saqlandi');
    expect(s.calls[0]!.body.stages).toHaveLength(1);
  });

  it("STAGE_NOT_EMPTY: bosqich nomi xabarda ko'rinadi", async () => {
    let target = '';
    const { user, s } = setup({
      putError: () => apiErrorOf('STAGE_NOT_EMPTY', { stageId: target, count: 2 }),
    });
    await ready();
    target = s.state.RETAIL[2]!.id;
    await user.click(screen.getByRole('button', { name: "3-bosqichni o'chirish" }));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(
      await screen.findByText(
        "«Narx berildi» bosqichida 2 ta ochiq murojaat bor. Avval ularni boshqa bosqichga o'tkazing.",
      ),
    ).toBeInTheDocument();
  });

  it("validatsiya: bo'sh nom saqlashga yo'l qo'ymaydi, so'rov ketmaydi", async () => {
    const { user, s } = setup();
    await ready();
    await user.clear(screen.getByLabelText("Nomi (o'zbekcha) 2"));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Har bir bosqichga nom yozing')).toBeInTheDocument();
    expect(screen.getByLabelText("Nomi (o'zbekcha) 2")).toHaveAttribute('aria-invalid', 'true');
    expect(s.calls).toHaveLength(0);
    await user.type(screen.getByLabelText("Nomi (o'zbekcha) 2"), 'Yangi nom');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Voronka saqlandi');
    expect(s.calls).toHaveLength(1);
  });

  it("vazifa: boshqa bosqichda band vazifa tanlab bo'lmaydi", async () => {
    setup();
    await ready();
    const select = screen.getByLabelText('Vazifasi 3');
    expect(within(select).getByRole('option', { name: "Yangi so'rov" })).toBeDisabled();
    expect(within(select).getByRole('option', { name: 'Qayta aloqa' })).toBeEnabled();
  });

  it('vazifa va rang almashtirib saqlanadi', async () => {
    const { user, s } = setup();
    await ready();
    await user.selectOptions(screen.getByLabelText('Vazifasi 3'), 'FOLLOW_UP');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Voronka saqlandi');
    expect(s.calls[0]!.body.stages[2]!.role).toBe('FOLLOW_UP');
  });

  it('backend VALIDATION_ERROR (DUPLICATE_ROLE): tushunarli xabar', async () => {
    const { user } = setup({
      putError: () => apiErrorOf('VALIDATION_ERROR', { fields: { stages: ['DUPLICATE_ROLE'] } }),
    });
    await ready();
    await user.click(screen.getByRole('button', { name: '1-bosqichni pastga' }));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(
      await screen.findByText("Bitta vazifa faqat bitta bosqichda bo'lishi mumkin."),
    ).toBeInTheDocument();
  });

  it("boshqa server xatosi: xabar banner'da, qoralama saqlanadi", async () => {
    const { user } = setup({ putError: () => apiError(500, 'INTERNAL') });
    await ready();
    await user.click(screen.getByRole('button', { name: '1-bosqichni pastga' }));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(nameInputs()[0]!.value).toBe('Qiziqmoqda');
  });

  it('«Bekor qilish» qoralamani tashlaydi', async () => {
    const { user } = setup();
    await ready();
    await user.click(screen.getByRole('button', { name: '1-bosqichni pastga' }));
    await user.click(screen.getByRole('button', { name: 'Bekor qilish' }));
    expect(nameInputs()[0]!.value).toBe("Yangi so'rov");
  });

  it('yuklash xatosi: ErrorState va qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/pipeline/stages`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json({ items: stages('RETAIL') }),
      ),
    );
    const { user } = renderWithProviders(<PipelineSettingsPage />, {
      route: ROUTE,
      permissions: ['settings.manage'],
    });
    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await ready();
  });

  describe('segment almashtirgichi', () => {
    function setupSwitch() {
      const s = createStagesServer({
        RETAIL: stages('RETAIL'),
        WHOLESALE: [makeStage({ segment: 'WHOLESALE', nameUz: 'Prays yuborildi', role: 'NEW' })],
      });
      server.use(...s.handlers);
      const view = renderWithProviders(<PipelineSettingsPage />, {
        route: ROUTE,
        permissions: ['settings.manage', 'segment.switch'],
      });
      return { ...view, s };
    }

    it("«Optom» tanlansa Optom voronkasi so'raladi va PUT ham Optom segmenti bilan ketadi", async () => {
      const { user, s } = setupSwitch();
      await ready();
      await user.click(screen.getByRole('radio', { name: 'Optom' }));
      expect(await screen.findByDisplayValue('Prays yuborildi')).toBeInTheDocument();
      expect(s.gets).toContain('WHOLESALE');

      await user.type(screen.getByLabelText("Nomi (o'zbekcha) 1"), ' 2');
      await user.click(screen.getByRole('button', { name: 'Saqlash' }));
      await screen.findByText('Voronka saqlandi');
      expect(s.calls).toHaveLength(1);
      expect(s.calls[0]!.segment).toBe('WHOLESALE');
      expect(s.calls[0]!.body.stages[0]!.nameUz).toBe('Prays yuborildi 2');
    });

    it("saqlanmagan o'zgarish bilan almashtirilsa tasdiq so'raladi", async () => {
      const { user } = setupSwitch();
      await ready();
      await user.click(screen.getByRole('button', { name: '1-bosqichni pastga' }));
      await user.click(screen.getByRole('radio', { name: 'Optom' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
      expect(screen.getByRole('radio', { name: 'Dona' })).toHaveAttribute('aria-checked', 'true');
      await user.click(screen.getByRole('radio', { name: 'Optom' }));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: "O'zgarishlarni tashlash",
        }),
      );
      expect(await screen.findByDisplayValue('Prays yuborildi')).toBeInTheDocument();
    });

    it("almashtirish huquqi yo'q xodimda almashtirgich yo'q", async () => {
      setup();
      await ready();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    });
  });

  it("settings.manage yo'q xodim sahifani ocholmaydi (403)", async () => {
    const s = createStagesServer({ RETAIL: stages('RETAIL'), WHOLESALE: [] });
    server.use(...s.handlers);
    renderRoutes([{ element: <Shell />, children: pipelineRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: [],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nomi (o'zbekcha) 1")).not.toBeInTheDocument();
    expect(s.calls).toHaveLength(0);
  });

  it('settings.manage bor xodim marshrut orqali ochadi', async () => {
    const s = createStagesServer({ RETAIL: stages('RETAIL'), WHOLESALE: [] });
    server.use(...s.handlers);
    renderRoutes([{ element: <Shell />, children: pipelineRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['settings.manage'],
    });
    await ready();
  });
});
