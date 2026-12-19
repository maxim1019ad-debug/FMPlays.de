interface ImportMetaEnv {
  readonly PROD: boolean;
  readonly DEV: boolean;
  readonly MODE: string;
  readonly BASE_URL: string;
  readonly SSR: boolean;
  /** Web GTA: "false" öffnet das Spiel für alle (Standard: nur Admins). */
  readonly NEXT_PUBLIC_WEBGTA_ADMIN_ONLY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
