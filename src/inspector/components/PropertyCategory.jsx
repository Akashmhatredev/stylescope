import { ChevronRight } from 'lucide-react'
import { CSSPropertyEditor } from './CSSPropertyEditor.jsx'

/** The rows of one group of properties. */
export function PropertyRows({ props, sel, colorFormat }) {
  return props.map((prop) => (
    <CSSPropertyEditor
      key={prop}
      selId={sel.id}
      prop={prop}
      info={sel.props?.[prop]}
      override={sel.overrides?.[prop]}
      original={sel.original?.[prop]}
      detached={sel.detached}
      colorFormat={colorFormat}
      limits={sel.limits}
    />
  ))
}

/** A collapsible category of properties (collapsed unless opened, searched or "show all"). */
export function PropertyCategory({ category, props, sel, open, onToggle, colorFormat }) {
  const modified = props.filter((p) => sel.overrides?.[p] != null).length
  return (
    <section className="border-t border-line" data-category={category.id}>
      <h3 className="m-0">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-[26px] w-full items-center gap-1 px-2 text-left hover:bg-hover/70">
          <ChevronRight size={11} className={`shrink-0 text-muted transition-transform duration-100 ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
          <span className="text-2xs font-medium text-fg">{category.label}</span>
          <span className="text-3xs tabular-nums text-faint">{props.length}</span>
          {modified > 0 && <span className="ml-auto rounded-[3px] bg-st-modified/12 px-1.5 text-3xs font-medium text-st-modified">{modified} modified</span>}
        </button>
      </h3>
      {open && (
        <div className="pb-1">
          <PropertyRows props={props} sel={sel} colorFormat={colorFormat} />
        </div>
      )}
    </section>
  )
}
