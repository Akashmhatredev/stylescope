// Content script entry. Injected on demand (chrome.scripting) into the top
// frame. Injecting again into the same document reuses the running instance;
// an instance orphaned by an extension reload is torn down first.
import { createInspector } from './inspector.js'

const KEY = '__styleScopeInspector__'

const existing = globalThis[KEY]
if (!existing || !existing.alive()) {
  try {
    existing?.destroy()
  } catch {
    // orphaned instance; nothing to clean
  }
  globalThis[KEY] = createInspector()
}
