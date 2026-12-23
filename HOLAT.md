# HOLAT — loyiha holati

Oxirgi yangilanish: 23.12.2026. Eski (ikki kishilik davr) jurnali: [docs/arxiv/HOLAT-2026-12-18.md](docs/arxiv/HOLAT-2026-12-18.md), frontendniki: [docs/arxiv/frontend-holat-2026-12-18.md](docs/arxiv/frontend-holat-2026-12-18.md).

## Hozir
- **23.12: loyiha bitta kishilik qilindi.** Frontend (`origin/abdulloh`, F0–F7, `461a83f`) `miraziz` ga birlashtirildi. Endi bitta branch (`miraziz`), bitta holat fayli (shu), bitta sessiya jurnali (`docs/sessiyalar/`). Ikki kishilik qoidalar (`FRONTEND.md`, `BACKENDGA-SOROVLAR.md`) `docs/` ga ko'chirildi. Eski worktree'lar va birlashtirilgan branchlar o'chirildi.
- **23.12 (davom): toza interfeys — TUGADI.** Loyiha egasi qarori: tz/12 F.1.5 va F.16.18. `ui/PageHeader` endi faqat amallar va tablar qatori; sahifa nomi faqat TopBar'da (yo'l faqat ichki sahifada, masalan «Sozlamalar › Kompaniya»). Uchta agent (Tozalovchi-A/B/C) hamma sahifadan tavsif, yo'riq va legendalarni olib tashladi, ishlatilmay qolgan uz/ru kalitlarini o'chirdi. Qoldirilganlar: tasdiqlash oynasidagi oqibat gaplari, xato va bo'sh holat satrlari, `title` tooltip'lari, «Namuna ma'lumot» belgisi, Sozlamalar qidiruvi uchun yashirin bo'lim tavsiflari. Tekshiruv: web 1578 test, typecheck, lint, i18n, build, size toza; brauzerda ko'rildi.

- **23.12 (davom 2–3): F8, F10, F11, F12, backend qoldiqlari, deploy va dizayn asosi — TUGADI.** 6 agent parallel ishladi (Quruvchi-F8/F10/F11/F12, Backend-qoldiq, Deploychi), keyin Dizayn-auditor (`docs/dizayn-tizimi.md`) va Dizaynchi-asos (B0–B2: Inter, palitra, ui komponentlar). Hammasi mazmun bo'yicha commit qilindi. Bundle 257 → 196 KB (yuqori panel sxemalari lazy). TZ «Qarorlar»i yozildi (Tahrirchi-Qarorlar; tz/06–12).
- **23.12 (davom 4): telefonda pastki tab panel** (loyiha egasi qarori, F.16.23): 4 bo'lim + «Yana», lazy.
- **23.12 (davom 5): dizayn B3 boshlandi** (foydalanuvchi: «haqiqiy CRM'lardek, shablon emas, sodda va chiroyli»). Avval tadqiqot: **Tadqiqotchi** (Opus) — Pipedrive, HubSpot, Attio, Kommo, Bitrix24 va boshqalar → `docs/dizayn-tadqiqot.md`; **Ko'zdan kechiruvchi** (Sonnet) — hamma sahifalar kompyuter/telefon skrinshotlari → `docs/dizayn-audit-sahifalar.md`. Ikkalasi tugadi. Endi 6 agent parallel (umumiy brif `/tmp/.../b3-umumiy.md`, qarorlar tz/12 F.16.24): **Dizaynchi-UI** (Opus; `ui/`, `app/` qobiq, telefon varaq/FAB/jadval kartochka), **Dizaynchi-Doska** (Opus; deals, conversations), **Dizaynchi-Mijoz** (Opus; clients, tasks), **Dizaynchi-Sotuv** (Opus; orders, payments, products), **Dizaynchi-Panel** (Opus; dashboard, analytics, staff), **Dizaynchi-Sozlama** (Sonnet; settings, auth, automation, integrations, shop). Commit qilmaydi.
- **23.12 (davom 6): dizayn B3 — TUGADI.** 6 agent sahifalarni qayta qurdi (6 commit). Tekshiruv: web 1667 test 2 marta, typecheck, lint (0 xato), i18n, prettier toza; JS 196.8/200, CSS 11.7/12, forma 98.2/100, do'kon 132.7/140. Brauzerda kompyuter va telefon, yorug' va qorong'i.
- **23.12 (davom 7): B4–B5 boshlandi** (foydalanuvchi: «ha»). Agentlar: **Ko'chiruvchi** (Sonnet) — eski `ui` variantlarini feature'lardan almashtirib, `ui/` dan o'chiradi; **Jamlovchi** (Sonnet) — `GET /orders`, `/receipts` ga `summary {count,totalUzs}` + filtr qatorida «Jami», payments variantlari; test bazasi `azauto_jam_test`, Redis 6; **Sayqalchi** (Opus) — telefonda «Orqaga» varaqni yopadi, qorong'i tema, axe testlari. Commit qilmaydi.
- **23.12 (davom 8): B4–B5 TUGADI** (3 commit: summary «Jami», telefonda «Orqaga», axe testlari, eski ui variantlari o'chirildi; api 946×2, web 1683). Chop etish lokal sinaldi: `PDF_CHROMIUM_PATH` `.env` ga (nix chromium), narx-list PDF tayyor. Manbada sotuv cheki (kassa/nakladnoy) yo'q — chop etiladigan chek qilinmaydi.
- **23.12 (davom 9): B6 effektlar boshlandi** (foydalanuvchi: «chiroyli, zamonaviy, yoqimli effektlar, shablon emas»). Brif `/tmp/.../b6-effekt.md`. **Harakatchi-UI** (Opus; ui/, app/, dashboard CountUp), **Harakatchi-Sahifa** (Opus; features). Byudjet: JS 197.3/200, CSS 11.7/12.
- **B3 dumi va B4–B5 rejasi (eski)**: eski `ui` variantlari hali ishlatiladi (Button `soft`/`danger-soft` ~20 joy, Badge `outline` 4, Section `icon` 3, Tabs `pills` 2, PageTabs `icon` 1) — ko'chirib, keyin o'chirish; telefonda «Orqaga» varaqni yopsin (tarix bilan); qorong'i tema va axe tekshiruvi; buyurtma/cheklar uchun `totalUzs` (filtr qatoridagi «Jami»).
- **Reja (eski): dizayn B3–B5**: feature'larni yangi `ui/` ga o'tkazish (tab→Segmented, eski variantlar, ichki sarlavhalar), telefonda kartochka/bottom-sheet, qorong'i tema va axe.

## Modullar
| Modul | TZ | Backend | Frontend |
|---|---|---|---|
| 0 Asos (auth, xodimlar, rollar, sozlamalar, audit) | tz/02 | ✅ | ✅ F1 |
| 1 Mijozlar va lidlar | tz/03 | ✅ | ✅ F2–F4 |
| 2 Suhbatlar | tz/04 | ✅ | ✅ F5 |
| 3 Vazifalar va bildirishnomalar | tz/05 | ✅ | ✅ F6 |
| 4 Sotuv | tz/06 | ✅ | ✅ F7 (qoldiqlar pastda) |
| 5 Xodimlar (jadval, davomat, oylik) | tz/07 | ✅ | ✅ F8 |
| 6 Avtomatika | tz/08 | ✅ | ✅ F11 |
| 7 Analitika, zaxira, import, chop etish | tz/09 | ✅ | ✅ F10 |
| 8 Mobil do'kon | tz/10 | ✅ | ✅ F11 |
| 9 Integratsiyalar | tz/11 | ✅ (Payme/Click olib tashlangan) | ✅ F12 (haqiqiy kalitlar bilan sinalmagan) |

Olib tashlangan (loyiha egasi qarori): pochta hisoblash, katalog (FMSI), kuryer va usta (16.12); Payme va Click (18.12).

Tekshiruv natijasi (23.12, F8–F12 dan keyin): typecheck, lint (0 xato), format, i18n toza; api 944 (+2 skip) — 2 marta, shared 13, web 1653; deadlock 0; build va size byudjetda (JS 196.1/200, CSS 11.9/12, do'kon 132/140).
Avvalgi (birlashtirishdan keyin): typecheck, lint (0 xato), format toza; testlar 1 marta: api 932 (+2 skip), shared 13, web 1578 — hammasi o'tdi; deadlock 0. 2-yurgizish va web `build`/`size` — `main` dan oldin.
Jonli sinov (23.12): API + worker + web ishga tushirildi, headless Chromium'da kirish va 10 ta sahifa ochildi (ish stoli, savdo, inbox, vazifalar, buyurtmalar, to'lovlar, xodimlar, analitika, sozlamalar). API orqali yozish oqimi o'tdi: test kanalidan lid, xabar yuborish, vazifa, tovar va qoldiq, buyurtma. `azauto_dev` da foydalanuvchi yo'q edi: `db:seed` va `create-admin` (login `admin`) qilindi, sinov ma'lumotlari qo'shildi.

## Keyingi (taklif qilingan tartib)
1. **`main` ga chiqarish:** `miraziz` → `main` (`origin/main` hali 2-modul darajasida). Oldidan: testlar 2 marta, `pnpm --filter @azauto/web build`, API + web ni ishga tushirib brauzerda asosiy oqimlar. **Push qilishdan oldin to'xtab hisobot.**
2. **Ochiq qarorlar** (pastda) — loyiha egasi hal qiladi.
3. **Dizayn B3–B5** (`docs/dizayn-tizimi.md`).
4. Haqiqiy integratsiya kalitlari bilan sinov (Telegram, Meta, SMS, AI, STT, telefoniya); serverda `docker build`.

## Ochiq
**Loyiha egasi qarori kerak:**
- «Tovar bazasi» sahifasi (`/products`): API bor (`products.manage`), lekin tz/12 F.8.2 da yo'l yo'q; frontendda namuna ma'lumotda turibdi. Mijoz kartasidagi «Tovarlar» paneli ham.
- `getReconciliation`: dona va `NEW` buyurtmalar qarzga qo'shiladimi.
- TZ'da yo'q cheklovlar (manbada yo'q): import 1M qator, katak 5000 belgi, sarlavha 300; do'konga rate limit.

**Backend ↔ frontend (endi o'zimiz tuzatamiz):**
- Javob sxemalari endi `packages/shared/src/responses-*.ts` da (sales, staff, analytics, automation, shop, integrations); eski modullarning bir qismi hali `features/*/types.ts` da.
- F7 dan qolgan (TZ'da bor): «Xaridlar»dan «Buyurtmaga o'tkazish», «+ Sotuv summasini kiritish», mijoz kartasi `headerActions`, `board/:stage` sahifalash.
- Qolgan 38 ta eski so'rov: `docs/frontend-sorovlar.md` (javoblar `docs/frontend-sorovlar-javob.md`).

**TZ «Qarorlar»iga yozilmagan:**
- tz/11 da tekshirilmagan bandlar: STT balans maydonlari, `tg-worker` alohida jarayon, 🎯 faqat DONE — kod bilan solishtirish.
- 8-modul: `ai.limits` 60/150 va boshqalar → tz/10. 5-modul ochiq savollar (rol versiyada saqlanmaydi; GPS va `X-User-Action` ga ishonish) — eski jurnal 6-band.
- Protokol tafsilotlarini haqiqiy hujjat bilan solishtirish (Eskiz, Aisha, MTProto).

**Texnik:**
- Beqaror testlar: web `shop/storefront.test.tsx` (optom narxi, bir marta yiqildi); `notifications.test.ts` «bir mijozdan 5 ta xabar»; web `settings/lists.test` fokus testi.
- Web lint: 5 ogohlantirish (`useVirtualizer` va boshqalar), xato yo'q.
- F11: `shop.enabled` yoqilgan holda do'kon jonli sinalmadi; qoida `stats` endpointi ishlatilmagan.
- F12: telefon raqamlari yonidagi 📞 faqat mijoz kartasi sarlavhasida (ro'yxat va doskada slot yo'q).
- `form.html`/`shop.html` `theme-color` eski; `features/payments/ULASH.md` eskirgan.
- Serverda Chromium kerak (PDF chop etish). Meta App Review arizasini erta topshirish (1–4 hafta).
- `worktree-agent-a6430b7fdc8fa99ca` branchi saqlangan: unda olib tashlangan kuryer/usta/katalog kodi (arxiv, birlashtirilmaydi).

## Ish tartibi (har modul / bosqich)
1. Quruvchi agentga TZ, shartnoma (S.x) va mavjud kod naqshlari beriladi; alohida worktree, baza va Redis indeksi. Agent commit qilmaydi.
2. Mustaqil tekshiruvchi (TZ bilan solishtirish) → tuzatuvchi.
3. Asosiy sessiya: `pnpm typecheck && lint && format:check && test` (test 2 marta), `pg.log` da deadlock yo'q. Frontend uchun qo'shimcha `i18n:check`, `build`, `size`.
4. Qulf qoidasi (tz/04, 33–34-qarorlar): bitta mijoz qatorlariga yozadigan tranzaksiya avval `lockClient` oladi; tartib `Client` → `Deal` → `Conversation`.
5. Mazmun bo'yicha commitlar, push, `HOLAT.md` va sessiya jurnali, foydalanuvchiga qisqa hisobot.
