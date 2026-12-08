// Typed and spoken commands. parseCommand() turns a sentence such as
// "change font size to 24 pixels" into an intent object; the inspector then
// carries the intent out with the same calls its buttons use. This is plain
// pattern matching on a small grammar, not a language model: a sentence that
// fits no pattern comes back as { type: 'unknown' }.
//
// Pure functions, unit-tested in tests/unit/commands.test.js.

import { ALL_PROPERTIES, metaFor } from '../constants/properties.js'

const KNOWN = new Set(ALL_PROPERTIES)

/** Spoken names for properties. Anything else is hyphenated and looked up ("line height" -> line-height). */
const PROPERTY_ALIASES = {
  'text color': 'color',
  'text colour': 'color',
  'font color': 'color',
  'font colour': 'color',
  colour: 'color',
  size: 'font-size',
  'text size': 'font-size',
  weight: 'font-weight',
  boldness: 'font-weight',
  font: 'font-family',
  typeface: 'font-family',
  'font face': 'font-family',
  background: 'background-color',
  'background colour': 'background-color',
  bg: 'background-color',
  'bg color': 'background-color',
  'line spacing': 'line-height',
  leading: 'line-height',
  tracking: 'letter-spacing',
  'character spacing': 'letter-spacing',
  alignment: 'text-align',
  'text alignment': 'text-align',
  decoration: 'text-decoration',
  case: 'text-transform',
  radius: 'border-radius',
  'corner radius': 'border-radius',
  corners: 'border-radius',
  rounding: 'border-radius',
  shadow: 'box-shadow',
  transparency: 'opacity',
  'z index': 'z-index',
  'border colour': 'border-color',
}

/** What "show ..." can open: a comparison filter, an inspector category or a view. */
const SHOW_TARGETS = [
  [/^(?:only\s+)?(?:the\s+)?(?:different|differing|changed)(?:\s+(?:properties|styles|values|ones))?$|^(?:only\s+)?(?:the\s+)?differences?(?:\s+only)?$|^what(?:'s| is)\s+different$/, 'differences'],
  [/^(?:all|every|everything)(?:\s+(?:the\s+)?(?:properties|styles|css))?$|^all\s+css\s+properties$/, 'all'],
  [/^advanced\s+typography$/, 'advanced-typography'],
  [/^(?:the\s+)?(?:typography|text|fonts?|type)(?:\s+(?:properties|styles))?$/, 'typography'],
  [/^(?:the\s+)?layout(?:\s+(?:properties|styles))?$|^(?:the\s+)?(?:box model|spacing|sizing)$/, 'layout'],
  [/^(?:the\s+)?backgrounds?(?:\s+(?:properties|styles))?$/, 'background'],
  [/^(?:the\s+)?(?:borders?(?:\s+(?:and|&)\s+effects)?|effects)(?:\s+(?:properties|styles))?$/, 'border'],
  [/^(?:the\s+)?(?:flex(?:box)?(?:\s+(?:and|&)\s+grid)?|grid)(?:\s+(?:properties|styles))?$/, 'flexgrid'],
  [/^(?:the\s+)?(?:edit\s+)?history$/, 'history'],
  [/^(?:the\s+)?(?:settings|preferences|options)$/, 'settings'],
  [/^(?:the\s+)?(?:inspector|properties|styles)$/, 'inspector'],
]

/** "make it bold" and friends. */
const ADJECTIVES = {
  bold: ['font-weight', '700'],
  bolder: ['font-weight', 'bolder'],
  lighter: ['font-weight', 'lighter'],
  italic: ['font-style', 'italic'],
  italics: ['font-style', 'italic'],
  uppercase: ['text-transform', 'uppercase'],
  'upper case': ['text-transform', 'uppercase'],
  'all caps': ['text-transform', 'uppercase'],
  lowercase: ['text-transform', 'lowercase'],
  'lower case': ['text-transform', 'lowercase'],
  capitalized: ['text-transform', 'capitalize'],
  capitalised: ['text-transform', 'capitalize'],
  underlined: ['text-decoration', 'underline'],
  underline: ['text-decoration', 'underline'],
  centered: ['text-align', 'center'],
  centred: ['text-align', 'center'],
  'left aligned': ['text-align', 'left'],
  'right aligned': ['text-align', 'right'],
  justified: ['text-align', 'justify'],
  transparent: ['opacity', '0'],
  opaque: ['opacity', '1'],
  hidden: ['visibility', 'hidden'],
  visible: ['visibility', 'visible'],
}

const WEIGHT_WORDS = {
  thin: '100',
  hairline: '100',
  'extra light': '200',
  'ultra light': '200',
  light: '300',
  regular: '400',
  normal: '400',
  medium: '500',
  'semi bold': '600',
  semibold: '600',
  'demi bold': '600',
  bold: '700',
  'extra bold': '800',
  'ultra bold': '800',
  black: '900',
  heavy: '900',
}

const UNIT_WORDS = [
  [/\s*(?:pixels?|px)\b/g, 'px'],
  [/\s*(?:percent|per cent)\b/g, '%'],
  [/\s*(?:points?|pt)\b/g, 'pt'],
  [/\s*(?:root ems?|rems?)\b/g, 'rem'],
  [/\s*(?:ems?)\b/g, 'em'],
  [/\s*viewport widths?\b/g, 'vw'],
  [/\s*viewport heights?\b/g, 'vh'],
  [/\s*(?:degrees?|deg)\b/g, 'deg'],
  [/\s*(?:milliseconds?|ms)\b/g, 'ms'],
  [/\s*(?:seconds?)\b/g, 's'],
]

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }

/** "twenty four" -> "24", "one point five" -> "1.5". Text without number words is returned unchanged. */
export function wordsToNumbers(text) {
  const tokens = text.split(/\s+/)
  const out = []
  let i = 0
  const small = (word) => (ONES.includes(word) ? ONES.indexOf(word) : null)
  while (i < tokens.length) {
    const word = tokens[i]
    let value = null
    let used = 0
    if (word in TENS) {
      value = TENS[word]
      used = 1
      const next = small(tokens[i + 1])
      if (next != null && next > 0 && next < 10) {
        value += next
        used = 2
      }
    } else if (small(word) != null) {
      value = small(word)
      used = 1
    }
    if (value == null) {
      out.push(word)
      i++
      continue
    }
    if (tokens[i + used] === 'hundred') {
      value *= 100
      used++
      // "one hundred (and) twenty"
      let j = i + used
      if (tokens[j] === 'and') j++
      if (tokens[j] in TENS) {
        value += TENS[tokens[j]]
        j++
        const unit = small(tokens[j])
        if (unit != null && unit > 0 && unit < 10) {
          value += unit
          j++
        }
        used = j - i
      } else if (small(tokens[j]) != null) {
        value += small(tokens[j])
        used = j + 1 - i
      }
    }
    let str = String(value)
    if (tokens[i + used] === 'point' && small(tokens[i + used + 1]) != null) {
      let j = i + used + 1
      let decimals = ''
      while (small(tokens[j]) != null && small(tokens[j]) < 10) {
        decimals += small(tokens[j])
        j++
      }
      str += `.${decimals}`
      used = j - i
    }
    out.push(str)
    i += used
  }
  return out.join(' ')
}

function clean(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[“”"]/g, '')
    .replace(/’/g, "'")
    .replace(/[.!?]+$/g, '')
    .replace(/^(?:please|hey|ok(?:ay)?|now|can you|could you|would you)[\s,]+/g, '')
    .replace(/[\s,]+(?:please|thanks|thank you)$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "font size" -> "font-size", "text color" -> "color". Returns null when the words are not a property. */
export function resolveProperty(words, isProperty) {
  const text = words.trim().replace(/^the\s+/, '').replace(/\s+(?:property|value)$/, '')
  if (!text) return null
  if (PROPERTY_ALIASES[text]) return PROPERTY_ALIASES[text]
  const hyphenated = text.replace(/\s+/g, '-')
  if (KNOWN.has(hyphenated)) return hyphenated
  if (/^--?[\w-]+$/.test(hyphenated) && hyphenated.startsWith('--')) return hyphenated
  if (isProperty && /^[a-z][a-z-]*$/.test(hyphenated) && isProperty(hyphenated)) return hyphenated
  return null
}

/** a | b | a selection number | 'active' */
function parseTarget(word) {
  if (!word) return 'active'
  const w = word.replace(/^#/, '')
  if (w === 'a' || w === 'b') return w
  if (/^\d+$/.test(w)) return Number(w)
  if (ORDINALS[w]) return ORDINALS[w]
  if (ONES.includes(w) && ONES.indexOf(w) > 0) return ONES.indexOf(w)
  return 'active'
}

const TARGET_WORD = '(a|b|#?\\d+|first|second|third|fourth|fifth|one|two|three|four|five)'
const TARGET_TAIL = new RegExp(
  `\\s+(?:of|on|for|in)\\s+(?:the\\s+)?(?:element\\s+${TARGET_WORD}|${TARGET_WORD}\\s+element|(?:this|the selected|the current|selected|current)(?:\\s+element)?|it|${TARGET_WORD})$`,
)
const TARGET_HEAD = new RegExp(`^(?:element\\s+${TARGET_WORD}|${TARGET_WORD}\\s+element|${TARGET_WORD})'s\\s+`)

/** Removes "... of element a" / "element b's ..." from a phrase and reports who it named. */
function takeTarget(phrase) {
  let rest = phrase
  let target = 'active'
  const tail = TARGET_TAIL.exec(rest)
  if (tail) {
    target = parseTarget(tail[1] || tail[2] || tail[3])
    rest = rest.slice(0, tail.index)
  }
  const head = TARGET_HEAD.exec(rest)
  if (head) {
    target = parseTarget(head[1] || head[2] || head[3])
    rest = rest.slice(head[0].length)
  }
  return { rest: rest.trim(), target }
}

/** Turns a spoken value into CSS: "24 pixels" -> "24px", "dark blue" -> "darkblue". */
export function normalizeValue(prop, raw, supports) {
  let value = wordsToNumbers(String(raw).trim())
    .replace(/\bminus\s+(?=\d)/g, '-')
    .replace(/\bnegative\s+(?=\d)/g, '-')
    .replace(/(\d)\s+point\s+(\d)/g, '$1.$2')
  for (const [pattern, unit] of UNIT_WORDS) value = value.replace(new RegExp(`(\\d)${pattern.source}`, 'g'), `$1${unit}`)
  value = value.replace(/^(?:hex|hash|hashtag|number sign)\s+([0-9a-f]{3,8})$/, '#$1').trim()

  const meta = metaFor(prop)
  if (prop === 'font-weight' && WEIGHT_WORDS[value]) return WEIGHT_WORDS[value]
  if (prop === 'text-transform') {
    if (/^upper\s?case$|^all caps$|^capitals$/.test(value)) return 'uppercase'
    if (/^lower\s?case$/.test(value)) return 'lowercase'
    if (/^capitali[sz]ed?$|^title case$/.test(value)) return 'capitalize'
  }
  if (prop === 'text-align' && /^cent(?:re|er)(?:ed|d)?$|^middle$/.test(value)) return 'center'
  if (prop === 'text-decoration' && /^underlined$/.test(value)) return 'underline'
  if (prop === 'text-decoration' && /^(?:strike\s?through|struck through|crossed out)$/.test(value)) return 'line-through'
  if (meta.kind === 'color') {
    value = value.replace(/\bgrey\b/g, 'gray')
    // "dark blue" is the named colour darkblue.
    const joined = value.replace(/\s+/g, '')
    if (/^[a-z]+$/.test(joined) && joined !== value && (!supports || supports(prop, joined))) return joined
  }
  // A bare number means pixels for a length: CSS itself would reject "24".
  if (meta.kind === 'length' && !meta.unitless && /^-?\d*\.?\d+$/.test(value) && parseFloat(value) !== 0) return `${value}px`
  return value
}

const SET_VERBS = '(?:change|set|make|update|switch|adjust|turn)'

/** Values where capitals matter (font names, URLs, custom properties) keep the case they were typed in. */
function recoverCase(input, lowered) {
  const at = String(input).toLowerCase().lastIndexOf(lowered)
  return at >= 0 ? String(input).slice(at, at + lowered.length) : lowered
}

function valueFor(prop, lowered, input, supports) {
  if (prop === 'font-family' || prop.startsWith('--') || /url\(/.test(lowered)) return recoverCase(input, lowered)
  return normalizeValue(prop, lowered, supports)
}

/** "font size 24 pixels", "color: red", "display flex" */
function parseBare(text, input, { isProperty, supports }) {
  const m = /^([a-z][a-z -]*?)\s*[:=]\s*(.+)$/.exec(text) || /^([a-z][a-z -]*?)\s+(-?[\d.#].*|[a-z-]+)$/.exec(text)
  if (!m) return null
  const prop = resolveProperty(m[1], isProperty)
  if (!prop) return null
  const tail = takeTarget(m[2])
  return { type: 'set', prop, value: valueFor(prop, tail.rest, input, supports), target: tail.target }
}

/**
 * @param {string} input
 * @param {object} [opts]
 * @param {(prop: string) => boolean} [opts.isProperty]         accepts property names outside the catalogue
 * @param {(prop: string, value: string) => boolean} [opts.supports]  CSS.supports, used to recognise colour names
 * @returns {object} an intent; `{ type: 'unknown', text }` when nothing matched
 */
export function parseCommand(input, { isProperty, supports } = {}) {
  const text = clean(input)
  if (!text) return { type: 'empty' }
  let m

  if (/^(?:help|commands|what can i (?:say|type|do)|examples?)$/.test(text)) return { type: 'help' }
  if (/^undo(?: that| it| the last (?:change|edit))?$/.test(text)) return { type: 'undo' }
  if (/^redo(?: that| it)?$/.test(text)) return { type: 'redo' }

  if (/^(?:start|begin|enable|turn on)\s+(?:inspecting|inspection|inspect(?:\s+mode)?|selecting|picking)$|^(?:inspect|pick|select)(?:\s+(?:an?|another)\s+element)?$/.test(text)) {
    return { type: 'inspect', on: true }
  }
  if (/^(?:stop|end|disable|turn off|exit|cancel)(?:\s+(?:inspecting|inspection|inspect(?:\s+mode)?|selecting|picking))?$/.test(text)) return { type: 'inspect', on: false }

  // compare
  if ((m = new RegExp(`^compare\\s+(?:element\\s+)?${TARGET_WORD}\\s+(?:and|with|to|vs|versus)\\s+(?:element\\s+)?${TARGET_WORD}$`).exec(text))) {
    return { type: 'compare', pair: [parseTarget(m[1]), parseTarget(m[2])] }
  }
  if (/^compare(?:\s+(?:these|the|them|both|selected|two|elements?|styles|css|updated))*$/.test(text)) return { type: 'compare' }

  // copy between elements
  if ((m = new RegExp(`^copy\\s+(?:all\\s+)?(?:the\\s+)?(.*?)\\s*from\\s+(?:element\\s+)?${TARGET_WORD}\\s+(?:to|onto|into)\\s+(?:element\\s+)?${TARGET_WORD}$`).exec(text))) {
    const what = m[1].trim()
    const from = parseTarget(m[2])
    const to = parseTarget(m[3])
    if (!what || /^(?:styles?|css|differences|differing (?:styles|properties)|different (?:styles|properties)|everything|properties)$/.test(what)) {
      return { type: 'copy', from, to }
    }
    const prop = resolveProperty(what, isProperty)
    return prop ? { type: 'copy', from, to, prop } : { type: 'unknown', text, reason: `"${what}" is not a CSS property I know` }
  }
  if ((m = new RegExp(`^copy\\s+(?:element\\s+)?${TARGET_WORD}\\s+(?:to|onto|into)\\s+(?:element\\s+)?${TARGET_WORD}$`).exec(text))) {
    return { type: 'copy', from: parseTarget(m[1]), to: parseTarget(m[2]) }
  }
  if (/^copy(?:\s+(?:the|this|element|its|modified|changed))*\s*(?:css|styles?)$/.test(text)) return { type: 'copy-css', modified: /modified|changed/.test(text) }

  // reset
  if (/^reset\s+(?:all|everything|all elements|every element|all changes|all edits)$|^(?:clear|discard|revert)\s+(?:all\s+)?(?:changes|edits)$/.test(text)) return { type: 'reset', scope: 'all' }
  if ((m = new RegExp(`^reset\\s+(?:element\\s+)?${TARGET_WORD}(?:\\s+element)?$`).exec(text))) return { type: 'reset', scope: 'element', target: parseTarget(m[1]) }
  if (/^reset(?:\s+(?:this|the|it|selected|current|element))*$/.test(text)) return { type: 'reset', scope: 'element', target: 'active' }
  if ((m = /^reset\s+(.+)$/.exec(text))) {
    const { rest, target } = takeTarget(m[1])
    const prop = resolveProperty(rest, isProperty)
    return prop ? { type: 'reset', scope: 'property', prop, target } : { type: 'unknown', text, reason: `"${rest}" is not a CSS property I know` }
  }

  // selection
  if (/^(?:clear|remove|deselect)\s+(?:all|everything|all (?:selections|elements)|(?:the\s+)?selections?)$/.test(text)) return { type: 'clear' }
  if ((m = new RegExp(`^(?:remove|deselect|delete)\\s+(?:element\\s+)?${TARGET_WORD}(?:\\s+element)?$`).exec(text))) return { type: 'remove', target: parseTarget(m[1]) }
  if (/^(?:remove|deselect|delete)(?:\s+(?:this|the|it|selected|current|element))*$/.test(text)) return { type: 'remove', target: 'active' }
  if (/^(?:select|inspect|go to|show)\s+(?:the\s+)?parent(?:\s+element)?$/.test(text)) return { type: 'select-parent', target: 'active' }

  // show / hide
  if (/^collapse(?:\s+(?:all|everything|categories|sections))*$|^hide\s+(?:all|everything|advanced)(?:\s+properties)?$/.test(text)) return { type: 'collapse' }
  if (/^(?:only\s+)?differences(?:\s+only)?$|^only\s+(?:the\s+)?(?:different|differing)(?:\s+(?:properties|styles))?$/.test(text)) return { type: 'show', what: 'differences' }
  // "display" is left out of the verbs: it is a CSS property ("display flex").
  if ((m = /^(?:show|open|expand|view|see|list|go to|inspect)(?:\s+me)?\s+(.+)$/.exec(text))) {
    const subject = m[1].replace(/^(?:the|just)\s+/, '')
    for (const [pattern, what] of SHOW_TARGETS) if (pattern.test(subject)) return { type: 'show', what }
  }

  // "align text center", "align center"
  if ((m = /^(?:align|justify)(?:\s+(?:the\s+)?text)?\s+(?:to\s+(?:the\s+)?)?(left|right|cent(?:er|re)|justify|start|end)$/.exec(text))) {
    return { type: 'set', prop: 'text-align', value: m[1] === 'centre' ? 'center' : m[1], target: 'active' }
  }
  if ((m = /^(?:center|centre)(?:\s+(?:the\s+)?(?:text|it|this))?$/.exec(text))) return { type: 'set', prop: 'text-align', value: 'center', target: 'active' }

  // "make it bold", "make element b uppercase"
  if ((m = new RegExp(`^(?:make|turn)\\s+(?:(?:it|this|the text|the element|this element)|(?:element\\s+)?${TARGET_WORD})\\s+(.+)$`).exec(text))) {
    const adjective = ADJECTIVES[m[2]]
    if (adjective) return { type: 'set', prop: adjective[0], value: adjective[1], target: parseTarget(m[1]) }
  }
  if (ADJECTIVES[text] && !KNOWN.has(text)) return { type: 'set', prop: ADJECTIVES[text][0], value: ADJECTIVES[text][1], target: 'active' }

  // "change font size to 24 pixels", "set the color of element b to red"
  if ((m = new RegExp(`^${SET_VERBS}\\s+(.+?)\\s+(?:to|=|as|into)\\s+(.+)$`).exec(text))) {
    const subject = takeTarget(m[1].replace(/^(?:its|their)\s+/, ''))
    const tail = takeTarget(m[2])
    const prop = resolveProperty(subject.rest, isProperty)
    if (!prop) return { type: 'unknown', text, reason: `"${subject.rest}" is not a CSS property I know` }
    const target = subject.target !== 'active' ? subject.target : tail.target
    return { type: 'set', prop, value: valueFor(prop, tail.rest, input, supports), target }
  }
  // The same without "to": "make the font size 24 pixels", or no verb at all.
  const bare = parseBare(text.replace(new RegExp(`^${SET_VERBS}\\s+(?:the\\s+)?`), ''), input, { isProperty, supports }) || parseBare(text, input, { isProperty, supports })
  if (bare) return bare

  return { type: 'unknown', text }
}

/** Shown as placeholders and in the help list. */
export const COMMAND_EXAMPLES = [
  'change font size to 24 pixels',
  'change text color to black',
  'compare these two elements',
  'show only different properties',
  'copy styles from element A to element B',
  'show typography',
  'reset this element',
  'undo',
]

/** Intents that throw work away or overwrite several values, so the inspector asks first. */
export function needsConfirmation(intent) {
  if (intent.type === 'clear') return true
  if (intent.type === 'reset' && intent.scope !== 'property') return true
  if (intent.type === 'copy' && !intent.prop) return true
  return false
}
