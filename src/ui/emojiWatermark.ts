/** Shared styling for the emoji watermark behind item tiles (user feedback). */
import type { EmojiWatermarkStyle } from '../lib/settings'

/** Sample emojis shown in the settings preview (a default, commonly used set). */
export const WATERMARK_PREVIEW_EMOJIS: readonly string[] = ['\u{1F95B}', '\u{1F34E}', '\u{1F9FC}', '\u{1F35E}', '\u{1F9FB}']

/** CSS classes for a watermark variant. */
export function watermarkClassName(style: EmojiWatermarkStyle): string {
  switch (style) {
    case 'muted':
      return 'opacity-20'
    case 'monochrome':
      return 'opacity-20 grayscale'
    case 'desaturated':
      return 'opacity-30 saturate-[0.35]'
    case 'color':
      return 'opacity-60'
  }
}
