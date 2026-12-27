/** Category accent colours (SPEC §12) as CSS custom properties from src/index.css. */
import { categoryById } from '../domain/categories'

const CATEGORY_ACCENTS: Record<string, string> = {
  'obst-gemuese': 'var(--app-cat-obst-gemuese)',
  backwaren: 'var(--app-cat-backwaren)',
  'fleisch-wurst': 'var(--app-cat-fleisch-wurst)',
  fisch: 'var(--app-cat-fisch)',
  'milch-kaez': 'var(--app-cat-milch-kaez)',
  eier: 'var(--app-cat-eier)',
  'nudeln-reis-getreide': 'var(--app-cat-nudeln-reis-getreide)',
  'konserven-saucen': 'var(--app-cat-konserven-saucen)',
  'gewurze-backen': 'var(--app-cat-gewurze-backen)',
  'sae-snacks': 'var(--app-cat-sae-snacks)',
  getraenke: 'var(--app-cat-getraenke)',
  tiefkuehl: 'var(--app-cat-tiefkuehl)',
  drogerie: 'var(--app-cat-drogerie)',
  'haushalt-reinigung': 'var(--app-cat-haushalt-reinigung)',
  baby: 'var(--app-cat-baby)',
  tier: 'var(--app-cat-tier)',
  sonstiges: 'var(--app-cat-sonstiges)',
}

export interface CategoryVisual {
  /** Accent colour as a CSS custom property reference. */
  accent: string
  emoji: string
}

/** Accent colour and emoji for a category id, falling back to "Sonstiges". */
export function categoryVisual(categoryId: string | null): CategoryVisual {
  const category = categoryId === null ? undefined : categoryById(categoryId)
  const accent = categoryId === null ? undefined : CATEGORY_ACCENTS[categoryId]
  return {
    accent: accent ?? 'var(--app-cat-sonstiges)',
    emoji: category?.emoji ?? '📦',
  }
}
