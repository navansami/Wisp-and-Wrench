/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Umami Cloud website id. Unset means the tracker script is never loaded. */
  readonly VITE_UMAMI_WEBSITE_ID?: string;
  /** Override the tracker script URL. Defaults to the Umami Cloud script. */
  readonly VITE_UMAMI_SRC?: string;
}
