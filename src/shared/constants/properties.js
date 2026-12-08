// The CSS property catalogue. Everything that lists, edits, compares or
// exports properties reads from here, so a property added below shows up in
// the inspector, the comparison table and the exports at once.
//
// The first category is the typography a text element shows straight away;
// every other category starts collapsed in the inspector.

/** The nine properties a text element shows without any expanding. */
export const TYPOGRAPHY_PROPS = [
  'font-family',
  'font-size',
  'font-weight',
  'color',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration',
  'text-transform',
]

export const CATEGORIES = [
  { id: 'typography', label: 'Typography', props: TYPOGRAPHY_PROPS },
  {
    id: 'advanced-typography',
    label: 'Advanced Typography',
    props: ['font-style', 'word-spacing', 'white-space', 'word-break', 'text-overflow', 'text-indent', 'vertical-align'],
  },
  {
    id: 'layout',
    label: 'Layout',
    props: [
      'display',
      'position',
      'width',
      'height',
      'min-width',
      'max-width',
      'min-height',
      'max-height',
      'margin',
      'padding',
      'overflow',
      'box-sizing',
      'z-index',
    ],
  },
  {
    id: 'background',
    label: 'Background',
    props: [
      'background',
      'background-color',
      'background-image',
      'background-size',
      'background-position',
      'background-repeat',
    ],
  },
  {
    id: 'border',
    label: 'Border & Effects',
    props: [
      'border',
      'border-width',
      'border-style',
      'border-color',
      'border-radius',
      'box-shadow',
      'opacity',
      'filter',
      'transform',
      'transition',
    ],
  },
  {
    id: 'flexgrid',
    label: 'Flexbox & Grid',
    props: [
      'flex',
      'flex-direction',
      'flex-wrap',
      'justify-content',
      'align-items',
      'align-content',
      'gap',
      'grid-template-columns',
      'grid-template-rows',
      'grid-column',
      'grid-row',
    ],
  },
  {
    id: 'more',
    label: 'Interaction & Media',
    props: ['cursor', 'visibility', 'pointer-events', 'outline', 'object-fit', 'object-position'],
  },
]

export const ALL_PROPERTIES = CATEGORIES.flatMap((c) => c.props)

export const CATEGORY_OF = Object.fromEntries(CATEGORIES.flatMap((c) => c.props.map((p) => [p, c.id])))

export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]))

/**
 * What the inspector pins at the top for each kind of element (the kind is
 * decided in the content script, see elementKind). Pinning only changes
 * where a property is shown: every property stays in the inspector, the
 * pinned ones are simply left out of their category below.
 */
export const ELEMENT_KINDS = {
  text: { label: 'Text', title: 'Typography', props: TYPOGRAPHY_PROPS },
  button: {
    label: 'Button',
    title: 'Button',
    props: ['font-family', 'font-size', 'font-weight', 'color', 'background-color', 'border', 'border-radius', 'padding', 'width', 'height', 'cursor'],
  },
  field: {
    label: 'Form field',
    title: 'Form field',
    props: ['font-family', 'font-size', 'color', 'background-color', 'border', 'border-radius', 'padding', 'width', 'height'],
  },
  image: {
    label: 'Image',
    title: 'Image',
    props: ['width', 'height', 'object-fit', 'object-position', 'border-radius', 'opacity', 'filter'],
  },
  container: {
    label: 'Container',
    title: 'Layout',
    props: ['display', 'position', 'width', 'height', 'margin', 'padding', 'overflow'],
  },
}

const FLEX_PROPS = ['flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap']
const GRID_PROPS = ['grid-template-columns', 'grid-template-rows', 'gap', 'justify-content', 'align-items']

/** Elements whose typography is worth comparing (text plus controls that carry a label). */
export const TEXTUAL_KINDS = new Set(['text', 'button', 'field'])

export function kindOf(sel) {
  return ELEMENT_KINDS[sel?.kind] ? sel.kind : 'container'
}

/**
 * The pinned properties for a selection. A flex or grid container also gets
 * the properties that drive its children, because that is what you came for.
 */
export function primaryProps(sel) {
  const kind = kindOf(sel)
  const props = [...ELEMENT_KINDS[kind].props]
  if (kind === 'container') {
    const display = sel?.props?.display?.v || ''
    if (display.includes('flex')) props.splice(props.length - 1, 0, ...FLEX_PROPS)
    else if (display.includes('grid')) props.splice(props.length - 1, 0, ...GRID_PROPS)
  }
  return props
}

/** Category filters offered when comparing two elements. */
export const COMPARE_GROUPS = [
  { id: 'all', label: 'All', categories: null },
  { id: 'typography', label: 'Typography', categories: ['typography', 'advanced-typography'] },
  { id: 'layout', label: 'Layout', categories: ['layout', 'flexgrid'] },
  { id: 'background', label: 'Background', categories: ['background'] },
  { id: 'border', label: 'Border & Effects', categories: ['border'] },
]

/**
 * Shorthands left out of comparisons because every part of them is compared
 * on its own row; counting both would report one difference twice.
 */
export const COMPARE_SKIP = new Set(['background', 'border'])

const LABEL_OVERRIDES = { 'z-index': 'Z-Index' }

/** "font-size" -> "Font Size". Custom and vendor-prefixed names are shown as written. */
export function labelFor(prop) {
  if (LABEL_OVERRIDES[prop]) return LABEL_OVERRIDES[prop]
  if (!prop || prop.startsWith('-')) return prop
  return prop
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export const GLOBAL_KEYWORDS = ['inherit', 'initial', 'unset', 'revert']

const LENGTH_UNITS = ['px', 'em', 'rem', '%', 'vw', 'vh', 'ch', 'pt']
const SIZE_KEYWORDS = ['auto', 'min-content', 'max-content', 'fit-content']
const ALIGN = ['normal', 'stretch', 'center', 'start', 'end', 'flex-start', 'flex-end', 'baseline']
const DISTRIBUTE = ['space-between', 'space-around', 'space-evenly']
const COLOR_KEYWORDS = ['currentcolor', 'transparent']

/**
 * kind:
 *   color   - swatch + text
 *   length  - number with unit select, arrow-key stepping, keyword suggestions
 *   number  - unitless number with a range slider (opacity)
 *   keyword - combobox: known values plus free text
 *   text    - free text with optional suggestions
 */
export const PROPERTY_META = {
  // Typography
  'font-family': {
    kind: 'keyword',
    options: [
      'system-ui',
      'sans-serif',
      'serif',
      'monospace',
      'ui-monospace, monospace',
      'Inter, system-ui, sans-serif',
      'Georgia, serif',
      'Arial, Helvetica, sans-serif',
    ],
  },
  'font-size': {
    kind: 'length',
    units: LENGTH_UNITS,
    options: ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'smaller', 'larger'],
    min: 0,
  },
  'font-weight': {
    kind: 'keyword',
    options: ['100', '200', '300', '400', '500', '600', '700', '800', '900', 'normal', 'bold', 'bolder', 'lighter'],
    step: 100,
    min: 1,
    max: 1000,
  },
  'font-style': { kind: 'keyword', options: ['normal', 'italic', 'oblique'] },
  'line-height': { kind: 'length', units: ['', 'px', 'em', 'rem', '%'], unitless: true, options: ['normal'], min: 0, step: 0.1 },
  'letter-spacing': { kind: 'length', units: ['px', 'em', 'rem'], options: ['normal'], step: 0.1 },
  'text-align': { kind: 'keyword', options: ['start', 'end', 'left', 'right', 'center', 'justify'] },
  'text-decoration': {
    kind: 'keyword',
    options: ['none', 'underline', 'overline', 'line-through', 'underline dotted', 'underline wavy'],
  },
  'text-transform': { kind: 'keyword', options: ['none', 'capitalize', 'uppercase', 'lowercase'] },
  color: { kind: 'color', options: COLOR_KEYWORDS },
  'white-space': { kind: 'keyword', options: ['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces'] },
  'word-break': { kind: 'keyword', options: ['normal', 'break-all', 'keep-all', 'break-word'] },
  'word-spacing': { kind: 'length', units: ['px', 'em', 'rem'], options: ['normal'], step: 0.5 },
  'text-overflow': { kind: 'keyword', options: ['clip', 'ellipsis'] },
  'text-indent': { kind: 'length', units: LENGTH_UNITS },

  // Layout
  display: {
    kind: 'keyword',
    options: [
      'block',
      'inline',
      'inline-block',
      'flex',
      'inline-flex',
      'grid',
      'inline-grid',
      'flow-root',
      'contents',
      'list-item',
      'table',
      'none',
    ],
  },
  position: { kind: 'keyword', options: ['static', 'relative', 'absolute', 'fixed', 'sticky'] },
  width: { kind: 'length', units: LENGTH_UNITS, options: SIZE_KEYWORDS, min: 0 },
  height: { kind: 'length', units: LENGTH_UNITS, options: SIZE_KEYWORDS, min: 0 },
  'min-width': { kind: 'length', units: LENGTH_UNITS, options: SIZE_KEYWORDS, min: 0 },
  'max-width': { kind: 'length', units: LENGTH_UNITS, options: ['none', ...SIZE_KEYWORDS.slice(1)], min: 0 },
  'min-height': { kind: 'length', units: LENGTH_UNITS, options: SIZE_KEYWORDS, min: 0 },
  'max-height': { kind: 'length', units: LENGTH_UNITS, options: ['none', ...SIZE_KEYWORDS.slice(1)], min: 0 },
  margin: { kind: 'length', units: LENGTH_UNITS, options: ['auto', '0 auto'] },
  padding: { kind: 'length', units: LENGTH_UNITS, min: 0 },
  'box-sizing': { kind: 'keyword', options: ['content-box', 'border-box'] },
  overflow: { kind: 'keyword', options: ['visible', 'hidden', 'clip', 'scroll', 'auto', 'hidden auto'] },
  'z-index': { kind: 'length', units: [''], unitless: true, integer: true, options: ['auto'] },

  // Flexbox & Grid
  flex: { kind: 'keyword', options: ['0 1 auto', '1 1 0%', '1', 'auto', 'none', '0 0 auto'] },
  'flex-direction': { kind: 'keyword', options: ['row', 'row-reverse', 'column', 'column-reverse'] },
  'flex-wrap': { kind: 'keyword', options: ['nowrap', 'wrap', 'wrap-reverse'] },
  'justify-content': { kind: 'keyword', options: ['normal', 'flex-start', 'flex-end', 'center', ...DISTRIBUTE, 'start', 'end', 'stretch'] },
  'align-items': { kind: 'keyword', options: ALIGN },
  'align-content': { kind: 'keyword', options: [...ALIGN.slice(0, 7), ...DISTRIBUTE] },
  gap: { kind: 'length', units: LENGTH_UNITS, options: ['normal'], min: 0 },
  'grid-template-columns': { kind: 'text', options: ['none', 'repeat(2, 1fr)', 'repeat(3, 1fr)', 'repeat(auto-fill, minmax(200px, 1fr))'] },
  'grid-template-rows': { kind: 'text', options: ['none', 'auto', 'repeat(2, auto)'] },
  'grid-column': { kind: 'text', options: ['auto', '1 / -1', 'span 2', 'span 3'] },
  'grid-row': { kind: 'text', options: ['auto', '1 / -1', 'span 2'] },

  // Background
  background: { kind: 'text', options: ['none', 'transparent'] },
  'background-color': { kind: 'color', options: COLOR_KEYWORDS },
  'background-image': { kind: 'text', options: ['none', 'linear-gradient(180deg, #ffffff, #e5e7eb)'] },
  'background-size': { kind: 'keyword', options: ['auto', 'cover', 'contain', '100% 100%'] },
  'background-position': { kind: 'keyword', options: ['0% 0%', 'center', 'top', 'bottom', 'left', 'right', 'center top'] },
  'background-repeat': { kind: 'keyword', options: ['repeat', 'no-repeat', 'repeat-x', 'repeat-y', 'space', 'round'] },

  // Border & Effects
  border: { kind: 'text', options: ['none', '1px solid currentcolor', '1px solid #e5e7eb', '2px dashed #f59e0b'] },
  'border-width': { kind: 'length', units: ['px', 'em', 'rem'], options: ['thin', 'medium', 'thick'], min: 0 },
  'border-style': {
    kind: 'keyword',
    options: ['none', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset', 'hidden'],
  },
  'border-color': { kind: 'color', options: COLOR_KEYWORDS },
  'border-radius': { kind: 'length', units: ['px', 'em', 'rem', '%'], min: 0 },
  'box-shadow': { kind: 'text', options: ['none', '0 1px 2px rgba(0, 0, 0, 0.2)', '0 8px 24px rgba(0, 0, 0, 0.25)'] },
  opacity: { kind: 'number', min: 0, max: 1, step: 0.05 },
  filter: { kind: 'text', options: ['none', 'blur(2px)', 'grayscale(1)', 'brightness(1.2)', 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3))'] },
  transform: { kind: 'text', options: ['none', 'rotate(-2deg)', 'scale(1.05)', 'translateY(-2px)'] },
  transition: { kind: 'text', options: ['none', 'all 0.2s ease', 'opacity 0.15s ease-out'] },

  // Advanced
  cursor: {
    kind: 'keyword',
    options: ['auto', 'default', 'pointer', 'text', 'move', 'grab', 'grabbing', 'not-allowed', 'crosshair', 'help', 'wait', 'progress', 'zoom-in', 'none'],
  },
  visibility: { kind: 'keyword', options: ['visible', 'hidden', 'collapse'] },
  'pointer-events': { kind: 'keyword', options: ['auto', 'none'] },
  outline: { kind: 'text', options: ['none', '2px solid currentcolor', '2px dashed #f59e0b'] },
  'object-fit': { kind: 'keyword', options: ['fill', 'contain', 'cover', 'none', 'scale-down'] },
  'object-position': { kind: 'keyword', options: ['50% 50%', 'center', 'top', 'bottom', 'left', 'right', 'left top', 'right bottom'] },
  'vertical-align': { kind: 'keyword', options: ['baseline', 'top', 'middle', 'bottom', 'text-top', 'text-bottom', 'sub', 'super'] },
}

/** Properties that inherit by default (CSS spec). */
export const INHERITED = new Set([
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'color',
  'white-space',
  'word-break',
  'word-spacing',
  'text-indent',
  'cursor',
  'visibility',
  'pointer-events',
])

/**
 * Inherited properties outside the catalogue, so a property added through
 * search is labelled correctly too. Custom properties inherit as well.
 */
const INHERITED_OTHER = new Set([
  'accent-color', 'border-collapse', 'border-spacing', 'caption-side', 'caret-color', 'color-scheme', 'direction',
  'empty-cells', 'fill', 'font', 'font-feature-settings', 'font-kerning', 'font-optical-sizing', 'font-stretch',
  'font-synthesis', 'font-variant', 'font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric',
  'font-variation-settings', 'hyphens', 'image-rendering', 'line-break', 'list-style', 'list-style-image',
  'list-style-position', 'list-style-type', 'orphans', 'overflow-wrap', 'quotes', 'stroke', 'tab-size',
  'text-align-last', 'text-rendering', 'text-shadow', 'text-underline-offset', 'text-underline-position',
  'text-wrap', 'widows', 'word-wrap', 'writing-mode',
])

export function isInherited(prop) {
  return INHERITED.has(prop) || INHERITED_OTHER.has(prop) || prop.startsWith('--')
}

/**
 * Longhands a shorthand expands to in the CSSOM. Rules that only set some of
 * them count as a "partial" declaration of the shorthand. Lists include the
 * names older and newer Chrome versions expand to; unknown names are harmless.
 */
export const LONGHANDS = {
  margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  border: [
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  ],
  'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
  'border-style': ['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style'],
  'border-color': ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
  'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
  background: [
    'background-color', 'background-image', 'background-position-x', 'background-position-y',
    'background-size', 'background-repeat', 'background-attachment', 'background-origin', 'background-clip',
  ],
  'background-position': ['background-position-x', 'background-position-y'],
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  gap: ['row-gap', 'column-gap'],
  'grid-column': ['grid-column-start', 'grid-column-end'],
  'grid-row': ['grid-row-start', 'grid-row-end'],
  transition: ['transition-property', 'transition-duration', 'transition-timing-function', 'transition-delay', 'transition-behavior'],
  outline: ['outline-color', 'outline-style', 'outline-width'],
  'text-decoration': ['text-decoration-line', 'text-decoration-style', 'text-decoration-color', 'text-decoration-thickness'],
  overflow: ['overflow-x', 'overflow-y'],
  'white-space': ['white-space-collapse', 'text-wrap-mode'],
  'vertical-align': ['alignment-baseline', 'baseline-shift', 'baseline-source'],
}

/**
 * Properties whose computed value is the browser's resolved (used) value
 * rather than something comparable to an initial value, e.g. width: auto
 * resolves to "640px". Without a declaration we label these "computed".
 */
export const RESOLVED = new Set(['width', 'height'])

const startsWith = (prefix) => (v) => v.startsWith(prefix)

/** Initial values as Chrome serialises them in getComputedStyle. */
export const INITIAL_VALUES = {
  'font-style': 'normal',
  'font-weight': '400',
  'letter-spacing': 'normal',
  'text-align': 'start',
  'text-decoration': startsWith('none'),
  'text-transform': 'none',
  'white-space': 'normal',
  'word-break': 'normal',
  'text-overflow': 'clip',
  display: 'inline',
  position: 'static',
  'min-width': ['auto', '0px'],
  'min-height': ['auto', '0px'],
  'max-width': 'none',
  'max-height': 'none',
  margin: '0px',
  padding: '0px',
  'box-sizing': 'content-box',
  overflow: 'visible',
  'z-index': 'auto',
  flex: '0 1 auto',
  'grid-template-columns': 'none',
  'grid-template-rows': 'none',
  'flex-direction': 'row',
  'flex-wrap': 'nowrap',
  'justify-content': 'normal',
  'align-items': 'normal',
  'align-content': 'normal',
  gap: 'normal',
  'grid-column': ['auto', 'auto / auto'],
  'grid-row': ['auto', 'auto / auto'],
  background: startsWith('rgba(0, 0, 0, 0) none'),
  'background-color': 'rgba(0, 0, 0, 0)',
  'background-image': 'none',
  'background-size': 'auto',
  'background-position': '0% 0%',
  'background-repeat': 'repeat',
  border: (v) => /^0px none /.test(v),
  'border-width': '0px',
  'border-style': 'none',
  'border-color': (v, cs) => v === cs.getPropertyValue('color'),
  'border-radius': '0px',
  'box-shadow': 'none',
  opacity: '1',
  filter: 'none',
  transform: 'none',
  transition: ['all 0s ease 0s', 'all'],
  cursor: 'auto',
  visibility: 'visible',
  'pointer-events': 'auto',
  outline: (v) => / none 0px$|^none$|0px none/.test(v) || v.includes(' none '),
  'object-fit': 'fill',
  'object-position': '50% 50%',
  'vertical-align': 'baseline',
}

export function isInitialValue(prop, value, computedStyle) {
  const spec = INITIAL_VALUES[prop]
  if (spec == null) return false
  if (typeof spec === 'function') return spec(value, computedStyle)
  if (Array.isArray(spec)) return spec.includes(value)
  return spec === value
}

const COLOR_PROPS = new Set(['color', 'background-color', 'border-color', 'outline-color', 'text-decoration-color', 'caret-color', 'fill', 'stroke'])

export function metaFor(prop) {
  if (PROPERTY_META[prop]) return PROPERTY_META[prop]
  if (COLOR_PROPS.has(prop) || prop.endsWith('-color')) return { kind: 'color', options: COLOR_KEYWORDS }
  if (/^(margin|padding|inset|top|right|bottom|left|row-gap|column-gap)(-|$)/.test(prop)) {
    return { kind: 'length', units: LENGTH_UNITS, options: ['auto'] }
  }
  return { kind: 'text' }
}

export function isColorProperty(prop) {
  return metaFor(prop).kind === 'color'
}

/** A valid CSS property name: standard, vendor-prefixed or custom (--x). */
export const PROPERTY_NAME_RE = /^(--[\w-]+|-?[a-z][a-z0-9-]*)$/

export const STATUS = {
  modified: { label: 'Modified', short: 'MOD', description: 'Changed in StyleScope. The original stylesheet is untouched.' },
  inline: { label: 'Inline', short: 'INL', description: "Declared in the element's own style attribute." },
  declared: { label: 'Declared', short: 'DEC', description: 'Declared by a CSS rule that matches this element.' },
  inherited: { label: 'Inherited', short: 'INH', description: 'Not declared on this element; inherited from an ancestor.' },
  ua: { label: 'Browser default', short: 'UA', description: "No author rule sets it; the value comes from the browser's user-agent stylesheet." },
  initial: { label: 'Initial', short: 'INI', description: 'Nothing sets this property; it has its CSS initial value.' },
  computed: { label: 'Computed', short: 'CMP', description: 'No author declaration; this is the value the browser resolved during layout.' },
  unknown: {
    label: 'Source unavailable',
    short: '?',
    description: 'No readable rule sets this, but some stylesheets could not be read (cross-origin) or analysed, so the source cannot be confirmed.',
  },
}

export const STATUS_ORDER = ['modified', 'inline', 'declared', 'inherited', 'ua', 'initial', 'computed', 'unknown']

/** Groups used by the status filter in the inspector. */
export const STATUS_FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'modified', label: 'Modified', match: (s) => s === 'modified' },
  { id: 'declared', label: 'Declared', match: (s) => s === 'declared' || s === 'inline' },
  { id: 'inherited', label: 'Inherited', match: (s) => s === 'inherited' },
  { id: 'default', label: 'Defaults', match: (s) => s === 'ua' || s === 'initial' || s === 'computed' || s === 'unknown' },
]
