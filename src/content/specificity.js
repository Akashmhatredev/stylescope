// Selector specificity (Selectors Level 4) and CSS-nesting resolution.
// Pure functions: unit-tested in tests/unit/specificity.test.js.

/** Splits a selector list on top-level commas. */
export function splitSelectorList(text) {
  const parts = []
  let depth = 0
  let quote = null
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(text.slice(start).trim())
  return parts.filter(Boolean)
}

export function compareSpecificity(x, y) {
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter'])
const MAX_OF_ARGUMENT = new Set(['is', 'not', 'has', 'matches', '-webkit-any', '-moz-any'])
const IDENT_CHAR = /[\w\-\u00a0-\ufffd]/

/** Specificity [ids, classes/attributes/pseudo-classes, types/pseudo-elements] of one complex selector. */
export function specificity(selector) {
  let a = 0
  let b = 0
  let c = 0
  const s = selector
  const n = s.length
  let i = 0

  const readIdent = () => {
    const start = i
    while (i < n) {
      const ch = s[i]
      if (ch === '\\') {
        i += 2
        continue
      }
      if (IDENT_CHAR.test(ch)) i++
      else break
    }
    return s.slice(start, i)
  }

  // Assumes s[i] === '('. Returns the inner text and moves past ')'.
  const readParens = () => {
    let depth = 0
    let quote = null
    const start = i + 1
    for (; i < n; i++) {
      const ch = s[i]
      if (ch === '\\') {
        i++
        continue
      }
      if (quote) {
        if (ch === quote) quote = null
        continue
      }
      if (ch === '"' || ch === "'") quote = ch
      else if (ch === '(') depth++
      else if (ch === ')') {
        depth--
        if (depth === 0) {
          const inner = s.slice(start, i)
          i++
          return inner
        }
      }
    }
    return s.slice(start)
  }

  const add = (sp) => {
    a += sp[0]
    b += sp[1]
    c += sp[2]
  }
  const maxOf = (list) => {
    let best = [0, 0, 0]
    for (const part of splitSelectorList(list)) {
      const sp = specificity(part)
      if (compareSpecificity(sp, best) > 0) best = sp
    }
    return best
  }

  while (i < n) {
    const ch = s[i]
    if (ch === '#') {
      i++
      readIdent()
      a++
    } else if (ch === '.') {
      i++
      readIdent()
      b++
    } else if (ch === '[') {
      let quote = null
      for (i++; i < n; i++) {
        const d = s[i]
        if (d === '\\') {
          i++
          continue
        }
        if (quote) {
          if (d === quote) quote = null
          continue
        }
        if (d === '"' || d === "'") quote = d
        else if (d === ']') {
          i++
          break
        }
      }
      b++
    } else if (ch === ':') {
      if (s[i + 1] === ':') {
        i += 2
        const name = readIdent().toLowerCase()
        c++
        if (s[i] === '(') {
          const inner = readParens()
          if (name === 'slotted') add(maxOf(inner))
        }
      } else {
        i++
        const name = readIdent().toLowerCase()
        if (s[i] === '(') {
          const inner = readParens()
          if (name === 'where') {
            // zero specificity
          } else if (MAX_OF_ARGUMENT.has(name)) {
            add(maxOf(inner))
          } else if (name === 'nth-child' || name === 'nth-last-child') {
            b++
            const of = /\sof\s+([\s\S]+)$/i.exec(inner)
            if (of) add(maxOf(of[1]))
          } else if (name === 'host' || name === 'host-context') {
            b++
            add(maxOf(inner))
          } else {
            b++
          }
        } else if (LEGACY_PSEUDO_ELEMENTS.has(name)) {
          c++
        } else {
          b++
        }
      }
    } else if (ch === '*' || ch === '&') {
      i++
    } else if (ch === '\\' || IDENT_CHAR.test(ch)) {
      readIdent()
      if (s[i] === '|' && s[i + 1] !== '|') {
        i++ // namespace prefix: the type selector follows
        continue
      }
      c++
    } else {
      i++ // whitespace, combinators, '|'
    }
  }
  return [a, b, c]
}

function replaceNestingSelector(part, replacement) {
  let out = ''
  let quote = null
  let bracket = 0
  for (let i = 0; i < part.length; i++) {
    const ch = part[i]
    if (ch === '\\') {
      out += ch + (part[i + 1] ?? '')
      i++
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      out += ch
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[') bracket++
    else if (ch === ']') bracket--
    out += ch === '&' && bracket === 0 ? replacement : ch
  }
  return out
}

/**
 * Turns a nested rule's selector into a standalone one. `&` becomes
 * :is(parent); a relative selector without `&` gets the parent prepended.
 */
export function resolveNested(selectorText, parentSelector) {
  if (!parentSelector) return selectorText
  const parent = `:is(${parentSelector})`
  return splitSelectorList(selectorText)
    .map((part) => (part.includes('&') ? replaceNestingSelector(part, parent) : `${parent} ${part}`))
    .join(', ')
}
