// The voice window (voice.html). The floating inspector is a frame inside a
// web page, and a microphone request from there would be a request by, and a
// grant to, that website. So speaking a command opens this small top-level
// StyleScope window instead: it listens for one sentence, reports what it
// hears to the inspector that opened it, and closes.
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Mic, MicOff } from 'lucide-react'
import '../styles/app.css'
import { VOICE_TARGET } from '../shared/constants/messages.js'
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../shared/constants/settings.js'
import { createRecognizer, speechErrorMessage } from '../shared/services/speech.js'
import { useTheme } from '../shared/hooks/useTheme.js'

const session = new URLSearchParams(location.search).get('session')
const report = (payload) => chrome.runtime.sendMessage({ target: VOICE_TARGET, session, ...payload }).catch(() => {})

function Voice() {
  const [theme, setTheme] = useState(DEFAULT_SETTINGS.theme)
  useTheme(theme)
  const [state, setState] = useState('starting')
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const recognizer = useRef(null)

  useEffect(() => {
    chrome.storage.local.get(SETTINGS_KEY).then((r) => setTheme(r[SETTINGS_KEY]?.theme || DEFAULT_SETTINGS.theme), () => {})
    let closing = 0
    recognizer.current = createRecognizer({
      onState: (next) => {
        setState(next)
        report({ event: 'state', state: next })
      },
      onInterim: (heard) => {
        setText(heard)
        report({ event: 'interim', text: heard })
      },
      onFinal: (heard) => {
        setText(heard)
        report({ event: 'final', text: heard })
        closing = setTimeout(() => window.close(), 600)
      },
      onError: (code) => {
        setError(speechErrorMessage(code))
        report({ event: 'error', code })
        closing = setTimeout(() => window.close(), 3500)
      },
    })
    recognizer.current.start()

    const onMessage = (message) => {
      if (message?.target !== VOICE_TARGET || message.session !== session) return
      if (message.command === 'stop') recognizer.current?.stop()
      if (message.command === 'cancel') {
        recognizer.current?.abort()
        window.close()
      }
    }
    chrome.runtime.onMessage.addListener(onMessage)
    const onHide = () => report({ event: 'closed' })
    window.addEventListener('pagehide', onHide)
    return () => {
      clearTimeout(closing)
      chrome.runtime.onMessage.removeListener(onMessage)
      window.removeEventListener('pagehide', onHide)
    }
  }, [])

  const label = error ? 'Could not listen' : state === 'processing' ? 'Processing…' : state === 'listening' ? 'Listening…' : state === 'idle' ? 'Done' : 'Starting the microphone…'

  return (
    <main className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
      <div
        className={`flex size-12 items-center justify-center rounded-full ${error ? 'bg-danger/12 text-danger' : 'bg-accent/14 text-accent-text'} ${
          state === 'listening' ? 'animate-pulse motion-reduce:animate-none' : ''
        }`}
        aria-hidden="true"
      >
        {error ? <MicOff size={20} /> : <Mic size={20} />}
      </div>
      <p className="m-0 text-sm font-medium text-fg" role="status" aria-live="polite">
        {label}
      </p>
      <p className="m-0 min-h-[2.5em] text-xs text-muted">{error || text || 'Say a command, for example “change font size to 24 pixels”.'}</p>
      {!error && state !== 'idle' && (
        <button type="button" className="ss-btn h-7" onClick={() => recognizer.current?.stop()}>
          Stop
        </button>
      )}
    </main>
  )
}

createRoot(document.getElementById('root')).render(<Voice />)
