# Ulash — control (N6)

- Marshrut: `/control` → `pages/ControlPage.tsx` (default eksport). `controlRoutes` (`routes.tsx`).
- Ruxsat: `permission: 'analytics.read'` (maketda Analitika ichidagi tab). `router.tsx` dagi nusxaga ham qo'shing.
- Menyu: alohida punkt YO'Q — maket `data-menyu="analitika"`: menyuda «Analitika» faol bo'lsin, yo'l «Boshqaruv › Analitika › Nazorat».
- Namespace: `control` (`title` = «Nazorat»; sahifa h2 — `heading` «Xodim nazorati»).
- Ma'lumot: HAQIQIY — «Aralashuvlar jurnali» (`GET /interventions`, `interventions.read` bo'lmasa blok chizilmaydi),
  «Muddati o'tgan vazifa» (`GET /badges` → `tasksOverdue`, kesh kaliti menyu sanoqlari bilan bir xil `['badges', segment]`).
  Qolgani namuna (`demo.ts`): davomat, javob tezligi, qo'ng'iroqlar, AI murabbiy, tizim holati, kiruvchi qo'ng'iroq oynasi.
- `ui/` so'rovi yo'q.

## Ichki sahifalar (B1, sahifalarni bo'lish)

| Marshrut                 | Ota (`NAV_PARENTS`) | Sarlavha kaliti        | Mazmun                                                                     |
| ------------------------ | ------------------- | ---------------------- | -------------------------------------------------------------------------- |
| `/control`               | `/analytics`        | `control:title`        | 5 ko'rsatkich + har bo'limga havola-karta (sanoq bilan)                    |
| `/control/staff`         | `/analytics`        | `control:pages.staff`  | Xodimlar bugun                                                             |
| `/control/alerts`        | `/analytics`        | `control:pages.alerts` | Ogohlantirishlar                                                           |
| `/control/interventions` | `/analytics`        | `control:pages.log`    | Aralashuvlar jurnali (HAQIQIY; `['analytics.read','interventions.read']`)  |
| `/control/coach`         | `/analytics`        | `control:pages.coach`  | Suhbat murabbiyi                                                           |
| `/control/system`        | `/analytics`        | `control:pages.system` | Tizim holati (avval oyna edi; sarlavhadagi tugma shu sahifaga olib boradi) |

- `navParentOf` prefiks bo'yicha ishlaydi — `/control/*` uchun `'/control': '/analytics'` yetarli.
- Filtr (davr/sana/xodim) URL query'da: `?period=…`, `?date=…`, `&staff=…`; jurnal va tizim holatida filtr yo'q.
