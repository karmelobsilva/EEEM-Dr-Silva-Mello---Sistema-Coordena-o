/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_GOOGLE_DRIVE_ROOT_FOLDER_ID?: string;
  readonly VITE_GOOGLE_DRIVE_ROOT_FOLDER_ID?: string;
  readonly VITE_GOOGLE_DRIVE_ROOT_FOLDER_ID_FALLBACK?: string;
  readonly VITE_INITIAL_ADMIN_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
