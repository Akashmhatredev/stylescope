import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CornerDownLeft, Mic, MicOff, Square } from 'lucide-react'
import { COMMAND_EXAMPLES } from '../../shared/utils/commands.js'
import { useSpeech } from '../hooks/useSpeech.js'

/**
 * The command bar: type a command and press Enter, or press the microphone
 * and say it. Voice is optional and never starts by itself; whatever is
 * recognised is put in the text field first, so you see what was heard.
 * Commands that discard work ask for confirmation like their buttons do.
 */
export function VoiceCommandInput({ onRun, windowId, inputRef }) {
  const [text, setText] = useState('')
  const [status, setStatus] = useState(null) // { ok, message, help }
  const [busy, setBusy] = useState(false)
  const localRef = useRef(null)
  const ref = inputRef || localRef

  const run = async (value) => {
    const command = value.trim()
    if (!command || busy) return
    setBusy(true)
    try {
      const result = await onRun(command)
      setStatus(result)
      if (result?.ok) setText('')
    } finally {
      setBusy(false)
    }
  }

  const speech = useSpeech((heard) => {
    setText(heard)
    run(heard)
  }, windowId)

  useEffect(() => {
    if (speech.active) setStatus(null)
  }, [speech.active])

  const listening = speech.state === 'listening' || speech.state === 'starting'
  const processing = speech.state === 'processing' || busy
  const shown = speech.active && speech.interim ? speech.interim : text
  const message = speech.error ? { ok: false, message: speech.error } : status

  return (
    <div className="border-t border-line" data-testid="command-bar">
      {(speech.active || message) && (
        <div className="flex items-start gap-1.5 px-2 pt-1.5 text-2xs" role="status" aria-live="polite" data-testid="command-status" data-ok={message ? String(!!message.ok) : undefined}>
          {speech.active ? (
            <>
              <span className="ss-wave mt-[2px] text-accent-text" data-state={speech.state} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="text-muted">
                {speech.state === 'processing' ? 'Processing…' : speech.state === 'starting' ? 'Starting the microphone…' : 'Listening… say a command'}
              </span>
            </>
          ) : (
            <>
              {!message.ok && <CircleAlert size={11} className="mt-[2px] shrink-0 text-danger" aria-hidden="true" />}
              <div className="min-w-0 flex-1">
                <span className={message.ok ? 'text-muted' : 'text-fg'}>{message.message}</span>
                {message.help && (
                  <ul className="m-0 mt-1 list-none space-y-0.5 p-0">
                    {COMMAND_EXAMPLES.map((example) => (
                      <li key={example}>
                        <button
                          type="button"
                          className="rounded-[3px] px-1 text-left font-mono text-3xs text-accent-text hover:bg-hover"
                          onClick={() => {
                            setText(example)
                            setStatus(null)
                            ref.current?.focus()
                          }}
                        >
                          {example}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}
      <form
        className="flex h-8 items-center gap-1 px-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          run(text)
        }}
      >
        <button
          type="button"
          className={`ss-icon-btn ${listening ? 'bg-accent/14 text-accent-text' : ''}`}
          onClick={() => (speech.active ? speech.stop() : speech.start())}
          disabled={!speech.supported}
          aria-pressed={speech.active}
          aria-label={!speech.supported ? 'Voice commands are not supported in this browser' : speech.active ? 'Stop listening' : 'Speak a command'}
          title={
            !speech.supported
              ? 'Voice commands are not supported in this browser. Type the command instead.'
              : speech.active
                ? 'Stop listening'
                : 'Speak a command (uses the browser’s speech recognition)'
          }
          data-testid="mic"
        >
          {!speech.supported ? <MicOff size={13} /> : speech.active ? <Square size={11} /> : <Mic size={13} />}
        </button>
        <input
          ref={ref}
          type="text"
          value={shown}
          readOnly={speech.active}
          onChange={(e) => {
            setText(e.target.value)
            if (status) setStatus(null)
            if (speech.error) speech.clearError()
          }}
          placeholder="Type a command, e.g. change font size to 24px"
          aria-label="Command"
          autoComplete="off"
          spellCheck={false}
          className="h-6 min-w-0 flex-1 rounded-[4px] border border-transparent bg-transparent px-1.5 text-2xs text-fg placeholder:text-faint hover:border-line-strong focus:border-accent focus:bg-raised focus:outline-none"
        />
        <button type="submit" className="ss-icon-btn" disabled={!text.trim() || processing} aria-label="Run command" title="Run command (Enter)">
          <CornerDownLeft size={12} />
        </button>
      </form>
    </div>
  )
}
