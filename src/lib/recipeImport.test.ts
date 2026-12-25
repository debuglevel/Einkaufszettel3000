import { describe, it, expect } from 'vitest'
import {
  parseJsonLdRecipe,
  extractJsonLdRecipes,
  parseRecipe,
  parseIngredientText,
  isAllowedLink,
} from './recipeImport'

describe('recipeImport', () => {
  it('parses a JSON-LD Recipe', () => {
    const html = '<script type="application/ld+json">{"@type":"Recipe","name":"Kuchen","recipeIngredient":["Zucker","Mehl"],"recipeYield":4}</script>'
    const recipes = extractJsonLdRecipes(html)
    expect(recipes).toHaveLength(1)
    expect(recipes[0]?.title).toBe('Kuchen')
    expect(recipes[0]?.ingredients).toEqual([{ name: 'Zucker' }, { name: 'Mehl' }])
    expect(recipes[0]?.servings).toBe(4)
  })

  it('ignores non-Recipe JSON-LD', () => {
    const html = '<script type="application/ld+json">{"@type":"Product","name":"X"}</script>'
    expect(extractJsonLdRecipes(html)).toHaveLength(0)
  })

  it('parses microdata Recipe with DOMParser', () => {
    const html = '<div itemscope itemtype="http://schema.org/Recipe"><span itemprop="name">Ei</span><span itemprop="recipeIngredient">Ei</span></div>'
    const recipe = parseRecipe(html)
    expect(recipe).not.toBeNull()
    expect(recipe?.title).toBe('Ei')
  })

  it('parses plain ingredient text', () => {
    const result = parseIngredientText('2 EL Zucker\n1 TL Salz')
    expect(result.ingredients).toEqual([{ amount: 2, name: 'EL Zucker' }, { amount: 1, name: 'TL Salz' }])
  })

  it('allows only http(s) links', () => {
    expect(isAllowedLink('https://example.com')).toBe(true)
    expect(isAllowedLink('javascript:alert(1)')).toBe(false)
    expect(isAllowedLink('ftp://example.com')).toBe(false)
  })

  it('parseJsonLdRecipe validates type', () => {
    expect(parseJsonLdRecipe({ '@type': 'Event' })).toBeNull()
  })
})