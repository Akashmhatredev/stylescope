import { useEffect } from 'react'

/** Applies dark | light | system to <html data-theme>. */
export function useTheme(theme) {
  useEffect(() => {
    const root = document.documentElement
    if (theme !== 'system') {
      root.dataset.theme = theme === 'light' ? 'light' : 'dark'
      return
    }
    const query = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      root.dataset.theme = query.matches ? 'light' : 'dark'
    }
    apply()
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [theme])
}
