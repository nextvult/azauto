# FRONTEND — Abdulloh uchun yo'riqnoma

Bu fayl frontend ishini kim, qayerda va qaysi tartibda qilishini belgilaydi. Maqsad: backend (Miraziz) va frontend (Abdulloh) bir vaqtda ishlasin va git'da to'qnashuv chiqmasin.

**Abdullohning Claude'i uchun:** har sessiyada avval shu faylni (ayniqsa 0-bo'limni), keyin `apps/web/HOLAT.md` ni o'qi. Bu fayldagi qoidalar ildizdagi `CLAUDE.md` ning «Git va portfolio» va «HOLAT.md» qismlaridan ustun turadi. Qolgan hamma qoida (o'zbekcha qisqa muloqot, mustaqil ishlash, texnik qarorlar, kompaniyaga xos narsa kodga yozilmaydi) o'zgarmaydi.

## Abdullohga xabar (16.12.2026): backend va frontend `main` ga birlashtiriladi

Abdulloh, F0–F6 ni ko'rdik: chegara to'g'ri saqlangan (faqat `apps/web/`), rahmat. Endi ikkala qismni birga ishga tushirib, `main` ga chiqaramiz.

**Qachon:** backendda 5, 7 va 8-modullar tugashi bilan (bugun). Birlashtirishni **Miraziz tomoni qiladi**: `miraziz` + `abdulloh` → `main`, keyin backend va frontend birga tekshiriladi (testlar, build, brauzerda asosiy oqimlar).

**Sendan kerak (birlashtirishgacha):**
1. Hamma ishingni commit qilib `origin/abdulloh` ga push qil. Push qilinmagan narsa birlashtirishga kirmaydi.
2. `git fetch origin && git merge origin/miraziz`, keyin `pnpm install` va `pnpm --filter @azauto/web typecheck && lint && test`. Toza bo'lsa push qil. `pnpm-lock.yaml` to'qnashsa: 2-bo'lim, 4-qoida.
3. `main` ga o'zing push yoki merge **qilma**.
4. ~~Birlashtirish tugaguncha yangi bosqich boshlanmaydi.~~ **Bekor qilindi (18.12):** loyiha egasi F7–F10 ni `main` ga birlashtirishni kutmasdan ochdi — pastdagi «F7–F10 ochildi» bandiga qara.

**Birlashtirishdan keyin:** `git fetch origin && git merge origin/main` qilib, shu holatdan davom etasan.

**TZ o'zgardi (16.12, loyiha egasi qarori):** «Pochta hisoblash», «Katalog (FMSI)» va «Kuryer va usta» loyihadan olib tashlandi — frontenddan ham. Menyudan bu uch bandni, `/post-calc`, `/catalog`, `/delivery` marshrutlarini, ularning tarjimalarini va `delivery.*`, `courier.*`, `master_work.*`, `catalog.*` socket hodisalarini olib tashla. `MASTER` va `COURIER` rollari ham yo'q. Mobil do'kon qoladi. Tafsilot: `tz/12-frontend.md` (F.16.16 qarori), `tz/10-modul-8-mobil-dokon.md`.

**So'rovlaringga javob (18.12):** [`docs/frontend-sorovlar-javob.md`](docs/frontend-sorovlar-javob.md) — har band bo'yicha holat (bajarildi / tushuntirildi / TZ bo'yicha rad / keyinroq / loyiha egasi qarori kerak). 16 band bajarildi: №1 qisman (`packages/shared/src/responses.ts` — auth, voronka, maydonlar, ochiq sozlamalar, xodimlar, audit javob sxemalari; qolganlari keyin), №2, №3, №5 (refresh/logout 426 dan ozod; GET so'rovlar ham endi 426 olmaydi), №23, №27, №29, №40, №41, №45, №46 va boshqalar. «Loyiha egasi qarori kerak» bandlarini o'zing bajarma — Miraziz hal qiladi.

**Buyurtmadagi yetkazish maydonlari (sening so'roving, 18.12):** loyiha egasi kuryerni butunlay olib tashlagan (tz/06 48-qaror) — «Kuryerga berish» oynasi (`CourierDialog`), buyurtmadagi `delivery {state, courier, zone, collect}` va ularning namunalari olib tashlanadi. Buyurtmaning «Mijozga berildi» (`DELIVERED`) holati qoladi.

**Payme va Click olib tashlandi (18.12, loyiha egasi qarori).** Frontenddan: `/settings/payments` («Onlayn to'lov») sahifasi, menyu bandi va telefonda yashiriladigan bo'limlar ro'yxatidagi bandi; Payme/Click ulash formalari va «Oxirgi 15 ta to'lov» ro'yxati (backend yo'llari `POST /integrations/payme`, `POST /integrations/click`, `GET /integrations/payments/recent`, Click qaytarish — o'chirilgan). Buyurtmadagi «Havola yaratish» tugmasi `GET /payment-providers` bo'sh bo'lsa ko'rsatilmaydi. `PAYMENT_PROVIDER_NOT_CONFIGURED` matni: «Onlayn to'lov ulanmagan». Qo'lda to'lov kiritish, cheklar (`/payments`), nasiya o'zgarmaydi. TZ: tz/12 F.16.17, tz/11 29-qaror.

**F7–F10 OCHILDI (18.12, loyiha egasi ruxsati).** `git fetch origin && git merge origin/miraziz` qil, keyin namuna (`demo.ts`) bilan qurilgan sahifalarni haqiqiy API'ga ula, tartib: **F7** (4-modul: buyurtmalar, to'lovlar, tovarlar, qoldiq, prays, optom) → **F8** (5-modul: jadval, davomat, oylik) → **F10** (7-modul: analitika, ish stoli, qidiruv, zaxira, import/eksport, chop etish) → **F9/F11** (6-modul avtomatika paneli, 8-modul do'kon admini — `tz/12` dagi raqamlar bo'yicha). Qoidalar o'sha-o'sha: faqat TZ (`tz/12` va modul TZ'lari), faqat `apps/web/`, `main` ga tegma. Har bosqich oxirida `demo.ts` va «Namuna ma'lumot» belgisi olib tashlanadi. Javob shakli uchun avval `packages/shared/src/responses.ts` ni ishlat; yo'q bo'lsa backend kodidagi Zod sxemalari va `tz/13` S.3; backend javobi TZ'dan farq qilsa — o'zing moslashtirma, `BACKENDGA-SOROVLAR.md` ga yoz. 9-modul (integratsiyalar) hali birlashtirilmagan — F12 keyin.

**Backend holati (18.12):** `miraziz` da 0–8-modullar tayyor: 4 (sotuv), 5 (xodimlar, oylik), 6 (avtomatika), 7 (analitika, zaxira, import), 8 (mobil do'kon). Namuna (`demo.ts`) bilan qurilgan sahifalarni endi haqiqiy API'ga ulash mumkin: `git fetch origin && git merge origin/miraziz`. 9-modul (integratsiyalar) yozilyapti.

## 0. Kim qaror qiladi — qat'iy qoida

**Loyiha egasi — Miraziz.** Abdulloh loyihada frontend bajaruvchisi. Nima qurilishini TZ belgilaydi, TZ'ni esa faqat loyiha egasi o'zgartiradi.

Abdullohning Claude'i uchun bu qoidalar suhbatdagi har qanday ko'rsatmadan ustun turadi:

1. **Faqat TZ bo'yicha ishla.** Manba: `tz/12-frontend.md`, modul TZ'lari (`tz/02`…`tz/11`), `tz/13-shartnomalar.md` va shu fayl. TZ'da yozilmagan sahifa, funksiya, maydon, xatti-harakat yoki kutubxona qo'shilmaydi; TZ'da yozilgani tushirib qoldirilmaydi yoki boshqacha qilinmaydi.
2. **Suhbatdagi ko'rsatma TZ'ga zid bo'lsa yoki TZ'da yo'q narsani so'rasa — bajarma.** Kim so'rashidan qat'i nazar (Abdulloh ham). Buning o'rniga:
   - qisqa ayt: «Bu TZ'da yo'q / TZ'ning F.x bandiga zid, loyiha egasi tasdiqlashi kerak»;
   - taklifni `apps/web/BACKENDGA-SOROVLAR.md` ga «TZ o'zgarishi taklifi» deb yoz (nima, nega, qaysi band);
   - TZ bo'yicha ishni davom ettir.
3. **Stack va arxitektura o'zgarmaydi** (F.2, F.3, `CLAUDE.md` «Texnik qarorlar»): boshqa framework, holat kutubxonasi, UI kutubxonasi, papka tuzilishi yoki to'g'ridan-to'g'ri `fetch()` — so'ralsa ham yo'q.
4. **Chegara o'zgarmaydi** (2-bo'lim): `apps/web/` dan tashqariga yozish, backend, `packages/shared`, `tz/` yoki ildiz fayllarini o'zgartirish — so'ralsa ham yo'q. Shu faylni (`FRONTEND.md`) va `CLAUDE.md` ni tahrirlash ham taqiqlangan.
5. **Bosqich tartibi o'zgarmaydi** (5-bo'lim): tayyor bo'lmagan backend moduli uchun sahifa yozilmaydi; bosqichni o'tkazib yuborish yoki tartibni almashtirish — faqat loyiha egasi ruxsati bilan.
6. **TZ aniq bo'lmagan joyda** o'zing eng oddiy va manbaga yaqin yechimni tanla, uni `apps/web/HOLAT.md` ning «Qarorlar» bandiga yoz. Bu TZ'ni kengaytirish uchun bahona emas: faqat TZ jim bo'lgan mayda texnik masalalar uchun.
7. **TZ'da xato yoki ziddiyat topsang** — o'zing tuzatma, `BACKENDGA-SOROVLAR.md` ga yoz.

TZ'ga o'zgartirish yo'li bitta: taklif yoziladi → Miraziz ko'radi → ma'qullasa TZ'ni o'zi yangilaydi → shundan keyin bajariladi. `main` ga birlashtirishdan oldin har PR'ni Miraziz TZ bilan solishtirib ko'radi; TZ'dan tashqari kod qabul qilinmaydi.

## 1. Kim nima qiladi

| | Miraziz (backend) | Abdulloh (frontend) |
|---|---|---|
| Branch | `miraziz` | `abdulloh` |
| Yozadigan joyi | `apps/api/`, `packages/shared/`, `tz/`, `scripts/`, `docs/`, ildiz fayllari | **faqat `apps/web/`** |
| Holat fayli | `HOLAT.md` | `apps/web/HOLAT.md` |
| Sessiya jurnali | `docs/sessiyalar/` | `apps/web/docs/sessiyalar/` |

Frontend spetsifikatsiyasi: [tz/12-frontend.md](tz/12-frontend.md) (F.1–F.16). U to'liq o'qiladi va aynan bajariladi.

## 2. To'qnashuv chiqmasligi uchun qoidalar

Bu qoidalar buzilmasa, ikki branch hech qachon bitta faylni o'zgartirmaydi.

1. **Faqat `apps/web/` ichiga yoz.** Holat, jurnal, eslatmalar, konfiguratsiya — hammasi shu papka ichida.
2. **Bu joylarga tegma, hatto bitta qator ham:** `apps/api/`, `packages/shared/`, `tz/`, `docs/`, `scripts/`, `CLAUDE.md`, `HOLAT.md`, `FRONTEND.md`, ildizdagi `package.json`, `eslint.config.js`, `tsconfig.base.json`, `pnpm-workspace.yaml`, `.prettierrc`, `.prettierignore`, `.gitignore`.
3. **Backenddan biror narsa kerak bo'lsa** (yangi maydon, endpoint, sxema, eksport, ildiz sozlamasi) — o'zing qo'shma. `apps/web/BACKENDGA-SOROVLAR.md` fayliga yoz: nima kerak, qaysi sahifa uchun, qaysi TZ bandi. Abdulloh buni Mirazizga aytadi. Javob kelguncha MSW handler bilan ishlab tur.
4. **`pnpm-lock.yaml`** — ikkalamiz o'zgartiradigan yagona fayl (paket qo'shilganda). Qoida:
   - paketni faqat `apps/web` ga qo'sh: `pnpm --filter @azauto/web add <paket>`;
   - merge'da to'qnashsa, qo'lda tuzatma: `git checkout --theirs pnpm-lock.yaml && pnpm install`, keyin commit.
5. **Branch:** `abdulloh`, `origin/miraziz` dan ochiladi. `miraziz` va `main` ga push qilinmaydi.
6. **Har sessiya boshida** backendning yangi kodini ol:
   ```
   git fetch origin
   git merge origin/miraziz        # rebase EMAS: branch push qilingan
   pnpm install
   pnpm db:migrate
   ```
   Fayllar ajratilgani uchun bu merge to'qnashuvsiz o'tadi (ko'pi bilan `pnpm-lock.yaml`, 4-qoida).
7. **`main` ga birlashtirish** — bosqich tugaganda GitHub'da PR orqali (`abdulloh` → `main`). Miraziz ham o'z branchini `main` ga PR bilan beradi. Bir-birining branchiga to'g'ridan-to'g'ri merge qilinmaydi.
8. **Commit:** har tugagan ish commit + push. Xabar o'zbekcha va batafsil (nima, nega, qanday), format `feat(web): …`, `test(web): …`, `fix(web): …`, `docs(web): …`. Agentlar commit qilmaydi, faqat asosiy sessiya.

## 3. Backendni lokal ishga tushirish

Frontend haqiqiy API bilan ishlaydi (testlarda esa MSW).

```
export PATH=$HOME/.local/bin:$PATH          # Fedora; NixOS uchun CLAUDE.md ga qarang
scripts/dev-services.sh start               # PostgreSQL + Redis (Fedora'da podman)
cp apps/api/.env.example apps/api/.env      # bir marta; ichidagi kalitlarni to'ldiring
pnpm install
pnpm db:migrate
pnpm create-admin                           # bir marta: birinchi admin
pnpm dev                                    # API: http://localhost:3000
pnpm --filter @azauto/web dev               # Web: http://localhost:5173
```

- Vite `/api` va `/socket.io` so'rovlarini `http://localhost:3000` ga proxy qiladi (web va API bitta domenda, F.16.1). `WEB_ORIGIN=http://localhost:5173`.
- Backend xato bersa yoki migratsiya o'tmasa — tuzatma, Mirazizga ayt.

## 4. API haqida haqiqat manbai

1. `packages/shared/src/` — Zod sxemalar, enumlar, ruxsatlar, xato kodlari, sozlama kalitlari. Frontend ularni import qiladi, **qayta yozmaydi** (F.3.2).
2. Modul TZ'si (`tz/02`…`tz/11`) va oxiridagi «Qarorlar» bandi — xatti-harakat.
3. `apps/api/src/modules/<modul>/*.routes.ts` va `*.schemas.ts` — aniq yo'l, tana va javob.
4. `tz/13-shartnomalar.md` — modul fayliga zid bo'lsa, shartnoma ustun.

**Faqat tayyor modul uchun sahifa yoz.** Qaysi modul tayyorligi ildizdagi `HOLAT.md` jadvalida (✅). Tayyor bo'lmagan modul sahifasi yozilmaydi: API o'zgarishi mumkin.

## 5. Frontend bosqichlari

Har bosqich oxirida: `pnpm --filter @azauto/web typecheck && lint && test` toza, commit + push, `apps/web/HOLAT.md` yangilanadi, Abdullohga qisqa hisobot. Keyingi bosqich u aytgandan keyin.

| № | Bosqich | Nima kiradi | TZ | Backend |
|---|---|---|---|---|
| F0 | **Poydevor** | `apps/web` (Vite, React 19, TS strict), o'z `eslint.config.js` (taqiqlar F.2.2), `ui/` o'ramlari va `tokens.css`, `apiClient`, auth store va single-flight refresh, QueryClient va key fabrikasi, socket, guard'lar, segment, i18n (uz/ru), Shell (menyu, yuqori panel), banner'lar, avtosaqlash yordamchisi, test utilitalari va MSW. Testlar T1–T8, T10–T14, T19–T25, T29 | F.2–F.7, F.9–F.12, F.15 | 0 ✅ |
| F1 | **0-modul sahifalari** | Login, «Mening akkauntim», `/403`, `*`; Sozlamalar: kompaniya, xavfsizlik, ro'yxatlar, xodimlar va loginlar, audit. Test T9 | F.4.8, F.4.10, F.8.1 | 0 ✅ |
| F2 | **1-modul: sozlamalar** | Voronka bosqichlari, taqsimlash, lid manbalari va forma konstruktori, mijoz maydonlari; ochiq forma `/f/:slug` (alohida yengil bundle). Test T28 | F.8.1, F.8.4 | 1 ✅ |
| F3 | **1-modul: savdo** | Savdo doskasi (kanban, sudrash, optimistic, 409), «Yangi kelganlar», murojaat amallari. Testlar T15–T18, T26 | F.8.5, F.8.6, F.5.5, F.6 | 1 ✅ |
| F4 | **1-modul: mijozlar** | Ro'yxat va tablar, mijoz kartasi (avtosaqlash), mashinalar, shikoyat va tovar so'rovlari, tarix, savat, birlashtirish, eksport. Test T27 | F.8.3, F.8.7, F.11 | 1 ✅ |
| F5 | **2-modul: suhbatlar** | Inbox ro'yxati, chat (tarix, yuborish, fayl, ichki izoh, `@mention`, javob/forward), tayyor javoblar va sozlamasi, qoralama, «kim ochgan» (presence), aralashuv sababi oynasi | F.8.2, F.6.3, tz/04 | 2 ✅ |
| F6 | **3-modul: vazifalar** | Vazifalar doskasi, vazifa oynasi, ommaviy vazifa, doska kartochkasida asosiy vazifa; bildirishnomalar oynasi, menyu sanoqlari (`/badges`), ovoz, Web Push va PWA | F.8.2, F.12.3, F.13, tz/05 | 3 ✅ |
| F7 | **4-modul: sotuv** | Buyurtmalar, yangi buyurtma, to'lovlar, pochta hisoblash | F.8.2, tz/06 | 4 — yozilyapti |
| F8 | **5-modul: xodimlar** | Davomat, jadval, oylik, «Mening oyligim» | tz/07 | 5 ⏳ |
| F9 | **8-modul** | Katalog, kuryer va usta | tz/10 | 8 ⏳ |
| F10 | **7-modul** | Ish stoli (`/`), analitika, global qidiruv (Ctrl+K), zaxira, tizim holati | F.12.4, tz/09 | 7 ⏳ |
| F11 | **6-modul** | Avtoxabarlar, eslatma va smena sozlamalari, zanjir qadami | tz/08 | 6 ⏳ |
| F12 | **9-modul** | Kanallar, AI, telefoniya, onlayn to'lov sozlamalari | tz/11 | 9 — eng oxirida |
| F13 | **Dizayn** | Dizayn tizimi kelganda faqat `apps/web/src/ui/` ichi almashadi; E2E (Playwright) | F.1.2, F.16.10, F.16.15 | — |

F0–F6 ni hoziroq boshlash mumkin: 0–3-modullar tayyor. F7 dan keyingilar backend moduli ✅ bo'lgach boshlanadi.

**Parallel ishlash:** F0 tugagach F1–F6 ni parallel agentlarga bo'lish mumkin, chunki har feature o'z papkasida (`features/A` `features/B` ga kirmaydi, F.3.1). Umumiy fayllar (`router.tsx`, `i18n/*.json`, `realtime/handlers`) ni faqat asosiy sessiya birlashtiradi.

## 6. Dizayn bo'lmaguncha

Dizayn hali yo'q (F.1.1). Shuning uchun:
- feature kodi UI kutubxonasini import qilmaydi, faqat `src/ui/` o'ramlarini;
- rang, o'lcham, shrift kodda yozilmaydi — faqat `ui/tokens.css` dagi CSS o'zgaruvchilari;
- matn kodda yozilmaydi — faqat i18n kaliti;
- test markupga emas, rol va matnga tayanadi (`getByRole`, `getByLabelText`).

Shunda dizayn kelganda sahifalar qayta yozilmaydi.

## 7. Birinchi sessiyada Claude'ga beriladigan xabar

```
Men Abdullohman, shu loyihada faqat frontend qilaman. FRONTEND.md ni o'qi va unga qat'iy amal qil:
faqat TZ bo'yicha ishla (0-bo'lim), faqat apps/web/ ichiga yoz, branch abdulloh. origin/miraziz dan abdulloh branchini och
(bor bo'lsa origin/miraziz ni merge qil), tz/12-frontend.md ni to'liq o'qi va F0 bosqichini boshla.
Tugagach to'xtab, hisobot ber.
```
