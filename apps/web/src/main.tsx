import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setLocaleProvider, setSegmentProvider } from '@/api/client';
import { initPreferences } from '@/app/preferences';
import { AppProviders } from '@/app/providers';
import { getAppRouter } from '@/app/router';
import { getCurrentSegment } from '@/app/segmentStore';
import { boot, setNavigate } from '@/auth/session';
import { DEFAULT_LOCALE, i18n, initI18n, loadNamespaces } from '@/i18n';

// Ildiz (F.3). Bu fayl bir marta bajariladi — StrictMode ikki marta render qilsa ham boot bitta.

initPreferences(); // tema `<html data-theme>` (F.12.2)

// Pastki qatlamlarga yuqoridan kerakli narsalar ro'yxatdan o'tkaziladi (inversiya, SHARTNOMA).
setSegmentProvider(getCurrentSegment); // F.9.3: `segment.switch` bo'lmasa X-Segment yuborilmaydi
setLocaleProvider(() => i18n.resolvedLanguage ?? DEFAULT_LOCALE); // Accept-Language
setNavigate((to, opts) => void getAppRouter().navigate(to, opts));

// F.4.4: boot (refresh → me) i18n yuklanishini kutmaydi — ikkalasi parallel.
void boot();

const container = document.getElementById('root');
if (!container) throw new Error('#root topilmadi');
const root = createRoot(container);

// Til fayllari (`common`, `errors` + Shell/login namespace'lari) yuklangach chiziladi: kalitlar
// ekranda miltillamasin. Feature namespace'lari o'z sahifasi bilan lazy (F.12.1).
// StrictMode faqat development'da ishlaydi (production'da React uni e'tiborsiz qoldiradi, F.14.3).
void initI18n()
  .then(() => loadNamespaces(['nav', 'shell', 'auth']))
  .finally(() => {
    root.render(
      <StrictMode>
        <AppProviders />
      </StrictMode>,
    );
  });
