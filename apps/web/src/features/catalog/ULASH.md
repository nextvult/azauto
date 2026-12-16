# catalog — ulash

- Marshrut: `/catalog` (`routes.tsx` → `catalogRoutes`), sahifa `pages/CatalogPage.tsx` (default eksport).
- Menyu: guruh `sales` (maket «Savdo»), tartib — «To'lovlar» dan keyin, «Pochta hisoblash» dan oldin (hozir `60`), ikonka nomi `catalog` (maket `#i-katalog`: ochiq kitob). Menyu matni maketda «Katalog (FMSI)».
- Namespace: `catalog` (`i18n/{uz,ru}/catalog.json`).
- Sahifa ichida «Katalog / Tovar bazasi» tablari `/catalog` va `/products` ga havola (`NavLink`).
- Menyuda `/products` ochiq bo'lganda ham «Katalog (FMSI)» punkti faol bo'lishi kerak (maket `data-menyu="katalog"`). Buning uchun Sidebar'da `products` ni katalog punktiga bog'lash kerak (masalan `handle.navActiveFor`/`navParent`) — app zonasi.
- Maket TopBar sarlavhasi «Katalog», menyu matni «Katalog (FMSI)»: `handle.title` ikkalasiga bitta. Hozir `catalog:title` = «Katalog (FMSI)» (menyuga mos). Alohida `navLabel` bo'lsa — `catalog:nav` kalitini qo'shaman.
- Yangi ikonka kerak (Sidebar `icon: 'catalog'`): maket `#i-katalog`.

## Ichki sahifa (B3, sahifalarni bo'lish)

| Marshrut                | Ota (`NAV_PARENTS`) | Sarlavha kaliti            | Sahifa                      |
| ----------------------- | ------------------- | -------------------------- | --------------------------- |
| `/catalog/item/:itemId` | `/catalog`          | `catalog:detailPage.title` | `pages/CatalogItemPage.tsx` |

`/catalog` endi qidiruv + natijalar; qator bosilsa tafsilot `/catalog/item/:id?<qidiruv>` da. Qidiruv holati URL'da (`q`, `mode`, `make`, `model`, `year`, `axle`). Sahifa tablari — `ui/PageTabs`.
