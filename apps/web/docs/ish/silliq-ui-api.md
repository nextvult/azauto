# Silliq-1 chiqargan harakat asosi (`@/ui` barrel'idan). API faqat qo'shiladi.

## Skeletlar (`ui/Skeleton.tsx`)
Guruh ~120 ms kechikib so'nib chiqadi (tez javobda miltillamaydi); role=status + aria-busy. CSS: `.ui-skeleton`, `.ui-skeleton-group`.
- `<Skeleton width? height?=12 shape?='line'|'circle'|'block' style? />` — `<Skeleton shape="circle" width={32}/>`
- `<SkeletonGroup label? gap?=10 className? style?>…</SkeletonGroup>` — o'z shakllaring uchun konteyner (grid).
- `<SkeletonText lines?=3 />`
- `<SkeletonList rows?=6 avatar?=true rowHeight?=56 />` — chat/vazifa/bildirishnoma qatorlari.
- `<SkeletonTable rows?=8 columns?=5 rowHeight?=44 header?=true />`
- `<SkeletonCards count?=4 height?=96 columns?=number|'css' />` — StatCard/karta to'ri.
- `<SkeletonPage header?=true variant?='table'|'list'|'cards' />` — umumiy sahifa skeleti.
QOIDA: skelet balandligi haqiqiy mazmunga teng (CLS≈0). Spinner faqat tugma ichida.

## Paydo bo'lish (`ui/Reveal.tsx`; CSS `.ui-reveal`, `.ui-stagger`, `@keyframes ui-rise`)
- `<Reveal as?='div' stagger? className? style?>` — mount'da opacity + 8px ko'tarilish, 200 ms; refetch/jonli yangilanishda takrorlanmaydi.
  `{isPending ? <SkeletonTable/> : <Reveal><Table …/></Reveal>}`
- `<Reveal as="ul" stagger>` — bevosita bolalar 24 ms qadam bilan, 10 tagacha. VIRTUAL RO'YXATGA QO'YMA. Klass sifatida ham: `className="ui-reveal"`, konteynerga `ui-stagger`.
- `<Refreshing busy={q.isPlaceholderData} className? style?>{eski mazmun}</Refreshing>` — filtr/tab/sahifa almashganda eski ma'lumot qoladi, tepada ingichka chiziq, 160 ms dan keyin opacity .6. `busy = isPlaceholderData` (isFetching EMAS). Query'da `placeholderData: keepPreviousData` — faqat RO'YXAT query'larida; detal (`/:id`) query'ga QO'YMA (boshqa yozuv ma'lumoti ko'rinib qoladi).
- `<ProgressBar fixed? />` — ingichka cheksiz chiziq.

## Chiqish animatsiyasi
- `usePresence(open, ms?=EXIT_MS)` → `{mounted, closing}`; yopilayotganga `data-state="closed"` + `inert`.
- Dialog/Drawer, Menu, Toast'da o'zi ishlaydi (120 ms). Testda (MODE=test) va reduced-motion'da darhol.
- `{open && <Dialog open …/>}` shaklida chiqish animatsiyasi BO'LMAYDI → `<Dialog open={open}>` deb yoz.

## Tokenlar (`tokens.css`)
`--duration-fast` 120 (hover, chiqish), `--duration` 160, `--duration-slow` 200 (kirish), `--ease` (kirish), `--ease-exit`, `--stagger-step` 24ms.
Faqat opacity/transform animatsiya qilinadi; reduced-motion global o'chirgich `base.css` da bor.

## Muhim CSS o'zgarishi
`base.css` bo'lindi: Dialog/Menu/Tabs/Table/Badge/Toast/Skeleton/yordamchi klasslar endi `ui/widgets.css` da (faqat asosiy ilova; ochiq forma bundle'iga kirmaydi). Klass nomlari o'zgarmagan. Feature CSS'ida ui keyframe nomlariga tayanma (`ui-toast-in` → `ui-rise`).

## Marshrut darajasi (Silliq-1 qilyapti — feature'da takrorlama)
Marshrut Suspense spinneri → sahifa skeleti + yuqori progress chiziq; chunk + i18n namespace oldindan yuklash; scroll tiklash; query standartlari.
