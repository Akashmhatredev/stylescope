# StyleScope

**Inspect. Edit. Compare. Perfect.**

StyleScope is a Chrome extension (Manifest V3) for inspecting, editing and comparing the CSS of page elements. It is a compact inspector that floats over the page you are working on: pick a heading and its font, size, weight, colour and line height are there at once; pick a second element and Compare lists only what differs; edit either one and the page updates as you type.

The page is the canvas, StyleScope is the control layer. Selections accumulate (a new pick never replaces an earlier one), every edit is reversible, and nothing is written to the page's own stylesheets.

## Install

**[Download the latest release](https://github.com/Akashmhatredev/stylescope/releases/latest)**: take `stylescope-<version>.zip` from the release's assets and unzip it into its own folder.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick the unzipped folder.
3. Pin StyleScope to the toolbar.

For local `file://` pages, also turn on **Allow access to file URLs** for StyleScope.

StyleScope is not on the Chrome Web Store, so it does not update by itself. To update, replace the folder's contents with a newer release and press the reload button on StyleScope's card in `chrome://extensions`.

### Build from source

Requires Node 20.19+ (the repo pins 24 in `.nvmrc`).

```bash
npm install
npm run build          # writes dist/
```

Then load the `dist/` folder the same way.

## Using it

1. Click the StyleScope icon, then **Start Inspecting** (or press **Alt+Shift+S**). The inspector appears at the top right of the page and inspect mode is on.
2. Hover to see an element's box and a label naming it; **click** to select it. The click never reaches the page, so links and buttons do not fire. Drag across text to select the elements that hold it. **↑/↓** move to the hovered element's parent/child, **Enter** selects it, **Esc** stops.
3. The inspector shows the selected element. For text that is its **typography**: font family, size, weight, colour, line height, letter spacing, alignment, decoration, transform. Everything else (Advanced Typography, Layout, Background, Border & Effects, Flexbox & Grid, Interaction & Media) is collapsed below. A button, an image or a container gets the properties that matter for it instead (for example background, border, radius and padding for a button; flex or grid properties for a container laid out that way). Pinning only changes the order: every property is still there.
4. Edit any value in place: free text, a dropdown of known values, a colour picker, a unit select, or ↑/↓ to step a number (Shift ×10, Alt ×0.1). Valid input applies while you type; invalid input is flagged and never applied. **Enter** commits, **Esc** reverts, and clearing the field resets the property.
5. Next to a value you see where it comes from: `↑ body` for a value inherited from `body`, or the value as written when that differs from what it computes to (`1.2`, `2rem`, `var(--brand)`). Click the property name for the full story: the winning declaration with its selector, stylesheet and specificity, the declarations it overrode and why, or the ancestor it is inherited from, which you can add to the selection.
6. **Search** covers every CSS property the browser knows. One that is not in the lists can be added to the element from the results and then edited like the rest.
7. Keep picking: each selection is a line in the list (number, tag with class or id, a piece of its text). Pointing at a line highlights the element on the page; clicking it makes it the element the inspector shows and scrolls to it.
8. With two selections **Compare** appears. It opens on **Differences Only** with a summary (“5 Differences Found · 15 Matching Properties”), can show all properties or one category, and lets you edit either side or copy a value A → B / B → A on any row. **Copy all differing** asks first and is one undo step. With more than two selections you choose A and B; the others stay selected.
9. **Undo/redo** (toolbar, ⌘/Ctrl+Z) work across all elements; **Reset** clears one property, one element or everything. **More → History** lists every edit with its previous and new value.
10. **More** also holds copy and export: modified CSS, declaration blocks (authored values plus your edits), computed CSS, a CSS file, or the whole inspection as JSON.

The inspector can be dragged by its toolbar, minimized to a pill, and closed. Closing keeps every selection and edit; the toolbar icon brings it back where it was. **More → Dock in the side panel** or **Open in a window** shows the same inspector there instead.

### Suggested actions and commands

A strip at the bottom offers a few actions that fit the current state (one element selected: *Compare with another element*; two: *Compare selected elements*; after an edit: *Undo*, *Reset Font Size*, …). They are rules on what is selected and edited, nothing more, and the strip can be dismissed.

The command bar under it takes typed commands, and spoken ones if you press the microphone:

```
change font size to 24 pixels        compare these two elements
change text color to black           show only different properties
copy styles from element A to element B
show typography                      reset this element        undo
```

Commands end in the same actions as the buttons, and the ones that discard work ask for confirmation. Voice uses the browser's speech recognition (the Web Speech API); it never starts by itself, and what was heard is shown in the command field. Typing always works.

## How it works

```
floating inspector (iframe on the page) ─┐
side panel / window (same UI)            ├─ commands ─▶  content script (per tab)
toolbar popup                            ─┘                 │ owns elements, overrides, history
            ▲                                               │ publishes a snapshot after each change
            └──── chrome.storage.session ◀── background ◀───┘
```

- **The content script is the source of truth for its tab.** It holds the live element references, the overrides and the edit history, and publishes a serialisable snapshot after every change. The background writes it to `chrome.storage.session` (`tab:<id>`); every UI renders from storage and sends commands back. That is why the floating inspector, the side panel and the popup always agree, and why selections survive closing the inspector or reloading the page.
- **The floating inspector is an extension page in an iframe**, mounted by the content script inside a closed shadow root. The page's CSS and scripts cannot reach it, and what you type in it never reaches the page's keyboard shortcuts. The frame proves it was created by the content script with a one-time token before it shows anything. The content script owns only the frame's geometry: it sizes it to its content, keeps it inside the viewport, moves it out of the way of the element you select (until you place it yourself), and remembers where you put it for the session.
- **Live edits never touch the page's stylesheets.** An edited element gets `data-stylescope-id`, and an extension-owned stylesheet holds rules such as `[data-stylescope-id="ss-1"]:not(#x):not(#x):not(#x) { font-size: 48px !important; }`. Elements in a shadow root get the rule inside that root. An inline `!important` (the only thing such a rule cannot beat) is backed up and restored. Under a strict CSP a constructed stylesheet is used. Values pass a structural check plus `CSS.supports()`.
- **Values are computed, sources are read, and the two are kept apart.** Values come from `getComputedStyle()`. Sources come from the CSSOM: readable stylesheets are flattened into a rule index that follows `@media`, `@supports`, `@layer`, `@import`, nesting, `@container` and `@scope`, matched declarations are ordered by the cascade, and inheritance is walked up the flattened tree. Each property is labelled modified, inline, declared, inherited, browser default, initial, computed, or **source unavailable** when a stylesheet could not be read. StyleScope does not guess.
- **Comparison is computed from the same snapshot**, so it refreshes when either element changes, from anywhere. A property that neither element sets is not counted as a difference even when it resolves through each element's text colour (`border-color`, `outline`).
- **Pages that change.** A throttled MutationObserver notices when a selected element disappears. StyleScope re-finds it by its selector and re-applies the edits (framework re-renders), or marks it detached and keeps its record. After a reload the inspector, the selections and the edits come back; after navigating elsewhere, earlier selections are kept as detached and labelled.

```
src/
  background/service-worker.js     storage writes, badge, shortcut, context menus, navigation, cleanup
  content/
    index.js                       singleton entry (re-injection safe)
    inspector.js                   controller: commands, snapshot, mutation watching
    picker.js                      inspect mode (hover, click, text drag, keyboard, frames)
    selection-manager.js           selection registry, ids, restore
    highlight-manager.js           closed-shadow-root overlay: box model, tooltip, markers, flash
    panel-frame.js                 the floating inspector's frame: show/hide, size, drag, placement
    panel-geometry.js              where the frame sits (pure, unit-tested)
    style-manager.js               override stylesheet + inline !important fallback
    css-inspector.js               rule index, matching, cascade, inheritance, statuses
    specificity.js / cascade.js    pure selector + cascade logic
    history.js                     per-element undo/redo with coalescing and global ordering
    dom-utils.js                   element kinds, unique selectors, shadow host chains, text ranges
  inspector/                       the inspector UI (React)
    App.jsx                        one tree for all three hosts (floating, side panel, window)
    components/                    ContextualToolbar, ElementSelectionList, ElementInspector,
                                   PrimaryInspector, AdvancedCSSInspector, CSSPropertyEditor,
                                   ComparisonView, DifferenceTable, SuggestedActions,
                                   VoiceCommandInput, ...
    hooks/                         useHost (host, sizing, drag), useActions (intents), useSpeech, ...
    pages/                         History, Settings
  popup/                           toolbar popup
  voice/                           the small window that listens for a spoken command
  shared/                          property catalogue, messages, settings, services, pure utils
                                   (compare, commands, suggestions, source, export, color, ...)
  styles/app.css                   design tokens (light + dark) and component classes
test-pages/                        sample pages for manual and automated testing
tests/unit/                        Vitest suites (pure logic, DOM helpers, token contrast)
tests/e2e/                         Playwright suite driving the real extension in Chrome
```

## Permissions

`activeTab`, `scripting`, `storage`, `sidePanel`, `contextMenus`. There are no host permissions by default: StyleScope only runs on a tab after you start it there (toolbar icon, Alt+Shift+S or the context menu). Optionally, **Settings → Site access** grants one site so StyleScope can come back by itself after a reload. `panel.html` is the only web-accessible resource; it is what the floating inspector's frame loads, and it stays blank unless the content script on that page created it.

Nothing leaves the browser, with one exception you control: while you use the microphone, Chrome's speech recognition sends the audio to its speech service. Session data is cleared when the browser closes.

## Limitations

- Chrome blocks extensions on `chrome://` pages, the Chrome Web Store and the PDF viewer. StyleScope says so instead of failing.
- Only the top frame is inspected. A frame is selected as the `<iframe>` element; its document is not inspected.
- Rules in cross-origin stylesheets served without CORS cannot be read through the CSSOM, and neither can the browser's own stylesheet. Affected properties show **source unavailable** or **browser default**; computed values are always exact.
- Closed shadow roots: only the host element can be selected. Open shadow roots: only that tree's stylesheets are analysed (`::part()`/`:host` from outside are not).
- `@container` and `@scope` declarations are shown but marked “may not apply”, because the condition cannot be evaluated from the CSSOM.
- Pseudo-elements (`::before`, `::after`) are not inspected or edited.
- Comparison is between two elements at a time.
- Voice commands need Chrome's online speech recognition. Floating over a page, the inspector opens a small StyleScope window to listen, because asking for the microphone from inside a frame on a website would grant it to that website. Commands are matched against a small grammar; a sentence that fits no pattern is reported as not understood.
- After navigating to a different site, Chrome withdraws the tab's one-time grant, so the inspector only returns by itself there if the site was allowed in Settings.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run build` | Production build into `dist/` |
| `npm run dev` | Watch build into `dist/` (reload the extension in chrome://extensions after changes) |
| `npm test` | Vitest unit suites |
| `npm run test:e2e` | Builds `dist-e2e/` (adds localhost host permissions for automation) and runs the Playwright suite in your installed Chrome, headless. `PLAYWRIGHT_CHANNEL=chromium` uses Playwright's Chromium instead; `HEADED=1` shows the browser; `E2E_SHOTS=dir` saves screenshots, including one for any step that fails. |
| `npm run serve:test-pages` | Serves `test-pages/` on http://127.0.0.1:5190 (and http://localhost:5190 as a second origin) |
| `npm run icons` | Re-renders `public/icons/` from the logo SVG (`PLAYWRIGHT_CHANNEL=chrome` uses installed Chrome) |
| `npm run package` | Production build + `stylescope-<version>.zip` for the Chrome Web Store |

The test pages cover a landing hero, typography and text selection, flex/grid/positioned layout and an image, a cascade lab (specificity, `!important`, inline styles, `@layer`, `:is/:where`, nesting, CSS variables), inheritance chains, dynamic re-rendering with open and closed shadow DOM, frames and a cross-origin stylesheet, responsive/container queries, a page with a strict Content-Security-Policy and a cross-origin-isolated page.
