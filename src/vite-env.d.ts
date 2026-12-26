interface ImportMetaEnv {
  readonly VITE_CHANNEL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Injected by Vite (vite.config.ts); shown in the Technik view (SPEC §8.9). */
declare const __APP_VERSION__: string
declare const __COMMIT_HASH__: string

declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}

declare module '*.css' {
  const classes: Record<string, string>
  export default classes
}

/*
 * The `qrcode` package (SPEC §2) ships without its own type definitions and
 * `@types/qrcode` is not a dependency; declare the small API surface used by
 * the invite UI.
 */
declare module 'qrcode' {
  export interface QrCodeRenderOptions {
    margin?: number
    width?: number
    color?: { dark?: string; light?: string }
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
  }
  export function toDataURL(text: string, options?: QrCodeRenderOptions): Promise<string>
}

