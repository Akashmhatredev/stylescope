// Each selection gets a hue so its card, list entry, comparison column and
// on-page marker read as the same thing. Text on these is near-black.
export const SELECTION_HUES = [
  '#60a5fa',
  '#f59e0b',
  '#f472b6',
  '#34d399',
  '#a78bfa',
  '#fb923c',
  '#22d3ee',
  '#f87171',
  '#a3e635',
  '#e879f9',
]

export function hueFor(index) {
  return SELECTION_HUES[(Math.max(1, index) - 1) % SELECTION_HUES.length]
}
