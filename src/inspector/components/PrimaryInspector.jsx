import { ELEMENT_KINDS, kindOf } from '../../shared/constants/properties.js'
import { PropertyRows } from './PropertyCategory.jsx'

/**
 * The properties shown without expanding anything. For a text element that
 * is its typography; for a button, an image or a container it is what
 * matters most for that kind of element (see ELEMENT_KINDS).
 */
export function PrimaryInspector({ sel, props, colorFormat }) {
  const kind = kindOf(sel)
  const { title, label } = ELEMENT_KINDS[kind]
  if (!props.length) return null
  return (
    <section data-category="primary" data-kind={kind} aria-label={`${title} properties`}>
      <div className="flex h-6 items-center gap-1.5 px-2.5 pt-0.5">
        <h3 className="m-0 text-3xs font-semibold uppercase tracking-[0.08em] text-muted">{title}</h3>
        {kind !== 'text' && <span className="text-3xs text-faint">key properties for this {label.toLowerCase()}</span>}
      </div>
      <div className="pb-1">
        <PropertyRows props={props} sel={sel} colorFormat={colorFormat} />
      </div>
    </section>
  )
}
