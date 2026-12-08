export const SETTINGS_KEY = 'settings'

export const DEFAULT_SETTINGS = {
  /** system | light | dark */
  theme: 'system',
  /** hex | rgb | raw (as the browser computes it) */
  colorFormat: 'hex',
  /** Numbered outlines on selected elements: always (while StyleScope is open) | inspecting | never */
  markers: 'always',
  /** Hovering a selection or a comparison column highlights the element on the page. */
  hoverHighlight: true,
  /** Show the suggested-actions strip. */
  suggestions: true,
  /** Show the command bar (typed and voice commands). */
  commandBar: true,
  /** Category ids hidden in the inspector. */
  hiddenCategories: [],
}
