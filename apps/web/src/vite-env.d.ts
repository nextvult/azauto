/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** package.json versiyasi (vite.config.ts `define`). */
  readonly VITE_APP_VERSION: string;
  readonly VITE_APP_NAME?: string;
  /** Logotip manzili (`public/` ichida, masalan `/brand/logo.png`); sozlamada logotip bo'lmasa. */
  readonly VITE_APP_LOGO?: string;
  readonly VITE_REQUEST_TIMEOUT_MS?: string;
  readonly VITE_PUSH_ENABLED?: string;
  /** PWA ikonkalari papkasi (`public/` ichida, standart `icons`). Build vaqtida o'qiladi. */
  readonly VITE_PWA_ICONS_DIR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
