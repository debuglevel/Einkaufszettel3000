import type { Quantity, Unit } from '../domain/types'

export interface ParsedItemInput {
  name: string
  /** Parsed quantity, or null when the input only names an item. */
  qty: Quantity | null
}

/**
 * Parses user input like "300g Mehl", "2 x Milch", "1 Stk Milch" or "Mehl".
 * Quantity syntax: <number><unit> (optionally followed by the item name),
 * or "<number> x <name>" (default unit Stk).
 */
export function parseItemInput(input: string): ParsedItemInput {
  const text = input.trim()
  if (text === '') {
    return { name: '', qty: null }
  }

  // "2 x Milch"
  const multiplierMatch = text.match(/^(\d+(?:\.\d+)?)\s*x\s*(.+)$/)
  if (multiplierMatch) {
    return {
      name: multiplierMatch[2].trim(),
      qty: { amount: Number(multiplierMatch[1]), unit: 'Stück' },
    }
  }

  // "<number><unit> <name>"
  const quantityMatch = text.match(/^(\d+(?:\.\d+)?)\s*(Stk|g|kg|ml|l|Pck|Dose|Flasche|Bund)\s*(.+)$/)
  if (quantityMatch) {
    return {
      name: quantityMatch[3].trim(),
      qty: { amount: Number(quantityMatch[1]), unit: quantityMatch[2] as Unit },
    }
  }

  // "<number><unit>" only
  const quantityOnly = text.match(/^(\d+(?:\.\d+)?)\s*(Stk|g|kg|ml|l|Pck|Dose|Flasche|Bund)$/)
  if (quantityOnly) {
    return { name: '', qty: { amount: Number(quantityOnly[1]), unit: quantityOnly[2] as Unit } }
  }

  // Just a name
  return { name: text, qty: null }
}