/** The StyleScope mark: a lens over two lines of CSS. */
export function LogoMark({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#18191c" />
      <circle cx="14" cy="14" r="7.5" fill="none" stroke="#3b82f6" strokeWidth="2.6" />
      <path d="M19.6 19.6 25.5 25.5" stroke="#3b82f6" strokeWidth="3" strokeLinecap="round" />
      <path d="M10.8 12h6.4M10.8 16h4" stroke="#fafafa" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function Wordmark({ className = '' }) {
  return (
    <span className={`font-semibold tracking-[-0.01em] text-fg ${className}`}>
      Style<span className="text-accent-text">Scope</span>
    </span>
  )
}
