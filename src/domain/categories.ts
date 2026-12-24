/**
 * Categories (SPEC §8.6) with id, German name, emoji, store types and the
 * default sort order (aisle order).
 */
export interface Category {
  /** Stable id used in op payloads (e.g. "obst-gemuese"). */
  id: string
  /** German display name. */
  name: string
  /** Emoji shown next to the category. */
  emoji: string
  /** Store types the category applies to (supermarket, drugstore). */
  storeTypes: string[]
  /** Default sort order within the category; lower sorts first. */
  defaultSortOrder: number
}

export const CATEGORIES: readonly Category[] = [
  { id: 'obst-gemuese', name: 'Obst & Gemüse', emoji: '🍎', storeTypes: ['supermarket'], defaultSortOrder: 1 },
  { id: 'backwaren', name: 'Backwaren', emoji: '🥐', storeTypes: ['supermarket'], defaultSortOrder: 2 },
  { id: 'fleisch-wurst', name: 'Fleisch & Wurst', emoji: '🥩', storeTypes: ['supermarket'], defaultSortOrder: 3 },
  { id: 'fisch', name: 'Fisch', emoji: '🐟', storeTypes: ['supermarket', 'drugs'], defaultSortOrder: 4 },
  { id: 'milch-kaez', name: 'Milch & Käse', emoji: '🥛', storeTypes: ['supermarket'], defaultSortOrder: 5 },
  { id: 'eier', name: 'Eier', emoji: '🥚', storeTypes: ['supermarket'], defaultSortOrder: 6 },
  { id: 'nudeln-reis-getreide', name: 'Nudeln Reis & Getreide', emoji: '🍝', storeTypes: ['supermarket'], defaultSortOrder: 7 },
  { id: 'konserven-saucen', name: 'Konserven & Saucen', emoji: '🥫', storeTypes: ['supermarket'], defaultSortOrder: 8 },
  { id: 'gewurze-backen', name: 'Gewürze & Backen', emoji: '🧂', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 9 },
  { id: 'sae-snacks', name: 'Süßes & Snacks', emoji: '🍪', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 10 },
  { id: 'getraenke', name: 'Getränke', emoji: '🥤', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 11 },
  { id: 'tiefkuehl', name: 'Tiefkühl', emoji: '🧊', storeTypes: ['supermarket'], defaultSortOrder: 12 },
  { id: 'drogerie', name: 'Drogerie', emoji: '🧼', storeTypes: ['drugstore'], defaultSortOrder: 13 },
  { id: 'haushalt-reinigung', name: 'Haushalt & Reinigung', emoji: '🧹', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 14 },
  { id: 'baby', name: 'Baby', emoji: '🍼', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 15 },
  { id: 'tier', name: 'Tier', emoji: '🐾', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 16 },
  { id: 'sonstiges', name: 'Sonstiges', emoji: '📦', storeTypes: ['supermarket', 'drugstore'], defaultSortOrder: 17 },
]

export function categoryById(id: string): Category | undefined {
  return CATEGORIES.find((category) => category.id === id)
}

/** Cross-cutting tags (SPEC §8.6): Kühltheke and Tiefkühl. */
export const CROSS_TAGS: readonly string[] = ['Kühltheke', 'Tiefkühl']

/** Tags that a category carries. */
export function categoryTags(categoryId: string): string[] {
  const tags: string[] = []
  if (categoryId === 'fisch') tags.push('Kühltheke')
  if (categoryId === 'tiefkuehl') tags.push('Tiefkühl')
  return tags
}