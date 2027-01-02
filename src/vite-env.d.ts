/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Optional Edge Function slug overrides for preview deployments. */
  readonly VITE_KB_CHAT_FUNCTION?: string;
  readonly VITE_KB_GUIDANCE_FUNCTION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
