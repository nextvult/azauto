# 4-modul. Sotuv: tovarlar, dona va optom buyurtma, to'lov, nasiya, qoldiq, takliflar

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../04-sotuv-katalog-yetkazish.md` (1, 2, 3, 8, 9 va «Aniq bo'lmay qolgan» bo'limlari), `../02-lidlar-mijozlar.md` (2.3, 6.6, 6.10, 8.7), `../01-umumiy-rollar-sozlamalar.md` (2.2, 3.1), `../05-xodimlar-oylik-vazifalar.md` (5.1).
Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, segment, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz va murojaat: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 4.1. Maqsad va chegara

**Kiradi:**
- tovar bazasi: tovar, brend, tovar turi, birlik, narxlar va narx turlari, tannarx (faqat admin), omborlar bo'yicha qoldiq, bron, mos mashinalar;
- admin uchun tovarni qo'lda kiritish va CSV import;
- valyuta kursi va uni buyurtmada qotirish;
- dona buyurtma: yaratish, holatlar, «Mijozga berildi», bekor qilish;
- sotuvdan keyingi eslatma vazifasini qo'yish (3-modul servisi orqali);
- optom buyurtma (ro'yxat), nasiya (qarz) va 5 bosqichli optom doskasi;
- to'lov qatorlari, chegirma va nasiya hisobi;
- online to'lov hisobi (`Invoice`) va uning holatlari;
- to'lov cheklari va «To'lovlar» sahifasi;
- takliflar (savat);
- prays-list (PDF va Excel, worker'da);
- qo'shib sotish (manbadagi «svecha taklifi»ning umumiy va sozlanadigan shakli);
- pochta narxini hisoblash sahifasi;
- mijoz kartasidagi «Xaridlar» tab va `Client.purchasesCount` / `purchasesSumUzs`;
- 1-modul bilan bog'lanish: `deal.won`, merge hook, murojaatni «Sotildi»ga o'tkazish.

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Kross-katalog (FMSI, MONAER, SP, XL, OE, zavod katalogi, kartochkalar) | 8-modul. U shu moduldagi `Product` jadvalini o'qiydi |
| Kuryer, yetkazish yozuvlari, zonalar, kuryer naqd puli | 8-modul. Bu modul faqat hodisa va `getDeliveryContext()` beradi (4.17.5) |
| Usta ishlari | 8-modul |
| Vazifa yaratish va yopish | 3-modul. Bu modul faqat uning servisini chaqiradi (4.8.6) |
| Oylik va sotuvdan ulush hisobi | 5-modul. Bu modul kerakli maydonlarni beradi (4.17.4) |
| «Buyurtma berildi» avto-SMS | 6-modul: `order_delivered_sms` qoidasi (`order.delivered` hodisasini tinglaydi), SMS turi `ORDER_DELIVERED`, standart o'chiq |
| Svecha statistikasi va 19:30 hisoboti, analitika | 6 va 7-modul. Bu modul so'rov servisini beradi (4.14.6) |
| Chatga xabar yozish, ichki izoh, fayl saqlash | 2-modul |
| 1C sinxroni, Payme va Click adapterlari, chekni AI bilan o'qish, AI bilan ro'yxatni tushunish | 9-modul. Bu yerda faqat interfeys va servis kirish nuqtalari |
| Mijozlar uchun mobil do'kon | 8-modul (standart o'chiq). Bu modul `orders.createExternal`, `getClientBalance`, `getReconciliation` va `productLookup` beradi (4.17.8) |
| Ombor dasturi | Loyihaga kirmaydi (0.13, 4-qaror) |

## 4.2. Asosiy tushunchalar va o'zgarmas qoidalar

4.2.1. **Buyurtma** (`Order`) — mijozga tovar sotishning bitta hujjati. Har buyurtma bitta mijozga va bitta segmentga tegishli. Segment yaratilgan paytdagi `ctx.segment` (0.4.2) bo'ladi va keyin o'zgarmaydi: mijoz boshqa segmentga o'tsa ham eski buyurtmalari o'z segmentida qoladi.

4.2.2. **Buyurtma turi** (`kind`):
| `kind` | Ma'nosi |
|---|---|
| `STANDARD` | CRM'da xodim yaratgan dona yoki optom buyurtma |
| `MANUAL` | Qo'lda «Sotildi» bosilib, summa yozilganda yaratiladigan buyurtma (4.17.1). Tovar qatorlari yo'q |
| `EXTERNAL` | Tashqi tizimdan (1C, Ombor) 9-modul orqali kelgan buyurtma |

4.2.3. **Holat** (`status`):
| `status` | Ekranda | Ma'nosi |
|---|---|---|
| `NEW` | Jarayonda | Yaratilgan, hali tasdiqlanmagan |
| `CONFIRMED` | Jarayonda (bron) | Tasdiqlangan, tovar bron qilingan. CRM ichida bu holat faqat tashqi tizim tasdiqlaganda qoladi (4.8.4) |
| `DELIVERED` | Berildi | Mijozga topshirilgan |
| `CANCELLED` | Bekor qilindi | Bekor qilingan. Ro'yxat, sanoq va hisobotlarda hisobga olinmaydi |

Manbadagi «Yuborilmadi» holati serverda **yo'q**. Bu brauzerdagi navbat: internet yo'q paytda buyurtma brauzerda saqlanadi va aloqa tiklangach o'sha `Idempotency-Key` bilan qayta yuboriladi (4.8.1). Server uni hech qachon ko'rmaydi, shuning uchun bazada holat sifatida saqlash shart emas.

4.2.4. **Buyurtma raqami** `Order.number` (`Int`, sequence, noyob, o'zgarmaydi). Ekranda `Setting orders.numberPrefix` + raqam (standart `Z1234`). Qidiruvda `Z1234`, `z1234` va `1234` bir xil topiladi.

4.2.5. **Sotuvchi** `Order.sellerId`: buyurtmani yaratgan xodim. Yaratuvchi xodim bo'lmasa (tizim, integratsiya), mijozning mas'uli (`Client.ownerId`). Ikkalasi ham bo'lmasa `null`, ekranda «Do'kon». Sotuvchi keyin o'zgarmaydi.

4.2.6. **Narx qotiriladi.** Buyurtma qatoriga tushgan narx, brend, nom va tannarx yaratilgan paytdagi qiymat sifatida qatorda saqlanadi (snapshot). Tovar keyin o'zgarsa yoki o'chirilsa, buyurtma o'zgarmaydi.

4.2.7. **Kurs qotiriladi.** Buyurtma yaratilganda joriy kurs (4.4) `Order.rate`ga yoziladi va hech qachon o'zgarmaydi. Kursni so'rov tanasidan olib bo'lmaydi.

4.2.8. **Pul va son.** Pul `Decimal(14,2)`, kurs `Decimal(14,4)`, tovar soni `Decimal(14,3)` (A.4.5). Yaxlitlash qoidasi 4.7.1 da.

4.2.9. **Buyurtma tarkibini o'zgartirib bo'lmaydi.** Yaratilgandan keyin tovar qatorlari va narxlar o'zgarmaydi (manbada tahrirlash yo'q). Xato buyurtma bekor qilinadi va yangisi yaratiladi. Faqat `note` va `vehicleId` tahrirlanadi (4.8.8).

## 4.3. Ko'rish huquqi

Hamma so'rovlar joriy segment bo'yicha filtrlanadi (0.4). O'chirilgan (savatdagi) mijozning buyurtmalari ro'yxatlarda ko'rinmaydi.

| Joy | Admin | Operator | Optom menejer |
|---|---|---|---|
| «Buyurtmalar» ro'yxati | Hammasi, sotuvchi filtri bilan | Faqat `sellerId = men` | Optom segmentidagi hammasi |
| Optom doskasi | Hammasi (optom rejimida) | — (segment yo'q) | Hammasi |
| Mijoz kartasidagi «Xaridlar» | Mijozning hamma buyurtmasi | Mijozning hamma buyurtmasi (manba 04, 2.4: «barcha buyurtmalari») | Xuddi shunday |
| Buyurtma oynasi (`GET /orders/:id`) | ✓ | Mijoz kartasini ocha oladigan bo'lsa ✓ (1.5) | ✓ |
| Tannarx | ✓ | — | — |
| «To'lovlar» sahifasi (cheklar) | Segmentdagi hammasi | Segmentdagi hammasi | Segmentdagi hammasi |

4.3.1. Filtr servisda `actor.permissions` bo'yicha qo'yiladi (0.3.4): `orders.readAll` bo'lmasa `sellerId = actor.userId` sharti qo'shiladi.

4.3.2. Tannarx (`costPrice`, `unitCostUzs`) javob sxemasidan **serializer darajasida** olib tashlanadi: `products.costPrice` ruxsati bo'lmasa bu maydonlar javobda umuman bo'lmaydi (null ham emas).

## 4.4. Valyuta va kurs

4.4.1. Jadval `ExchangeRate`: `id`, `rate` (`Decimal(14,4)`, 1 USD necha so'm), `source` (`ONE_C` | `MANUAL`), `effectiveAt`, `createdById?`, `createdAt`.

4.4.2. **Joriy kurs** = `effectiveAt` bo'yicha eng oxirgi yozuv. Yozuv umuman bo'lmasa `Setting company.currency.fallbackRate` (0.7.3) ishlatiladi va `source = "SETTING"` deb qaytadi.

4.4.3. Joriy kurs Redis'da `fx:current` kalitida keshlanadi. Yangi yozuv qo'shilganda kesh bekor qilinadi va `exchange_rate.changed { rate, source, effectiveAt }` hodisasi yuboriladi.

4.4.3.1. **`fx` servisi** (egasi 4-modul, imzolari S.2.7). `RateSource = 'ONE_C' | 'MANUAL' | 'SETTING'`:
- `fx.getCurrentRate(opts?) → { rate, source, effectiveAt }` (yozuv bo'lmasa `source = 'SETTING'`, `effectiveAt = null`);
- `fx.getRateAt(at) → { rate, source, effectiveAt }`;
- `fx.setRate({ rate, source: 'ONE_C' | 'MANUAL' }, actor, opts?) → { changed }`.
Iste'molchilar: 4 (buyurtma), 5 (oylik; admin «Dollar kursi» maydoni `fx.setRate` `MANUAL` yozadi), 7 (analitika), 8 (do'kon narxi), 9 (1C yozadi).

4.4.4. Qoidalar:
- `rate` 1 dan 1 000 000 gacha, 4 xonagacha. Aks holda `400 RATE_INVALID`.
- 1C ulangan bo'lsa, 9-modul `fx.setRate({ rate, source: 'ONE_C' }, actor)` servisini chaqiradi. Kurs o'zgarmagan bo'lsa yangi yozuv qo'shilmaydi (`changed = false`).
- Admin kursni qo'lda kiritishi mumkin (`MANUAL`). Manbada kurs faqat 1C'dan keladi; 1C o'chiq bo'lsa kurs qotib qoladi. Bizda admin uni yangilay oladi, chunki 1C ulanmagan mijozda boshqa yo'l yo'q.

4.4.5. API:
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/exchange-rates/current` | `products.read` | `{ rate, source, effectiveAt }` |
| `GET /api/v1/exchange-rates?cursor=` | `products.manage` | Tarix |
| `POST /api/v1/exchange-rates` | `products.manage` **yoki** `payroll.manage` | `{ rate }` (`source = MANUAL`). Audit: `exchange_rate.create` |

## 4.5. Tovar bazasi

### 4.5.1. Ma'lumotnomalar
| Jadval | Maydonlar | Qoida |
|---|---|---|
| `Brand` | `id`, `name`, `isActive`, `createdAt` | `name` saqlashda `trim` va katta harf (manba 01, 4.6). Noyob. 5-modul brend foizini `brandId` bo'yicha saqlaydi |
| `ProductCategory` | `id`, `name`, `position`, `isActive` | «Tovar turi» (kolodka, disk, svecha…). Noyob nom. Qo'shib sotish (4.14) va eslatma kunlari (4.8.6) shunga tayanadi |
| `Warehouse` | `id`, `code`, `name`, `position`, `isActive`, `isDefaultRetail`, `isDefaultWholesale` | `code` noyob, `[A-Z0-9_]{1,20}`. Har segment uchun aynan bitta standart ombor bo'ladi |

4.5.1.1. Ombor nomlari (Magazin, Indeks, Sklad, Yunusobod) kompaniyaga xos, kodga yozilmaydi. Seed bitta ombor yaratadi: `MAIN`, «Asosiy ombor», ikkala segment uchun standart. Kompaniya o'z omborlarini sozlamada qo'shadi.

4.5.1.2. Ombor o'chirilmaydi, faqat `isActive = false` qilinadi. Qoldig'i bor omborni faolsizlantirish → `409 WAREHOUSE_NOT_EMPTY`. Standart omborni faolsizlantirish → `409 WAREHOUSE_DEFAULT_REQUIRED`.

### 4.5.2. `Product`
| Maydon | Tur | Qoida |
|---|---|---|
| `id` | uuid v7 | |
| `code` | string 1–50 | Tovar kodi. Noyob (o'chirilmaganlar orasida). 1C kodi yoki admin kiritgani |
| `catalogNumber` | string? 1–50 | Katalog raqami (artikul) |
| `name` | string 1–300 | Majburiy |
| `fullName` | string? | |
| `brandId` | uuid? | |
| `categoryId` | uuid? | Tovar turi |
| `quality` | string? 1–100 | Sifat / partiya. Filtr shu bo'yicha |
| `unit` | string 1–20 | O'lchov birligi, standart `"dona"` |
| `manufacturer`, `model`, `color`, `characteristics`, `description` | string? | Ma'lumot uchun |
| `imageUrl` | string? | |
| `retailPrice` | Decimal? (UZS) | Chakana narx |
| `retailSalePrice` | Decimal? (UZS) | Chegirmali chakana narx (1C beradi) |
| `wholesalePriceUsd` | Decimal? (USD) | Optom narx |
| `costPrice` | Decimal? | Tannarx. Faqat `products.costPrice` bilan ko'rinadi |
| `costCurrency` | `UZS` / `USD` | Standart `UZS` |
| `stockTotal` | Decimal(14,3) | Denormallashtirilgan: Σ `ProductStock.quantity`. Faqat qoldiq servisi yangilaydi |
| `reservedTotal` | Decimal(14,3) | Denormallashtirilgan: Σ `ProductStock.reserved` |
| `isHidden` | bool | Yashirin tovar hech qayerda (qidiruv, prays, buyurtma) chiqmaydi. Faqat admin tovar boshqaruvida ko'rinadi |
| `source` | `MANUAL` / `CSV` / `ONE_C` | Qayerdan kelgan |
| `externalId` | string? | 1C ID. `(source, externalId)` noyob |
| `searchText` | text | 4.5.6 |
| `codeKey` | text | `code`, `catalogNumber` normallashtirilgan holda (bo'shliq, tire, nuqta olib tashlangan, katta harf), bo'shliq bilan qo'shilgan |
| `catalogNormalized` | string? | `normalizeCode(catalogNumber)` (`packages/shared/catalog.ts`). `catalogNumber` o'zgarganda servis qayta hisoblaydi. 8-modul kross-katalog shu bo'yicha aniq solishtiradi. Indeks: `text_pattern_ops` |
| `createdAt`, `updatedAt`, `deletedAt?`, `version` | | Yumshoq o'chirish |

4.5.2.1. **Boshqa narx turlari** — `ProductPrice`: `productId`, `priceTypeCode`, `amount`, `currency`. `(productId, priceTypeCode)` noyob. Narx turlari ro'yxati `Setting wholesale.priceTypes`da (1.18). Bu modul shu kalit elementlari sxemasini aniqlaydi: `{ code: string, name: string, currency: "UZS" | "USD" }`.

4.5.2.2. **Qoldiq** — `ProductStock`: `productId`, `warehouseId`, `quantity` (≥ 0), `reserved` (≥ 0, `≤ quantity`). Birlamchi kalit `(productId, warehouseId)`. Ikkala cheklov bazada `CHECK` bilan majburlanadi.

4.5.2.3. **Jami qoldiq** = Σ hamma omborlardagi `quantity`. Manbada jami qoldiq alohida raqam bo'lib, ombor qoldig'i bilan mos kelmay qolishi mumkin edi. Bizda u har doim yig'indi, shuning uchun farq paydo bo'lmaydi. `stockTotal` va `reservedTotal` faqat tez saralash uchun saqlanadi va qoldiq o'zgargan tranzaksiyaning o'zida qayta hisoblanadi.

4.5.2.4. **Sotishga yaroqli qoldiq** `available = stockTotal − reservedTotal` (manba 8.3).

4.5.2.5. **Mos mashinalar** — `ProductFit`: `id`, `productId`, `vehicleModelId?` (1-moduldagi `VehicleModel`), `rawName` (manbadan kelgan matn, masalan «Chevrolet Cobalt 2013+»).
- Manbada moslik mashina **nomini matn bo'yicha** solishtirib topiladi. Bu ishonchsiz: yozuvdagi kichik farq mos tovarni yo'qotadi. Bizda moslik `vehicleModelId` orqali bo'ladi. `rawName` faqat ko'rsatish va qidiruv uchun.
- Import va 1C sinxronida `rawName` 1-modulning `resolveVehicleModel(text, { create: true })` servisi bilan `VehicleModel`ga bog'lanadi. Bog'lanmagan qator `vehicleModelId = null` bilan saqlanadi, ko'rinadi, lekin «Mos» belgisini bermaydi.
- Mijoz mashinasi (`ClientVehicle.model`) `resolveVehicleModel(text, { create: false })` bilan modelga aylantiriladi. Natija 10 daqiqa Redis'da keshlanadi.

4.5.2.6. **Qoldiq jurnali** — `StockMovement`: `id`, `productId`, `warehouseId`, `type`, `quantityDelta`, `reservedDelta`, `orderId?`, `actorId?`, `note?`, `createdAt`.
| `type` | Qachon |
|---|---|
| `SALE` | «Mijozga berildi»da qoldiq kamayadi |
| `RESERVE` / `RELEASE` | Bron qo'yish va olish (4.8.4) |
| `ADJUSTMENT` | Admin qoldiqni qo'lda o'zgartirdi |
| `IMPORT` | CSV import |
| `SYNC` | 1C sinxroni (faqat o'zgargan qatorlar yoziladi) |

Qoldiqni o'zgartiradigan hamma kod bitta servisdan o'tadi: `stock.apply(tx, movements[])`. U `ProductStock`ni o'zgartiradi, jurnalga yozadi va `Product.stockTotal`/`reservedTotal`ni qayta hisoblaydi. Boshqa joyda `ProductStock`ga to'g'ridan-to'g'ri yozish taqiqlanadi.

### 4.5.3. Tovarni boshqarish (admin)
Manbada tovar faqat 1C'dan keladi va qo'lda qo'shish yo'q. 1C ulanmagan mijozda tovar bazasi bo'sh qolmasligi uchun admin qo'lda va CSV bilan kirita oladi. 1C ham shu jadvalga yozadi (4.17.6).

| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `POST /api/v1/products` | `products.manage` | Yaratish. `source = MANUAL`. Brend nomi berilsa, yo'q bo'lsa yaratiladi |
| `PATCH /api/v1/products/:id` | `products.manage` | Tahrirlash, `version` bilan. `ONE_C` tovarini ham tahrirlasa bo'ladi, lekin keyingi sinxron 1C maydonlarini qayta yozadi (javobda `warning: "SYNC_OVERWRITES"`) |
| `DELETE /api/v1/products/:id` | `products.manage` | Yumshoq o'chirish. Buyurtmalardagi snapshot o'zgarmaydi |
| `PUT /api/v1/products/:id/stock` | `products.manage` | `{ items: [{ warehouseId, quantity }], note? }`. Yangi qiymat `reserved`dan kam bo'lsa → `409 STOCK_BELOW_RESERVED`. Jurnalda `ADJUSTMENT` |
| `GET/POST /api/v1/brands`, `PATCH /api/v1/brands/:id` | o'qish `products.read`, yozish `products.manage` | |
| `GET /api/v1/product-categories`, `PUT /api/v1/product-categories` | o'qish `products.read`, yozish `products.manage` | Butun ro'yxat bitta tranzaksiyada (1.3.5 dagidek) |
| `GET /api/v1/warehouses`, `PUT /api/v1/warehouses` | o'qish `products.read`, yozish `products.manage` | Xuddi shunday. 4.5.1.2 qoidalari bilan |

Hamma yozish amallari auditga tushadi (`product.create`, `product.update`, `product.delete`, `stock.adjust`, `warehouse.update`). `costPrice` o'zgarishi ham yoziladi.

### 4.5.4. CSV import
Import mexanizmi 7-modulniki (`DataJob`, 7.9). 4-modul faqat handler spetsifikatsiyasini beradi: `registerDataEntity({ entity: 'PRODUCTS', importPermission: 'products.manage', exportPermission: 'products.manage', … })` (S.2.9). Fayl yuklash, `dryRun`, ikki bosqichli tasdiq, ish holati va xatolar hisoboti 7-modul API'sida; bu yerda o'z `POST /products/import`, `GET /products/import/:jobId` yo'llari va `ProductImportJob` jadvali yo'q.
- Cheklov: CSV ≤ 10 MB, ≤ 50 000 qator. Xatolar hisobotida 1000 tagacha: `{ row, field, code }`. Tugaganda import tugagani haqidagi xabar 7-modulning `data.job_finished` hodisasi bilan keladi (`products.import_finished` yo'q).
- Yozilgan tovarlarda `source = CSV`.
- Kodlash UTF-8 (BOM bo'lsa ham). Ajratgich birinchi qatordan aniqlanadi: `,` yoki `;`.
- **Ustunlar** (sarlavha nomlari qat'iy; tartib ixtiyoriy):

| Ustun | Majburiy | Izoh |
|---|---|---|
| `code` | ✓ | Kalit. Shu kodli tovar bor bo'lsa yangilanadi, yo'q bo'lsa yaratiladi |
| `name` | yangi tovar uchun ✓ | |
| `catalogNumber`, `brand`, `category`, `quality`, `unit`, `description` | — | `brand` va `category` nomi bo'yicha topiladi, yo'q bo'lsa yaratiladi |
| `retailPrice`, `retailSalePrice`, `wholesalePriceUsd`, `costPrice` | — | Nuqta yoki vergul bilan kasr. Bo'sh katak — o'zgartirilmaydi |
| `price:<turKodi>` | — | `wholesale.priceTypes`dagi tur. Noma'lum tur → qator xatosi `PRICE_TYPE_UNKNOWN` |
| `stock:<omborKodi>` | — | Ombordagi qoldiq (absolyut qiymat). Noma'lum ombor → `WAREHOUSE_UNKNOWN` |
| `fits` | — | Mos mashinalar, `;` bilan ajratilgan. Berilsa, ro'yxat to'liq almashtiriladi |
| `hidden` | — | `1`/`0`, `true`/`false` |

- Har 500 qator bitta tranzaksiyada yoziladi. Xato qator o'tkazib yuboriladi, qolganlari yoziladi. `dryRun = true` bo'lsa hech narsa yozilmaydi, faqat hisobot qaytadi.
- `ONE_C` tovarini CSV bilan yangilash mumkin, `source` o'zgarmaydi.
- Natija auditga bitta yozuv bilan tushadi: `product.import { jobId, created, updated }`.

### 4.5.5. Tovar qidiruvi — `GET /api/v1/products`
Ruxsat `products.read`. Parametrlar:
| Parametr | Ma'nosi |
|---|---|
| `q` | Matn (≥ 2 belgi). 4.5.6 bo'yicha |
| `brandId`, `quality`, `categoryId` | Filtrlar |
| `fitVehicleModelId` | «Marka → Model» tanlagichidan: faqat shu modelga mos tovarlar. `q` berilsa e'tiborga olinmaydi (manba 2.2, 2-qadam) |
| `clientVehicleId` | Mijoz mashinasi: mos tovarlar yuqoriga chiqadi va `fits: true` belgisi oladi. Filtrlamaydi |
| `inStock` | `true` bo'lsa faqat `available > 0` |
| `clientId` | Narx shu mijoz uchun hisoblanadi (4.6). Berilmasa segment bo'yicha standart narx |
| `cursor`, `limit` | 1–100, standart 30 |

- Tartib: `fits desc` → `available > 0 desc` → `name asc` → `id`.
- Qator: `id`, `code`, `catalogNumber`, `name`, `brand`, `quality`, `unit`, `imageUrl`, `fitsNames` (4 tagacha + jami soni), `fits`, `stocks: [{ warehouseId, quantity }]`, `available`, `price` (4.6 natijasi: `unitPriceUzs`, `listPriceUzs`, `discountPercent`, `priceUsd?`, `source`), `costPrice` (ruxsat bilan).
- Yashirin va o'chirilgan tovarlar chiqmaydi.

4.5.5.1. `GET /api/v1/products/:id` — to'liq kartochka (barcha narx turlari, mos mashinalar ro'yxati).

4.5.5.2. `GET /api/v1/products/facets?q=&categoryId=` — filtrlar uchun brendlar va sifatlar ro'yxati, har birida soni. Bitta `GROUP BY` so'rov.

4.5.5.3. `GET /api/v1/products/vehicle-tree` — «Marka → Model» plitkalari: `[{ make, models: [{ vehicleModelId, model, imageUrl, productCount }] }]`. Faqat ko'rinadigan tovarlar sanaladi. Natija Redis'da 10 daqiqa keshlanadi va `product.changed` hodisasida bekor qilinadi.

4.5.5.4. `GET /api/v1/products/:id/chat-text?clientId=` — «Chatga» tugmasi uchun matn: brend, nom, narx (mijozga tegishli narx, 4.6). Matn shabloni `Setting products.chatText` (mijoz tili bo'yicha).

### 4.5.6. Qidiruv indeksi
- `Product.searchText` = nom, to'liq nom, brend nomi, kod, katalog raqami, sifat va hamma `ProductFit.rawName`. Kichik harf, kirill → lotin (1.13.2 dagi funksiya).
- `Product.codeKey` = kod va katalog raqami: bo'shliq, tire, nuqta, `/` olib tashlanadi, katta harf (manba 7.2: «bo'shliq, tire, nuqta farqiga e'tibor bermaydi»).
- So'rov ham shunday normallashtiriladi. Shart: `searchText ILIKE '%q%'` yoki `codeKey ILIKE '%Q%'` (Q — kod sifatida normallashtirilgan). Ikkala ustunga `pg_trgm` GIN indeksi.
- Ko'p so'zli so'rovda har so'z alohida `AND` bilan qo'yiladi («cobalt old» → ikkala so'z ham bo'lishi kerak).
- `searchText` va `codeKey` tovar, brend nomi yoki mos mashinalar o'zgarganda servis tomonidan qayta hisoblanadi.

## 4.6. Narx qoidalari

4.6.1. **Dona (chakana) narx** — `retailPriceFor(product)`:
- `retailSalePrice > 0` va `retailSalePrice < retailPrice` bo'lsa: `unitPriceUzs = retailSalePrice`, `listPriceUzs = retailPrice`, `discountPercent = round0((retailPrice − retailSalePrice) ÷ retailPrice × 100)`. Ro'yxatda eski narx chizilgan va «−N%» ko'rinadi (manba 2.2).
- Aks holda `unitPriceUzs = listPriceUzs = retailPrice`, `discountPercent = 0`.
- `retailPrice` yo'q yoki 0 bo'lsa → tovarni buyurtmaga qo'shib bo'lmaydi: `400 PRODUCT_NO_PRICE`.

4.6.2. **Optom narx** — `wholesalePriceFor(product, client, rate)` (manba 3.1, 3-qadam):
1. Mijozning narx turi (`ClientWholesaleProfile.priceType`) bo'yicha `ProductPrice` bor bo'lsa — o'sha (`source = PRICE_TYPE`);
2. aks holda `wholesalePriceUsd` (`source = WHOLESALE`);
3. u ham bo'lmasa — dona narx 4.6.1 (`source = RETAIL`).
- USD narx so'mga: `unitPriceUzs = r2(priceUsd × rate)`. Asl qiymat `priceOriginal` va `priceCurrency` qatorda saqlanadi.
- Natija chakana narxdan farq qilsa, qatorda `retailPriceUzs` ham qaytadi (ekranda «chakana …»).

4.6.3. Narx har doim **serverda** hisoblanadi. So'rovda narx yuborilmaydi; yuborilsa e'tiborga olinmaydi.

4.6.4. Ekranda dollar ekvivalenti: `priceUsd = r2(unitPriceUzs ÷ rate)`.

## 4.7. To'lov qatorlari va hisob formulalari

### 4.7.1. Yaxlitlash
- `r2(x) = x.toDecimalPlaces(2, ROUND_HALF_UP)`, `r0(x)` — butun songa. Hamma hisob `Decimal` (Prisma Decimal / decimal.js) bilan. `number` ga aylantirish taqiqlanadi.
- Har ko'paytma yoki bo'linmadan keyin darhol `r2` qo'llanadi. Yig'indilar yaxlitlangan qiymatlardan olinadi, shuning uchun qatorlar yig'indisi jamiga doim aynan teng.

### 4.7.2. To'lov qatori — `OrderPayment`
| Maydon | Ma'nosi |
|---|---|
| `method` | To'lov usuli kodi. Qo'lda kiritilganda `Setting orders.paymentMethods`dan; online to'lovda provayder kodi (`PAYME`, `CLICK`); hisob-kitobda `SETTLEMENT` |
| `methodName` | Usul nomi (snapshot, tarix uchun) |
| `currency` | `UZS` / `USD` |
| `amount` | Kiritilgan valyutadagi summa, > 0 |
| `amountUzs` | `currency = USD` bo'lsa `r2(amount × order.rate)`, aks holda `amount` |
| `firmCode?` | «Firma orqali» usulida majburiy, `Setting orders.paymentFirms`dan |
| `source` | `MANUAL` / `ONLINE` / `SETTLEMENT` |
| `status` | `PLANNED` (kiritilgan, hali qabul qilinmagan) / `ACCEPTED` (qabul qilingan) / `VOIDED` (bekor) |
| `invoiceId?` | Online to'lovda |
| `createdById?`, `createdAt`, `acceptedAt?`, `voidedAt?` | |

4.7.2.1. Manbada «qabul qilingan summa» buyurtmaning bitta raqami edi va «Mijozga berildi»da kiritilgan to'lovga **tenglanardi**. Agar online to'lov undan oldin kelgan bo'lsa, u yo'qolib ketardi. Bizda har to'lov alohida qator, qabul qilingan summa esa qabul qilingan qatorlar yig'indisi. Shuning uchun hech bir to'lov ustidan yozilmaydi.

4.7.2.2. Qo'lda kiritilgan qatorlarda bitta usul bir marta bo'ladi (manbadagi 6 ta maydon). Takror usul → `400 VALIDATION_ERROR`.

### 4.7.3. Formulalar (yig'ma)
| Nima | Formula |
|---|---|
| Qator summasi | `lineTotalUzs = r2(quantity × unitPriceUzs)` |
| Buyurtma summasi | `totalUzs = Σ lineTotalUzs`. `MANUAL` buyurtmada `= Deal.wonAmount` |
| Tovar soni | `itemsQuantity = Σ quantity` |
| Dollar ekvivalenti | `totalUsd = r2(totalUzs ÷ rate)` |
| USD to'lov so'mda | `amountUzs = r2(amount × rate)` |
| Kiritilgan to'lov | `paidUzs = Σ amountUzs` (`status ∈ {PLANNED, ACCEPTED}`) |
| Qabul qilingan summa | `acceptedUzs = Σ amountUzs` (`status = ACCEPTED`) |
| Rejadagi (olinadigan) to'lov | `plannedUzs = paidUzs − acceptedUzs` |
| **Chegirma** (dona) | `discountUzs = max(0, totalUzs − paidUzs)`. Alohida maydon emas, hisoblanadi (manba 9) |
| **Nasiya** (optom) | `debtUzs = max(0, totalUzs − acceptedUzs)`. `CANCELLED`da 0 |
| Mijozning nasiyasi | `Σ debtUzs` (mijozning `WHOLESALE`, bekor qilinmagan buyurtmalari) |
| To'lanmagan qism (online) | `unpaidUzs = totalUzs − acceptedUzs`; `≤ 0` bo'lsa hisob standart summasi `totalUzs` (manba 4.1) |
| To'langan ulush (5-modul uchun) | `paidRatio = totalUzs > 0 ? min(1, acceptedUzs ÷ totalUzs) : 0` |
| Ortiqcha to'lov | `overpaidUzs = max(0, acceptedUzs − totalUzs)`. Faqat online to'lovdan paydo bo'lishi mumkin (4.10.6) |
| Sotishga yaroqli qoldiq | `available = stockTotal − reservedTotal` |
| Chek mosligi chegarasi | `tol = max(r2(target × percent ÷ 100), minUzs)`; `Setting payments.receiptMatchTolerance` (standart 1 %, 1000 so'm) |
| Sotuvdan keyingi vazifa muddati | 4.8.6 |
| Pochta narxi | 4.15 |

`paidUzs`, `acceptedUzs`, `totalUzs`, `itemsQuantity` `Order`da denormallashtirilgan holda saqlanadi va to'lov qatori o'zgargan tranzaksiyaning o'zida qayta hisoblanadi (`recalcOrderMoney(tx, orderId)`). `recalcOrderMoney` `Order.updatedAt` ni ham yangilaydi (to'lov va holat o'zgarishi 7-modul analitikasiga shu orqali ko'rinadi). `discountUzs`, `debtUzs`, `totalUsd` saqlanmaydi, so'rovda hisoblanadi.

### 4.7.4. To'lov tekshiruvlari
| Qoida | Dona | Optom | Xato |
|---|---|---|---|
| Usul `orders.paymentMethods` ichida, faol | ✓ | ✓ | `400 ORDER_PAYMENT_METHOD_INVALID` |
| «Firma orqali» usulida firma tanlangan | ✓ | ✓ | `400 ORDER_PAYMENT_FIRM_REQUIRED` |
| Kiritilgan to'lov summadan oshmaydi | ✓ | ✓ | `400 ORDER_PAYMENT_EXCEEDS_TOTAL` |
| Kiritilgan to'lov 0 emas | ✓ | — (to'lov ixtiyoriy) | `400 ORDER_PAYMENT_REQUIRED` |

### 4.7.5. Online to'lov va reja qatorlari
Dona buyurtma hali berilmagan paytda online to'lov kelsa (4.10.6), kiritilgan to'lov jamidan oshib ketishi mumkin. Shunda oshgan qism `PLANNED` qatorlardan ayriladi (manbadagi «naqd qolgan summaga moslanadi» mantiqi):
1. `excess = paidUzs − totalUzs`. `excess ≤ 0` bo'lsa hech narsa qilinmaydi.
2. Avval `CASH` usulidagi `PLANNED` qatordan, keyin boshqa so'mdagi `PLANNED` qatorlardan (`createdAt desc`) `min(qator, excess)` ayriladi. 0 ga tushgan qator `VOIDED` bo'ladi.
3. USD qatorlarga tegilmaydi (kurs tufayli kasr qolmasligi uchun). Shundan keyin ham `excess > 0` qolsa, u ortiqcha to'lov bo'lib qoladi va «Mijozga berildi»da hisobga olinadi (4.8.4, 2-qadam).

## 4.8. Dona buyurtma

### 4.8.1. Yaratish — `POST /api/v1/orders`
Ruxsat `orders.create`. Sarlavha `Idempotency-Key: <uuid>` majburiy (bo'lmasa `400 IDEMPOTENCY_KEY_REQUIRED`).

Tana:
```json
{ "clientId": "…", "vehicleId": "…?", "warehouseId": "…?", "quoteId": "…?", "note": "…?",
  "items": [ { "productId": "…", "quantity": "2" } ],
  "payments": [ { "method": "CASH", "amount": "350000" }, { "method": "FIRM", "amount": "100000", "firmCode": "ALIF" } ] }
```
Bu yo'l dona va optom uchun bitta. Segment `ctx.segment` bo'yicha aniqlanadi; optom farqlari 4.9.1 da.

Tekshiruvlar (dona):
1. Mijoz topiladi, o'chirilmagan, `client.segment = ctx.segment` (aks holda `409 ORDER_CLIENT_SEGMENT_MISMATCH`).
2. Mijozda kamida bitta telefon bor → aks holda `400 ORDER_CLIENT_NO_PHONE` (manba 2.2, 1-qadam).
3. `vehicleId` berilsa, shu mijozniki bo'lishi shart → `400 ORDER_VEHICLE_INVALID`. Berilmasa va mijozda bitta mashina bo'lsa, o'sha qo'yiladi.
4. `items` 1–200 ta. Bir xil `productId` qatorlari bitta qatorga qo'shiladi. `quantity > 0`, 3 xonagacha.
5. Har tovar topilgan, o'chirilmagan va yashirin emas → `400 PRODUCT_HIDDEN` / `404 PRODUCT_NOT_FOUND`. Narxi bor (4.6.1).
6. Har qator `quantity ≤ available` → aks holda `409 ORDER_STOCK_INSUFFICIENT`, `details: { items: [{ productId, requested, available }] }`. Bu tekshiruv qulfsiz bajariladi: yaratishda qoldiq kamaymaydi va bron qilinmaydi (manba 2.2), aniq tekshiruv «Mijozga berildi»da.
7. `warehouseId` berilmasa — `isDefaultRetail` ombor. Faol bo'lishi shart → `400 WAREHOUSE_INVALID`.
8. `payments` berilmasa — bitta qator `CASH = totalUzs` (manba: «hech narsa tegilmasa Naqd to'liq summaga to'laydi»). Berilsa 4.7.4 bo'yicha tekshiriladi.

Saqlash (bitta tranzaksiya):
1. `Order`: `kind = STANDARD`, `status = NEW`, `rate` = joriy kurs, `rateSource`, `sellerId` (4.2.5), `createdById`, `itemsSummary` (4.8.7), summalar.
2. `OrderItem` qatorlari snapshot bilan: `productId`, `productCode`, `catalogNumber`, `name`, `brandId`, `brandName`, `categoryId`, `unit`, `quantity`, `unitPriceUzs`, `listPriceUzs`, `priceSource`, `priceOriginal`, `priceCurrency`, `lineTotalUzs`, `unitCostUzs` (tannarx so'mda, `r2(costPrice × rate)` USD bo'lsa).
3. To'lov qatorlari `status = PLANNED`.
4. Murojaat: 1-modulning `ensureActiveDealForOrder(clientId, { amount: totalUzs }, actor, { tx })` servisi (4.17.2). Natijadagi `dealId` buyurtmaga yoziladi.
5. `quoteId` berilsa, taklif shu mijozniki bo'lishi shart; `Quote.lastOrderId = order.id`.
6. `ClientEvent order.created { orderId, number, totalUzs }`.
7. Commit'dan keyin: `order.created` hodisasi; shu mijozning bog'lanmagan cheklari qayta solishtiriladi (4.11.3).

Javob `201` — to'liq buyurtma (4.8.7). Bir xil `Idempotency-Key` bilan qayta kelgan so'rov (shu xodimdan) yangi buyurtma yaratmaydi va mavjudini `200` bilan qaytaradi. Kalit bir xil, lekin tana boshqa bo'lsa (tana SHA-256 xeshi `requestHash`da saqlanadi) → `409 IDEMPOTENCY_MISMATCH`. Parallel ikki so'rovni `UNIQUE (createdById, idempotencyKey)` indeksi to'xtatadi: ikkinchisi noyoblik xatosidan keyin mavjud buyurtmani o'qib qaytaradi.

### 4.8.2. Oldindan hisob — `POST /api/v1/orders/preview`
Ruxsat `orders.create`. Tana yaratish bilan bir xil, `Idempotency-Key` kerak emas. Hech narsa saqlamaydi. Javob: qatorlar (narx, summa, `available`, `stockOk`), `totalUzs`, `totalUsd`, `rate`, `paidUzs`, `discountUzs` yoki `debtUzs`, `paymentState` (`FULL` | `PARTIAL` | `EXCEEDS` | `EMPTY`) va tekshiruv xatolari ro'yxati. Frontend ostidagi jonli xulosani («✓ To'liq to'landi», «To'landi X · chegirma Y», «To'lov jamidan ko'p») shu bilan ko'rsatadi; mantiq bitta joyda bo'ladi.

### 4.8.3. Holat mashinasi
| Hozirgi holat | Amal | Kim | Yangi holat | Shart |
|---|---|---|---|---|
| — | Yaratish | `orders.create` | `NEW` | 4.8.1 |
| `NEW` | Mijozga berildi | `orders.deliver` | `DELIVERED` | Qoldiq yetadi (4.8.4). Dona |
| `CONFIRMED` | Mijozga berildi | `orders.deliver` | `DELIVERED` | Bron o'zining qoldig'i hisobga olinadi |
| `NEW` | Tashqi tasdiq (9-modul) | tizim | `CONFIRMED` | Qoldiq yetadi, bron qo'yiladi |
| `NEW` / `CONFIRMED` | Bekor qilish | `orders.deliver` | `CANCELLED` | 4.8.5 |
| `NEW` (optom) | «To'landi» bosqichiga o'tkazish | `orders.create` (optom) | `DELIVERED` | 4.9.3 |
| `DELIVERED` (optom) | «To'landi»dan orqaga | `orders.create` (optom) | `NEW` | 4.9.3 |
| `DELIVERED` | Bekor qilish | — | — | `409 ORDER_INVALID_STATUS` |
| `CANCELLED` | har qanday amal | — | — | `409 ORDER_INVALID_STATUS` |

### 4.8.4. «Mijozga berildi» — `POST /api/v1/orders/:id/deliver`
Ruxsat `orders.deliver`. Tana: `{ version, warehouseId?, payments? }`. Faqat `segment = RETAIL` buyurtmada (optom 4.9.3 orqali beriladi) → aks holda `409 ORDER_WRONG_SEGMENT`.

Manbada bu ikki alohida qadam: tasdiqlash (bron) va berish (bronni olish, qoldiqni kamaytirish). Ikkinchi qadam birinchisini darhol bekor qiladi, oraliq holat ekranda ko'rinmaydi. Bizda ikkalasi **bitta tranzaksiyada** bajariladi: natija bir xil, lekin yarmida to'xtab qolgan buyurtma bo'lmaydi.

Ketma-ketlik (bitta tranzaksiya):
1. `SELECT … FOR UPDATE` bilan buyurtma qulflanadi. `version` tekshiriladi (A.5.4). Holat `NEW` yoki `CONFIRMED` bo'lishi shart.
2. `payments` berilsa, `PLANNED` qatorlar shu ro'yxat bilan almashtiriladi. Tekshiruv: 4.7.4 qoidalari; bundan tashqari `plannedUzs ≤ max(0, totalUzs − acceptedUzs)` va `paidUzs > 0`.
3. `warehouseId` berilsa, ombor almashtiriladi (faol bo'lishi shart).
4. Buyurtma qatorlaridagi `(productId, warehouseId)` qoldiq qatorlari `productId` tartibida `FOR UPDATE` bilan qulflanadi (deadlock bo'lmasligi uchun doim bir xil tartib).
5. Har qator uchun: `need = quantity`, `free = stock.quantity − stock.reserved + (CONFIRMED bo'lsa shu buyurtmaning broni)`. Biror qatorda `need > free` bo'lsa → `409 ORDER_STOCK_CHANGED` («Qoldiq o'zgardi — tekshiruv rad etildi»), `details: { items: [{ productId, need, free, byWarehouse: [{ warehouseId, free }] }] }`. Tranzaksiya bekor, hech narsa o'zgarmaydi.
6. Barcha `PLANNED` to'lov qatorlari `ACCEPTED` bo'ladi, `acceptedAt = now`.
7. Qoldiq: `stock.apply` — `SALE` harakati (`quantityDelta = −need`); `CONFIRMED` bo'lsa avval `RELEASE` (`reservedDelta = −need`). Qoldiq nolgacha «kesilmaydi»: 5-qadam manfiy qoldiqni oldindan to'xtatadi.
8. `status = DELIVERED`, `confirmedAt` (bo'sh bo'lsa) va `deliveredAt = now`, `deliveredById`.
9. Murojaat: mijozning faol murojaati `UNSORTED` yoki `OPEN` bo'lsa, 1-modulning `winDealFromOrder(dealId, { orderId, amount: totalUzs }, actor, { tx })` servisi chaqiriladi: `WON`, `needsReply = false`, `closedAt`, `wonAmount`. Bu servis `deal.closed` va `deal.won { manual: false }` hodisalarini yuboradi; 3-modul ochiq «Javob berish» va aloqa vazifalarini yopadi (manba 2.4, 1-qadam).
10. `recalcClientPurchases(tx, clientId)` (4.16.2).
11. Sotuvdan keyingi vazifa (4.8.6), agar `postSaleTaskId` bo'sh bo'lsa.
12. `ClientEvent order.delivered`, audit `order.deliver`.
13. Commit'dan keyin: `order.delivered` hodisasi.

Javob `200` — yangilangan buyurtma. Frontend «Buyurtma berildi deb belgilandi» xabarini ko'rsatadi.

**Tashqi tasdiq** (9-modul, ixtiyoriy): `orders.confirmExternal(orderId, actor, { tx })` — 1–5-qadamlar, keyin `RESERVE` harakati (`reservedDelta = +need`), `status = CONFIRMED`, `confirmedAt`. 5-modul uchun `CONFIRMED` («bron») ham sotuv hisoblanadi.

### 4.8.5. Bekor qilish — `POST /api/v1/orders/:id/cancel`
Ruxsat `orders.deliver` (0.3: «Mijozga berildi, bekor qilish»). Tana `{ reason: string 1–500, version }`.
- Manbada CRM'da bekor qilish tugmasi yo'q, holat faqat tashqi tizimdan kelardi. 0.3-jadvalda esa admin uchun bekor qilish ruxsati bor. Shuning uchun admin `NEW` va `CONFIRMED` buyurtmani bekor qila oladi. `DELIVERED` buyurtma bekor qilinmaydi: bu tovar qaytarish bo'ladi, u Ombor yoki 1C'da yuritiladi.
- Bitta tranzaksiyada:
  - `CONFIRMED` bo'lsa bron olinadi (`RELEASE`);
  - `PLANNED` to'lov qatorlari `VOIDED` bo'ladi. `ACCEPTED` qatorlar tarix uchun qoladi (pul haqiqatda olingan, qaytarish buyurtmadan tashqarida);
  - `NEW`/`PENDING` online hisoblar `CANCELLED` bo'ladi (`cancelReason = ORDER_CANCELLED`);
  - `status = CANCELLED`, `cancelledAt`, `cancelledById`, `cancelReason`;
  - murojaatga tegilmaydi;
  - `ClientEvent order.cancelled`, audit.
- Commit'dan keyin `order.cancelled`: 8-modul yo'ldagi yetkazishni bekor qiladi, 9-modul provayderdagi hisobni yopadi.
- Tashqi tizim ham shu servisni `actor = SYSTEM` bilan chaqiradi.

### 4.8.6. Sotuvdan keyingi eslatma vazifasi
Buyurtma `DELIVERED` bo'lganda (dona, optom va `MANUAL`) bir marta qo'yiladi. `Order.postSaleTaskId` to'ldirilgan bo'lsa, qayta qo'yilmaydi (manba: «bir buyurtmaga faqat bir marta»). `Setting orders.postSaleReminder.enabled = false` bo'lsa qo'yilmaydi.

**Kun sonini aniqlash:**
1. Mashina: `order.vehicleId`; bo'lmasa mijozning yagona yoki birinchi (`createdAt` bo'yicha) mashinasi.
2. Mashina turi: `vehicle.vehicleTypeCode`. Mashina yoki tur bo'lmasa — `vehicles.types` ro'yxatidagi **birinchi** tur (standart «Benzin»; manba: «benzinli mashina uchun standart»).
3. `typeDays` = shu turning `days` qiymati (1.18, standart 100 / 200 / 300).
4. Tovar turi bo'yicha istisno (manba 02, 8.7: «har turda mahsulotlar bo'yicha kunlar»): `orders.postSaleReminder.categoryDays` ichida `(vehicleTypeCode, categoryId)` juftligi buyurtmadagi biror qatorga mos kelsa, mos kelganlarning **eng kichik** `days` qiymati olinadi. Mos kelmasa `typeDays`.

**Muddat:**
```
localDate = date(deliveredAt, company.timezone)
dueAt     = toUtc(localDate + days, postSaleReminder.time, company.timezone)   // standart 10:00
```

**Vazifa** — 3-modulning servisi orqali, shu tranzaksiya ichida:
```ts
upsertAutoTask({
  kind: 'PURCHASE_REMINDER',          // «Xariddan keyingi aloqa»
  clientId, dealId: order.dealId,
  ownerId: client.ownerId ?? order.sellerId,
  dueAt,
  line: { code: 'task.auto.purchase_reminder' },
  text: postSaleReminder.text[locale],   // standart «Mahsulot holatini so'rash»
  actorType: 'SYSTEM',
  dedupeKey: `post-sale:${orderId}`,
  meta: { orderId, categoryIds, vehicleModelId },
}, { tx }) → { task, action, skipReason? }
```
- `categoryIds` — buyurtma qatorlaridagi tovar turlari; `vehicleModelId` — mashina modeli (6-modul eslatma SMS shartlari shu `meta` bo'yicha tekshiradi).
- `skipReason = 'NO_OWNER'` bo'lsa (egasi aniqlanmadi), vazifa qo'yilmaydi va `ClientEvent order.post_sale_skipped { reason: "NO_OWNER" }` yoziladi.
- Natijadagi `task.id` `Order.postSaleTaskId`ga yoziladi.
- Manbadagi matn («Kalodka holatini so'rash») kompaniyaga xos, shuning uchun sozlamada.

### 4.8.7. Ro'yxat — `GET /api/v1/orders`
Ruxsat `orders.create`. Ko'rish filtri 4.3 bo'yicha. Parametrlar: `tab` (`ALL` | `IN_PROGRESS` | `DELIVERED` | `CANCELLED`), `q?`, `sellerId?` (faqat `orders.readAll`), `clientId?`, `from?`, `to?` (yaratilgan sana, kompaniya vaqt zonasida), `cursor`, `limit` (standart 30).
- `ALL` = bekor qilinmaganlar; `IN_PROGRESS` = `NEW` + `CONFIRMED`; `CANCELLED` faqat `orders.deliver` ruxsati bilan (manba: bekor qilinganlar ro'yxatda hisobga olinmaydi, lekin admin ko'ra olishi kerak).
- `q`: raqam ko'rinishida bo'lsa (`Z1234`, `1234`) — raqam bo'yicha aniq; aks holda 1-modulning `searchClientIds(q, segment, 500)` natijasidagi mijozlarning buyurtmalari.
- Tartib `createdAt desc, id`.
- Qator: `id`, `number`, `createdAt`, `externalNumber?`, `warehouse { id, name }`, `client { id, name }`, `seller { id, name } | null`, `itemsSummary` (nomi va soni vergul bilan, 300 belgigacha, yaratishda tayyorlanadi), `totalUzs`, `totalUsd`, `payments: [{ method, methodName, currency, amount, firmCode? }]` (`VOIDED`siz), `discountUzs` yoki `debtUzs`, `status`, `kind`.
- O'chirilgan mijozning buyurtmalari chiqmaydi (`Order.clientHidden = false`, 4.16.4).

`GET /api/v1/orders/counts?…filtrlar` → `{ all, inProgress, delivered }` bitta so'rovda (`COUNT(*) FILTER`). Menyudagi «Jarayonda N» shu.

### 4.8.8. Buyurtma oynasi
`GET /api/v1/orders/:id` → buyurtma maydonlari, `client { id, name, phone, locale }`, `vehicle`, `seller`, `warehouse`, `items`, `payments` (hammasi, holati bilan), `invoices` (4.10), `totals { totalUzs, totalUsd, paidUzs, acceptedUzs, plannedUzs, discountUzs | debtUzs, unpaidUzs }`, `steps` (`created`, `confirmed`, `delivered`, `cancelled` sanalari), `wholesaleStage`, `externalNumber`, `can` (`deliver`, `cancel`, `createInvoice`, `moveStage` — joriy xodim uchun).

`PATCH /api/v1/orders/:id` (`orders.create`, mijozga kira oladigan xodim): `{ note?, vehicleId?, version }`. Faqat `NEW` holatda.

## 4.9. Optom buyurtma va nasiya

### 4.9.1. Yaratish (ro'yxat)
O'sha `POST /api/v1/orders`, `ctx.segment = WHOLESALE` bo'lganda. Dona bilan farqlari (manba 3.1):
| Narsa | Optom qoidasi |
|---|---|
| Telefon | Majburiy emas |
| Qoldiq | Tekshirilmaydi, katta partiya mumkin |
| Narx | 4.6.2 |
| Ombor | Standart `isDefaultWholesale` ombor (manba: «Sklad») |
| To'lov | Ixtiyoriy. Qatorlar darhol `ACCEPTED` bo'ladi (manba: «to'langan qism darhol qabul qilingan») |
| Nasiya | `debtUzs = totalUzs − acceptedUzs` |
| Qoldiq kamayishi | Yo'q (manba: «CRM tomonida kamaytirilmaydi») |
| Doska | `wholesaleStage = LIST_RECEIVED`, `wholesaleStageChangedAt = now` |
| Izoh | `note` 0–1000 belgi |
| Murojaat | `ensureActiveDealForOrder(clientId, { amount, stageId: Setting orders.wholesaleDealStageId }, actor, { tx })` |

### 4.9.2. Ro'yxatni matndan qo'shish — `POST /api/v1/orders/wholesale/parse-list`
Ruxsat `orders.create`, segment `WHOLESALE`. Tana `{ text: string 1–20 000, clientId }`.
- **Oddiy rejim** (manba «Oddiy qo'shish»): har qatordan katalog raqami va son ajratiladi (`<kod> <son>`, `<kod> x<son>`, `<kod> - <son> ta`; son yo'q bo'lsa 1). Ko'pi bilan 200 qator.
- Har qator `codeKey` bo'yicha aniq solishtiriladi: natija `FOUND` (bitta tovar), `AMBIGUOUS` (bir nechta, variantlar ro'yxati bilan), `NOT_FOUND`.
- Javob: `{ lines: [{ raw, query, quantity, status, product?, candidates? }] }` (narxlar mijoz uchun hisoblangan). Hech narsa saqlanmaydi; xodim tanlab, odatdagi yaratish so'rovini yuboradi.
- **AI rejimi** (erkin matn yoki rasm) 9-modulda. U `registerOrderListParser(impl)` bilan ro'yxatdan o'tkaziladigan `OrderListParser` interfeysi orqali `{ raw, query, quantity }[]` qaytaradi va natijani shu solishtirish servisiga (`matchListLines(lines, clientId)`) beradi.

### 4.9.3. Optom doskasi
5 ta qat'iy bosqich (`WholesaleStage`), tartib bilan:
| `wholesaleStage` | Ekranda |
|---|---|
| `LIST_RECEIVED` | 📝 Ro'yxat keldi |
| `PICKING` | 📦 Yig'ilmoqda |
| `READY` | ✅ Tayyor |
| `SHIPPED` | 🚚 Jo'natildi |
| `PAID` | 💰 To'landi |

**Doska** — `GET /api/v1/orders/wholesale/board?q=&includePaid=false`. Ruxsat `orders.create`, segment `WHOLESALE`. Bekor qilingan buyurtmalar chiqmaydi.
- Javob: har bosqich uchun `{ stage, count, sumUzs, items (20 ta), nextCursor }`. `PAID` faqat `includePaid = true` bo'lsa to'liq keladi; aks holda faqat `count` (tugmadagi «To'langanlar (N)»).
- Sanoq va summa bitta `GROUP BY wholesaleStage` so'rovi bilan.
- Bitta ustunni sahifalash: `GET /api/v1/orders/wholesale/board/:stage?cursor=&q=`. Tartib `wholesaleStageChangedAt desc`.
- `q`: buyurtma raqami, mijoz ismi, do'kon nomi, telefon (1-modul qidiruvi orqali).
- Kartochka: `id`, `number`, `createdAt`, `shopName`, `clientName`, `itemsQuantity`, `totalUzs`, `debtUzs` (`PAID` ustunida qaytmaydi), `wholesaleStageChangedAt`.

**Bosqichni o'zgartirish** — `POST /api/v1/orders/:id/wholesale-stage`. Ruxsat `orders.create`, segment `WHOLESALE`.
Tana: `{ direction: "FORWARD" | "BACK", version, notify?: bool, messageText?: string 1–2000, confirmUnpaid?: bool }`.
- Faqat bitta qadam oldinga yoki orqaga. Bosqichni o'tkazib yuborish mumkin emas, chunki yo'nalish beriladi, bosqich emas. Chetdan chiqish (`LIST_RECEIVED`dan orqaga, `PAID`dan oldinga) → `409 ORDER_STAGE_EDGE`.
- Har o'tishda: `wholesaleStage`, `wholesaleStageChangedAt = now`, `ClientEvent order.stage_changed { from, to }` (manba: «har o'tish mijoz tarixiga yoziladi»), hodisa `order.wholesale_stage_changed`.
- **`READY`ga o'tish:** `notify = true` bo'lsa, commit'dan keyin 2-modulning `sendMessageAsUser({ actor, clientId, text: messageText, idempotencyKey })` servisi chaqiriladi (2.7.2 qoidalari bilan: xodim tugma bosadi, bu javob hisoblanadi). Javobda `notification: { sent: bool, reason? }`. Kanal yo'q bo'lsa faqat holat o'zgaradi (`sent: false, reason: "NO_TARGET"`). Tayyor matn: `GET /api/v1/orders/:id/ready-message` → `{ text, canSend }`; matn `Setting orders.wholesaleReadyText` (mijoz tilida, `{number}`, `{total}` o'rniga qiymat), `canSend` — 2-modulning `canSendToClient(clientId)` natijasi.
- **`PAID`ga o'tish:** `debtUzs > 0` va `confirmUnpaid ≠ true` bo'lsa → `409 ORDER_UNPAID_CONFIRM_REQUIRED`, `details: { debtUzs }` (frontend «To'landi deb belgilaysizmi? Qoldiq: …» deb so'raydi). Tasdiqlansa, bitta tranzaksiyada:
  - `debtUzs > 0` bo'lsa, `source = SETTLEMENT`, `method = SETTLEMENT`, `status = ACCEPTED`, `amountUzs = debtUzs` qatori qo'shiladi (manba: «to'langan summa to'liq summaga tenglanadi»);
  - `status = DELIVERED`, `deliveredAt`, `deliveredById`;
  - 4.8.4 dagi 9–12-qadamlar (murojaat «Sotildi», xaridlar hisobi, sotuvdan keyingi vazifa, tarix);
  - hodisa `order.delivered`.
- **`PAID`dan orqaga:** `SETTLEMENT` qatorlari `VOIDED` bo'ladi, `status = NEW`, `deliveredAt = null`, xaridlar qayta hisoblanadi. Murojaat va qo'yilgan vazifa o'zgarmaydi (vazifa bir martalik, murojaat esa yopilgan va keyin boshqa xabar bilan yangisi ochilgan bo'lishi mumkin). Hodisa `order.payment_changed`.

4.9.3.1. Tashqi tizimdan kelgan, bosqichi yo'q optom buyurtmaga bosqich (manba 3.2): `DELIVERED` va `debtUzs = 0` → `PAID`, aks holda `LIST_RECEIVED`. Bu 9-modul importida qo'llanadi.

### 4.9.4. Nasiyaga to'lov qo'shish — `POST /api/v1/orders/:id/payments`
Ruxsat `orders.wholesalePayments`, faqat `WHOLESALE` buyurtma, holati `NEW` yoki `DELIVERED`.
Tana: `{ method, amount, currency?, firmCode?, version }`.
- Qator `MANUAL`, darhol `ACCEPTED`. Tekshiruv: 4.7.4, bundan tashqari `amountUzs ≤ debtUzs` (aks holda `400 ORDER_PAYMENT_EXCEEDS_TOTAL`).
- `ClientEvent order.payment_added`, audit, hodisa `order.payment_changed`.
- Manbada nasiyani qisman yopish yo'li yo'q edi (faqat «To'landi» bosqichi). Bo'lib-bo'lib to'laydigan optom mijozning qarzi to'g'ri ko'rinishi uchun shu yo'l qo'shildi.
- Qo'shilgan qatorni bekor qilish: `POST /api/v1/orders/:id/payments/:paymentId/void` (`orders.deliver`, faqat `MANUAL` va `ACCEPTED`). Audit.

### 4.9.5. Mijozning nasiyasi
`GET /api/v1/clients/:id/purchases` javobidagi `summary.debtUzs` (4.16.1). Bitta so'rov: `SUM(GREATEST("totalUzs" − "acceptedUzs", 0)) WHERE clientId = $1 AND segment = 'WHOLESALE' AND status <> 'CANCELLED'`. 1C'dagi qarz (`Qarz (1C)`) 9-modulda alohida maydon bo'ladi va bu hisobga qo'shilmaydi.

## 4.10. Online to'lov (Invoice)

### 4.10.1. `Invoice`
| Maydon | Ma'nosi |
|---|---|
| `id`, `number` (sequence) | |
| `groupId` | Bitta «Havola yaratish» bosilishida yaratilgan hisoblar guruhi (har provayderga bittadan) |
| `orderId`, `clientId` | |
| `provider` | Provayder kodi (`PAYME`, `CLICK`, keyin boshqalar). Enum emas: provayderlar adapter registridan |
| `amountUzs` | ≥ `Setting payments.invoiceMinAmountUzs` (standart 1000) |
| `status` | `NEW` / `PENDING` / `PAID` / `CANCELLED` |
| `paymentUrl` | Adapter bergan havola |
| `providerTxId?` | Provayder tranzaksiyasi. `(provider, providerTxId)` noyob |
| `cancelReason?` | `ORDER_CANCELLED` / `SIBLING_PAID` / `PROVIDER_CANCELLED` / `REFUNDED` / `EXPIRED` |
| `createdById`, `createdAt`, `pendingAt?`, `paidAt?`, `cancelledAt?` | |

### 4.10.2. Holatlar
| Holat | Ma'nosi | Kim o'tkazadi |
|---|---|---|
| `NEW` | Havola yaratilgan, to'lanmagan | Yaratishda |
| `PENDING` | Mijoz to'lashni boshladi (provayderda tranzaksiya ochilgan) | 9-modul: `invoices.markPending` |
| `PAID` | To'lov o'tdi | 9-modul: `invoices.markPaid` |
| `CANCELLED` | Bekor qilingan yoki qaytarilgan | 9-modul yoki buyurtma bekor qilinganda |

O'tishlar: `NEW → PENDING → PAID`, `NEW → PAID` (provayder oraliq holatsiz bo'lsa), `NEW/PENDING → CANCELLED`, `PAID → CANCELLED` (qaytarish). Boshqa o'tish → `INVOICE_INVALID_STATUS`.

### 4.10.3. Yaratish — `POST /api/v1/orders/:id/invoices`
Ruxsat `invoices.create`. Tana `{ amountUzs? }`.
- Bekor qilingan buyurtma → `409 INVOICE_ORDER_CANCELLED`.
- Standart summa `unpaidUzs` (4.7.3). `amountUzs < min` → `400 INVOICE_AMOUNT_TOO_LOW`.
- Sozlangan provayderlar ro'yxati: adapter registridagi `isConfigured() = true` bo'lganlar. Bo'sh bo'lsa → `409 PAYMENT_PROVIDER_NOT_CONFIGURED` (frontend «Payme/Click ulanmagan — Sozlamalar → Online to'lov»).
- Har provayder uchun bitta `Invoice` (umumiy `groupId`), `paymentUrl = adapter.createPaymentUrl(invoice)`. Adapter xatosi bo'lsa shu provayder qatori yaratilmaydi, javobda `errors: [{ provider, code }]`.
- `ClientEvent invoice.created`, hodisa `invoice.created`.
- Javob `201 { groupId, invoices: [{ id, provider, amountUzs, paymentUrl, status }] }`.

`GET /api/v1/orders/:id/invoices` — buyurtma hisoblari (oynadagi «✅ Payme · summa · vaqt» ro'yxati).

`GET /api/v1/orders/:id/invoices/share-text?groupId=` → `{ text }`: buyurtma raqami, summa va havolalar, `Setting payments.invoiceShareText` (mijoz tilida). Xabarni xodim o'zi yuboradi (manba 4.1).

`GET /api/v1/invoices?status=&provider=&from=&to=&cursor=` — ruxsat `invoices.readAll`. Sozlamalardagi «Oxirgi 15 ta to'lov» shu (`status=PAID&limit=15`).

`GET /api/v1/payment-providers` (`invoices.create`) → `[{ code, name, configured }]`.

### 4.10.4. Adapter interfeysi (9-modul amalga oshiradi)
```ts
interface PaymentProviderAdapter {
  code: string;                                   // 'PAYME' | 'CLICK' | …
  name: string;
  isConfigured(): Promise<boolean>;
  createPaymentUrl(invoice: { id: string; number: number; amountUzs: Decimal; orderNumber: string }): Promise<string>;
  cancel?(invoice: { id: string; providerTxId?: string }): Promise<void>;   // provayderda yopish, bo'lsa
}
registerPaymentProvider(adapter: PaymentProviderAdapter): void;
```
Hozircha bitta `TEST` adapter bor (A.1.7): u `isConfigured = NODE_ENV !== 'production'` va testda `markPaid`ni qo'lda chaqirish uchun ishlatiladi.

### 4.10.5. Provayder chaqiradigan servislar (9-modul webhook'idan)
```ts
invoices.getForPayment(invoiceId)                            → { id, number, amountUzs, status, orderNumber, provider }
invoices.markPending(invoiceId, { providerTxId })            → { result: 'OK' | 'ALREADY_PENDING' }
invoices.markPaid(invoiceId, { providerTxId, amountUzs, paidAt }) → { result: 'OK' | 'ALREADY_PAID' }
invoices.markCancelled(invoiceId, { providerTxId?, reason })  → { result: 'OK' | 'ALREADY_CANCELLED' }
```
- `invoices.getForPayment` provayder to'lovdan oldin hisobni tekshirishi uchun (summa, holat, buyurtma raqami, provayder).
- Bekor qilish servisi `markCancelled` deb ataladi (9-modulning `markPaymentCancelled` nomi ishlatilmaydi).
Qoidalar (manba 4.3):
- `amountUzs ≠ invoice.amountUzs` → `INVOICE_AMOUNT_MISMATCH` (to'lov rad etiladi).
- Bir hisobda bir vaqtda faqat bitta `PENDING` tranzaksiya: boshqa `providerTxId` bilan `markPending` → `INVOICE_PENDING_EXISTS`.
- Bir xil to'lov ikki marta o'tmaydi: `PAID` hisobga qayta `markPaid` (o'sha `providerTxId`) → `ALREADY_PAID`, hech narsa o'zgarmaydi. Boshqa `providerTxId` → `INVOICE_ALREADY_PAID`.
- `CANCELLED` hisobga `markPaid` → `INVOICE_CANCELLED`.
- Hamma servis hisob qatorini `FOR UPDATE` bilan qulflaydi.

### 4.10.6. To'lov o'tganda (`markPaid`, bitta tranzaksiya)
1. `status = PAID`, `paidAt`, `providerTxId`.
2. To'lov qatori: `source = ONLINE`, `method = provider`, `status = ACCEPTED`, `invoiceId`.
3. Buyurtma `NEW`/`CONFIRMED` dona bo'lsa — 4.7.5 (reja qatorlarini kamaytirish).
4. `recalcOrderMoney`. Buyurtma holati **o'zgarmaydi** (manba 4.3).
5. Shu `groupId`dagi boshqa `NEW`/`PENDING` hisoblar `CANCELLED` (`SIBLING_PAID`). Manbada mijoz bitta summani Payme va Click orqali ikki marta to'lashi mumkin edi; bu shuni to'xtatadi.
6. `ClientEvent invoice.paid`. Commit'dan keyin `invoice.paid { invoiceId, orderId, clientId, provider, amountUzs }`: 2-modul chatga ichki izoh yozadi («✅ Payme orqali … so'm to'landi · buyurtma Z…»), socket.

### 4.10.7. Qaytarish (`markCancelled` `PAID` hisobga)
- `status = CANCELLED`, `cancelReason = REFUNDED`; shu hisobning to'lov qatori `VOIDED`; `recalcOrderMoney` (qabul qilingan summa shuncha kamayadi, manfiy bo'lmaydi, chunki qator olib tashlanadi).
- Commit'dan keyin `invoice.refunded`: 2-modul chatga «↩ … so'm qaytarildi» ichki izohini yozadi.
- Bekor bo'lgan reja qatorlari (4.7.5) qayta tiklanmaydi: xodim kerak bo'lsa «Mijozga berildi»da to'lovni qayta kiritadi.

## 4.11. To'lov cheklari («To'lovlar» sahifasi)

### 4.11.1. `PaymentReceipt`
| Maydon | Ma'nosi |
|---|---|
| `id`, `clientId`, `segment` | Mijoz segmenti (yaratilganda) |
| `messageId?`, `fileId?` | 2-moduldagi xabar va fayl. `messageId` noyob (bir ilovaga bitta chek) |
| `amount`, `currency` | Chekdagi summa va valyuta |
| `paidAt?`, `payerName?`, `payeeName?`, `cardLast4?`, `service?` | AI o'qigan ma'lumot. `service`: `CLICK` / `PAYME` / `UZUM` / `BANK` / `OTHER` |
| `isSuccessful` | Chekda to'lov o'tgani |
| `raw` | Json, AI javobining o'zi |
| `orderId?` | Bog'langan buyurtma |
| `matchStatus` | `MATCHED` / `MISMATCH` («buyurtma mos emas») / `NO_ORDER` («buyurtma ochilmagan») |
| `matchedBy` | `AUTO` / `MANUAL` |
| `status` | `NEW` / `CONFIRMED` |
| `confirmedById?`, `confirmedAt?` | |
| `searchText` | Mijoz ismi, to'lovchi va oluvchi ismi (kirill → lotin) |
| `createdAt`, `version` | |

### 4.11.2. Chekni qabul qilish (9-modul chaqiradi)
```ts
receipts.ingest({ clientId, messageId?, fileId?, data: { amount, currency, paidAt?, payerName?, payeeName?, cardLast4?, service?, isSuccessful }, raw })
  → { receiptId, matchStatus, orderId? }
```
Chekni AI bilan o'qish (`ReceiptReader` interfeysi, 4.5 MB chegarasi, chatga «💳 Chek: …» ichki izohi) 9-modulda. Bu servis faqat saqlaydi va solishtiradi. Bir `messageId` ikkinchi marta kelsa, mavjud yozuv qaytadi.

### 4.11.3. Avtomatik bog'lash
- Faqat `isSuccessful = true` cheklar solishtiriladi; aks holda `NO_ORDER`/`MISMATCH` qoladi va sahifada «⚠ to'lov o'tmagan» belgisi bilan ko'rinadi.
- Nomzodlar: shu mijozning bekor qilinmagan buyurtmalari, `createdAt desc`. Buyurtmaga allaqachon boshqa chek bog'langan bo'lsa, u nomzod emas (manba: «bir buyurtma ikkita chekka bog'lanmaydi»).
- Chek summasi so'mda: `UZS` bo'lsa o'zi, `USD` bo'lsa `r2(amount × order.rate)` (har buyurtma o'z kursi bilan).
- Birinchi mos buyurtma tanlanadi: `|summa − totalUzs| ≤ tol(totalUzs)` yoki `unpaidUzs > 0` va `|summa − unpaidUzs| ≤ tol(unpaidUzs)` (4.7.3).
- Topilsa `MATCHED`, `matchedBy = AUTO`. Mijozda bekor qilinmagan buyurtma umuman bo'lmasa `NO_ORDER`, aks holda `MISMATCH`.
- Mijozga yangi buyurtma yaratilganda (4.8.1, 7-qadam) uning `NEW` holatidagi bog'lanmagan cheklari qayta solishtiriladi. Manbada chek buyurtmadan oldin kelsa, «buyurtma ochilmagan» bo'lib qolib ketardi.
- Bog'lash `UNIQUE (orderId) WHERE matchedBy = 'AUTO'` qisman indeksi bilan himoyalangan: ikki parallel chek bitta buyurtmaga avtomatik bog'lanmaydi.

### 4.11.4. Qo'lda bog'lash, tasdiqlash
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/receipts?q=&amount=&status=&match=&from=&to=&cursor=` | `receipts.manage` | Ro'yxat, segment bo'yicha. `amount`: shu summaga `tol` ichida yaqinlar. `q`: ism (kirill/lotin farqsiz). Tartib `createdAt desc` |
| `GET /api/v1/receipts/:id` | `receipts.manage` | |
| `PATCH /api/v1/receipts/:id` | `receipts.manage` | `{ orderId: uuid \| null, version }`. Buyurtma shu mijozniki va bekor qilinmagan bo'lishi shart → aks holda `400 RECEIPT_ORDER_INVALID`. `matchedBy = MANUAL` |
| `POST /api/v1/receipts/:id/confirm` | `receipts.manage` | `status = CONFIRMED`. `ClientEvent receipt.confirmed`. Hodisa `receipt.confirmed { receiptId, clientId, orderId, locale }`: 2-modul mijozga `Setting payments.receiptConfirmedText` matnini mijoz tilida yuboradi («To'lovingiz qabul qilindi…») |
| `POST /api/v1/receipts/:id/unconfirm` | `receipts.manage` | `status = NEW`, `ClientEvent receipt.unconfirmed`. Mijozga xabar ketmaydi |

4.11.4.1. Chekni tasdiqlash buyurtmaning pul hisobini **o'zgartirmaydi** (manbadagidek): chek — to'lov dalili. Dona to'lov «Mijozga berildi»da, optom to'lov 4.9.4 bilan kiritiladi.

4.11.4.2. Qo'lda bog'lashda bir buyurtmaga bir nechta chek bog'lash mumkin (bo'lib to'lagan optom mijoz uchun). «Bir buyurtma — bitta chek» cheklovi faqat avtomatik bog'lashga tegishli, chunki u xato bog'lanishning oldini olish uchun.

## 4.12. Takliflar (savat)

4.12.1. `Quote`: `id`, `clientId`, `segment`, `createdById`, `rate`, `totalUzs`, `lastOrderId?`, `createdAt`, `deletedAt?`. `QuoteItem`: `quoteId`, `productId`, `name`, `brandName`, `quantity`, `unitPriceUzs`, `lineTotalUzs`.

4.12.2. Qoidalar:
- Narxlar 4.6 bo'yicha, saqlash paytida qotiriladi. Saqlash **bron yaratmaydi** (manba 2.6).
- Dona taklifda `quantity ≤ available` (4.8.1, 6-qadam). Optomda qoldiq tekshirilmaydi.
- 1–200 qator.

4.12.3. API (`orders.create`, mijoz kartasiga kira oladigan xodim):
| Yo'l | Vazifasi |
|---|---|
| `POST /api/v1/clients/:id/quotes` | `{ items }` → `201`. `ClientEvent quote.saved` («Taklif saqlandi») |
| `GET /api/v1/clients/:id/quotes` | Saqlangan takliflar, `createdAt desc` |
| `DELETE /api/v1/quotes/:id` | Yumshoq. Yaratgan xodim yoki `orders.readAll` |
| `POST /api/v1/quotes/text` | `{ clientId, items }` → `{ text }`: «tovar — soni — summa» qatorlari va jami, mijoz tilida. Saqlamaydi. «Matnni chatga qo'shish» uchun |
| `GET /api/v1/quotes/:id/order-draft` | «Buyurtmaga o'tkazish»: `{ clientId, quoteId, items: [{ productId, quantity, unitPriceUzs (hozirgi), priceChanged, available, stockOk }] }`. Narx va qoldiq qayta tekshiriladi (manba: «narx va qoldiq buyurtmada qayta tekshiriladi»). Keyin frontend `POST /orders`ni `quoteId` bilan yuboradi |

## 4.13. Prays-list

### 4.13.1. Parametrlar
```json
{ "format": "PDF" | "XLSX",
  "priceTypeCode": "RETAIL" | "WHOLESALE" | "<wholesale.priceTypes kodi>",
  "brandIds": [], "qualities": [], "q": "",
  "inStockOnly": false, "showUsd": false, "showStock": false, "showFits": true }
```
- `priceTypeCode` standarti: mijozning narx turi; bo'lmasa segment bo'yicha (`RETAIL` yoki `WHOLESALE`). `showUsd` optom segmentda standart `true` (manba 2.7).
- Narx 4.6 qoidasi bilan, joriy kursda. Yashirin va o'chirilgan tovarlar kirmaydi.
- Prays tugmasi manbaning bir joyida faqat optomda, boshqa joyida umumiy deb yozilgan. API ikkala segmentda ishlaydi; standart qiymatlar segmentga qarab farq qiladi.

### 4.13.2. API
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `POST /api/v1/clients/:id/price-lists/count` | `priceLists.create` | `{ count }` — nechta tovar tushadi. Bitta `COUNT(*)` |
| `POST /api/v1/clients/:id/price-lists` | `priceLists.create` | `count = 0` bo'lsa `400 PRICELIST_EMPTY`. Aks holda `PriceListFile` (`status = QUEUED`) va BullMQ ishi `pricelist.generate` (`jobId = fileId`) → `202 { id }` |
| `GET /api/v1/clients/:id/price-lists` | `priceLists.create` | Shu mijoz uchun oldin tayyorlangan fayllar (manba: «oldin tayyorlangan fayllar ro'yxatiga qaytish») |
| `GET /api/v1/price-lists/:id` | `priceLists.create` | `{ status, itemCount, fileId?, error? }` |
| `GET /api/v1/price-lists/:id/download` | `priceLists.create` | `DONE` bo'lmasa `409 PRICELIST_NOT_READY`. 2-modul fayl xizmati orqali qisqa muddatli havolaga yo'naltiradi |
| `POST /api/v1/price-lists/uploaded` | `priceLists.upload` | Admin tayyor faylni yuklaydi (manba 01, 2.2; 06, 3.8): PDF, XLSX yoki CSV, ≤ 20 MB, ixtiyoriy `segment`. Shu segmentning oldingi yuklangan fayli `isCurrent = false` bo'ladi |
| `GET /api/v1/price-lists/uploaded` | `priceLists.create` | Joriy yuklangan fayl (joriy segment) |

Chatga ilova qilish 2-modulda `fileId` bilan bo'ladi; xodim «Yuborish»ni o'zi bosadi.

### 4.13.3. Worker
- Tovarlar kursor bilan 1000 tadan o'qiladi, fayl oqim bilan yoziladi; hammasi xotiraga yuklanmaydi.
- PDF: `pdfkit` emas, `lib/pdf`dagi `renderHtmlToPdf` (Playwright + Chromium, Noto Sans; kirill harflari bir xil chiqadi). Prays HTML shabloni 4-modulda, `registerPrintable('PRICE_LIST')` bilan ro'yxatdan o'tadi. Sarlavhada: sana, narx turi nomi, mijoz nomi, kurs, `company.name` va logotip. A4, har sahifada ustun sarlavhasi takrorlanadi.
- Excel: `exceljs` oqim yozuvchisi (`WorkbookWriter`). Narx ustunlari son formatida (saralash va hisoblash uchun).
- Ustunlar: katalog raqami, nom, sifat, brend, mashinalar (`showFits`), narx (so'm), narx ($) (`showUsd`), qoldiq (`showStock`). Tartib: brend, katalog raqami.
- Fayl nomi: `prays_{mijozNomi}_{YYYY-MM-DD}.{pdf|xlsx}` (nom transliteratsiya va xavfsiz belgilar bilan).
- Fayl 2-modulning fayl saqlash servisi `createFileFromStream({ stream, name, mime, purpose: 'PRICE_LIST', ownerType: 'PRICE_LIST', ownerId, maxBytes, actor })` bilan saqlanadi (S.2.4).
- Tugaganda `status = DONE`, `itemCount`, `fileId`; socket `pricelist.ready { id, clientId }` so'ragan xodimga (`user:{id}` xonasi). Xatoda `FAILED`, `error` kodi; BullMQ 2 marta qayta urinadi.

## 4.14. Qo'shib sotish (manbadagi «svecha taklifi»)

Manbada bu qoida kodga yozilgan: «svecha» so'zi tovar nomida bormi, oxirgi 30 kunda mijozga «svecha» haqida yozilganmi — matn bo'yicha tekshiriladi. Bu bitta kompaniyaga xos va ishonchsiz. Bizda bu **umumiy qoida**: qaysi tovar turini, kimga, necha donadan va qanday matn bilan taklif qilish sozlanadi.

### 4.14.1. `CrossSellRule`
| Maydon | Ma'nosi | KALODKA uchun misol |
|---|---|---|
| `name` | Nom | «Svecha» |
| `segment` | Qaysi segment mijozlariga | `RETAIL` |
| `offerCategoryId` | Taklif qilinadigan tovar turi | «Svecha» turi |
| `packQuantity` | Narx necha dona uchun ko'rsatiladi | 4 |
| `maxOffers` | Panelda nechta variant | 2 |
| `cooldownDays` | Shu qoida bo'yicha mijozga takror taklif oralig'i | 30 |
| `requireVehicleFit` | Mijoz mashinasiga mos bo'lishi shart | `true` |
| `requireInStock` | Faqat `available ≥ packQuantity` | `true` |
| `messageTemplate` | `{ uz, ru }`. O'zgaruvchilar: `{product}`, `{brand}`, `{qty}`, `{price}`, `{client}` | «Kolodka bilan birga olsangiz — dostavka BEPUL» |
| `isActive`, `position` | | |

Seed qoida yaratmaydi (tovar turlari kompaniyaga xos). KALODKA uchun yuqoridagi qoida kompaniya seed'ida kiritiladi.

### 4.14.2. Ko'rsatish sharti — `GET /api/v1/clients/:id/cross-sell`
Ruxsat `orders.create`. Har faol qoida uchun, mijoz segmenti qoida segmentiga teng bo'lsa:
1. `requireVehicleFit` bo'lsa: mijozda kamida bitta mashina bo'lishi va u `VehicleModel`ga bog'lanishi kerak (4.5.2.5).
2. Oxirgi `cooldownDays` kun ichida shu mijozga shu qoida bo'yicha `CrossSellOffer` yozuvi bo'lmasligi kerak.
3. Tovarlar: `categoryId = offerCategoryId`, ko'rinadigan, shartlarga mos; tartib: `available desc`, narx `asc`; `maxOffers` ta.
- Javob: `[{ ruleId, name, offers: [{ productId, name, brand, unitPriceUzs, packQuantity, packPriceUzs }] }]`. `packPriceUzs = r2(unitPriceUzs × packQuantity)`. Bo'sh bo'lsa panel chiqmaydi.

### 4.14.3. Taklif qilish — `POST /api/v1/clients/:id/cross-sell/offers`
Tana `{ ruleId, productId }`. Matn mijoz tilida tayyorlanadi va `{ text }` qaytadi; frontend uni yozish maydoniga qo'yadi, xodim o'zi yuboradi. `CrossSellOffer` (`ruleId`, `clientId`, `productId`, `userId`, `createdAt`) yoziladi. `cooldownDays` shu yozuvdan hisoblanadi — xabar matnini qidirish kerak emas.

### 4.14.4. Sozlash
`GET /api/v1/cross-sell-rules` (`orders.create`), `PUT /api/v1/cross-sell-rules` (`settings.manage`, butun ro'yxat bitta tranzaksiyada). `offerCategoryId` mavjud bo'lishi shart → `400 CROSS_SELL_RULE_INVALID`.

### 4.14.5. AI va avtojavob
Kompaniya ma'lumot blokidagi aksiya matni (manba 03) 2/9-modul sozlamasida. Bu modul unga aralashmaydi.

### 4.14.6. Statistika (6 va 7-modul uchun)
`crossSell.dailyStats({ from, to, segment }) → [{ ruleId, sellerId, date, orders, ordersWithOffer }]`.
- `orders` — sotuvchining shu kundagi bekor qilinmagan `STANDARD` buyurtmalari soni;
- `ordersWithOffer` — ulardan ichida `categoryId = offerCategoryId` qatori borlari.
Manbadagi «qator nomida svecha so'zi» o'rniga tovar turi (`OrderItem.categoryId` snapshot) ishlatiladi. 19:30 hisobotidagi «svecha X/Y» shu.

## 4.15. Pochta hisoblash

Manba (01, 3.1): «Pochta orqali yuborish narxini og'irlik bo'yicha hisoblash (admin narxlarni sozlaydi)», faqat Dona rejimida, optom menejerga ko'rinmaydi.

4.15.1. Tariflar `Setting postal.tariffs` (GLOBAL):
```json
{ "brackets": [ { "upToGrams": 1000, "priceUzs": "15000" }, { "upToGrams": 3000, "priceUzs": "25000" } ],
  "extraPerKgUzs": "7000" }
```
- `brackets` `upToGrams` bo'yicha o'sish tartibida, takrorsiz, 1–50 ta. `extraPerKgUzs` — oxirgi chegaradan keyingi har boshlangan kg uchun, `null` bo'lishi mumkin. Standart: `{ "brackets": [], "extraPerKgUzs": null }` (narxlar kompaniyaga xos).

4.15.2. Formula (`w` — og'irlik, gramm):
```
b = brackets ichida upToGrams ≥ w bo'lgan eng kichigi
b topilsa:        price = b.priceUzs
aks holda:        extraPerKgUzs = null → 400 POSTAL_WEIGHT_TOO_HIGH
                  last = brackets[oxirgi]
                  price = last.priceUzs + ceil((w − last.upToGrams) ÷ 1000) × extraPerKgUzs
```

4.15.3. API: `POST /api/v1/postal/calculate`, ruxsat `postal.calculate`. Tana `{ weightGrams: int 1–1 000 000 }`. Javob `{ priceUzs, bracket: { upToGrams } | null, extraKg }`. Tarif bo'sh bo'lsa `409 POSTAL_TARIFFS_EMPTY`.

## 4.16. «Xaridlar» tab va mijoz hisoblagichlari

### 4.16.1. `GET /api/v1/clients/:id/purchases`
Ruxsat: mijoz kartasini ocha oladigan xodim (1.5). Javob:
```json
{ "summary": { "count": 4, "sumUzs": "1840000.00", "lastPurchaseAt": "…", "debtUzs": "0.00" },
  "orders": { "items": [ … ], "nextCursor": null },
  "quotes": [ … ] }
```
- `orders` — mijozning **hamma** buyurtmalari (bekor qilinganlar ham, holati bilan; manba 02, 6.10: «rad etildi»). Qator: raqam, holat, sana, `itemsSummary`, `totalUzs`, `acceptedUzs`, `segment`.
- `debtUzs` faqat optom buyurtmalar bo'yicha (4.9.5).
- «+ Sotuv summasini kiritish» tugmasi 1-modulning `POST /deals/:id/win` yo'lini ishlatadi (`sales.wonOnlyFromOrder = false` bo'lsa).

### 4.16.2. `Client.purchasesCount` va `purchasesSumUzs`
`recalcClientPurchases(tx, clientId)`:
```sql
SELECT COUNT(*), COALESCE(SUM("totalUzs"), 0) FROM "Order"
WHERE "clientId" = $1 AND status = 'DELIVERED' AND "isTest" = false
```
Natija 1-modulning `setPurchaseStats(clientId, { count, sumUzs }, { tx })` servisi bilan yoziladi (A.1.3: boshqa modul jadvaliga to'g'ridan-to'g'ri yozilmaydi). Chaqiriladi: «Mijozga berildi», optom `PAID` va undan orqaga, `MANUAL` buyurtma, merge hook. Hisob har safar to'liq yig'indi bilan qilinadi (+1/−1 emas), shuning uchun xato to'planib qolmaydi. `isTest` buyurtmalar (8-modul sinov do'koni) soniga ham, summaga ham kirmaydi.

### 4.16.3. Xarid ta'rifi
Xarid = `DELIVERED` holatidagi, `isTest = false` buyurtma. `BOUGHT`/`NOT_BOUGHT` tablari (1.13.1) shunga tayanadi.

### 4.16.4. Savatdagi mijoz
`client.trashed` va `client.restored` hodisalarini tinglovchi shu mijoz buyurtmalarining `Order.clientHidden` ustunini yangilaydi. Ro'yxat indeksi shu ustunni o'z ichiga oladi, shuning uchun har so'rovda `Client` bilan `JOIN` kerak emas.

## 4.17. Boshqa modullar bilan bog'lanish

### 4.17.1. 1-modul: `deal.won` → qo'lda buyurtma
Asinxron tinglovchi (commit'dan keyin, BullMQ). Shart: `manual = true` va `amount > 0`.
1. 1-modulning `getDealById(dealId, opts)` bilan murojaat o'qiladi. Kalit `externalKey = "deal-won:{dealId}:{closedAt ISO}"`. Shu kalitli buyurtma bor bo'lsa — hech narsa qilinmaydi (ish qayta bajarilsa ham ikkinchi buyurtma bo'lmaydi; murojaat qayta ochilib yana «Sotildi» bo'lsa, `closedAt` boshqa bo'ladi va yangi buyurtma yaratiladi).
2. `Order`: `kind = MANUAL`, `status = DELIVERED`, `segment = deal.segment`, `dealId`, `sellerId = client.ownerId` (manba 2.3: «sotuvchi — mas'ul»), `rate` = joriy, `totalUzs = amount`, `warehouseId = null`, `deliveredAt = deal.closedAt`, tovar qatorlarisiz.
3. To'lov qatori: `CASH`, `amount`, `ACCEPTED` (manba: «naqd, berilgan»).
4. `recalcClientPurchases`, sotuvdan keyingi vazifa (4.8.6), `ClientEvent order.created { manual: true }`.
5. Hodisa `order.delivered`. Savdo hisobotiga kiradi.

Bu buyurtma qoldiqqa tegmaydi va «Mijozga berildi» tugmasini ko'rsatmaydi.

### 4.17.2. 1-moduldan kutilayotgan servislar
| Servis | Vazifasi |
|---|---|
| `ensureActiveDealForOrder(clientId, { amount, stageId? }, actor, opts) → { dealId }` | Faol murojaat bo'lmasa — `OPEN`, 1-bosqich (yoki `stageId`), `needsReply = false`. `UNSORTED` bo'lsa — `OPEN`, 1-bosqich. `SPAM` bo'lsa — tizim qayta ochadi (`OPEN`, 1-bosqich, tarixda sabab «buyurtma yaratildi»). `OPEN` va `stageId` berilgan bo'lsa — shu bosqichga. Har holda `Deal.amount = amount` (manba 2.2: «bitim summasi buyurtma summasiga tenglanadi») |
| `winDealFromOrder(dealId, { orderId, amount }, actor, opts)` | 1.7.2 dagi natija, lekin `sales.wonOnlyFromOrder` tekshirilmaydi va `deal.won { manual: false, orderId }` yuboriladi |
| `getDealById(dealId, opts)`, `searchClientIds(q, segment, limit)` | O'qish |
| `setPurchaseStats(clientId, { count, sumUzs }, opts)` | 4.16.2 |
| `resolveVehicleModel(text, { create })` | 4.5.2.5. `VehicleModel`da `make`, `model`, `imageUrl?` maydonlari bo'lishi kerak |
| `recordClientEvent({ clientId, dealId?, actor, type, data }, opts)` | `ClientEvent` yozish |

### 4.17.3. Merge hook
```ts
registerClientMergeHook('sales', async ({ tx, primaryId, secondaryId, dealMoves, actor }) => {
  // Order, Quote, Invoice, PaymentReceipt, PriceListFile, CrossSellOffer: clientId = primaryId
  // dealMoves bo'yicha: Order.dealId (fromDealId → toDealId); Quote murojaatga bog'lanmagan, clientId bo'yicha ko'chadi
  // Order.clientHidden = false (asosiy karta o'chirilmagan)
  // recalcClientPurchases(tx, primaryId)
});
```
Hook imzosi S.2.3 bo'yicha (`ClientMergeContext`: `tx`, `primaryId`, `secondaryId`, `dealMoves`, `actor`). Hook'lar modul raqami tartibida chaqiriladi (2 → 3 → 4 → 6 → 8 → 9), hammasi bitta tranzaksiyada.
`dealMoves` (`LOST (MERGED)` qilingan murojaat → qolgan faol murojaat) bo'yicha hook `Order.dealId` ni `fromDealId` dan `toDealId` ga almashtiradi (2- va 3-modullar hook'lari kabi). `Quote` murojaatga bog'lanmagan (4.12.1 da `dealId` yo'q), shuning uchun u faqat `clientId` bo'yicha ko'chadi.

### 4.17.4. 5-modul (oylik) uchun maydonlar
Sotuvdan ulush (manba 05, 5.1) quyidagilarga tayanadi:
| Kerakli narsa | Qayerda |
|---|---|
| Sotuvchi | `Order.sellerId` |
| Oy | `Order.createdAt` (kompaniya vaqt zonasida; manba: «shu oyda tuzilgan») |
| Holat sharti | `status ∈ {CONFIRMED, DELIVERED}` («bron» yoki «berildi») |
| To'langan summa | `Order.acceptedUzs` |
| Buyurtma summasi | `Order.totalUzs` |
| Brend | `OrderItem.brandId` (snapshot) |
| Qator summasi | `OrderItem.lineTotalUzs` (= miqdor × narx) |

Servis: `orders.payrollLines({ sellerIds, from, to }) → { orderId, number, createdAt, sellerId, status, totalUzs, paidUzs, acceptedUzs, paidRatio, lines: { brandId, brandName, quantity, unitPriceUzs, lineTotalUzs }[] }[]` (S.3.5). `isTest = true` va `CANCELLED` buyurtmalar kirmaydi. Ulush formulasi (`lineTotalUzs × paidRatio × brandPercent ÷ 100 ÷ kurs`) va kurs tanlash 5-modulda. Pulga oid o'zgarishlarda `order.payment_changed`, `order.delivered`, `order.cancelled` hodisalari 5-modul keshini bekor qiladi.

### 4.17.5. 8-modul (kuryer)
Kuryerga berish bu modulda **faqat ma'lumot va hodisa**. 8-modul:
- buyurtma oynasidagi kuryer blokini o'z yo'llari bilan ko'rsatadi;
- `orders.getDeliveryContext(orderId, actor) → { orderId, number, label, segment, deliverable, clientId, clientName, phone (birinchi raqam), address: { lat, lng, label } | null (birinchi manzil), items: { name, qty }[], totalUzs, cashToCollectUzs }` servisini chaqiradi. `label` — ekrandagi raqam (`orders.numberPrefix` + `number`); `deliverable = (status ≠ CANCELLED)` — 8-modul kutgan talqin (8.4.3: «bekor qilinmagan»); bekor qilingan buyurtmaga kuryer biriktirilmaydi; `cashToCollectUzs = plannedUzs` (kiritilgan, lekin hali qabul qilinmagan to'lov; to'liq to'langan bo'lsa 0 — manba 5.2);
- `order.cancelled` hodisasida yo'ldagi yetkazishni bekor qiladi.
Yetkazish buyurtma holatini va to'lovini o'zgartirmaydi (manbada ham kuryer olgan naqd uning qo'lidagi pul hisobiga yoziladi).

### 4.17.6. 9-modul (1C) uchun yozish nuqtalari
| Servis | Vazifasi |
|---|---|
| `products.upsertFromExternal(batch: ExternalProduct[], opts)` | `source = ONE_C`, `(source, externalId)` bo'yicha yaratadi yoki yangilaydi; narx turlari, mos mashinalar, omborlar qoldig'i (`SYNC` harakati, `reserved` saqlanadi) |
| `products.removeMissingExternal(seenExternalIds, opts)` | 1C'da yo'qolgan `ONE_C` tovarlarini yumshoq o'chiradi. `MANUAL` va `CSV` tovarlarga tegmaydi (manba 8.1) |
| `warehouses.ensure(code, name, opts)` | 1C'dagi omborni yaratadi yoki topadi |
| `fx.setRate({ rate, source: 'ONE_C' }, actor, opts)` | 4.4 |
| `orders.createExternal({ source: 'ONE_C' \| 'SHOP', externalKey, externalNumber?, clientId, segment, items: { productId, qty, unitPriceUzs, unitPriceUsd? }[], rate?, isTest, comment? }, actor, opts) → { orderId, label }` | Tashqi buyurtma (`kind = EXTERNAL`, `Order.externalSource = source`, `externalKey`, `externalNumber`). Oldingi nomi `orders.importExternal` |
| `orders.confirmExternal(orderId, actor, opts)`, `orders.cancel(orderId, { reason }, actor, opts)` | Tasdiqlash va bekor qilish (`actor = SYSTEM` bo'lishi mumkin) |
| `clientBalances.upsertExternal(rows: { clientId, balanceUzs, balanceUsd? }[], opts)` | 1C qarz qoldiqlari (`ClientExternalBalance`, 4.17.8). Oldingi nomi `upsertWholesaleDebts` |
| `registerPaymentProvider`, `invoices.mark*` | 4.10 |
| `receipts.ingest` | 4.11 |
| `registerOrderListParser(impl: OrderListParser)`, `matchListLines` | 4.9.2 |

Har partiyadan keyin `product.changed { productIds }` hodisasi bitta yuboriladi (har tovar uchun alohida emas).

### 4.17.7. 7-modul (global qidiruv)
`orders.findByNumber(q, actor, limit = 4) → [{ id, number, clientId, clientName }]` — 4.3 ko'rish filtri bilan.

### 4.17.8. 8-modul do'koni
Mijozlar uchun mobil do'kon 8-modulda (standart o'chiq, `shop.enabled = false`). 4-modul unga quyidagilarni beradi:
| Servis | Vazifasi |
|---|---|
| `orders.createExternal({ source: 'SHOP', externalKey, clientId, segment, items, rate?, isTest, comment? }, actor, opts) → { orderId, label }` | Do'kon buyurtmasi: to'lovsiz, `NEW` («Jarayonda»). Bitim summasi buyurtmaga tenglanadi (`ensureActiveDealForOrder`). `isTest = true` buyurtma `Order.isTest`ga yoziladi |
| `orders.cancel(orderId, { reason }, actor, opts)` | Do'kon yoki 9-modul bekor qiladi (4.8.5 qoidalari) |
| `getClientBalance(clientId) → { balanceUzs, balanceUsd?, source: 'ORDERS' \| 'ONE_C' }` | 1C snapshot (`ClientExternalBalance`) bo'lsa shu (`source = ONE_C`), aks holda optom nasiyalaridan (`debtUzs` yig'indisi, `source = ORDERS`, 4.9.5) |
| `getReconciliation(clientId, from, to) → { openingBalanceUzs, rows, closingBalanceUzs }` | Solishtirma dalolatnoma: buyurtmalar va to'lovlar bo'yicha qatorlar |
| `productLookup.*` | `findByNorms`, `search`, `searchUnlinked`, `listUnlinked`, `searchByVehicleWords`, `vehicleNames`, `shopSearch`, `shopGet`, `shopFacets`, `shopPrice` (8.12 imzolari). Yashirin tovar hech qayerda qaytmaydi |
- **`ClientExternalBalance`** (`clientId` PK, `balanceUzs`, `balanceUsd?`, `syncedAt`) — 1C qarz qoldig'ining oxirgi snapshot'i. Uni faqat `clientBalances.upsertExternal` yozadi (9-modul, 4.17.6).
- `isTest` buyurtma analitika, sotuvchi ulushi (oylik) va mijozning xaridlar soniga kirmaydi (4.16.2, 4.17.4).
- Hodisalar `order.delivered`, `order.cancelled` (4.18) 8-modulga do'kon buyurtmasi holatini yangilash uchun keladi.

## 4.18. Hodisalar

| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `order.created` | `{ orderId, clientId, segment, kind, sellerId, totalUzs, isTest }` | 7 (async), socket |
| `order.updated` | `{ orderId, fields }` | socket |
| `order.delivered` | `{ orderId, clientId, segment, kind, sellerId, totalUzs, acceptedUzs, createdAt, deliveredAt, isTest }` | 5 kesh, 6 `order_delivered_sms` (avto-SMS: `isTest = false`, faqat yoqilgandan keyin yaratilgan va bir marta), 7, 8 do'kon buyurtmasini `COMPLETED` qiladi (async), socket |
| `order.cancelled` | `{ orderId, clientId, segment, reason, isTest }` | 5, 7, 8 (yetkazish va do'kon buyurtmasi), 9 (async), socket |
| `order.payment_changed` | `{ orderId, acceptedUzs, paidUzs }` | 5 (async), socket |
| `order.wholesale_stage_changed` | `{ orderId, from, to }` | socket |
| `invoice.created` | `{ invoiceId, groupId, orderId, provider, amountUzs }` | socket |
| `invoice.paid`, `invoice.refunded` | `{ invoiceId, orderId, clientId, provider, amountUzs }` | 2 (chatga ichki izoh), 5 (async), socket |
| `receipt.created` | `{ receiptId, clientId, matchStatus, orderId? }` | socket |
| `receipt.confirmed` | `{ receiptId, clientId, orderId?, locale }` | 2 (mijozga avtoxabar, async), socket |
| `quote.saved` | `{ quoteId, clientId }` | socket |
| `product.changed`, `stock.changed` | `{ productIds }` | 8 katalog keshi (async), socket |
| `exchange_rate.changed` | `{ rate, source, effectiveAt }` | 5 `genAll++`, 8 do'kon narxi keshi (async), socket |
| `pricelist.ready` | `{ id, clientId }` | socket (`user:{id}`) |

**Tinglaydi:** `deal.won` (4.17.1), `client.trashed` / `client.restored` (4.16.4), merge hook (4.17.3).

**Socket xonalari:** buyurtma hodisalari `admins`, `segment:WHOLESALE` (optom buyurtmalar uchun) va `user:{sellerId}` xonalariga yuboriladi. Operator boshqa operator buyurtmasi hodisasini olmaydi (4.3).

**Tarix (`ClientEvent`) turlari:** `order.created`, `order.delivered`, `order.cancelled`, `order.stage_changed`, `order.payment_added`, `order.post_sale_skipped`, `quote.saved`, `invoice.created`, `invoice.paid`, `invoice.refunded`, `receipt.confirmed`, `receipt.unconfirmed`.

## 4.19. API yo'llari (jamlanma)

| Metod va yo'l | Ruxsat | Band |
|---|---|---|
| `GET /api/v1/products` | `products.read` | 4.5.5 |
| `GET /api/v1/products/:id` | `products.read` | 4.5.5.1 |
| `GET /api/v1/products/facets` | `products.read` | 4.5.5.2 |
| `GET /api/v1/products/vehicle-tree` | `products.read` | 4.5.5.3 |
| `GET /api/v1/products/:id/chat-text` | `products.read` | 4.5.5.4 |
| `POST /api/v1/products` | `products.manage` | 4.5.3 |
| `PATCH /api/v1/products/:id` | `products.manage` | 4.5.3 |
| `DELETE /api/v1/products/:id` | `products.manage` | 4.5.3 |
| `PUT /api/v1/products/:id/stock` | `products.manage` | 4.5.3 |
| `GET/POST /api/v1/brands`, `PATCH /api/v1/brands/:id` | `products.read` / `products.manage` | 4.5.3 |
| `GET/PUT /api/v1/product-categories` | `products.read` / `products.manage` | 4.5.3 |
| `GET/PUT /api/v1/warehouses` | `products.read` / `products.manage` | 4.5.3 |
| `GET /api/v1/exchange-rates/current` | `products.read` | 4.4.5 |
| `GET/POST /api/v1/exchange-rates` | `products.manage` | 4.4.5 |
| `POST /api/v1/orders` | `orders.create` | 4.8.1, 4.9.1 |
| `POST /api/v1/orders/preview` | `orders.create` | 4.8.2 |
| `GET /api/v1/orders` | `orders.create` | 4.8.7 |
| `GET /api/v1/orders/counts` | `orders.create` | 4.8.7 |
| `GET /api/v1/orders/:id` | `orders.create` | 4.8.8 |
| `PATCH /api/v1/orders/:id` | `orders.create` | 4.8.8 |
| `POST /api/v1/orders/:id/deliver` | `orders.deliver` | 4.8.4 |
| `POST /api/v1/orders/:id/cancel` | `orders.deliver` | 4.8.5 |
| `POST /api/v1/orders/wholesale/parse-list` | `orders.create` | 4.9.2 |
| `GET /api/v1/orders/wholesale/board` | `orders.create` | 4.9.3 |
| `GET /api/v1/orders/wholesale/board/:stage` | `orders.create` | 4.9.3 |
| `POST /api/v1/orders/:id/wholesale-stage` | `orders.create` | 4.9.3 |
| `GET /api/v1/orders/:id/ready-message` | `orders.create` | 4.9.3 |
| `POST /api/v1/orders/:id/payments` | `orders.wholesalePayments` | 4.9.4 |
| `POST /api/v1/orders/:id/payments/:paymentId/void` | `orders.deliver` | 4.9.4 |
| `POST /api/v1/orders/:id/invoices` | `invoices.create` | 4.10.3 |
| `GET /api/v1/orders/:id/invoices` | `invoices.create` | 4.10.3 |
| `GET /api/v1/orders/:id/invoices/share-text` | `invoices.create` | 4.10.3 |
| `GET /api/v1/invoices` | `invoices.readAll` | 4.10.3 |
| `GET /api/v1/payment-providers` | `invoices.create` | 4.10.3 |
| `GET /api/v1/receipts` | `receipts.manage` | 4.11.4 |
| `GET/PATCH /api/v1/receipts/:id` | `receipts.manage` | 4.11.4 |
| `POST /api/v1/receipts/:id/confirm` | `receipts.manage` | 4.11.4 |
| `POST /api/v1/receipts/:id/unconfirm` | `receipts.manage` | 4.11.4 |
| `POST/GET /api/v1/clients/:id/quotes` | `orders.create` | 4.12.3 |
| `DELETE /api/v1/quotes/:id` | `orders.create` | 4.12.3 |
| `POST /api/v1/quotes/text` | `orders.create` | 4.12.3 |
| `GET /api/v1/quotes/:id/order-draft` | `orders.create` | 4.12.3 |
| `POST /api/v1/clients/:id/price-lists/count` | `priceLists.create` | 4.13.2 |
| `POST/GET /api/v1/clients/:id/price-lists` | `priceLists.create` | 4.13.2 |
| `GET /api/v1/price-lists/:id`, `…/download` | `priceLists.create` | 4.13.2 |
| `POST /api/v1/price-lists/uploaded` | `priceLists.upload` | 4.13.2 |
| `GET /api/v1/price-lists/uploaded` | `priceLists.create` | 4.13.2 |
| `GET /api/v1/clients/:id/cross-sell` | `orders.create` | 4.14.2 |
| `POST /api/v1/clients/:id/cross-sell/offers` | `orders.create` | 4.14.3 |
| `GET /api/v1/cross-sell-rules` | `orders.create` | 4.14.4 |
| `PUT /api/v1/cross-sell-rules` | `settings.manage` | 4.14.4 |
| `POST /api/v1/postal/calculate` | `postal.calculate` | 4.15.3 |
| `GET /api/v1/clients/:id/purchases` | mijoz kartasiga kirish (1.5) | 4.16.1 |

## 4.20. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)

`orders.create`, `orders.deliver`, `products.costPrice` S.5.2 yagona jadvalida (13-shartnomalar.md).

| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `orders.readAll` | ✓ | — | ✓ | Segmentdagi hamma buyurtma (manba 04, 1: optom bo'limdagi hammasini ko'radi). Operator faqat o'z sotganini |
| `orders.wholesalePayments` | ✓ | — | ✓ | Nasiyaga to'lov qo'shish (4.9.4) |
| `products.read` | ✓ | ✓ | ✓ | Tovarlar, omborlar, kurs |
| `products.manage` | ✓ | — | — | Tovar bazasi, CSV import va eksport, qoldiq, omborlar, kurs (manba 8.2: «faqat admin»). Kursni 5-modulning `payroll.manage` ruxsati ham kirita oladi (4.4.5) |
| `invoices.create` | ✓ | ✓ | ✓ | Online to'lov havolasi |
| `invoices.readAll` | ✓ | — | — | Hamma hisoblar ro'yxati |
| `receipts.manage` | ✓ | ✓ | ✓ | «To'lovlar» sahifasi (manba 01, 2.2) |
| `priceLists.create` | ✓ | ✓ | ✓ | Prays-list tayyorlash |
| `priceLists.upload` | ✓ | — | — | Tayyor prays faylini yuklash (manba 01, 2.2) |
| `postal.calculate` | ✓ | ✓ | — | Pochta hisoblash (manba 01, 2.1: optom menejerga chiqmaydi) |

## 4.21. Sozlamalar registriga qo'shiladi

| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `orders.numberPrefix` | GLOBAL | ✓ | `"Z"` | `[A-Z]{0,3}` |
| `orders.paymentMethods` | GLOBAL | ✓ | `[{code:"USD",name:"Dollar",currency:"USD"},{code:"CASH",name:"Naqd",currency:"UZS"},{code:"CARD",name:"Plastik",currency:"UZS"},{code:"CLICK",name:"Click",currency:"UZS"},{code:"TRANSFER",name:"O'tkazma",currency:"UZS"},{code:"FIRM",name:"Firma orqali",currency:"UZS",requiresFirm:true}]` | `code` `[A-Z_]{2,20}`, noyob; `CASH` majburiy (4.7.5); `SETTLEMENT` va provayder kodlari band; 1–20 ta |
| `orders.paymentFirms` | GLOBAL | ✓ | `[]` | `[{ code, name }]`, 0–50 ta. KALODKA seed'ida: ALIF, UZUM, UZUM NASIYA, BTS, MONAER BRAKE SYSTEM MCHJ |
| `orders.postSaleReminder` | GLOBAL | — | `{ enabled: true, time: "10:00", text: { uz: "Mahsulot holatini so'rash", ru: "Узнать состояние товара" }, categoryDays: [] }` | `time` `HH:mm`; `categoryDays: [{ vehicleTypeCode, categoryId, days: 1–3650 }]` |
| `orders.wholesaleDealStageId` | WHOLESALE | — | `null` | uuid \| null, optom voronkasi bosqichi |
| `orders.wholesaleReadyText` | GLOBAL | ✓ | `{ uz: "{number} raqamli buyurtmangiz tayyor ✅ Jami: {total}. Olib ketishingiz yoki jo'natib berishimiz mumkin.", ru: "Ваш заказ {number} готов ✅ Итого: {total}. Можете забрать или мы отправим." }` | 1–1000 belgi |
| `products.chatText` | GLOBAL | ✓ | `{ uz: "{brand} {name} — {price} so'm", ru: "{brand} {name} — {price} сум" }` | |
| `payments.invoiceMinAmountUzs` | GLOBAL | ✓ | `"1000"` | Decimal ≥ 1 |
| `payments.invoiceShareText` | GLOBAL | ✓ | `{ uz: "Buyurtma {number}: {amount} so'm. To'lov havolasi:\n{links}", ru: "Заказ {number}: {amount} сум. Ссылка на оплату:\n{links}" }` | |
| `payments.receiptConfirmedText` | GLOBAL | — | `{ uz: "To'lovingiz qabul qilindi. Buyurtmangizni jo'natishga tayyorlayapmiz.", ru: "Ваш платёж принят. Готовим заказ к отправке." }` | |
| `payments.receiptMatchTolerance` | GLOBAL | — | `{ percent: "1", minUzs: "1000" }` | `percent` 0–10, `minUzs` ≥ 0 |
| `postal.tariffs` | GLOBAL | ✓ | `{ brackets: [], extraPerKgUzs: null }` | 4.15.1 |
| `wholesale.priceTypes` (1.18 dagi kalit) | GLOBAL | ✓ | `[]` | Element sxemasi shu modulda aniqlanadi: `{ code, name, currency }` (4.5.2.1) |

## 4.22. Prisma sxema

```prisma
enum Currency { UZS USD }
enum ProductSource { MANUAL CSV ONE_C }
enum StockMovementType { SALE RESERVE RELEASE ADJUSTMENT IMPORT SYNC }
enum RateSource { ONE_C MANUAL }   // 'SETTING' bazada saqlanmaydi: yozuv yo'q bo'lsa fx qaytaradi (4.4.2)
enum OrderKind { STANDARD MANUAL EXTERNAL }
enum OrderStatus { NEW CONFIRMED DELIVERED CANCELLED }
enum WholesaleStage { LIST_RECEIVED PICKING READY SHIPPED PAID }
enum PaymentSource { MANUAL ONLINE SETTLEMENT }
enum PaymentLineStatus { PLANNED ACCEPTED VOIDED }
enum InvoiceStatus { NEW PENDING PAID CANCELLED }
enum ReceiptStatus { NEW CONFIRMED }
enum ReceiptMatch { MATCHED MISMATCH NO_ORDER }
enum MatchedBy { AUTO MANUAL }
enum JobStatus { QUEUED RUNNING DONE FAILED }
enum PriceListFormat { PDF XLSX CSV }
enum PriceListKind { GENERATED UPLOADED }

model Brand {
  id        String   @id @default(uuid(7)) @db.Uuid
  name      String   @unique
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now()) @db.Timestamptz
  products  Product[]
}

model ProductCategory {
  id       String  @id @default(uuid(7)) @db.Uuid
  name     String  @unique
  position Int     @default(0)
  isActive Boolean @default(true)
  products Product[]
}

model Warehouse {
  id                 String  @id @default(uuid(7)) @db.Uuid
  code               String  @unique
  name               String
  position           Int     @default(0)
  isActive           Boolean @default(true)
  isDefaultRetail    Boolean @default(false)
  isDefaultWholesale Boolean @default(false)
  stocks             ProductStock[]
  // har bayroq uchun bittadan true: qisman noyob indeks WHERE "isDefaultRetail" (va Wholesale) — migratsiyada SQL
}

model Product {
  id                String        @id @default(uuid(7)) @db.Uuid
  code              String
  catalogNumber     String?
  name              String
  fullName          String?
  brandId           String?       @db.Uuid
  brand             Brand?        @relation(fields: [brandId], references: [id])
  categoryId        String?       @db.Uuid
  category          ProductCategory? @relation(fields: [categoryId], references: [id])
  quality           String?
  unit              String        @default("dona")
  manufacturer      String?
  model             String?
  color             String?
  characteristics   String?
  description       String?
  imageUrl          String?
  retailPrice       Decimal?      @db.Decimal(14, 2)
  retailSalePrice   Decimal?      @db.Decimal(14, 2)
  wholesalePriceUsd Decimal?      @db.Decimal(14, 2)
  costPrice         Decimal?      @db.Decimal(14, 2)
  costCurrency      Currency      @default(UZS)
  stockTotal        Decimal       @default(0) @db.Decimal(14, 3)
  reservedTotal     Decimal       @default(0) @db.Decimal(14, 3)
  isHidden          Boolean       @default(false)
  source            ProductSource @default(MANUAL)
  externalId        String?
  searchText        String        @default("")
  codeKey           String        @default("")
  catalogNormalized String?
  createdAt         DateTime      @default(now()) @db.Timestamptz
  updatedAt         DateTime      @updatedAt @db.Timestamptz
  deletedAt         DateTime?     @db.Timestamptz
  version           Int           @default(0)
  prices            ProductPrice[]
  stocks            ProductStock[]
  fits              ProductFit[]
  @@unique([source, externalId])
  @@index([brandId])
  @@index([categoryId])
  @@index([quality])
  // UNIQUE (code) WHERE "deletedAt" IS NULL
  // GIN gin_trgm_ops: searchText, codeKey
  // INDEX (catalogNormalized text_pattern_ops) — migratsiyada SQL (8-modul kross-katalog)
  // Ro'yxat indeksi: ("isHidden", "deletedAt", (stockTotal - reservedTotal) > 0 DESC, name) — migratsiyada SQL
}

model ProductPrice {
  productId     String   @db.Uuid
  product       Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  priceTypeCode String
  amount        Decimal  @db.Decimal(14, 2)
  currency      Currency
  @@id([productId, priceTypeCode])
}

model ProductStock {
  productId   String    @db.Uuid
  product     Product   @relation(fields: [productId], references: [id], onDelete: Cascade)
  warehouseId String    @db.Uuid
  warehouse   Warehouse @relation(fields: [warehouseId], references: [id])
  quantity    Decimal   @default(0) @db.Decimal(14, 3)
  reserved    Decimal   @default(0) @db.Decimal(14, 3)
  updatedAt   DateTime  @updatedAt @db.Timestamptz
  @@id([productId, warehouseId])
  // CHECK (quantity >= 0 AND reserved >= 0 AND reserved <= quantity) — migratsiyada SQL
}

model ProductFit {
  id             String  @id @default(uuid(7)) @db.Uuid
  productId      String  @db.Uuid
  product        Product @relation(fields: [productId], references: [id], onDelete: Cascade)
  vehicleModelId String? @db.Uuid
  rawName        String
  @@index([vehicleModelId, productId])
  @@index([productId])
}

model StockMovement {
  id            String            @id @default(uuid(7)) @db.Uuid
  productId     String            @db.Uuid
  warehouseId   String            @db.Uuid
  type          StockMovementType
  quantityDelta Decimal           @default(0) @db.Decimal(14, 3)
  reservedDelta Decimal           @default(0) @db.Decimal(14, 3)
  orderId       String?           @db.Uuid
  actorId       String?           @db.Uuid
  note          String?
  createdAt     DateTime          @default(now()) @db.Timestamptz
  @@index([productId, createdAt(sort: Desc)])
  @@index([orderId])
}

model ExchangeRate {
  id          String     @id @default(uuid(7)) @db.Uuid
  rate        Decimal    @db.Decimal(14, 4)
  source      RateSource
  effectiveAt DateTime   @default(now()) @db.Timestamptz
  createdById String?    @db.Uuid
  createdAt   DateTime   @default(now()) @db.Timestamptz
  @@index([effectiveAt(sort: Desc)])
}

model Order {
  id                      String          @id @default(uuid(7)) @db.Uuid
  number                  Int             @unique @default(autoincrement())
  segment                 Segment
  kind                    OrderKind       @default(STANDARD)
  status                  OrderStatus     @default(NEW)
  wholesaleStage          WholesaleStage?
  wholesaleStageChangedAt DateTime?       @db.Timestamptz
  clientId                String          @db.Uuid
  clientHidden            Boolean         @default(false)
  dealId                  String?         @db.Uuid
  vehicleId               String?         @db.Uuid
  sellerId                String?         @db.Uuid
  createdById             String?         @db.Uuid
  warehouseId             String?         @db.Uuid
  rate                    Decimal         @db.Decimal(14, 4)
  rateSource              String
  totalUzs                Decimal         @db.Decimal(14, 2)
  paidUzs                 Decimal         @default(0) @db.Decimal(14, 2)
  acceptedUzs             Decimal         @default(0) @db.Decimal(14, 2)
  itemsQuantity           Decimal         @default(0) @db.Decimal(14, 3)
  itemsSummary            String          @default("")
  note                    String?
  quoteId                 String?         @db.Uuid
  idempotencyKey          String?
  requestHash             String?
  externalKey             String?         @unique
  externalNumber          String?
  externalSource          String?         // 'ONE_C' | 'SHOP' (kind = EXTERNAL)
  isTest                  Boolean         @default(false)   // 8-modul sinov do'koni: analitika, oylik va xaridlar hisobiga kirmaydi
  postSaleTaskId          String?         @db.Uuid
  confirmedAt             DateTime?       @db.Timestamptz
  deliveredAt             DateTime?       @db.Timestamptz
  deliveredById           String?         @db.Uuid
  cancelledAt             DateTime?       @db.Timestamptz
  cancelledById           String?         @db.Uuid
  cancelReason            String?
  createdAt               DateTime        @default(now()) @db.Timestamptz
  updatedAt               DateTime        @updatedAt @db.Timestamptz
  version                 Int             @default(0)
  items                   OrderItem[]
  payments                OrderPayment[]
  invoices                Invoice[]
  @@unique([createdById, idempotencyKey])
  @@index([segment, clientHidden, status, createdAt(sort: Desc)])
  @@index([segment, sellerId, createdAt(sort: Desc)])
  @@index([clientId, createdAt(sort: Desc)])
  @@index([segment, wholesaleStage, wholesaleStageChangedAt(sort: Desc)])
  @@index([sellerId, status, createdAt])
}

model OrderItem {
  id            String   @id @default(uuid(7)) @db.Uuid
  orderId       String   @db.Uuid
  order         Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  position      Int
  productId     String   @db.Uuid
  productCode   String
  catalogNumber String?
  name          String
  brandId       String?  @db.Uuid
  brandName     String?
  categoryId    String?  @db.Uuid
  unit          String
  quantity      Decimal  @db.Decimal(14, 3)
  unitPriceUzs  Decimal  @db.Decimal(14, 2)
  listPriceUzs  Decimal  @db.Decimal(14, 2)
  priceSource   String   // RETAIL | RETAIL_SALE | WHOLESALE | PRICE_TYPE:<kod>
  priceOriginal Decimal  @db.Decimal(14, 2)
  priceCurrency Currency
  lineTotalUzs  Decimal  @db.Decimal(14, 2)
  unitCostUzs   Decimal? @db.Decimal(14, 2)
  @@index([orderId])
  @@index([productId])
  @@index([categoryId])
}

model OrderPayment {
  id          String            @id @default(uuid(7)) @db.Uuid
  orderId     String            @db.Uuid
  order       Order             @relation(fields: [orderId], references: [id], onDelete: Cascade)
  method      String
  methodName  String
  currency    Currency
  amount      Decimal           @db.Decimal(14, 2)
  amountUzs   Decimal           @db.Decimal(14, 2)
  firmCode    String?
  source      PaymentSource
  status      PaymentLineStatus
  invoiceId   String?           @unique @db.Uuid
  createdById String?           @db.Uuid
  createdAt   DateTime          @default(now()) @db.Timestamptz
  acceptedAt  DateTime?         @db.Timestamptz
  voidedAt    DateTime?         @db.Timestamptz
  @@index([orderId, status])
  @@index([method, acceptedAt])
  // CHECK (amount > 0 AND "amountUzs" > 0) — migratsiyada SQL
}

model Quote {
  id          String      @id @default(uuid(7)) @db.Uuid
  clientId    String      @db.Uuid
  segment     Segment
  createdById String      @db.Uuid
  rate        Decimal     @db.Decimal(14, 4)
  totalUzs    Decimal     @db.Decimal(14, 2)
  lastOrderId String?     @db.Uuid
  createdAt   DateTime    @default(now()) @db.Timestamptz
  deletedAt   DateTime?   @db.Timestamptz
  items       QuoteItem[]
  @@index([clientId, createdAt(sort: Desc)])
}

model QuoteItem {
  id           String  @id @default(uuid(7)) @db.Uuid
  quoteId      String  @db.Uuid
  quote        Quote   @relation(fields: [quoteId], references: [id], onDelete: Cascade)
  position     Int
  productId    String  @db.Uuid
  name         String
  brandName    String?
  quantity     Decimal @db.Decimal(14, 3)
  unitPriceUzs Decimal @db.Decimal(14, 2)
  lineTotalUzs Decimal @db.Decimal(14, 2)
}

model Invoice {
  id           String        @id @default(uuid(7)) @db.Uuid
  number       Int           @unique @default(autoincrement())
  groupId      String        @db.Uuid
  orderId      String        @db.Uuid
  order        Order         @relation(fields: [orderId], references: [id])
  clientId     String        @db.Uuid
  provider     String
  amountUzs    Decimal       @db.Decimal(14, 2)
  status       InvoiceStatus @default(NEW)
  paymentUrl   String
  providerTxId String?
  cancelReason String?
  createdById  String?       @db.Uuid
  createdAt    DateTime      @default(now()) @db.Timestamptz
  pendingAt    DateTime?     @db.Timestamptz
  paidAt       DateTime?     @db.Timestamptz
  cancelledAt  DateTime?     @db.Timestamptz
  version      Int           @default(0)
  @@unique([provider, providerTxId])
  @@index([orderId])
  @@index([groupId])
  @@index([status, paidAt(sort: Desc)])
}

model PaymentReceipt {
  id            String        @id @default(uuid(7)) @db.Uuid
  clientId      String        @db.Uuid
  segment       Segment
  messageId     String?       @unique @db.Uuid
  fileId        String?       @db.Uuid
  amount        Decimal       @db.Decimal(14, 2)
  currency      Currency
  paidAt        DateTime?     @db.Timestamptz
  payerName     String?
  payeeName     String?
  cardLast4     String?
  service       String?
  isSuccessful  Boolean
  raw           Json
  orderId       String?       @db.Uuid
  matchStatus   ReceiptMatch
  matchedBy     MatchedBy?
  status        ReceiptStatus @default(NEW)
  confirmedById String?       @db.Uuid
  confirmedAt   DateTime?     @db.Timestamptz
  searchText    String        @default("")
  createdAt     DateTime      @default(now()) @db.Timestamptz
  version       Int           @default(0)
  @@index([segment, createdAt(sort: Desc)])
  @@index([segment, amount])
  @@index([clientId, status])
  // UNIQUE (orderId) WHERE "matchedBy" = 'AUTO'; GIN gin_trgm_ops: searchText — migratsiyada SQL
}

model PriceListFile {
  id          String          @id @default(uuid(7)) @db.Uuid
  kind        PriceListKind
  segment     Segment
  clientId    String?         @db.Uuid
  format      PriceListFormat
  params      Json?
  status      JobStatus       @default(QUEUED)
  itemCount   Int?
  fileId      String?         @db.Uuid
  error       String?
  isCurrent   Boolean         @default(false)
  createdById String          @db.Uuid
  createdAt   DateTime        @default(now()) @db.Timestamptz
  finishedAt  DateTime?       @db.Timestamptz
  @@index([clientId, createdAt(sort: Desc)])
  @@index([kind, segment, isCurrent])
}

model ClientExternalBalance {
  clientId   String   @id @db.Uuid
  balanceUzs Decimal  @db.Decimal(14, 2)
  balanceUsd Decimal? @db.Decimal(14, 2)
  syncedAt   DateTime @db.Timestamptz
}

model CrossSellRule {
  id                String   @id @default(uuid(7)) @db.Uuid
  name              String
  segment           Segment
  offerCategoryId   String   @db.Uuid
  packQuantity      Decimal  @default(1) @db.Decimal(14, 3)
  maxOffers         Int      @default(2)
  cooldownDays      Int      @default(30)
  requireVehicleFit Boolean  @default(true)
  requireInStock    Boolean  @default(true)
  messageTemplate   Json
  isActive          Boolean  @default(true)
  position          Int      @default(0)
}

model CrossSellOffer {
  id        String   @id @default(uuid(7)) @db.Uuid
  ruleId    String   @db.Uuid
  clientId  String   @db.Uuid
  productId String   @db.Uuid
  userId    String   @db.Uuid
  createdAt DateTime @default(now()) @db.Timestamptz
  @@index([clientId, ruleId, createdAt(sort: Desc)])
}
```

Izohlar:
- `Order.number` va `Invoice.number` uchun alohida PostgreSQL sequence (1.2.4 dagidek); eski buyurtmalar importida raqam yaratilgan sana tartibida beriladi.
- `Order.clientId`, `dealId`, `vehicleId`, `sellerId` boshqa modul jadvallariga tashqi kalit sifatida bog'lanadi (`ON DELETE RESTRICT`); Prisma relation'lar umumiy sxemada qo'shiladi.

## 4.23. Xato kodlari (4-modul)
`PRODUCT_NOT_FOUND`, `PRODUCT_HIDDEN`, `PRODUCT_NO_PRICE`, `PRODUCT_CODE_TAKEN`, `BRAND_NAME_TAKEN`, `CATEGORY_NAME_TAKEN`, `WAREHOUSE_INVALID`, `WAREHOUSE_NOT_EMPTY`, `WAREHOUSE_DEFAULT_REQUIRED`, `STOCK_BELOW_RESERVED`, `RATE_INVALID`, `ORDER_NOT_FOUND`, `ORDER_CLIENT_NO_PHONE`, `ORDER_CLIENT_SEGMENT_MISMATCH`, `ORDER_VEHICLE_INVALID`, `ORDER_STOCK_INSUFFICIENT`, `ORDER_STOCK_CHANGED`, `ORDER_PAYMENT_METHOD_INVALID`, `ORDER_PAYMENT_FIRM_REQUIRED`, `ORDER_PAYMENT_EXCEEDS_TOTAL`, `ORDER_PAYMENT_REQUIRED`, `ORDER_INVALID_STATUS`, `ORDER_WRONG_SEGMENT`, `ORDER_STAGE_EDGE`, `ORDER_UNPAID_CONFIRM_REQUIRED`, `IDEMPOTENCY_KEY_REQUIRED`, `IDEMPOTENCY_MISMATCH`, `QUOTE_NOT_FOUND`, `INVOICE_NOT_FOUND`, `INVOICE_ORDER_CANCELLED`, `INVOICE_AMOUNT_TOO_LOW`, `INVOICE_INVALID_STATUS`, `INVOICE_AMOUNT_MISMATCH`, `INVOICE_PENDING_EXISTS`, `INVOICE_ALREADY_PAID`, `INVOICE_CANCELLED`, `PAYMENT_PROVIDER_NOT_CONFIGURED`, `RECEIPT_NOT_FOUND`, `RECEIPT_ORDER_INVALID`, `PRICELIST_EMPTY`, `PRICELIST_NOT_READY`, `CROSS_SELL_RULE_INVALID`, `POSTAL_TARIFFS_EMPTY`, `POSTAL_WEIGHT_TOO_HIGH`.

## 4.24. Qabul qilish mezonlari (testlar)

**Tovar va qoldiq**
- [ ] Operator tovar ro'yxatida `costPrice` maydonini umuman olmaydi; admin oladi
- [ ] Yashirin tovar qidiruv, prays va buyurtmada chiqmaydi; uni buyurtmaga qo'shish `400 PRODUCT_HIDDEN`
- [ ] «d 1660», «D-1660» va «d1660.» so'rovlari `D1660` kodli tovarni topadi; «кобальт» «Cobalt» mos tovarni topadi
- [ ] `clientVehicleId` berilganda mos tovarlar ro'yxat boshida, `fits: true` bilan; `q` bilan `fitVehicleModelId` filtri ishlamaydi
- [ ] CSV: 3 qatordan 1 tasi xato → 2 tasi yoziladi, hisobotda qator raqami va kod bilan xato; `dryRun` hech narsa yozmaydi
- [ ] 1C sinxroni `MANUAL` tovarni o'chirmaydi; `reserved` qiymatini o'zgartirmaydi
- [ ] Qoldiqni `reserved`dan kam qilish → `409 STOCK_BELOW_RESERVED`

**Dona buyurtma**
- [ ] Telefonsiz mijozga dona buyurtma → `400 ORDER_CLIENT_NO_PHONE`; optom buyurtma telefonsiz yaratiladi
- [ ] To'lov berilmasa `CASH = totalUzs` qatori yaratiladi; to'lov 0 → `400 ORDER_PAYMENT_REQUIRED`; summadan ko'p → `400 ORDER_PAYMENT_EXCEEDS_TOTAL`; firmasiz «Firma orqali» → `400 ORDER_PAYMENT_FIRM_REQUIRED`
- [ ] Summa 500 000, kurs 12 500, to'lov `USD 20` + `CASH 200 000` → `paidUzs = 450 000.00`, `discountUzs = 50 000.00`
- [ ] Bir xil `Idempotency-Key` bilan parallel 5 so'rov → bitta buyurtma, hammasi bir xil `id` qaytaradi; kalit bir xil, tana boshqa → `409 IDEMPOTENCY_MISMATCH`
- [ ] Yaratishda qoldiq va bron o'zgarmaydi
- [ ] Faol murojaati yo'q mijozga buyurtma → yangi `OPEN` murojaat 1-bosqichda, `amount = totalUzs`; `UNSORTED` murojaat `OPEN` bo'ladi
- [ ] Kurs keyin o'zgarsa, eski buyurtmaning `rate`, `totalUsd` va qator narxlari o'zgarmaydi

**Mijozga berildi**
- [ ] Operator `deliver` → `403`
- [ ] Qoldiq 1 ta, ikkita buyurtma (1 tadan) parallel berilsa → bittasi `200`, ikkinchisi `409 ORDER_STOCK_CHANGED`; qoldiq 0, manfiy emas
- [ ] Ombor A'da 0, B'da 5 → A ombori bilan berish `409`, `details.byWarehouse`da B ko'rinadi; `warehouseId = B` bilan `200`
- [ ] Berilgandan keyin: to'lov qatorlari `ACCEPTED`, qoldiq va `stockTotal` kamaygan, `StockMovement SALE` yozilgan, murojaat `WON`, `needsReply = false`, `purchasesCount` +1
- [ ] Sotuvdan keyingi vazifa bitta: gibrid mashina, `days = 200`, berilgan sana 14.12.2026 18:00 (Toshkent) → muddat 02.07.2027 10:00 Toshkent; vazifa egasi mijoz mas'uli
- [ ] `categoryDays` istisnosi bo'lsa eng kichik kun olinadi; mashinasiz mijozda birinchi tur kuni olinadi
- [ ] Ikkita admin bir vaqtda «Mijozga berildi» bossa, biri `200`, ikkinchisi `409 CONFLICT` (versiya) yoki `409 ORDER_INVALID_STATUS`; vazifa bitta

**Bekor qilish**
- [ ] `DELIVERED` buyurtmani bekor qilish → `409 ORDER_INVALID_STATUS`
- [ ] `CONFIRMED` buyurtma bekor qilinsa bron olinadi; ochiq online hisoblar `CANCELLED`
- [ ] Bekor qilingan buyurtma `ALL`, `IN_PROGRESS` tablari, sanoqlar va `purchasesSumUzs`ga kirmaydi

**Optom**
- [ ] Qoldiqdan ko'p son bilan optom buyurtma yaratiladi; qoldiq kamaymaydi
- [ ] Narx: narx turi bor → shu narx; yo'q → optom narx × kurs; u ham yo'q → chakana
- [ ] To'lov 300 000, summa 1 000 000 → `debtUzs = 700 000.00`; mijoz nasiyasi barcha optom buyurtmalar yig'indisi
- [ ] `LIST_RECEIVED`dan `BACK` → `409 ORDER_STAGE_EDGE`; har o'tish `ClientEvent`ga yoziladi
- [ ] `PAID`ga qoldiq bilan `confirmUnpaid`siz → `409 ORDER_UNPAID_CONFIRM_REQUIRED`; tasdiq bilan → `SETTLEMENT` qatori, `debtUzs = 0`, `status = DELIVERED`; orqaga qaytsa `SETTLEMENT` `VOIDED`, `status = NEW`, nasiya qaytadi
- [ ] `READY` + `notify` → 2-modul servisi chaqiriladi; kanal yo'q bo'lsa holat baribir o'zgaradi va `sent: false`
- [ ] Nasiyaga qarzdan ko'p to'lov → `400`
- [ ] «M1203 10\nD1660 x4\nXYZ 2» oddiy rejimda → 2 ta `FOUND` (yoki `AMBIGUOUS`), 1 ta `NOT_FOUND`

**Online to'lov**
- [ ] Hech bir provayder sozlanmagan → `409 PAYMENT_PROVIDER_NOT_CONFIGURED`; 999 so'm → `400 INVOICE_AMOUNT_TOO_LOW`
- [ ] Ikki provayderga hisob yaratildi, biri `PAID` → ikkinchisi `CANCELLED (SIBLING_PAID)`
- [ ] Bir xil `markPaid` ikki marta → ikkinchisi `ALREADY_PAID`, `acceptedUzs` bir marta oshgan
- [ ] Summa mos emas → `INVOICE_AMOUNT_MISMATCH`, hech narsa o'zgarmaydi
- [ ] Berilmagan dona buyurtma (summa 400 000, `CASH 400 000` reja) ga 150 000 online to'lov → `CASH` rejasi 250 000 ga tushadi; berishda `acceptedUzs = 400 000`
- [ ] Qaytarishda to'lov qatori `VOIDED`, `acceptedUzs` kamayadi, buyurtma holati o'zgarmaydi

**Cheklar**
- [ ] Buyurtma 1 000 000, chek 992 000 → bog'lanadi (`tol = 10 000`); 985 000 → `MISMATCH`
- [ ] Buyurtma 50 000, chek 49 100 → bog'lanadi (`tol = 1 000`, minimal chegara)
- [ ] Bitta buyurtmaga ikkinchi chek avtomatik bog'lanmaydi; qo'lda bog'lash mumkin
- [ ] Buyurtmasiz mijoz cheki `NO_ORDER`; keyin buyurtma yaratilsa chek avtomatik bog'lanadi
- [ ] Tasdiqlash `receipt.confirmed` hodisasini mijoz tili bilan yuboradi; `acceptedUzs` o'zgarmaydi

**Taklif, prays, qo'shib sotish, pochta**
- [ ] Taklif saqlash bron yaratmaydi; `order-draft` narx o'zgargan qatorni `priceChanged: true` bilan qaytaradi
- [ ] Prays: 0 tovar → `400 PRICELIST_EMPTY`; 10 000 tovarli PDF worker'da tayyorlanadi va `pricelist.ready` faqat so'ragan xodimga keladi
- [ ] Qo'shib sotish: taklif qilingandan keyin 30 kun ichida panel bo'sh; 31-kuni yana chiqadi; mashinasi yo'q mijozda chiqmaydi
- [ ] Pochta: tariflar `[1000 → 15 000, 3000 → 25 000]`, `extraPerKg 7000`: 800 g → 15 000; 3000 g → 25 000; 4 200 g → 39 000; `extraPerKg = null` bilan 4 200 g → `400 POSTAL_WEIGHT_TOO_HIGH`
- [ ] Optom menejer `postal/calculate` → `403`

**1-modul bilan bog'lanish**
- [ ] Qo'lda «Sotildi» 300 000 summa bilan → `MANUAL` buyurtma, `DELIVERED`, `CASH 300 000 ACCEPTED`, sotuvchi = mas'ul; tinglovchi qayta ishlasa ikkinchi buyurtma yo'q
- [ ] Merge: ikkinchi kartaning buyurtma, taklif va cheklari asosiyga o'tadi, `purchasesCount` yig'indiga teng
- [ ] Savatga yuborilgan mijozning buyurtmalari ro'yxatdan yo'qoladi, tiklansa qaytadi

**Ko'rish**
- [ ] Operator faqat o'zi sotgan buyurtmalarni ro'yxatda ko'radi, lekin mijoz kartasidagi «Xaridlar»da hammasini ko'radi
- [ ] Optom menejer optom segmentidagi hamma buyurtmani ko'radi, dona buyurtmani ko'rmaydi

**Tezlik**
- [ ] Buyurtmalar ro'yxati (200 000 buyurtma, 30 ta qator, to'lovlar bilan) 200 ms dan tez; so'rovlar soni sahifadagi qatorlar soniga bog'liq emas (N+1 yo'q)
- [ ] Tovar qidiruvi 50 000 tovarda 150 ms dan tez
- [ ] Optom doskasi 20 000 optom buyurtmada 300 ms dan tez (sanoq va summalar bilan)
- [ ] 20 qatorli buyurtmani «Mijozga berildi» 300 ms dan tez
- [ ] 10 000 tovarli prays: XLSX 10 soniyadan, PDF 30 soniyadan tez; worker xotirasi 300 MB dan oshmaydi

## 4.25. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday bo'lsa, shunday qilinadi; mo'rt joylar to'g'ri loyihalanadi va sababi yoziladi.**
1. **«Mijozga berildi» bitta tranzaksiya** (4.8.4). Manbadagi tasdiqlash va berish ketma-ket bajariladi va oraliq holat ko'rinmaydi; bittaga birlashtirilsa yarmida to'xtab qolgan buyurtma bo'lmaydi. `CONFIRMED` holati tashqi tizim tasdig'i uchun saqlanadi.
2. **«Yuborilmadi» serverdagi holat emas** (4.2.3). Bu brauzer navbati; takrorni `Idempotency-Key` to'xtatadi.
3. **Qoldiq berishda tanlangan omborda tekshiriladi** va nolgacha «kesilmaydi» (4.8.4). Manbada jami qoldiq tekshirilib, ombor qoldig'i nolda kesilardi; bu qoldiqni jimgina buzadi.
4. **Jami qoldiq — omborlar yig'indisi** (4.5.2.3). Alohida raqam saqlanmaydi, farq paydo bo'lmaydi.
5. **Har to'lov alohida qator, qabul qilingan summa — yig'indi** (4.7.2). Manbadagi «tenglash» online to'lovni yo'qotardi.
6. **Online to'lov reja qatorlarini kamaytiradi**, avval naqd (4.7.5) — manbadagi «naqd qolgan summaga moslanadi» mantiqi serverda.
7. **Bir guruhdagi hisoblardan biri to'lansa, qolganlari bekor** (4.10.6). Ikki marta to'lashning oldi olinadi.
8. **Bekor qilish faqat admin, faqat berilmagan buyurtmada** (4.8.5). Berilgan buyurtmani qaytarish Ombor/1C ishi.
9. **Optom buyurtma ham «To'landi»da murojaatni «Sotildi»ga o'tkazadi** va sotuvdan keyingi vazifa qo'yadi. Manbada optom uchun aytilmagan; optom voronkasida ham «Sotildi» bor, shuning uchun mantiq bir xil.
10. **Optom buyurtmada murojaat bosqichi** `orders.wholesaleDealStageId` sozlamasidan (standart — tegilmaydi, yangi murojaat 1-bosqichda). Manbada «optom bosqichlaridan biriga» deyilgan, qaysi biri aniq emas.
11. **Nasiyaga qisman to'lov yo'li qo'shildi** (4.9.4). Manbada faqat «To'landi» bor edi; bo'lib to'laydigan mijozning qarzi aks holda noto'g'ri ko'rinadi.
12. **Chek tasdig'i pul hisobini o'zgartirmaydi** (manbadagidek). «Bir buyurtma — bitta chek» faqat avtomatik bog'lashga tegishli; qo'lda bir nechta chek bog'lash mumkin. Chek buyurtmadan oldin kelsa, buyurtma yaratilganda qayta solishtiriladi.
13. **Tovar va mashina mosligi `VehicleModel` ID orqali** (4.5.2.5), nom bo'yicha emas.
14. **Qo'shib sotish umumiy qoida** (4.14): tovar turi, dona soni, kunlar, matn sozlanadi; «taklif qilingan» belgisi xabar matnidan emas, `CrossSellOffer` yozuvidan. Svecha statistikasi tovar nomi emas, tovar turi bo'yicha.
15. **To'lov usullari va firmalar sozlamada** (4.21). Manbadagi 6 ta usul standart qiymat; firmalar ro'yxati kompaniyaga xos.
16. **Tovarni admin qo'lda va CSV bilan kiritadi**, 1C esa shu jadvalga yozadi. `code` — yagona kalit.
17. **Xarid = `DELIVERED` buyurtma**, `purchasesCount`/`purchasesSumUzs` har safar to'liq qayta hisoblanadi (4.16.2).
18. **Qo'lda «Sotildi» buyurtmasiga ham sotuvdan keyingi vazifa qo'yiladi** (manba 02, 2.1: «Sotildi — almashtirish eslatmasi o'zi qo'yiladi»).
19. **Eslatma kunlari:** mashina turi kuni, tovar turi bo'yicha istisno bo'lsa eng kichigi; mashina yoki tur noma'lum bo'lsa ro'yxatdagi birinchi tur (4.8.6).
20. **Buyurtma segmenti o'zgarmaydi**, mijoz boshqa segmentga o'tsa ham; kartadagi «Xaridlar» hamma buyurtmani ko'rsatadi.
21. **Pul so'mda 2 xona, `ROUND_HALF_UP`, har amaldan keyin** (4.7.1). Qatorlar yig'indisi jamiga aynan teng bo'ladi.
22. **Prays-list ikkala segmentda ishlaydi** (manbadagi ikki xil yozuvdan umumiyrog'i).
23. **Buyurtma tarkibi yaratilgandan keyin o'zgarmaydi** (manbada tahrirlash yo'q); faqat izoh va mashina.
24. **Optom «To'landi»dan orqaga qaytish** hisob-kitob qatorini bekor qiladi va holatni `NEW`ga qaytaradi; murojaat va vazifa o'zgarmaydi.
25. **Pochta narxi og'irlik oralig'i jadvali** bilan, oxirgi oraliqdan keyin har boshlangan kg uchun qo'shimcha narx (4.15). Manbada faqat «og'irlik bo'yicha, admin sozlaydi» deyilgan.
26. **Admin kursni qo'lda kirita oladi** (4.4.4), chunki 1C ulanmagan mijozda kursni yangilashning boshqa yo'li yo'q.

### Kod yozishda qabul qilingan qarorlar (15.12.2026)
27. **Qulf tartibi:** `Client` → faol `Deal` → `Order` → `Invoice` → `Product` → `ProductStock` (`id` tartibida). Mijoz qatori `FOR NO KEY UPDATE` (tz/04, 33–34-qarorlar). Buyurtma yaratishda mijoz qulflangandan keyin idempotentlik kaliti qayta tekshiriladi.
28. **Qoldiq yozish:** avval `UPDATE`, qator bo'lmasa `INSERT`. `INSERT … ON CONFLICT` da PostgreSQL CHECK'ni taklif qilingan (manfiy) qatorga ham qo'llab, noto'g'ri xato berardi. CHECK buzilsa `ORDER_STOCK_CHANGED`.
29. **Baza darajasidagi himoya:** pul va qoldiq uchun CHECK cheklovlari; `OrderPayment_not_exceeds_total` trigger'i (online bo'lmagan to'lovlar yig'indisi summadan oshmaydi). Kod xato qilsa ham ortiqcha to'lov va manfiy qoldiq yozilmaydi.
30. **Online to'lov** reja qatorlarini kamaytiradi (avval naqd); 0 ga tushgan qator o'chirilmaydi, `VOIDED` bo'ladi (tarix saqlanadi).
31. **Ko'rish huquqi:** `orders.readAll` bo'lmasa ro'yxat va optom doskasi `sellerId` bo'yicha filtrlanadi. Bitta buyurtmani ochish va unga amal qilish segment ichida ruxsat (1.5 dagidek): operator hamkasbining buyurtmasiga ham `PATCH`, online hisob va bosqich o'zgartirishni qila oladi.
32. **`voidPayment`** faqat optom buyurtmada, holat `NEW`/`DELIVERED` da. Dona buyurtmada `409 ORDER_WRONG_SEGMENT` (qabul qilingan to'lovni bekor qilish chegirmani sun'iy oshirardi). `PAID` bosqichida `409 ORDER_INVALID_STATUS`: avval bosqich orqaga qaytariladi.
33. **Ro'yxat matnidan buyurtma** (`parseListText`): tire faqat oldida bo'shliq bo'lsa miqdor ajratuvchisi. `D-1660` — tovar kodi (1 dona), `D-1660 - 5` — 5 dona. Tekshiruvda topilgan: ilgari `D-1660` «`D`, 1660 dona» deb o'qilardi.
34. **Narx konteksti** faqat xodim segmentidagi mijoz uchun: boshqa segment mijozi ID'si bilan `CLIENT_NOT_FOUND`. Aks holda dona operatori optom narxlarini ko'rardi.
35. **Tashqi tasdiqlangan (`CONFIRMED`) optom buyurtma** `PAID`ga o'tganda bron bo'shatiladi; qoldiq kamaytirilmaydi (4.9.1: optomda qoldiqni tashqi tizim yuritadi).
36. **`GET /invoices`** joriy segment bo'yicha; `status=PAID` da tartib ham, kursor ham `(paidAt, id)`.
37. **`upsertFromExternal`:** partiyadagi tovarlar avval `id` tartibida qulflanadi. Kod boshqa faol tovarda band bo'lsa qator o'tkazib yuboriladi va javobdagi `skipped` ro'yxatiga tushadi (partiya to'xtamaydi). Kod bo'yicha topilgan `MANUAL`/`CSV` tovar 1C yozuviga bog'lanadi (`source = ONE_C`, 4.17.6).
38. **`createExternal`** mijoz segmentini, yashirin/o'chirilgan tovarni, manfiy narxni va kursni tekshiradi; bir xil tovar qatorlari birlashtiriladi (turli narx bilan kelsa `400`). `rateSource`: 1C kursi → `ONE_C`, do'kon kursi → `MANUAL`.
39. **Chekni avtomatik bog'lash:** cheki bor buyurtma (qo'lda bog'langan bo'lsa ham) nomzod emas (4.11.3).
40. **Shartnoma nomlari** (S.3.5) `sales.contract.ts` da: `orders.*`, `clientBalances.*`, `products`, `warehouses`, `crossSell`, `fx`, `invoices`. Keyingi modullar shu fayldan oladi. `orders.salesDayStats` qo'shildi (6-modul uchun).
41. **Optom buyurtmada murojaat bosqichi** (`ensureActiveDealForOrder`) xodim nomidan o'zgaradi, shuning uchun `stageChangedManuallyAt` yoziladi va 6-modul AI 3 kun bosqichga tegmaydi. Buyurtma — xodim harakati, AI uni orqaga siljitmasligi to'g'ri.
42. **Band to'lov kodi** faqat `SETTLEMENT`. Provayder kodlari (`CLICK`, `PAYME`) band emas, chunki standart ro'yxatda qo'lda `CLICK` usuli bor; hisobotlar qo'lda va online to'lovni `source` orqali ajratadi.
43. **Ro'yxat sozlamalari:** PUT ro'yxatida bo'lmagan ombor va tovar turi o'chirilmaydi, nofaol bo'ladi (tarixiy buyurtmalar buzilmasin). Qo'shib sotish qoidasi esa o'chiriladi.
44. **Sxema farqlari (4.22):** `Order.vehicleId` FK `SET NULL` (mashina o'chirilsa buyurtma qoladi); tovar ro'yxati indeksi qisman `(name, id) WHERE ko'rinadigan`.
45. **PDF** `playwright-core` + tizimdagi Chromium bilan (`PDF_CHROMIUM_PATH`, S.7 ga qo'shimcha): JS o'chiq, `data:` dan boshqa hamma so'rov bloklangan, hamma qiymat escape qilinadi. Logotip faqat `data:` URI bo'lsa chiqadi. Chromium topilmasa PDF ishlamaydi (serverda o'rnatilishi shart); testlar Chromium'siz mashinada o'tkazib yuboriladi. Shrift NotoSans (OFL 1.1, `assets/fonts/OFL.txt`).
46. **CSV import** har qatorni alohida tranzaksiyada yozadi (4.5.4 dagi «500 qator bitta tranzaksiya» o'rniga): bitta yomon qator 499 ta yaxshisini bekor qilmaydi. `product.import` auditi 7-modul `DataJob`i bilan yoziladi.
47. `receipt.confirmed` matni sozlamasi `{uz, ru}` (4.21); 2-moduldagi tinglovchi shunga moslandi (ilgari satr kutgani uchun matn yuborilmasdi).

**Ochiq qolgan narsalar:**
- `getReconciliation` dona va hali berilmagan (`NEW`) buyurtmalarni ham qarzga qo'shadi. Solishtirma dalolatnoma odatda faqat optom va berilgan buyurtmalar bo'yicha bo'ladi — **foydalanuvchidan aniqlash kerak**.
- `productLookup` ning «bog'lanmagan tovar» metodlari 8-modul filtriga bog'liq; u qurilguncha har tovar «bog'lanmagan».
- Sozlamadagi optom bosqichi (`orders.wholesaleDealStageId`) o'chirilgan bo'lsa, optom buyurtma yaratish xato beradi.
- `ensureCategory` da kam uchraydigan `upsert` poygasi (brendda tuzatilgan, turda yo'q).
- `PAID` → orqaga → yana `PAID` da `finishDelivery` keyin ochilgan boshqa faol murojaatni «Sotildi» qilishi mumkin (shubha, testsiz).
- PDF `--no-sandbox` bilan ishlaydi: xavf past (JS o'chiq, escape), lekin konteyner izolyatsiyasiga tayanadi.
- Testsiz: `productLookup.*`, `findByNumber`, `crossSell.dailyStats`, `warehouses.ensure`, `registerOrderListParser` (AI yo'li).
