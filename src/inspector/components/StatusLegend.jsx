import { STATUS, STATUS_ORDER } from '../../shared/constants/properties.js'
import { STATUS_STYLE } from './ui.jsx'

/** What the coloured bar at the start of each property row means, including the honesty rules. */
export function StatusLegend() {
  return (
    <div className="rounded-md border border-line bg-raised px-2.5 py-2 text-2xs">
      <ul className="m-0 list-none space-y-1 p-0">
        {STATUS_ORDER.map((s) => (
          <li key={s} className="flex items-start gap-2">
            <span className={`mt-[3px] h-[10px] w-[3px] shrink-0 rounded ${STATUS_STYLE[s].bg}`} aria-hidden="true" />
            <span className="min-w-0">
              <span className={`font-medium ${STATUS_STYLE[s].text}`}>{STATUS[s].label}.</span> <span className="text-muted">{STATUS[s].description}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-2 border-t border-line pt-1.5 text-3xs leading-relaxed text-muted">
        Values are what the browser computes (getComputedStyle). Sources come from the stylesheets this page lets StyleScope read, ordered by the cascade
        (importance, inline, @layer, specificity, order). Click a property name to see the winning declaration and the ones it overrode. Cross-origin
        stylesheets and the browser&apos;s own stylesheet cannot be read, so StyleScope says so instead of guessing.
      </p>
    </div>
  )
}
