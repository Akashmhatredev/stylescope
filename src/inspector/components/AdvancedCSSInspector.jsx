import { PropertyCategory } from './PropertyCategory.jsx'

/**
 * Everything beyond the pinned properties, as categories that stay collapsed
 * until opened. A search or "show all" opens them all.
 */
export function AdvancedCSSInspector({ sel, groups, openCats, forceOpen, onToggle, colorFormat }) {
  return groups.map(({ category, props }) => (
    <PropertyCategory
      key={category.id}
      category={category}
      props={props}
      sel={sel}
      open={forceOpen || !!openCats[category.id]}
      onToggle={() => onToggle(category.id)}
      colorFormat={colorFormat}
    />
  ))
}
