// Message types exchanged between the extension pages, the background
// service worker and the content script.

/** Every message to the content script carries this target. */
export const CONTENT_TARGET = 'stylescope:content'
/** Every message to the background carries this target. */
export const BACKGROUND_TARGET = 'stylescope:background'
/** Messages between the voice window and the inspector that opened it. */
export const VOICE_TARGET = 'stylescope:voice'
/** Port a docked inspector (side panel or window) keeps open to the page it inspects. */
export const UI_PORT = 'stylescope:ui'

export const MSG = {
  // UI/background -> content
  PING: 'ping',
  INIT: 'init',
  INSPECT_START: 'inspect:start',
  INSPECT_STOP: 'inspect:stop',
  INSPECT_TOGGLE: 'inspect:toggle',
  ADD_TEXT_SELECTION: 'select:text',
  SELECT_ANCESTOR: 'select:ancestor',
  REMOVE: 'select:remove',
  CLEAR: 'select:clear',
  REMOVE_DETACHED: 'select:remove-detached',
  REFIND: 'select:refind',
  HIGHLIGHT: 'el:highlight',
  FOCUS: 'el:focus',
  SET_STYLE: 'style:set',
  SEAL: 'style:seal',
  RESET_PROP: 'style:reset-prop',
  RESET_ELEMENT: 'style:reset',
  RESET_ALL: 'style:reset-all',
  COPY_STYLES: 'style:copy',
  WATCH_PROP: 'style:watch',
  UNDO: 'history:undo',
  REDO: 'history:redo',
  REFRESH: 'inspect:refresh',

  // The floating inspector on the page
  PANEL_OPEN: 'panel:open',
  PANEL_CLOSE: 'panel:close',
  PANEL_SET: 'panel:set',
  PANEL_HELLO: 'panel:hello',

  // content -> background
  STATE: 'state',
}

/** Bumped when the snapshot shape changes (2: element kind, watched properties, panel state). */
export const STATE_VERSION = 2
export const MAX_SELECTIONS = 50
/** Extra (non-catalogue) properties one selection can show. */
export const MAX_WATCHED = 24
