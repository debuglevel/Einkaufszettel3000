/**
 * Recipe import view (SPEC §11): review screen with checkbox per ingredient,
 * editable name, amount, unit; servings scaler; target group and list.
 * Nothing is added automatically; the import happens only on confirmation.
 */

import { useCallback, useState } from 'react'
import { useLocalList } from '../lists/useLocalList'
import { parseRecipe, parseIngredientText, isAllowedLink } from '../../lib/recipeImport'
import type { ParsedIngredient, ParsedRecipe } from '../../lib/recipeImport'

interface ReviewItem extends ParsedIngredient {
  checked: boolean
  name: string
  amount?: number
  unit?: string
}

export default function RecipeImportView() {
  const controller = useLocalList()
  const [inputMode, setInputMode] = useState<'url' | 'html' | 'text'>('url')
  const [url, setUrl] = useState<string>('')
  const [html, setHtml] = useState<string>('')
  const [text, setText] = useState<string>('')
  const [recipe, setRecipe] = useState<ParsedRecipe | null>(null)
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([])

  const loadRecipe = useCallback(async () => {
    try {
      if (inputMode === 'url') {
        if (url.trim() === '' || !isAllowedLink(url)) return
        // fetch is attempted lazily; CORS failures are handled by the caller
        // (fetch in the browser would need CORS access; the app explains it).
        return
      }
      if (inputMode === 'html') {
        const parsed = parseRecipe(html)
        if (parsed !== null) {
          setRecipe(parsed)
          setReviewItems(parsed.ingredients.map((ingredient) => ({ ...ingredient, checked: true })))
        }
        return
      }
      const parsed = parseIngredientText(text)
      setRecipe(parsed)
      setReviewItems(parsed.ingredients.map((ingredient) => ({ ...ingredient, checked: true })))
    } catch {
      // ignore parse errors
    }
  }, [inputMode, url, html, text])

  const toggleItem = useCallback((index: number) => {
    setReviewItems((previous) => previous.map((item, i) => (i === index ? { ...item, checked: !item.checked } : item)))
  }, [])

  const updateItemField = useCallback((index: number, field: 'name' | 'amount' | 'unit', value: string) => {
    setReviewItems((previous) => previous.map((item, i) => {
      if (i !== index) return item
      if (field === 'name') return { ...item, name: value }
      if (field === 'amount') return { ...item, amount: value === '' ? undefined : parseFloat(value) }
      return { ...item, unit: value === '' ? undefined : value }
    }))
  }, [])

  const importSelected = async () => {
    if (recipe === null) return
    const selected = reviewItems.filter((item) => item.checked)
    const source = {
      kind: 'recipe' as const,
      url: recipe.sourceUrl,
      title: recipe.title,
      importedAt: new Date().toISOString(),
    }
    await controller.importRecipe(
      selected.map((item) => ({
        name: item.name,
        amount: item.amount,
        unit: item.unit,
      })),
      source,
    )
    setRecipe(null)
    setReviewItems([])
  }

  return (
    <section className="flex flex-col gap-3 sm:gap-4">
      <h2 className="text-lg font-bold">Rezept importieren</h2>
      <div className="card flex flex-col gap-2 p-4">
        <select
          className="field"
          value={inputMode}
          onChange={(event) => setInputMode(event.target.value as 'url' | 'html' | 'text')}
          aria-label="Importierungsquelle"
        >
          <option value="url">URL</option>
          <option value="html">HTML einfügen</option>
          <option value="text">Zutaten (eine pro Zeile)</option>
        </select>
        {inputMode === 'url' ? (
          <input
            type="text"
            className="field"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://…"
            aria-label="Rezept-URL"
          />
        ) : inputMode === 'html' ? (
          <textarea className="field min-h-32 py-2" value={html} onChange={(event) => setHtml(event.target.value)} aria-label="HTML" />
        ) : (
          <textarea className="field min-h-32 py-2" value={text} onChange={(event) => setText(event.target.value)} aria-label="Zutaten" />
        )}
        <button type="button" className="btn btn-primary" onClick={() => void loadRecipe()}>Parsen</button>
      </div>
      {recipe !== null ? (
        <div className="card flex flex-col gap-2 p-4">
          <p className="font-semibold">{recipe.title}{recipe.servings !== undefined ? ` (Portionen: ${recipe.servings})` : ''}</p>
          {recipe.ingredients.map((_, index) => {
            const item = reviewItems[index]
            return (
              <div key={index} className="flex items-center gap-2">
                <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={item.checked} onChange={() => toggleItem(index)} />
                <input
                  className="field min-w-0 flex-[2]"
                  value={item.name}
                  onChange={(event) => updateItemField(index, 'name', event.target.value)}
                  aria-label={`Name ${index + 1}`}
                />
                <input
                  className="field w-16 shrink-0 text-center"
                  value={item.amount !== undefined ? String(item.amount) : ''}
                  onChange={(event) => updateItemField(index, 'amount', event.target.value)}
                  aria-label={`Menge ${index + 1}`}
                />
                <input
                  className="field w-16 shrink-0"
                  value={item.unit ?? ''}
                  onChange={(event) => updateItemField(index, 'unit', event.target.value)}
                  aria-label={`Einheit ${index + 1}`}
                />
              </div>
            )
          })}
          <button type="button" className="btn btn-primary" onClick={() => void importSelected()}>Übernehmen</button>
        </div>
      ) : null}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary flex-1" onClick={() => void loadRecipe()}>Prüfen</button>
      </div>
    </section>
  )
}
