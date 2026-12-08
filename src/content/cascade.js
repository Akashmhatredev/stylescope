// Cascade ordering between declarations of one property on one element.
// Order of precedence (CSS Cascade 5): importance, element-attached (inline)
// styles, cascade layers, specificity, order of appearance.
import { compareSpecificity } from './specificity.js'

function layerKey(decl, layerRank) {
  const rank = decl.layer == null ? Infinity : layerRank?.get(decl.layer) ?? 0
  // Normal declarations: later layers win and unlayered wins over all layers.
  // !important declarations reverse that.
  return decl.imp ? -rank : rank
}

/** Negative when `x` wins over `y`, so sort() puts the winner first. */
export function compareDeclarations(x, y, layerRank) {
  if (!!x.imp !== !!y.imp) return x.imp ? -1 : 1
  if (!!x.inline !== !!y.inline) return x.inline ? -1 : 1
  const lx = layerKey(x, layerRank)
  const ly = layerKey(y, layerRank)
  if (lx !== ly) return lx > ly ? -1 : 1
  const sp = compareSpecificity(x.spec || [0, 0, 0], y.spec || [0, 0, 0])
  if (sp !== 0) return sp > 0 ? -1 : 1
  return (y.order ?? 0) - (x.order ?? 0)
}

const fmt = (spec) => `(${(spec || [0, 0, 0]).join(',')})`

/** Why `loser` lost to `winner`, in words. */
export function overrideReason(winner, loser, layerRank) {
  if (winner.imp && !loser.imp) return 'Overridden by an !important declaration'
  if (winner.inline && !loser.inline) return 'Overridden by the inline style attribute'
  if (layerKey(winner, layerRank) !== layerKey(loser, layerRank)) {
    return winner.layer == null ? 'Overridden: unlayered styles beat @layer styles' : 'Overridden by a higher-priority cascade layer'
  }
  const sp = compareSpecificity(winner.spec || [0, 0, 0], loser.spec || [0, 0, 0])
  if (sp > 0) return `Lower specificity ${fmt(loser.spec)} < ${fmt(winner.spec)}`
  return 'Same specificity, earlier in source order'
}
