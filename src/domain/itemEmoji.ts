/**
 * Guesses an item symbol (emoji) from the typed item name (user feedback).
 * The match is layered: exact token, substring, then a fuzzy Levenshtein
 * fallback so small typos („Butterr", „Milich") still map.
 */
import type { ItemSymbol } from './types'

interface LexiconEntry {
  emoji: string
  words: readonly string[]
}

/** Curated German grocery/household lexicon. Words are compared normalized. */
const LEXICON: readonly LexiconEntry[] = [
  { emoji: '\u{1F95B}', words: ['milch', 'vollmilch', 'hafermilch', 'sojamilch', 'milchgetraenk', 'kakao'] },
  { emoji: '\u{1F9C8}', words: ['butter', 'margarine', 'schmalz', 'nussnougatcreme'] },
  { emoji: '\u{1F35E}', words: ['brot', 'toast', 'toastbrot', 'baguette', 'brötchen', 'semmel', 'vollkornbrot'] },
  { emoji: '\u{1F956}', words: ['brezel', 'laugenbrezel'] },
  { emoji: '\u{1F950}', words: ['croissant', 'hörnchen', 'plunder'] },
  { emoji: '\u{1F9C0}', words: ['käse', 'gouda', 'edamer', 'parmesan', 'mozzarella', 'frischkäse', 'schmand', 'quark'] },
  { emoji: '\u{1F95A}', words: ['ei', 'eier', 'eiklar', 'rührei', 'spiegelei'] },
  { emoji: '\u{1F34E}', words: ['apfel', 'äpfel', 'apfelmus', 'apfelsaft'] },
  { emoji: '\u{1F34A}', words: ['orange', 'orangen', 'mandarine', 'mandarinen', 'clementine', 'orangensaft'] },
  { emoji: '\u{1F34B}', words: ['zitrone', 'zitronen'] },
  { emoji: '\u{1F34D}', words: ['ananas'] },
  { emoji: '\u{1F349}', words: ['melone', 'wassermelone', 'honigmelone'] },
  { emoji: '\u{1F347}', words: ['trauben', 'traube', 'weintrauben'] },
  { emoji: '\u{1F345}', words: ['tomate', 'tomaten', 'passierte tomaten', 'tomatenmark', 'tomatensauce'] },
  { emoji: '\u{1F952}', words: ['gurke', 'gurken', 'salatgurke', 'salatgurken'] },
  { emoji: '\u{1F957}', words: ['salat', 'kopfsalat', 'eisbergsalat', 'rucola', 'feldsalat', 'blattsalat'] },
  { emoji: '\u{1F966}', words: ['brokkoli'] },
  { emoji: '\u{1F965}', words: ['blumenkohl', 'cauliflower'] },
  { emoji: '\u{1F346}', words: ['aubergine'] },
  { emoji: '\u{1F951}', words: ['avocado', 'avocados', 'abokado'] },
  { emoji: '\u{1F336}', words: ['paprika', 'peperoni', 'chili'] },
  { emoji: '\u{1F955}', words: ['karotte', 'karotten', 'möhren', 'mohren'] },
  { emoji: '\u{1F954}', words: ['kartoffel', 'kartoffeln', 'pommes', 'pommes frites'] },
  { emoji: '\u{1F9C4}', words: ['knoblauch', 'zwiebel', 'zwiebeln', 'schalotte'] },
  { emoji: '\u{1F330}', words: ['pilze', 'champignons', 'steinpilze'] },
  { emoji: '\u{1FAD0}', words: ['erbsen', 'heidelbeeren', 'blaubeeren'] },
  { emoji: '\u{1F341}', words: ['spinat', 'blattspinat'] },
  { emoji: '\u{1F96C}', words: ['mais'] },
  { emoji: '\u{1FAD3}', words: ['bohnen', 'kidneybohnen'] },
  { emoji: '\u{1F9C6}', words: ['kichererbsen', 'falafel', 'hummus'] },
  { emoji: '\u{1F352}', words: ['kirschen', 'kirsche'] },
  { emoji: '\u{1F353}', words: ['erdbeeren', 'erdbeere'] },
  { emoji: '\u{1F95D}', words: ['himbeeren', 'himbeere'] },
  { emoji: '\u{1FAD1}', words: ['pfirsich', 'pfirsiche', 'nektarine', 'nektarinen', 'mango'] },
  { emoji: '\u{1F34C}', words: ['banane', 'bananen'] },
  { emoji: '\u{1F347}', words: ['weinbeeren'] },
  { emoji: '\u{1F356}', words: ['fleisch', 'hackfleisch', 'rindersteak', 'steak', 'schweinefilet', 'gyros', 'schnitzel', 'wurst', 'salami', 'leberkäse', 'schinken', 'bacon', 'frühstücksspeck'] },
  { emoji: '\u{1F357}', words: ['hähnchen', 'huehnchen', 'huhn', 'putenbrust', 'hähnchenbrust'] },
  { emoji: '\u{1F421}', words: ['fisch', 'lachs', 'forelle', 'hering', 'forellenfilet'] },
  { emoji: '\u{1F364}', words: ['fischstäbchen'] },
  { emoji: '\u{1F99B}', words: ['garnele', 'garnelen', 'shrimps', 'krabben'] },
  { emoji: '\u{1F355}', words: ['pizza'] },
  { emoji: '\u{1F354}', words: ['burger', 'hamburger', 'frikadelle', 'frikadellen'] },
  { emoji: '\u{1F32D}', words: ['hotdog', 'wiener'] },
  { emoji: '\u{1F959}', words: ['döner', 'kebab', 'wrap', 'burrito'] },
  { emoji: '\u{1F32E}', words: ['taco', 'tacos'] },
  { emoji: '\u{1F35D}', words: ['nudeln', 'pasta', 'spaghetti', 'penne', 'fusilli', 'tagliatelle', 'makaroni'] },
  { emoji: '\u{1F35A}', words: ['reis', 'milchreis', 'basmatireis'] },
  { emoji: '\u{1F35C}', words: ['suppe', 'eintopf', 'ramen', 'gulasch'] },
  { emoji: '\u{1F35B}', words: ['curry'] },
  { emoji: '\u{1F363}', words: ['sushi'] },
  { emoji: '\u{1F963}', words: ['hummus', 'dip'] },
  { emoji: '\u{1F9C7}', words: ['tofu'] },
  { emoji: '\u{1F9CB}', words: ['joghurt', 'jogurt', 'skyr', 'quarkspeise'] },
  { emoji: '\u{1F95B}', words: ['haferflocken', 'müsli', 'cornflakes', 'kakaopulver'] },
  { emoji: '\u{1F9C2}', words: ['honig', 'marmelade', 'konfitüre', 'nutella', 'ahornsirup', 'sirup'] },
  { emoji: '\u{1FAD6}', words: ['zucker', 'salz', 'mehl', 'backpulver'] },
  { emoji: '\u{1F36B}', words: ['schokolade', 'schoki', 'riegel'] },
  { emoji: '\u{1F36C}', words: ['gummibärchen', 'fruchtgummi', 'lakritz'] },
  { emoji: '\u{1F36D}', words: ['bonbon', 'bonbons', 'lutscher'] },
  { emoji: '\u{1F36E}', words: ['pudding', 'dessert'] },
  { emoji: '\u{1F366}', words: ['eis', 'eiscreme', 'speiseeis'] },
  { emoji: '\u{1F370}', words: ['kuchen', 'torte'] },
  { emoji: '\u{1F95E}', words: ['pfannkuchen', 'crepes', 'eierkuchen'] },
  { emoji: '\u{1F37F}', words: ['popcorn', 'salzstangen', 'chips', 'knabberzeug'] },
  { emoji: '\u{1F95A}', words: ['salat'] },
  { emoji: '\u{1F373}', words: ['bratlinge'] },
  { emoji: '\u{2615}', words: ['kaffee', 'espresso', 'kaffeebohnen', 'cappuccino', 'kaffeepads'] },
  { emoji: '\u{1F375}', words: ['tee', 'pfefferminztee', 'kräutertee', 'früchtetee'] },
  { emoji: '\u{1F9C3}', words: ['saft', 'multivitaminsaft', 'apfelschorle', 'limonade', 'cola'] },
  { emoji: '\u{1F942}', words: ['sprudel', 'mineralwasser', 'wasser'] },
  { emoji: '\u{1F37A}', words: ['bier', 'pils', 'radler', 'weizenbier'] },
  { emoji: '\u{1F377}', words: ['wein', 'rotwein', 'weißwein', 'prosecco'] },
  { emoji: '\u{1F37E}', words: ['sekt', 'champagner'] },
  { emoji: '\u{1F9C9}', words: ['mate', 'energiedrink', 'energydrink'] },
  { emoji: '\u{1F964}', words: ['smoothie'] },
  { emoji: '\u{1F9CA}', words: ['eiswürfel'] },
  { emoji: '\u{1F9FB}', words: ['toilettenpapier', 'klopapier', 'papierhandtücher', 'taschentücher'] },
  { emoji: '\u{1F9F9}', words: ['besen', 'bürste'] },
  { emoji: '\u{1F9F4}', words: ['spülmittel', 'handspülmittel'] },
  { emoji: '\u{1F9F9}', words: ['staubsaugerbeutel'] },
  { emoji: '\u{1F9F2}', words: ['batterien', 'akkus'] },
  { emoji: '\u{1F4A1}', words: ['glühbirnen', 'lampen'] },
  { emoji: '\u{1F9EA}', words: ['spülmaschinentabs', 'tabs', 'klarspüler'] },
  { emoji: '\u{1F9F5}', words: ['nähzeug'] },
  { emoji: '\u{1F9EF}', words: ['müllbeutel', 'müllsäcke'] },
  { emoji: '\u{1F9F8}', words: ['teddy'] },
  { emoji: '\u{1F9FC}', words: ['waschmittel', 'waschlotion', 'weichspüler', 'wäsche'] },
  { emoji: '\u{1F9F4}', words: ['seife', 'handseife', 'flüssigseife'] },
  { emoji: '\u{1F9F7}', words: ['taschentücher'] },
  { emoji: '\u{1F484}', words: ['make-up', 'lippenstift', 'mascara'] },
  { emoji: '\u{1F485}', words: ['nagellack'] },
  { emoji: '\u{1F9F8}', words: ['spielzeug'] },
  { emoji: '\u{1F9F4}', words: ['zahnpasta', 'zahncreme'] },
  { emoji: '\u{1F576}', words: ['sonnencreme', 'sonnenschutz'] },
  { emoji: '\u{1F9F9}', words: ['zahnbürste'] },
  { emoji: '\u{1F9F5}', words: ['faden'] },
  { emoji: '\u{1F4C4}', words: ['küchenrolle', 'küchenpapier'] },
  { emoji: '\u{1F6C1}', words: ['badewanne'] },
  { emoji: '\u{1F9F4}', words: ['deodorant', 'deo', 'rasierschaum'] },
  { emoji: '\u{1FA91}', words: ['rasierklingen', 'rasierer'] },
  { emoji: '\u{1F9A0}', words: ['desinfektionsmittel'] },
  { emoji: '\u{1F48A}', words: ['schmerztabletten', 'tabletten', 'medikamente', 'ibuprofen'] },
  { emoji: '\u{1F912}', words: ['taschentücher'] },
  { emoji: '\u{1F34C}', words: ['babybrei'] },
  { emoji: '\u{1F476}', words: ['windeln', 'babyfeuchttücher'] },
  { emoji: '\u{1F408}', words: ['katzenfutter', 'katzenstreu'] },
  { emoji: '\u{1F415}', words: ['hundefutter'] },
]

/** Words that carry no meaning for the symbol (quantities, units, filler). */
const STOPWORDS: ReadonlySet<string> = new Set([
  'ein', 'eine', 'einen', 'einem', 'einer', 'eines', 'etwas', 'viel',
  'frisch', 'frische', 'frisches', 'frischer', 'gross', 'grosse', 'klein', 'kleine',
  'und', 'mit', 'ohne', 'am', 'im', 'in', 'vom', 'zum', 'zur', 'auf', 'fuer', 'pro', 'ca',
  'stueck', 'pck', 'packung', 'packungen', 'dose', 'dosen', 'flasche', 'flaschen',
  'bund', 'bunde', 'glas', 'glaeser', 'becher', 'beutel', 'tuete', 'tueten', 'kanne',
  'kg', 'g', 'ml', 'liter', 'l', 'gramm', 'kilogramm', 'milliliter', 'halbe', 'halb',
])


/** Normalizes a name: lowercase, umlauts folded, punctuation and numbers removed. */
export function normalizeItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Levenshtein distance (iterative single-row variant, inputs are short words). */
function levenshtein(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0]
    previous[0] = leftIndex
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex]
      const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      previous[rightIndex] = Math.min(previous[rightIndex] + 1, above + 1, diagonal + cost)
      diagonal = above
    }
  }
  return previous[right.length]
}

interface SymbolMatch {
  emoji: string
  score: number
}

function bestMatch(matches: SymbolMatch[]): SymbolMatch | null {
  if (matches.length === 0) return null
  return matches.reduce((best, current) => (current.score > best.score ? current : best))
}

/**
 * Guesses the emoji for an item name. Layered: exact token match, substring
 * match, then a fuzzy Levenshtein match per token. Returns null when nothing
 * fits; the UI then falls back to the category emoji.
 */
export function guessItemEmoji(name: string): ItemSymbol | null {
  const haystack = normalizeItemName(name)
  if (haystack === '') return null
  const rawTokens = haystack.split(' ').filter((token) => token !== '')
  const tokens = rawTokens.filter((token) => !STOPWORDS.has(token) && !/^\d+$/.test(token))
  const searchTokens = tokens.length > 0 ? tokens : rawTokens

  const matches: SymbolMatch[] = []
  for (const entry of LEXICON) {
    for (const rawWord of entry.words) {
      const word = normalizeItemName(rawWord)
      if (word === '') continue
      if (searchTokens.includes(word)) {
        matches.push({ emoji: entry.emoji, score: 200 + word.length })
      } else if (haystack.includes(word) && word.length >= 3) {
        matches.push({ emoji: entry.emoji, score: 100 + word.length })
      } else {
        for (const token of searchTokens) {
          const tolerance = Math.max(1, Math.floor(Math.min(token.length, word.length) / 4))
          if (token.length >= 3 && word.length >= 3 && levenshtein(token, word) <= tolerance) {
            matches.push({ emoji: entry.emoji, score: 50 + word.length })
          }
        }
      }
    }
  }
  const match = bestMatch(matches)
  return match === null ? null : { kind: 'emoji', emoji: match.emoji }
}
/**
 * Full emoji sequence: flag pairs (regional indicators), keycaps, and
 * pictographs with optional variation selector, skin tone and ZWJ chains.
 */
const SKIN_TONE = '(?:\\uFE0F|\\u{1F3FB}|\\u{1F3FC}|\\u{1F3FD}|\\u{1F3FE}|\\u{1F3FF})'
const EMOJI_SEQUENCE = new RegExp(
  `\\p{Regional_Indicator}\\p{Regional_Indicator}` +
  `|[0-9#*]\\uFE0F?\\u20E3` +
  `|\\p{Extended_Pictographic}(?:${SKIN_TONE})?(?:\\u200D\\p{Extended_Pictographic}(?:${SKIN_TONE})?)*`,
  'u',
)

/**
 * Extracts the first complete emoji sequence from arbitrary text (user feedback:
 * the OS palette is reached through a text field — keyboard, Win + ., Ctrl+Cmd+Space).
 * Returns null when the text contains no emoji.
 */
export function extractEmoji(text: string): string | null {
  const match = EMOJI_SEQUENCE.exec(text)
  return match === null ? null : match[0]
}
