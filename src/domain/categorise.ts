/**
 * Classification of an item name into a category plus cross-cutting tags
 * (SPEC §8.6).
 *
 * Order:
 * 1. Group override (nameKey → categoryId)
 * 2. Learned exact name (nameKey → categoryId)
 * 3. Dictionary longest match, including German compounds (head word)
 * 4. Sonstiges
 */
export interface Classification {
  categoryId: string
  tags: string[]
  source: 'override' | 'learned' | 'dictionary' | 'sonstiges'
}

interface DictionaryEntry {
  categoryId: string
  tags: string[]
}

/** Dictionary of German item names → category. Includes head words for compounds. */
const DICTIONARY: Record<string, DictionaryEntry> = {
  'lachs': { categoryId: 'fisch', tags: ['Kühltheke'] },
  'lachsfilet': { categoryId: 'fisch', tags: ['Kühltheke'] },
  'lachsschinken': { categoryId: 'fleisch-wurst', tags: [] },
  'fischstäbchen': { categoryId: 'tiefkuehl', tags: ['Tiefkühl'] },
  'waschsoda': { categoryId: 'haushalt-reinigung', tags: [] },
  'kokosmilch': { categoryId: 'konserven-saucen', tags: [] },
  'milch': { categoryId: 'milch-kaez', tags: [] },
  'käse': { categoryId: 'milch-kaez', tags: [] },
  'mehl': { categoryId: 'obst-gemuese', tags: [] },
  'nudeln': { categoryId: 'nudeln-reis-getreide', tags: [] },
  'reis': { categoryId: 'nudeln-reis-getreide', tags: [] },
  'eier': { categoryId: 'eier', tags: [] },
  'backwaren': { categoryId: 'backwaren', tags: [] },
  'fleisch': { categoryId: 'fleisch-wurst', tags: [] },
  'wurst': { categoryId: 'fleisch-wurst', tags: [] },
  'konserve': { categoryId: 'konserven-saucen', tags: [] },
  'sauce': { categoryId: 'konserven-saucen', tags: [] },
  'gewürz': { categoryId: 'gewurze-backen', tags: [] },
  'bonbon': { categoryId: 'sae-snacks', tags: [] },
  'schokolade': { categoryId: 'sae-snacks', tags: [] },
  'wasser': { categoryId: 'getraenke', tags: [] },
  'saft': { categoryId: 'getraenke', tags: [] },
  'seife': { categoryId: 'drogerie', tags: [] },
  'waschmittel': { categoryId: 'drogerie', tags: [] },
  'windel': { categoryId: 'baby', tags: [] },
  'katzenfutter': { categoryId: 'tier', tags: [] },
}

export interface CategoriseOptions {
  overrides?: Record<string, string>
  learned?: Record<string, string>
}

export function categorise(
  name: string,
  options: CategoriseOptions = {},
): Classification {
  const key = name.toLowerCase().trim()
  if (key === '') {
    return { categoryId: 'sonstiges', tags: [], source: 'sonstiges' }
  }

  // 1. Group override
  if (options.overrides?.[key] !== undefined) {
    const categoryId = options.overrides[key]
    return { categoryId, tags: categoryTags(categoryId), source: 'override' }
  }

  // 2. Learned exact name
  if (options.learned?.[key] !== undefined) {
    const categoryId = options.learned[key]
    return { categoryId, tags: categoryTags(categoryId), source: 'learned' }
  }

  // 3. Dictionary exact match
  if (DICTIONARY[key] !== undefined) {
    const entry = DICTIONARY[key]
    return { categoryId: entry.categoryId, tags: entry.tags, source: 'dictionary' }
  }

  // 3b. Dictionary longest substring match
  let bestEntry: DictionaryEntry | null = null
  let bestLength = 0
  for (const [dictKey, entry] of Object.entries(DICTIONARY)) {
    if (key.includes(dictKey) && dictKey.length > bestLength) {
      bestLength = dictKey.length
      bestEntry = entry
    }
  }
  if (bestEntry !== null) {
    return { categoryId: bestEntry.categoryId, tags: bestEntry.tags, source: 'dictionary' }
  }

  // 4. Sonstiges
  return { categoryId: 'sonstiges', tags: [], source: 'sonstiges' }
}

function categoryTags(categoryId: string): string[] {
  const tags: string[] = []
  if (categoryId === 'fisch') tags.push('Kühltheke')
  if (categoryId === 'tiefkuehl') tags.push('Tiefkühl')
  return tags
}