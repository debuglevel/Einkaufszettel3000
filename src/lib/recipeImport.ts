/**
 * Recipe import (SPEC §11).
 * Parses schema.org Recipe from HTML via JSON-LD or microdata.
 * Never inserts imported HTML into the page; allows only http(s) links.
 */

export interface ParsedIngredient {
  name: string
  amount?: number
  unit?: string
}

export interface ParsedRecipe {
  title: string
  ingredients: ParsedIngredient[]
  servings?: number
  sourceUrl?: string
}

/** Parses a JSON-LD Recipe object into a ParsedRecipe. */
export function parseJsonLdRecipe(item: unknown): ParsedRecipe | null {
  if (typeof item !== 'object' || item === null) return null
  const record = item as Record<string, unknown>
  const type = record['@type']
  if (type !== 'Recipe') return null
  const rawIngredients = record.recipeIngredient ?? record.ingredient
  const ingredients: ParsedIngredient[] = Array.isArray(rawIngredients)
    ? rawIngredients.map((raw) => ({
      name: typeof raw === 'string' ? raw : JSON.stringify(raw),
    }))
    : []
  const servingsRaw = record.recipeYield ?? record.servings
  const servings = typeof servingsRaw === 'number' ? servingsRaw : undefined
  const urlRaw = record.url
  const sourceUrl = typeof urlRaw === 'string' ? urlRaw : undefined
  const nameRaw = record.name
  return {
    title: typeof nameRaw === 'string' && nameRaw !== '' ? nameRaw : 'Rezept',
    ingredients,
    servings,
    sourceUrl,
  }
}

/** Extracts all JSON-LD recipes embedded in an HTML page. */
export function extractJsonLdRecipes(html: string): ParsedRecipe[] {
  const recipes: ParsedRecipe[] = []
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    try {
      const data: unknown = JSON.parse(match[1])
      const items = Array.isArray(data) ? data : [data]
      for (const item of items) {
        const recipe = parseJsonLdRecipe(item)
        if (recipe !== null) recipes.push(recipe)
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return recipes
}

/** Parses a microdata Recipe from HTML using DOMParser (never inserted into the page). */
export function parseMicrodataRecipe(html: string): ParsedRecipe | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const recipeElement = doc.querySelector('[itemtype*="schema.org/Recipe"]')
  if (recipeElement === null) return null
  const titleElement = recipeElement.querySelector('[itemprop="name"]')
  const title = titleElement?.getAttribute('content') ?? titleElement?.textContent ?? 'Rezept'
  const ingredientElements = recipeElement.querySelectorAll('[itemprop="recipeIngredient"]')
  const ingredients: ParsedIngredient[] = Array.from(ingredientElements).map((element) => ({
    name: element.getAttribute('content') ?? element.textContent?.trim() ?? '',
  }))
  const servingsElement = recipeElement.querySelector('[itemprop="recipeYield"]')
  const servingsText = servingsElement?.getAttribute('content') ?? servingsElement?.textContent ?? ''
  const servings = parseInt(servingsText, 10)
  const urlElement = recipeElement.querySelector('[itemprop="url"]')
  const sourceUrl =
    urlElement?.getAttribute('href') ??
    urlElement?.getAttribute('content') ??
    undefined
  return {
    title: title.trim() !== '' ? title.trim() : 'Rezept',
    ingredients,
    servings: Number.isNaN(servings) ? undefined : servings,
    sourceUrl,
  }
}

/** Tries JSON-LD first, then microdata. Returns the first match or null. */
export function parseRecipe(html: string): ParsedRecipe | null {
  const jsonLdRecipes = extractJsonLdRecipes(html)
  if (jsonLdRecipes.length > 0) return jsonLdRecipes[0]
  return parseMicrodataRecipe(html)
}

/** Parses plain ingredient text (one ingredient per line). */
export function parseIngredientText(text: string): ParsedRecipe {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line !== '')
  const ingredients: ParsedIngredient[] = lines.map((line) => {
    const amountMatch = line.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/)
    if (amountMatch !== null) {
      return {
        amount: parseFloat(amountMatch[1].replace(',', '.')),
        name: amountMatch[2],
      }
    }
    return { name: line }
  })
  return { title: 'Importierte Zutaten', ingredients }
}

/** Only http(s) links are allowed (SPEC §11 review screen). */
export function isAllowedLink(url: string): boolean {
  return /^https?:\/\//.test(url)
}