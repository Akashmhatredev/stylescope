import { useCallback, useRef, useState } from 'react'

export function useToasts() {
  const [toasts, setToasts] = useState([])
  const counter = useRef(0)
  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const toast = useCallback(
    (message, kind = 'info') => {
      const id = ++counter.current
      setToasts((list) => [...list.slice(-3), { id, message, kind }])
      setTimeout(() => dismiss(id), kind === 'error' ? 4500 : 2200)
    },
    [dismiss],
  )
  return { toasts, toast, dismiss }
}
