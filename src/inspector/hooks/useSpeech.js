import { useCallback, useEffect, useRef, useState } from 'react'
import { VOICE_TARGET } from '../../shared/constants/messages.js'
import { createRecognizer, speechErrorMessage, speechSupported } from '../../shared/services/speech.js'
import { HOST } from './useHost.js'

/**
 * Voice input for the command bar.
 *
 * Docked (side panel, window) the inspector is a top-level extension page and
 * listens itself. Floating over a web page it is a frame inside that page,
 * where asking for the microphone would mean granting it to the website. So
 * there it opens a small StyleScope window (voice.html) that does the
 * listening and reports back.
 *
 * Nothing listens until start() is called from a click.
 * @param {(text: string) => void} onFinal  called with the recognised sentence
 */
export function useSpeech(onFinal, windowId) {
  const [state, setState] = useState('idle') // idle | starting | listening | processing
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)
  const session = useRef(null)
  const recognizer = useRef(null)
  const finalRef = useRef(onFinal)
  finalRef.current = onFinal
  const supported = speechSupported()

  const finish = useCallback(() => {
    session.current = null
    recognizer.current = null
    setState('idle')
  }, [])

  // Events from the voice window.
  useEffect(() => {
    if (!HOST.floating) return
    const onMessage = (message) => {
      if (message?.target !== VOICE_TARGET || !session.current || message.session !== session.current) return
      if (message.event === 'state') setState(message.state === 'idle' ? 'idle' : message.state)
      else if (message.event === 'interim') setInterim(message.text)
      else if (message.event === 'final') {
        setInterim(message.text)
        finalRef.current(message.text)
        finish()
      } else if (message.event === 'error') {
        setError(speechErrorMessage(message.code))
        finish()
      } else if (message.event === 'closed') {
        finish()
      }
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => chrome.runtime.onMessage.removeListener(onMessage)
  }, [finish])

  const start = useCallback(async () => {
    setError(null)
    setInterim('')
    if (!supported) {
      setError(speechErrorMessage('unsupported'))
      return
    }
    if (HOST.floating) {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
      session.current = id
      setState('starting')
      try {
        const options = { url: chrome.runtime.getURL(`voice.html?session=${id}`), type: 'popup', width: 340, height: 210, focused: true }
        let position = null
        if (windowId != null) {
          const win = await chrome.windows.get(windowId).catch(() => null)
          if (win?.left != null && win.width) position = { left: Math.max(0, win.left + win.width - 380), top: Math.max(0, (win.top || 0) + 96) }
        }
        // Near the top right of the browser window when Chrome accepts that
        // position; wherever Chrome puts it otherwise (it refuses off-screen bounds).
        await (position ? chrome.windows.create({ ...options, ...position }).catch(() => chrome.windows.create(options)) : chrome.windows.create(options))
      } catch (e) {
        setError(`Could not open the voice window (${e.message}). Type the command instead.`)
        finish()
      }
      return
    }
    setState('starting')
    recognizer.current = createRecognizer({
      onState: (next) => setState((current) => (next === 'idle' && current === 'idle' ? current : next)),
      onInterim: setInterim,
      onFinal: (text) => {
        setInterim(text)
        finalRef.current(text)
      },
      onError: (code) => setError(speechErrorMessage(code)),
    })
    recognizer.current.start()
  }, [supported, windowId, finish])

  const stop = useCallback(() => {
    if (HOST.floating) {
      if (session.current) chrome.runtime.sendMessage({ target: VOICE_TARGET, session: session.current, command: 'stop' }).catch(() => {})
      return
    }
    recognizer.current?.stop()
  }, [])

  useEffect(
    () => () => {
      recognizer.current?.abort()
      if (session.current) chrome.runtime.sendMessage({ target: VOICE_TARGET, session: session.current, command: 'cancel' }).catch(() => {})
    },
    [],
  )

  return { supported, state, interim, error, start, stop, active: state !== 'idle', clearError: () => setError(null) }
}
