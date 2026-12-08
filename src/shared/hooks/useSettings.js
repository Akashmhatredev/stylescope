import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../constants/settings.js'
import { getSettings, saveSettings, subscribe } from '../services/storage.js'

export function useSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  useEffect(() => {
    let alive = true
    getSettings().then((s) => alive && setSettings(s))
    const off = subscribe('local', SETTINGS_KEY, (value) => setSettings({ ...DEFAULT_SETTINGS, ...(value || {}) }))
    return () => {
      alive = false
      off()
    }
  }, [])
  const update = useCallback((patch) => saveSettings(patch), [])
  return [settings, update]
}
