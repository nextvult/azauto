/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** package.json versiyasi (vite.config.ts `define`). */
  readonly VITE_APP_VERSION: string;
  readonly VITE_APP_NAME?: string;
  readonly VITE_REQUEST_TIMEOUT_MS?: string;
  readonly VITE_PUSH_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
