// A thin wrapper over the Web Speech API's SpeechRecognition (Chrome ships it
// as webkitSpeechRecognition). Recognition is done by the browser, which in
// Chrome means the audio goes to Google's speech service; nothing here
// listens until start() is called from a user action.

export function speechSupported() {
  return typeof (globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition) === 'function'
}

/** What to tell the user for each SpeechRecognition error code. */
export const SPEECH_ERRORS = {
  'not-allowed': 'Microphone access was not allowed. Type the command instead, or allow the microphone for StyleScope and try again.',
  'service-not-allowed': 'Speech recognition is turned off in this browser. Type the command instead.',
  'audio-capture': 'No microphone was found. Type the command instead.',
  network: 'Speech recognition needs a network connection. Type the command instead.',
  'no-speech': 'Did not hear anything. Try again, or type the command.',
  'language-not-supported': 'This language is not supported for voice commands. Type the command instead.',
  aborted: 'Stopped listening.',
  unsupported: 'Voice commands are not supported in this browser. Type the command instead.',
}

export const speechErrorMessage = (code) => SPEECH_ERRORS[code] || `Voice input failed (${code}). Type the command instead.`

/**
 * One utterance: listens, reports interim text while you speak, then the
 * final transcript.
 * @param {object} handlers
 * @param {(state: 'listening'|'processing'|'idle') => void} handlers.onState
 * @param {(text: string) => void} handlers.onInterim
 * @param {(text: string) => void} handlers.onFinal
 * @param {(code: string) => void} handlers.onError
 */
export function createRecognizer({ onState, onInterim, onFinal, onError, lang }) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
  if (!Recognition) {
    return {
      start: () => onError('unsupported'),
      stop() {},
      abort() {},
    }
  }
  const recognition = new Recognition()
  recognition.lang = lang || navigator.language || 'en-US'
  recognition.interimResults = true
  recognition.continuous = false
  recognition.maxAlternatives = 1

  let finalText = ''
  let error = null
  recognition.onstart = () => onState('listening')
  recognition.onresult = (event) => {
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]
      if (result.isFinal) finalText += result[0].transcript
      else interim += result[0].transcript
    }
    onInterim(`${finalText} ${interim}`.trim())
  }
  recognition.onspeechend = () => onState('processing')
  recognition.onerror = (event) => {
    error = event.error || 'unknown'
  }
  recognition.onend = () => {
    const text = finalText.trim()
    if (text) onFinal(text)
    else onError(error || 'no-speech')
    onState('idle')
  }

  return {
    start() {
      try {
        recognition.start()
      } catch (e) {
        onError(e?.name === 'NotAllowedError' ? 'not-allowed' : 'aborted')
        onState('idle')
      }
    },
    /** Stop listening and use what was heard so far. */
    stop: () => recognition.stop(),
    /** Stop and discard. */
    abort() {
      error = 'aborted'
      recognition.abort()
    },
  }
}
