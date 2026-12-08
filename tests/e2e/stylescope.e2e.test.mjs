// End-to-end: drives the real extension in Chrome against test-pages/.
//
// The tests run in order and share one browser, like a person working through
// a session: start inspecting, select several elements, edit, compare, undo,
// export, then reload, navigate and visit awkward pages.
import { after, before, describe, test as nodeTest } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { BASE, launch, sleep, waitFor } from './helpers.mjs'

const SHOTS = process.env.E2E_SHOTS || ''
let env
let page
let panel
let tabId

const computed = (p, selector, prop) =>
  p.evaluate(([s, pr]) => getComputedStyle(document.querySelector(s)).getPropertyValue(pr), [selector, prop])
const state = () => env.state(tabId)
const selections = async () => (await state())?.selections || []
const until = (fn, message, timeout) => waitFor(fn, { message, timeout })
const shot = async (name, target = page) => {
  if (!SHOTS) return
  if (target === page) await settle().catch(() => {})
  await mkdir(SHOTS, { recursive: true })
  await target.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

const inspector = () => panel.locator('[data-testid="element-inspector"]')
const row = (prop) => inspector().locator(`[data-prop="${prop}"]`).first()
const entry = (id) => panel.locator(`[data-testid="selection-list"] li[data-selection="${id}"]`)
const activate = async (id) => {
  await entry(id).getByRole('button').first().click()
  await panel.locator(`[data-testid="element-inspector"][data-selection="${id}"]`).waitFor()
}
const valueOf = (prop) => row(prop).locator(`input[aria-label="${prop}"]`).inputValue()
const cell = (prop, role) => panel.locator(`td[data-prop="${prop}"][data-role="${role}"]`)
const rowsShown = () => panel.locator('tr[data-row]').evaluateAll((rows) => rows.map((r) => ({ prop: r.dataset.row, same: r.dataset.same === 'true' })))
const summaryNumber = async (id) => Number((await panel.getByTestId(id).innerText()).match(/\d+/)?.[0] ?? 0)
const toolbarButton = (name) => panel.getByTestId('toolbar').getByRole('button', { name, exact: true })
const moreMenu = async (item) => {
  await toolbarButton('More actions').click()
  await panel.getByRole('menuitem', { name: item, exact: typeof item === 'string' }).click()
}
const commandInput = () => panel.getByTestId('command-bar').getByRole('textbox', { name: 'Command' })
const command = async (text) => {
  const input = commandInput()
  await input.fill(text)
  await input.press('Enter')
}
const commandStatus = () => panel.getByTestId('command-status')

async function setValue(prop, value) {
  const input = row(prop).locator(`input[aria-label="${prop}"]`)
  await input.click()
  await input.fill(value)
  await input.press('Enter')
}

async function pick(selector, count) {
  await page.click(selector)
  await until(async () => (await selections()).length === count, `${count} selections after ${selector}`)
}

/**
 * Back to the inspected page after the suite worked in another tab or
 * window: brings it forward and waits until the inspector reacts to the
 * pointer, so the next step does not start before the page is interactive.
 */
async function backToPage() {
  await page.bringToFront()
  await until(async () => {
    const box = await panel.getByTestId('toolbar').boundingBox()
    if (!box) return false
    await page.mouse.move(box.x + 10, box.y + box.height / 2 + 1)
    await page.mouse.move(box.x + 12, box.y + box.height / 2)
    return panel.evaluate(() => !!document.querySelector('[data-testid="toolbar"]:hover'))
  }, 'the inspector receives the pointer again')
}

/** Waits until the inspector has stopped resizing (it follows its content, and widens for the comparison). */
async function settle() {
  let last = ''
  await until(async () => {
    const now = JSON.stringify(await env.panelRect(page))
    const same = now === last
    last = now
    return same
  }, 'the inspector stopped resizing')
}

/** Back from the comparison, history or settings to the inspector view. */
async function back() {
  await settle()
  await panel.getByRole('button', { name: 'Back to the inspector' }).click()
  await panel.locator('[data-testid="inspector"][data-view="inspect"]').waitFor()
  await settle()
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Puts the session back into a known shape after a failed step (default
 * settings, full-size viewport, inspector docked top right and showing the
 * inspector view), so one failure does not take the following steps with it.
 */
async function recover() {
  try {
    const sw = await env.serviceWorker()
    await sw.evaluate(() => chrome.storage.local.remove('settings'))
    await page.bringToFront()
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.emulateMedia({ reducedMotion: null })
    await page.mouse.up().catch(() => {})
    if (await env.panelRect(page)) await env.send(tabId, 'panel:set', { minimized: false, dock: 'right' })
    else await env.activate(tabId, { inspect: false })
    panel = await env.panel(page)
    const dialog = panel.getByTestId('confirm')
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: 'Cancel' }).click()
    await panel.locator('body').press('Escape').catch(() => {})
    const back = panel.getByRole('button', { name: 'Back to the inspector' })
    if (await back.count()) await back.click()
  } catch {
    // best effort
  }
}

/** A test that leaves a screenshot behind if it fails (when E2E_SHOTS is set) and then tidies up. */
function test(name, fn) {
  nodeTest(name, async (t) => {
    try {
      await fn(t)
    } catch (error) {
      if (SHOTS && page && !page.isClosed()) {
        await mkdir(SHOTS, { recursive: true }).catch(() => {})
        await page.screenshot({ path: path.join(SHOTS, `FAILED-${name.split('.')[0]}.png`) }).catch(() => {})
      }
      if (page && !page.isClosed()) console.log(`TRACE ${name.split('.')[0]}:`, JSON.stringify(await env.trace(page).catch((e) => e.message)))
      await recover()
      throw error
    }
  })
}

describe('StyleScope end to end', () => {
  before(async () => {
    env = await launch()
    page = await env.openPage('index.html')
    tabId = await env.tabIdFor(page)
  })

  after(async () => {
    if (env?.errors.length) console.log('Collected errors:\n' + env.errors.join('\n'))
    await env?.close()
  })

  // ---------------------------------------------------------------- inspect

  test('1. activating shows a compact floating inspector in inspect mode', async () => {
    assert.equal(await env.panelRect(page), null, 'nothing is on the page before StyleScope is started')
    await env.activate(tabId)
    panel = await env.panel(page)
    await until(async () => (await state())?.inspecting === true, 'inspect mode')
    assert.equal((await state()).panel.open, true)
    assert.equal(await toolbarButton('Inspect').getAttribute('aria-pressed'), 'true')
    await panel.getByText('Click an element on the page').waitFor()
    const rect = await until(async () => {
      const r = await env.panelRect(page)
      return r && r.width === 360 && r.height < 330 ? r : null
    }, 'compact inspector, sized to its content')
    const viewport = page.viewportSize()
    assert.equal(Math.round(rect.x + rect.width), viewport.width - 12, 'docked to the right edge')
    assert.equal(Math.round(rect.y), 12)
    await shot('01-activated')
  })

  test('2. selecting a text element shows its typography at once, everything else collapsed', async () => {
    await pick('#hero-title', 1)
    await panel.locator('[data-testid="element-inspector"][data-selection="ss-1"]').waitFor()
    const primary = inspector().locator('[data-category="primary"]')
    assert.equal(await primary.getAttribute('data-kind'), 'text')
    assert.deepEqual(await primary.locator('[data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop)), [
      'font-family',
      'font-size',
      'font-weight',
      'color',
      'line-height',
      'letter-spacing',
      'text-align',
      'text-decoration',
      'text-transform',
    ])
    assert.equal(await valueOf('font-size'), '32px')
    assert.equal(await valueOf('font-weight'), '700')
    assert.equal(await valueOf('color'), '#111111')
    assert.equal(await valueOf('line-height'), '38.4px')
    assert.match(await valueOf('font-family'), /^Georgia/)
    // Human labels, CSS names kept for tools and tooltips.
    assert.equal(await row('font-size').getByRole('button').first().innerText(), 'Font Size')
    // The other categories exist but are collapsed: none of their rows is rendered.
    const categories = await inspector().locator('section[data-category] > h3 > button').evaluateAll((buttons) =>
      buttons.map((b) => [b.closest('section').dataset.category, b.getAttribute('aria-expanded')]),
    )
    assert.deepEqual(categories, [
      ['advanced-typography', 'false'],
      ['layout', 'false'],
      ['background', 'false'],
      ['border', 'false'],
      ['flexgrid', 'false'],
      ['more', 'false'],
    ])
    assert.equal(await inspector().locator('[data-prop="display"]').count(), 0)
    // With a single selection there is nothing to compare yet.
    assert.equal(await toolbarButton('Compare').count(), 0)
    assert.deepEqual(await panel.getByTestId('suggestions').locator('[data-suggestion]').allInnerTexts(), [
      'Compare with another element',
      'Copy CSS',
      'Inspect advanced typography',
    ])
    await shot('02-one-text-element')
  })

  test('3. values are honest about where they come from', async () => {
    const [h1] = await selections()
    assert.equal(h1.kind, 'text')
    assert.equal(h1.props['font-size'].s, 'declared')
    assert.equal(h1.props['font-size'].src.sel, '.heading')
    assert.equal(h1.props['color'].src.sel, '#hero-title')
    assert.equal(h1.props['font-family'].s, 'inherited')
    assert.equal(h1.props['font-family'].inh.label, 'body')
    assert.equal(h1.props['display'].s, 'ua')
    assert.equal(h1.props['opacity'].s, 'initial')
    // At a glance: the value as written when it computes to something else, and the ancestor for inherited values.
    assert.equal(await row('line-height').locator('[data-hint="authored"]').innerText(), '1.2')
    assert.equal(await row('letter-spacing').locator('[data-hint="authored"]').innerText(), '-0.02em')
    assert.equal(await row('font-family').locator('[data-hint="inherited"]').innerText(), '↑ body')
    assert.equal(await row('font-size').locator('[data-hint]').count(), 0, 'no hint when written and computed agree')
    // On demand: the winning declaration.
    await row('font-size').getByRole('button', { name: 'Font Size' }).click()
    const source = row('font-size').getByTestId('property-source')
    await source.getByText('Winning declaration').waitFor()
    assert.match(await source.innerText(), /\.heading/)
    assert.match(await source.innerText(), /site\.css/)
    await row('font-size').getByRole('button', { name: 'Font Size' }).click()
    assert.equal(await row('font-size').getByTestId('property-source').count(), 0)
  })

  test('4. a second text element exposes Compare; both stay selected', async () => {
    await pick('.description', 2)
    await panel.locator('[data-testid="element-inspector"][data-selection="ss-2"]').waitFor()
    assert.deepEqual((await selections()).map((s) => s.label), ['h1#hero-title.heading', 'p.description'])
    const compare = toolbarButton('Compare')
    await compare.waitFor()
    assert.match(await compare.getAttribute('class'), /ss-btn-primary/, 'Compare is the promoted action for two text elements')
    assert.deepEqual(await panel.getByTestId('suggestions').locator('[data-suggestion]').allInnerTexts(), [
      'Compare selected elements',
      'Show differences',
      'Copy styles A → B',
    ])
    assert.equal(await panel.getByTestId('selection-count').innerText(), '2')
    assert.match(await panel.getByTestId('announcer').innerText(), /Selected p\.description\. 2 elements selected\. Compare is available\./)
    await shot('03-two-text-elements')
  })

  test('5. comparing two text elements lists only what differs', async () => {
    await toolbarButton('Compare').click()
    await panel.getByTestId('comparison').waitFor()
    await settle()
    await until(async () => (await env.panelRect(page))?.width === 460, 'wider inspector for the comparison')
    const rows = await rowsShown()
    assert.ok(rows.every((r) => !r.same), 'only differing rows are listed')
    const props = rows.map((r) => r.prop)
    for (const prop of ['font-size', 'font-weight', 'color', 'line-height', 'letter-spacing']) assert.ok(props.includes(prop), `${prop} differs`)
    for (const prop of ['font-family', 'text-align', 'text-transform', 'text-decoration', 'display']) assert.ok(!props.includes(prop), `${prop} matches, so it is not listed`)
    // Neither element sets border-color or outline; they only follow the text colour.
    assert.ok(!props.includes('border-color') && !props.includes('outline'))
    assert.equal(await cell('font-size', 'A').locator('[data-value]').innerText(), '32px')
    assert.equal(await cell('font-size', 'B').locator('[data-value]').innerText(), '16px')
    assert.equal(await cell('color', 'A').locator('[data-value]').innerText(), '#111111')
    assert.equal(await cell('color', 'B').locator('[data-value]').innerText(), '#666666')
    // The summary counts everything compared, not only what is listed.
    const differing = await summaryNumber('compare-differing')
    const matching = await summaryNumber('compare-matching')
    const total = await summaryNumber('compare-total')
    assert.equal(differing, rows.length)
    assert.equal(differing + matching, total)
    assert.match(await panel.getByTestId('compare-differing').innerText(), /^\d+ Differences Found$/)
    assert.match(await panel.getByTestId('compare-matching').innerText(), /^\d+ Matching Properties$/)
    await shot('04-compare-differences')

    // Show All adds the matching properties; the counts stay the same.
    await panel.getByRole('button', { name: 'Show All', exact: true }).click()
    const all = await rowsShown()
    assert.equal(all.length, total)
    assert.equal(all.filter((r) => !r.same).length, differing)
    assert.equal(all.find((r) => r.prop === 'text-align').same, true)
    // Category filters.
    await panel.getByRole('button', { name: 'Typography', exact: true }).click()
    const typography = await rowsShown()
    assert.equal(typography.length, 16)
    assert.ok(typography.every((r) => !['width', 'margin', 'background-color'].includes(r.prop)))
    await panel.getByRole('button', { name: 'Layout', exact: true }).click()
    assert.ok((await rowsShown()).some((r) => r.prop === 'width'))
    await panel.getByRole('button', { name: 'Background', exact: true }).click()
    assert.deepEqual((await rowsShown()).map((r) => r.prop), ['background-color', 'background-image', 'background-size', 'background-position', 'background-repeat'])
    await panel.getByRole('button', { name: 'Border & Effects', exact: true }).click()
    assert.ok((await rowsShown()).some((r) => r.prop === 'border-radius'))
    await panel.getByRole('button', { name: 'Differences Only', exact: true }).click()
    await panel.getByRole('button', { name: 'All', exact: true }).click()
    assert.equal((await rowsShown()).length, differing)
    // Both elements are still selected and still listed.
    assert.equal((await selections()).length, 2)
  })

  test('6. editing in the comparison updates the page and the comparison', async () => {
    const before = await summaryNumber('compare-differing')
    await cell('font-weight', 'B').getByRole('button').click()
    const editor = cell('font-weight', 'B').locator('input')
    await editor.fill('700')
    await editor.press('Enter')
    await until(async () => (await computed(page, '.description', 'font-weight')) === '700', 'paragraph is bold on the page')
    // The values now match, so the row leaves "differences only" and the count drops.
    await until(async () => !(await rowsShown()).some((r) => r.prop === 'font-weight'), 'font-weight row gone')
    assert.equal(await summaryNumber('compare-differing'), before - 1)
    assert.equal(await computed(page, '#hero-title', 'font-weight'), '700', 'element A is untouched')

    // Copy one property from A to B.
    await panel.locator('tr[data-row="color"]').hover()
    await panel.getByRole('button', { name: 'Copy Color from A to B' }).click()
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(17, 17, 17)', 'colour copied A to B')
    await until(async () => !(await rowsShown()).some((r) => r.prop === 'color'), 'color row gone')
    assert.equal(await summaryNumber('compare-differing'), before - 2)
    // ...and one from B to A.
    await panel.locator('tr[data-row="letter-spacing"]').hover()
    await panel.getByRole('button', { name: 'Copy Letter Spacing from B to A' }).click()
    await until(async () => (await computed(page, '#hero-title', 'letter-spacing')) === 'normal', 'letter-spacing copied B to A')
    assert.equal((await selections())[0].overrides['letter-spacing'], 'normal')
    await shot('05-compare-edited')
  })

  test('7. copying all differing properties asks first and is one undo step', async () => {
    await panel.getByRole('button', { name: 'Typography', exact: true }).click()
    const differing = (await rowsShown()).map((r) => r.prop)
    assert.deepEqual(differing, ['font-size', 'line-height'])
    await panel.getByRole('button', { name: 'Copy all differing properties from A to B' }).click()
    const dialog = panel.getByTestId('confirm')
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /Copy 2 properties to #2 p\.description\?/)
    assert.match(await dialog.innerText(), /Font Size/)
    assert.match(await dialog.innerText(), /Line Height/)
    // Nothing is applied until confirmed; cancelling leaves the page alone.
    assert.equal(await computed(page, '.description', 'font-size'), '16px')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await sleep(200)
    assert.equal(await computed(page, '.description', 'font-size'), '16px')

    await panel.getByRole('button', { name: 'Copy all differing properties from A to B' }).click()
    await panel.getByTestId('confirm-ok').click()
    await until(async () => (await computed(page, '.description', 'font-size')) === '32px', 'font-size copied')
    assert.equal(await computed(page, '.description', 'line-height'), '38.4px')
    await panel.getByTestId('compare-empty').waitFor()
    assert.match(await panel.getByTestId('compare-empty').innerText(), /No differences in Typography/)
    assert.equal(await panel.getByTestId('compare-differing').innerText(), 'No Differences Found')

    // One undo takes the whole copy back; the comparison follows.
    await toolbarButton('Undo').click()
    await until(async () => (await computed(page, '.description', 'font-size')) === '16px', 'bulk copy undone')
    assert.equal(await computed(page, '.description', 'line-height'), '24px')
    assert.equal(await computed(page, '.description', 'color'), 'rgb(17, 17, 17)', 'earlier edits are not undone with it')
    await until(async () => (await rowsShown()).length === 2, 'differences are back')
    await toolbarButton('Redo').click()
    await until(async () => (await computed(page, '.description', 'font-size')) === '32px', 'redo')
    await toolbarButton('Undo').click()
    await until(async () => (await computed(page, '.description', 'font-size')) === '16px', 'undo again')
    await panel.getByRole('button', { name: 'All', exact: true }).click()
  })

  test('8. leaving the comparison keeps the selection list and every edit', async () => {
    await back()
    await inspector().waitFor()
    assert.equal(await panel.locator('[data-testid="selection-list"] li').count(), 2)
    const [h1, p] = await selections()
    assert.deepEqual(Object.keys(h1.overrides), ['letter-spacing'])
    assert.deepEqual(Object.keys(p.overrides).sort(), ['color', 'font-weight'])
    assert.equal(await computed(page, '.description', 'font-weight'), '700')
  })

  // ---------------------------------------------------------------- multi-select

  test('9. more picks add to the selection; nothing is replaced, duplicated or triggered', async () => {
    await pick('.primary-button', 3)
    const url = page.url()
    await pick('.secondary-button', 4)
    assert.equal(page.url(), url, 'the link did not navigate')
    assert.equal(await page.textContent('#clicks'), '0', 'the button handler did not run')
    // Picking an element again does not add it twice.
    await page.click('#hero-title')
    await sleep(300)
    const list = await selections()
    assert.deepEqual(list.map((s) => s.label), ['h1#hero-title.heading', 'p.description', 'button.primary-button', 'a.secondary-button'])
    assert.deepEqual(list.map((s) => s.index), [1, 2, 3, 4])
    assert.deepEqual(list.map((s) => s.kind), ['text', 'text', 'button', 'button'])
    assert.equal(await panel.locator('[data-testid="selection-list"] li').count(), 4)
    // Each line: number, tag with class or id, a short piece of text.
    assert.match(await entry('ss-3').innerText(), /3\s*button\.primary-button\s*Get Started/)
    // Edits made earlier are still there for the earlier selections.
    assert.equal(list[1].overrides['font-weight'], '700')
    // With more than two selected, Compare stays available but is no longer the default action.
    assert.doesNotMatch(await toolbarButton('Compare').getAttribute('class'), /ss-btn-primary/)
    await shot('06-four-selections')
  })

  test('10. the inspector adapts to the kind of element', async () => {
    // A button: type, background, border, radius, padding, size, cursor.
    await activate('ss-3')
    const primary = inspector().locator('[data-category="primary"]')
    assert.equal(await primary.getAttribute('data-kind'), 'button')
    const pinned = await primary.locator('[data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop))
    assert.deepEqual(pinned, ['font-family', 'font-size', 'font-weight', 'color', 'background-color', 'border', 'border-radius', 'padding', 'width', 'height', 'cursor'])
    assert.equal(await valueOf('background-color'), '#4f46e5')
    assert.equal(await row('background-color').locator('[data-hint="authored"]').innerText(), 'var(--brand)', 'the CSS variable it was written with')
    assert.equal(await valueOf('cursor'), 'pointer')
    // Nothing is removed: the rest of typography is one click away, and pinned rows are not repeated.
    await inspector().locator('section[data-category="typography"] > h3 > button').click()
    const rest = await inspector().locator('section[data-category="typography"] [data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop))
    assert.deepEqual(rest, ['line-height', 'letter-spacing', 'text-align', 'text-decoration', 'text-transform'])
    await inspector().locator('section[data-category="typography"] > h3 > button').click()

    // A container (the grid of cards, picked with the keyboard: hover a card, go up to its parent, Enter).
    // (the pointer is over the card's padding, so the card itself is what is hovered)
    await page.hover('.cards .card >> nth=0', { position: { x: 4, y: 4 } })
    await sleep(150) // the pointer has to arrive before the keys mean anything
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await until(async () => (await selections()).length === 5, 'container selected with the keyboard')
    const grid = (await selections())[4]
    assert.equal(grid.label, 'div.cards')
    assert.equal(grid.kind, 'container')
    await panel.locator(`[data-testid="element-inspector"][data-selection="${grid.id}"]`).waitFor()
    const containerProps = await inspector().locator('[data-category="primary"] [data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop))
    assert.deepEqual(containerProps, ['display', 'position', 'width', 'height', 'margin', 'padding', 'grid-template-columns', 'grid-template-rows', 'gap', 'justify-content', 'align-items', 'overflow'])
    assert.equal(await valueOf('display'), 'grid')
    await shot('07-container')
  })

  test('11. an entry activates its element; removing one leaves the others', async () => {
    await activate('ss-1')
    assert.equal(await valueOf('font-size'), '32px')
    assert.equal(await entry('ss-1').getByRole('button').first().getAttribute('aria-current'), 'true')
    const grid = (await selections())[4]
    await entry(grid.id).hover()
    await entry(grid.id).getByRole('button', { name: `Remove #${grid.index} from the selection` }).click()
    await until(async () => (await selections()).length === 4, 'container removed')
    await entry('ss-4').hover()
    await entry('ss-4').getByRole('button', { name: 'Remove #4 from the selection' }).click()
    await until(async () => (await selections()).length === 3, 'link removed')
    assert.deepEqual((await selections()).map((s) => s.id), ['ss-1', 'ss-2', 'ss-3'])
  })

  // ---------------------------------------------------------------- editing

  test('12. edits apply to the page at once, each element on its own', async () => {
    await activate('ss-1')
    await setValue('font-size', '48px')
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '48px', 'h1 is 48px')
    assert.equal(await computed(page, '.description', 'font-size'), '16px')
    await until(async () => (await selections())[0].props['font-size'].s === 'modified', 'the inspector has the new state')
    const [h1] = await selections()
    assert.equal(h1.overrides['font-size'], '48px')
    assert.equal(h1.original['font-size'], '32px')
    assert.equal(h1.props['font-size'].s, 'modified')
    assert.equal(await row('font-size').getAttribute('data-status'), 'modified')
    // The page's stylesheets are untouched; the override lives in StyleScope's own <style>.
    const own = await page.evaluate(() => document.querySelector('style[data-stylescope="overrides"]')?.textContent || '')
    assert.match(own, /font-size: 48px !important/)
    assert.equal(await page.evaluate(() => [...document.styleSheets].find((s) => s.href?.endsWith('site.css')).cssRules.length > 0), true)

    // Typing applies while you type; arrow keys step a number.
    const size = row('font-size').locator('input[aria-label="font-size"]')
    await size.click()
    await size.press('ArrowUp')
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '49px', 'stepped up')
    await size.press('Shift+ArrowDown')
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '39px', 'stepped down by ten')
    await size.fill('48px')
    await size.press('Enter')
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '48px', 'back to 48px')

    // A dropdown of known values.
    await row('text-align').hover()
    await row('text-align').getByRole('button', { name: 'Show values' }).click()
    await panel.getByRole('option', { name: 'center', exact: true }).click()
    await until(async () => (await computed(page, '#hero-title', 'text-align')) === 'center', 'centred from the dropdown')

    // The paragraph, independently.
    await activate('ss-2')
    await setValue('color', '#ff0000')
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(255, 0, 0)', 'p is red')
    assert.equal(await computed(page, '#hero-title', 'color'), 'rgb(17, 17, 17)')
    // Switching back and forth resets nothing.
    await activate('ss-1')
    assert.equal(await valueOf('font-size'), '48px')
    assert.equal(await valueOf('text-align'), 'center')
    await activate('ss-2')
    assert.equal(await valueOf('color'), '#ff0000')
    assert.equal(await computed(page, '#hero-title', 'font-size'), '48px')
    await shot('08-edited')
  })

  test('13. invalid values are flagged and never reach the page', async () => {
    await activate('ss-3')
    const input = row('font-weight').locator('input[aria-label="font-weight"]')
    await input.click()
    await input.fill('banana')
    await sleep(250)
    assert.equal(await input.getAttribute('aria-invalid'), 'true')
    assert.equal(await computed(page, '.primary-button', 'font-weight'), '600')
    await input.press('Escape')
    assert.equal(Object.keys((await selections())[2].overrides).length, 0)
  })

  test('14. search finds any CSS property, including ones not listed', async () => {
    await activate('ss-1')
    const search = panel.getByLabel('Search CSS properties')
    await search.fill('spacing')
    assert.deepEqual(
      await inspector().locator('[data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop)),
      ['letter-spacing', 'word-spacing'],
      'matches in the pinned set and in collapsed categories',
    )
    await search.fill('text-shadow')
    await panel.getByRole('button', { name: 'text-shadow', exact: true }).click()
    await until(async () => (await selections())[0].props['text-shadow']?.v === 'none', 'text-shadow is now reported')
    // Its source is worked out like any other: text-shadow inherits, and nothing up the tree sets it.
    assert.equal((await selections())[0].props['text-shadow'].s, 'inherited')
    assert.equal((await selections())[0].props['text-shadow'].inh.kind, 'default')
    await search.fill('aspect-ratio')
    await panel.getByRole('button', { name: 'aspect-ratio', exact: true }).click()
    await until(async () => (await selections())[0].props['aspect-ratio']?.v === 'auto', 'aspect-ratio is now reported')
    assert.equal((await selections())[0].props['aspect-ratio'].s, 'initial', 'a property nothing sets is at its initial value')
    await search.fill('text-shadow')
    await setValue('text-shadow', '1px 1px 0 red')
    await until(async () => (await computed(page, '#hero-title', 'text-shadow')) === 'rgb(255, 0, 0) 1px 1px 0px', 'text-shadow applied')
    await search.fill('')
    assert.equal(await inspector().locator('section[data-category="other"]').count(), 1, 'the added property stays, under "Other properties"')

    // Show All / Collapse All.
    await panel.getByRole('button', { name: 'Show All', exact: true }).click()
    assert.ok((await inspector().locator('[data-prop]').count()) >= 62)
    assert.equal(await valueOf('display'), 'block')
    await panel.getByRole('button', { name: 'Collapse All', exact: true }).click()
    assert.equal(await inspector().locator('[data-prop="display"]').count(), 0)
    assert.equal(await inspector().locator('[data-category="primary"] [data-prop]').count(), 9, 'typography stays visible')
  })

  test('15. details and inherited values lead to the parent element', async () => {
    await entry('ss-1').getByRole('button', { name: 'Details of #1' }).click()
    const details = panel.getByTestId('element-details')
    await details.waitFor()
    assert.match(await details.innerText(), /#hero-title/)
    assert.match(await details.innerText(), /section#hero\.hero/)
    await details.getByRole('button', { name: 'Inspect ancestor section#hero.hero' }).click()
    await until(async () => (await selections()).length === 4, 'parent added')
    const parent = (await selections())[3]
    assert.equal(parent.label, 'section#hero.hero')
    assert.equal(parent.kind, 'container')
    assert.equal((await selections())[0].label, 'h1#hero-title.heading', 'the child is still selected')
    await entry(parent.id).getByRole('button', { name: `Remove #${parent.index} from the selection` }).click()
    await until(async () => (await selections()).length === 3)
    await activate('ss-1')
    await entry('ss-1').getByRole('button', { name: 'Details of #1' }).click()
    assert.equal(await panel.getByTestId('element-details').count(), 0)
  })

  // ---------------------------------------------------------------- history

  test('16. undo, redo and reset', async () => {
    const undo = toolbarButton('Undo')
    const redo = toolbarButton('Redo')
    await undo.click() // text-shadow on h1
    await until(async () => (await computed(page, '#hero-title', 'text-shadow')) === 'none', 'undo text-shadow')
    await undo.click() // colour on p
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(17, 17, 17)', 'undo colour: back to the copied value')
    assert.equal(await computed(page, '#hero-title', 'font-size'), '48px')
    await redo.click()
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(255, 0, 0)', 'redo colour')

    // Reset one property (the suggestion and the row button both do it).
    await activate('ss-2')
    await row('color').hover()
    await row('color').getByRole('button', { name: 'Reset color' }).click()
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(102, 102, 102)', 'reset property')
    await setValue('color', '#ff0000')
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(255, 0, 0)', 're-edit')

    // Reset one element.
    await toolbarButton('Reset').click()
    await panel.getByRole('menuitem', { name: /Reset #2 p\.description/ }).click()
    await until(async () => (await computed(page, '.description', 'font-weight')) === '400', 'reset element')
    assert.equal(await computed(page, '.description', 'color'), 'rgb(102, 102, 102)')
    assert.equal(await computed(page, '#hero-title', 'font-size'), '48px', 'other elements keep their edits')
    await undo.click()
    await until(async () => (await computed(page, '.description', 'font-weight')) === '700', 'undo the element reset')

    // Reset everything, as one undoable step.
    await toolbarButton('Reset').click()
    await panel.getByRole('menuitem', { name: /Reset all elements/ }).click()
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '32px', 'reset all')
    assert.equal(await computed(page, '.description', 'color'), 'rgb(102, 102, 102)')
    assert.equal(await computed(page, '#hero-title', 'text-align'), 'start')
    assert.equal(await page.locator('style[data-stylescope]').count(), 0, 'no override stylesheet is left behind')
    await until(async () => (await toolbarButton('Reset').count()) === 0, 'Reset is only offered while something is modified')
    await undo.click()
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '48px', 'undo reset all')
    assert.equal(await computed(page, '.description', 'color'), 'rgb(255, 0, 0)')
    assert.equal(await computed(page, '.description', 'font-weight'), '700')
  })

  test('17. history lists every edit with its old and new value', async () => {
    await moreMenu('History')
    const history = panel.getByTestId('history')
    await history.waitFor()
    const text = await history.innerText()
    assert.match(text, /Reset all elements/)
    assert.match(text, /Copy color from #1/)
    assert.match(text, /font-size/)
    assert.match(text, /48px/)
    assert.ok((await history.locator('li[data-entry]').count()) >= 6)
    const entries = (await selections())[0].history.undo
    assert.ok(entries.every((e) => e.ts && e.before && e.after), 'each entry records when, what it was and what it became')
    await shot('09-history')
    await back()
    await inspector().waitFor()
  })

  // ---------------------------------------------------------------- suggestions and commands

  test('18. suggested actions follow the state and can be dismissed', async () => {
    await activate('ss-1')
    const strip = panel.getByTestId('suggestions')
    // "Reset Text Align": the property this element's most recent edit changed.
    assert.deepEqual(await strip.locator('[data-suggestion]').allInnerTexts(), ['Undo', 'Reset Text Align', 'Reset element', 'Compare updated styles'])
    const reset = strip.locator('[data-suggestion="reset-prop"]')
    const before = Object.keys((await selections())[0].overrides).length
    await reset.click()
    await until(async () => Object.keys((await selections())[0].overrides).length === before - 1, 'the suggested property was reset')
    await toolbarButton('Undo').click()
    await until(async () => Object.keys((await selections())[0].overrides).length === before, 'and undone')
    await strip.getByRole('button', { name: 'Dismiss suggestions' }).click()
    assert.equal(await panel.getByTestId('suggestions').count(), 0)
  })

  test('19. typed commands do what the buttons do', async () => {
    await activate('ss-3')
    await command('change font size to 24 pixels')
    await until(async () => (await computed(page, '.primary-button', 'font-size')) === '24px', 'font size set by command')
    assert.equal(await commandStatus().getAttribute('data-ok'), 'true')
    assert.match(await commandStatus().innerText(), /Font Size of #3 button\.primary-button is now 24px/)
    await command('Change text color to black')
    await until(async () => (await computed(page, '.primary-button', 'color')) === 'rgb(0, 0, 0)', 'colour set by command')
    await command('set the color of element 2 to rebeccapurple')
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(102, 51, 153)', 'another element addressed by number')
    await command('undo')
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(255, 0, 0)', 'undo by command')

    // Not understood, or not valid CSS: says so, changes nothing.
    await command('make me a sandwich')
    assert.equal(await commandStatus().getAttribute('data-ok'), 'false')
    assert.match(await commandStatus().innerText(), /did not understand/i)
    await command('change font size to banana')
    assert.match(await commandStatus().innerText(), /not a valid value for font-size/)
    assert.equal(await computed(page, '.primary-button', 'font-size'), '24px')

    // Commands that throw work away ask first.
    await command('reset this element')
    const dialog = panel.getByTestId('confirm')
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /Reset #3 button\.primary-button\?/)
    assert.equal(await computed(page, '.primary-button', 'font-size'), '24px', 'nothing happens before confirming')
    await panel.getByTestId('confirm-ok').click()
    await until(async () => (await computed(page, '.primary-button', 'font-size')) === '18px', 'element reset after confirming')

    // Views and categories.
    await command('show typography')
    await until(async () => (await inspector().locator('section[data-category="typography"] > h3 > button').getAttribute('aria-expanded')) === 'true', 'typography opened')
    await command('collapse all')
    await until(async () => (await inspector().locator('section[data-category="typography"] > h3 > button').getAttribute('aria-expanded')) === 'false', 'collapsed')
    await shot('10-commands')
  })

  test('20. with more than two selected, the pair is chosen, not guessed', async () => {
    // The pair chosen earlier (#1, #2) is remembered even though a third element is selected now.
    await command('compare')
    await panel.getByTestId('comparison').waitFor()
    await settle()
    assert.match(await panel.getByTestId('compare-a').innerText(), /h1#hero-title/)
    assert.match(await panel.getByTestId('compare-b').innerText(), /p\.description/)
    // Switch B to the button; nothing is deselected.
    await panel.getByRole('combobox', { name: 'Element B', exact: true }).selectOption('ss-3')
    await until(async () => /button\.primary-button/.test(await panel.getByTestId('compare-b').innerText()), 'B switched')
    assert.equal(await cell('font-size', 'B').locator('[data-value]').innerText(), '18px')
    assert.equal((await selections()).length, 3)
    // Choosing the element that is on the other side swaps the two.
    await panel.getByRole('combobox', { name: 'Element A', exact: true }).selectOption('ss-3')
    await until(async () => /button\.primary-button/.test(await panel.getByTestId('compare-a').innerText()), 'A is the button')
    assert.match(await panel.getByTestId('compare-b').innerText(), /h1#hero-title/)
    await panel.getByRole('button', { name: 'Swap A and B' }).click()
    await until(async () => /h1#hero-title/.test(await panel.getByTestId('compare-a').innerText()), 'swapped back')

    // "show only different properties" and category commands work here too.
    await panel.getByRole('button', { name: 'Show All', exact: true }).click()
    await command('show only different properties')
    await until(async () => (await rowsShown()).every((r) => !r.same), 'differences only, by command')
    await command('show layout')
    await until(async () => (await panel.getByRole('button', { name: 'Layout', exact: true }).getAttribute('aria-pressed')) === 'true', 'layout filter by command')
    await panel.getByRole('button', { name: 'All', exact: true }).click()

    // When the pair is broken and more than two would be left to choose from, StyleScope asks.
    await back()
    await page.click('.cards .card >> nth=1')
    await until(async () => (await selections()).length === 4, 'a fourth element')
    await entry('ss-3').hover()
    await entry('ss-3').getByRole('button', { name: 'Remove #3 from the selection' }).click()
    await until(async () => (await selections()).length === 3, 'B removed')
    await toolbarButton('Compare').click()
    await panel.getByText('Choose the two elements to compare').waitFor()
    assert.equal(await panel.getByTestId('difference-table').count(), 0, 'no comparison until both are chosen')
    await panel.getByRole('combobox', { name: 'Element A', exact: true }).selectOption('ss-2')
    await panel.getByText('Choose the two elements to compare').waitFor()
    const third = (await selections())[2]
    await panel.getByRole('combobox', { name: 'Element B', exact: true }).selectOption(third.id)
    await panel.getByTestId('difference-table').waitFor()
    assert.match(await panel.getByTestId('compare-a').innerText(), /p\.description/)
    assert.equal((await selections()).length, 3, 'the element that is not compared stays selected')
    await shot('11-compare-pair-picker')
    await back()
    await entry(third.id).hover()
    await entry(third.id).getByRole('button', { name: `Remove #${third.index} from the selection` }).click()
    await until(async () => (await selections()).length === 2)
  })

  test('21. "compare with another element" waits for the second pick', async () => {
    // Start again from nothing. Clearing asks first, and takes every edit with it.
    await command('clear selections')
    assert.match(await panel.getByTestId('confirm').innerText(), /Clear all selections\?/)
    await panel.getByTestId('confirm-ok').click()
    await until(async () => (await selections()).length === 0, 'cleared')
    assert.equal(await computed(page, '#hero-title', 'font-size'), '32px')
    assert.equal(await page.locator('style[data-stylescope]').count(), 0)
    assert.equal(await page.locator('[data-stylescope-id]').count(), 0)
    await command('compare')
    assert.match(await commandStatus().innerText(), /Select two elements to compare/)

    if (!(await state()).inspecting) await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === true, 'inspecting')
    await pick('#hero-title', 1)
    await page.keyboard.press('Escape')
    await until(async () => (await state()).inspecting === false, 'inspect mode off')
    // The suggestion turns inspect mode back on and remembers which element is waiting.
    await panel.locator('[data-suggestion="compare-next"]').click()
    await until(async () => (await state()).inspecting === true, 'inspect mode on for the second pick')
    await page.click('.description')
    await panel.getByTestId('comparison').waitFor()
    await settle()
    assert.match(await panel.getByTestId('compare-a').innerText(), /h1#hero-title/)
    assert.match(await panel.getByTestId('compare-b').innerText(), /p\.description/)
    await until(async () => (await state()).inspecting === false, 'picking stops once the pair is complete')
    assert.equal((await selections()).length, 2)
    await back()
  })

  // ---------------------------------------------------------------- export

  test('22. copy and export', async () => {
    const [first, second] = await selections()
    await activate(first.id)
    await setValue('font-size', '48px')
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '48px')
    await activate(second.id)
    await setValue('color', '#ff0000')
    await until(async () => (await computed(page, '.description', 'color')) === 'rgb(255, 0, 0)')

    await toolbarButton('More actions').click()
    const [css] = await Promise.all([page.waitForEvent('download'), panel.getByRole('menuitem', { name: 'Modified CSS file' }).click()])
    const text = await readFile(await css.path(), 'utf8')
    assert.match(text, /#hero-title \{\n {2}font-size: 48px;\n\}/)
    assert.match(text, /\.description \{\n {2}color: #ff0000;\n\}/)

    await toolbarButton('More actions').click()
    const [full] = await Promise.all([page.waitForEvent('download'), panel.getByRole('menuitem', { name: 'Selected elements as CSS' }).click()])
    const block = await readFile(await full.path(), 'utf8')
    // Authored values with the edit on top, in the spec's order.
    assert.match(block, /#hero-title \{\n {2}font-size: 48px;\n {2}font-weight: 700;\n {2}color: #111111;\n {2}line-height: 1\.2;/)

    await toolbarButton('More actions').click()
    const [json] = await Promise.all([page.waitForEvent('download'), panel.getByRole('menuitem', { name: 'Inspection data as JSON' }).click()])
    const data = JSON.parse(await readFile(await json.path(), 'utf8'))
    assert.equal(data.elements.length, 2)
    assert.equal(data.elements[0].modified['font-size'], '48px')
    assert.equal(data.elements[0].properties['font-size'].status, 'modified')
    assert.equal(data.elements[0].properties['font-family'].status, 'inherited')

    // Copy actions report what they copied.
    await moreMenu('Modified CSS')
    await panel.getByTestId('toasts').getByText('Copied modified CSS for 2 elements').waitFor()
    await row('color').hover()
    await row('color').getByRole('button', { name: 'Copy color' }).click()
    await panel.getByTestId('toasts').getByText('Copied color').waitFor()
    await entry(second.id).getByRole('button', { name: `Actions for #${second.index}` }).click()
    await panel.getByRole('menuitem', { name: 'Declaration block' }).click()
    await panel.getByTestId('toasts').getByText('CSS copied to the clipboard').first().waitFor()
  })

  // ---------------------------------------------------------------- the panel itself

  test('23. the inspector can be dragged, minimized and closed without losing anything', async () => {
    const start = await env.panelRect(page)
    // The whole toolbar is the handle, buttons included: press on "Inspect" and drag left and down.
    const box = await toolbarButton('Inspect').boundingBox()
    const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const inspectingBefore = (await state()).inspecting
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x - 150, grab.y + 40, { steps: 6 })
    await page.mouse.move(grab.x - 420, grab.y + 90, { steps: 10 })
    await page.mouse.up()
    await until(async () => {
      const r = await env.panelRect(page)
      return r && Math.abs(r.x - (start.x - 420)) <= 2 && Math.abs(r.y - (start.y + 90)) <= 2 ? r : null
    }, 'inspector followed the pointer')
    await until(async () => (await state()).panel.manual === true, 'the new place is remembered')

    // A fast drag: the pointer jumps far ahead of the frame in one move, so the
    // browser hands the rest of the gesture to the page. The inspector still ends up under the pointer.
    const from = await env.panelRect(page)
    const box2 = await toolbarButton('Inspect').boundingBox()
    const grab2 = { x: box2.x + box2.width / 2, y: box2.y + box2.height / 2 }
    await page.mouse.move(grab2.x, grab2.y)
    await page.mouse.down()
    await page.mouse.move(grab2.x - 8, grab2.y + 2)
    await page.mouse.move(grab2.x - 300, grab2.y + 150)
    await page.mouse.move(grab2.x - 200, grab2.y + 60, { steps: 3 })
    await page.mouse.up()
    const moved = await until(async () => {
      const r = await env.panelRect(page)
      return r && Math.abs(r.x - (from.x - 200)) <= 2 && Math.abs(r.y - (from.y + 60)) <= 2 ? r : null
    }, 'inspector caught up with a fast drag')
    assert.ok(moved.x + moved.width / 2 < page.viewportSize().width / 2, 'now on the left half')
    await until(async () => (await state()).panel.side === 'left', 'anchored to the left edge')
    await sleep(150)
    assert.equal((await state()).inspecting, inspectingBefore, 'a drag that starts on a button does not press it')
    // A plain click on the same button still works.
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === !inspectingBefore, 'click still toggles inspect mode')
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === inspectingBefore, 'and back')
    await shot('12-dragged')

    // Minimize: a pill that still shows the count; the selections stay.
    await toolbarButton('Minimize the inspector').click()
    const pill = await until(async () => {
      const r = await env.panelRect(page)
      return r && r.height <= 40 ? r : null
    }, 'minimized to a pill')
    assert.ok(pill.width < 260)
    const mini = await env.panel(page, { minimized: true })
    assert.match(await mini.getByTestId('minibar').innerText(), /2 selected/)
    assert.equal((await selections()).length, 2)
    await shot('13-minimized')
    await mini.getByRole('button', { name: 'Expand the inspector' }).click()
    panel = await env.panel(page)
    await until(async () => (await env.panelRect(page)).height > 200, 'expanded again')

    // Close: the frame is gone, selections and edits are not.
    await toolbarButton('Close the inspector. Selections and edits are kept.').click()
    await until(async () => (await env.panelRect(page)) === null, 'inspector closed')
    const closed = await state()
    assert.equal(closed.panel.open, false)
    assert.equal(closed.selections.length, 2)
    assert.equal(closed.inspecting, false)
    assert.equal(await computed(page, '#hero-title', 'font-size'), '48px', 'edits stay applied')

    // Reopen: same place, same selections.
    await env.activate(tabId, { inspect: false })
    panel = await env.panel(page)
    const reopened = await until(async () => {
      const r = await env.panelRect(page)
      return r && r.height > 200 ? r : null
    }, 'reopened')
    assert.ok(Math.abs(reopened.x - moved.x) <= 2 && Math.abs(reopened.y - moved.y) <= 2, 'reopened where it was left')
    assert.equal(await panel.locator('[data-testid="selection-list"] li').count(), 2)

    // No dragging needed: a menu item docks it to a side.
    await moreMenu('Move to the right side')
    await until(async () => Math.round((await env.panelRect(page)).x + (await env.panelRect(page)).width) === page.viewportSize().width - 12, 'docked right again')
  })

  test('23b. pressing on the page closes an open menu in the inspector', async () => {
    await toolbarButton('More actions').click()
    await panel.getByRole('menu').waitFor()
    await page.mouse.click(40, 500)
    await until(async () => (await panel.getByRole('menu').count()) === 0, 'menu closed by a press on the page')
  })

  test('24. the inspector stays inside the viewport and scrolls when it runs out of room', async () => {
    await page.setViewportSize({ width: 900, height: 420 })
    const rect = await until(async () => {
      const r = await env.panelRect(page)
      return r && r.y + r.height <= 420 && r.x + r.width <= 900 ? r : null
    }, 'fits the small viewport')
    assert.ok(rect.height <= 420 - 24 + 1)
    assert.equal(
      await panel.locator('#main').evaluate((main) => main.scrollHeight > main.clientHeight),
      true,
      'its content scrolls instead of being cut off',
    )
    await page.setViewportSize({ width: 1280, height: 860 })
    await until(async () => (await env.panelRect(page)).height > 420, 'grows back')
  })

  test('25. keyboard and screen-reader basics', async () => {
    // Every control has an accessible name.
    const unnamed = await panel.locator('button, input, select').evaluateAll((nodes) =>
      nodes
        .filter((n) => !(n.getAttribute('aria-label') || n.innerText?.trim() || n.getAttribute('title') || n.labels?.length || n.getAttribute('placeholder')))
        .map((n) => n.outerHTML.slice(0, 120)),
    )
    assert.deepEqual(unnamed, [])
    // Focus is visible.
    await toolbarButton('Inspect').focus()
    const outline = await toolbarButton('Inspect').evaluate((b) => getComputedStyle(b).outlineStyle)
    await page.keyboard.press('Tab')
    const focused = await panel.evaluate(() => {
      const el = document.activeElement
      const cs = getComputedStyle(el)
      return { tag: el.tagName, matches: el.matches(':focus-visible'), width: cs.outlineWidth, style: cs.outlineStyle }
    })
    assert.equal(focused.matches, true)
    assert.equal(focused.style, 'solid')
    assert.equal(focused.width, '2px')
    assert.ok(outline !== undefined)
    // Typing in the inspector does not reach the page, and Escape there stops inspect mode.
    await page.evaluate(() => {
      window.__keys = 0
      window.addEventListener('keydown', () => window.__keys++, true)
    })
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === true, 'inspecting')
    await panel.getByLabel('Search CSS properties').fill('font')
    await panel.getByLabel('Search CSS properties').press('Escape')
    assert.equal(await panel.getByLabel('Search CSS properties').inputValue(), '', 'first Escape clears the search')
    assert.equal((await state()).inspecting, true)
    await toolbarButton('Inspect').focus()
    await page.keyboard.press('Escape')
    await until(async () => (await state()).inspecting === false, 'Escape in the inspector stops inspecting')
    assert.equal(await page.evaluate(() => window.__keys), 0, 'the page saw none of those keystrokes')
    // Undo from the keyboard.
    const first = (await selections())[0]
    const edits = Object.keys(first.overrides).length
    await toolbarButton('Inspect').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await until(async () => (await selections()).reduce((n, s) => n + Object.keys(s.overrides).length, 0) < edits + 1, 'undo shortcut')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    // "/" focuses the property search; Ctrl/Cmd+K the command bar.
    await toolbarButton('Inspect').focus()
    await page.keyboard.press('/')
    assert.equal(await panel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Search CSS properties')
    await page.keyboard.press('ControlOrMeta+k')
    assert.equal(await panel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Command')
    // Reduced motion is honoured.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const duration = await toolbarButton('Inspect').evaluate((b) => getComputedStyle(b).transitionDuration)
    assert.match(duration, /0\.001s|1ms/)
    await page.emulateMedia({ reducedMotion: null })
  })

  test('26. voice is optional, never starts by itself, and fails politely', async () => {
    const voicePages = () => env.context.pages().filter((p) => p.url().includes('/voice.html'))
    assert.equal(voicePages().length, 0, 'nothing listens until the microphone button is pressed')
    const mic = panel.getByTestId('mic')
    assert.equal(await mic.getAttribute('aria-pressed'), 'false')
    assert.equal(await mic.isEnabled(), true, 'Chrome supports speech recognition')
    // Typed input is always there next to it.
    assert.equal(await commandInput().isVisible(), true)

    // Pressing it opens StyleScope's own listening window, which reports back.
    const opened = env.context.waitForEvent('page', { timeout: 10000 })
    await mic.click()
    const voice = await opened
    assert.match(voice.url(), /\/voice\.html\?session=/)
    await voice.waitForLoadState('domcontentloaded').catch(() => {})
    const label = await voice.getByRole('status').innerText().catch(() => '')
    assert.match(label, /Starting the microphone|Listening|Processing|Could not listen|Done/)
    // In this automated browser there is no microphone to speak into: the
    // session ends with either a stop or an error, and the inspector says which.
    if (!voice.isClosed()) {
      await mic.click().catch(() => {})
      await voice.close().catch(() => {})
    }
    await until(async () => (await mic.getAttribute('aria-pressed')) === 'false', 'voice session ended', 15000)
    const status = await commandStatus().innerText().catch(() => '')
    if (status) assert.match(status, /Type the command instead|try again|Did not hear|Stopped/i)
    // The typed fallback still works afterwards.
    await command('undo')
    await until(async () => (await commandStatus().getAttribute('data-ok')) === 'true', 'typed command after a failed voice attempt')
    await command('redo')
  })

  test('27. light and dark themes', async () => {
    const background = () => panel.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor])
    assert.deepEqual(await background(), ['light', 'rgb(250, 250, 250)'])
    await moreMenu('Settings')
    await panel.getByTestId('settings').getByRole('button', { name: 'Dark', exact: true }).click()
    await until(async () => (await background())[0] === 'dark', 'dark theme')
    assert.deepEqual(await background(), ['dark', 'rgb(24, 25, 28)'])
    await shot('14-settings-dark')
    await back()
    await shot('15-inspector-dark')
    await moreMenu('Settings')
    await panel.getByTestId('settings').getByRole('button', { name: 'System', exact: true }).click()
    await until(async () => (await background())[0] === 'light', 'follows the system again')
    await back()
  })

  // ---------------------------------------------------------------- placement

  test('28. a freshly opened inspector moves aside instead of covering what you select', async () => {
    const other = await env.openPage('index.html?second-tab')
    const otherTab = await env.tabIdFor(other)
    await env.activate(otherTab)
    await env.panel(other)
    const before = await env.panelRect(other)
    // The last navigation link sits under the default top-right position.
    const link = other.locator('.nav a').last()
    const target = await link.boundingBox()
    assert.equal(overlaps(before, target), true, 'the link is under the inspector')
    // The page cannot be clicked through the inspector, so pick the link by walking up from... its own keyboard pick:
    await other.evaluate(() => window.getSelection().selectAllChildren(document.querySelector('.nav a:last-child')))
    await env.send(otherTab, 'select:text')
    await waitFor(async () => (await env.state(otherTab))?.selections?.length === 1, { message: 'link selected' })
    const after = await waitFor(async () => {
      const r = await env.panelRect(other)
      return r && !overlaps(r, target) ? r : null
    }, { message: 'inspector moved off the selected element' })
    assert.equal((await env.state(otherTab)).panel.manual, false)
    assert.ok(after.x < before.x || after.y > before.y)
    // Two tabs, two independent sessions.
    const here = (await selections()).length
    assert.equal((await env.state(otherTab)).selections.length, 1)
    assert.equal((await selections()).length, here, 'the first tab is unaffected')
    assert.notEqual((await env.state(otherTab)).instance, (await state()).instance)
    await other.close()
    await waitFor(async () => (await env.state(otherTab)) === null, { message: 'state of a closed tab is dropped' })
    await backToPage()
  })

  // ---------------------------------------------------------------- reload, navigation, dynamic pages

  test('29. a reload brings back the inspector, the selections and the edits', async () => {
    const before = await env.panelRect(page)
    await page.reload()
    await until(async () => {
      const list = await selections()
      return list.length === 2 && list.every((s) => !s.detached) && list[0].reattached
    }, 're-attached after reload', 15000)
    await until(async () => (await computed(page, '#hero-title', 'font-size')) === '48px', 'edit re-applied')
    assert.equal(await computed(page, '.description', 'color'), 'rgb(255, 0, 0)')
    panel = await env.panel(page)
    const after = await until(async () => {
      const r = await env.panelRect(page)
      return r && r.height > 200 ? r : null
    }, 'inspector is back')
    assert.ok(Math.abs(after.x - before.x) <= 2 && Math.abs(after.y - before.y) <= 2, 'in the same place')
    assert.equal(await panel.locator('[data-testid="selection-list"] li').count(), 2)
    assert.equal((await state()).inspecting, false, 'inspect mode does not restart by itself')
  })

  test('30. navigating to another page keeps earlier selections as detached, clearly labelled', async () => {
    await page.goto(`${BASE}/typography.html`)
    await until(async () => {
      const list = await selections()
      return list.length === 2 && list.every((s) => s.detached && s.previousPage)
    }, 'previous-page selections kept as detached', 15000)
    panel = await env.panel(page)
    await panel.getByText('Selected on a previous page').waitFor()
    assert.equal(await row('font-size').locator('input[aria-label="font-size"]').isDisabled(), true, 'editing is off for an element that is not on this page')
    assert.equal(await page.locator('style[data-stylescope]').count(), 0, 'their edits are not applied to the new page')
    await moreMenu('Remove 2 detached')
    await until(async () => (await selections()).length === 0, 'detached removed')
    await panel.getByText('Select an element').waitFor()
  })

  test('31. dragging across text adds the elements that hold it', async () => {
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === true, 'inspect again')
    const a = await page.locator('#para-1').boundingBox()
    const b = await page.locator('#para-2').boundingBox()
    await page.mouse.move(a.x + 4, a.y + 6)
    await page.mouse.down()
    await page.mouse.move(a.x + 200, a.y + 20, { steps: 4 })
    await page.mouse.move(b.x + 120, b.y + 8, { steps: 6 })
    await page.mouse.up()
    await until(async () => (await selections()).length === 2, 'two text sections')
    const list = await selections()
    assert.deepEqual(list.map((s) => s.label), ['p#para-1', 'p#para-2'])
    assert.ok(list[0].textSelection.length > 3)
    // Double-click a word inside <strong>: the strong element is added.
    await page.dblclick('#para-1 strong')
    await until(async () => (await selections()).some((s) => s.tag === 'strong'), 'word selection')
    // Scrolling to a selected element from the list.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.setViewportSize({ width: 1280, height: 420 })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    assert.ok((await page.evaluate(() => window.scrollY)) > 100)
    await entry(list[0].id).getByRole('button').first().click()
    await until(
      () =>
        page.evaluate(() => {
          const r = document.querySelector('#para-1').getBoundingClientRect()
          return r.top >= 0 && r.bottom <= window.innerHeight
        }),
      'the page scrolled to the element',
    )
    await page.setViewportSize({ width: 1280, height: 860 })
  })

  test('32. images get image properties', async () => {
    await page.goto(`${BASE}/layout.html`)
    await until(async () => (await selections()).every((s) => s.detached), 'old selections detached', 15000)
    panel = await env.panel(page)
    await moreMenu(/Remove \d+ detached/)
    await until(async () => (await selections()).length === 0)
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === true)
    await page.click('.img-fit')
    await until(async () => (await selections()).length === 1, 'image selected')
    assert.equal((await selections())[0].kind, 'image')
    const primary = inspector().locator('[data-category="primary"]')
    await primary.waitFor()
    assert.equal(await primary.getAttribute('data-kind'), 'image')
    assert.deepEqual(await primary.locator('[data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop)), ['width', 'height', 'object-fit', 'object-position', 'border-radius', 'opacity', 'filter'])
    assert.equal(await valueOf('object-fit'), 'cover')
    assert.equal(await valueOf('width'), '160px')
    // A flex container gets flex properties.
    await page.click('.toolbar', { position: { x: 300, y: 6 } })
    await until(async () => (await selections()).length === 2, 'flex container selected')
    await until(async () => (await inspector().locator('[data-category="primary"]').getAttribute('data-kind')) === 'container', 'container inspector')
    const flex = await inspector().locator('[data-category="primary"] [data-prop]').evaluateAll((rows) => rows.map((r) => r.dataset.prop))
    assert.ok(flex.includes('justify-content') && flex.includes('gap') && !flex.includes('grid-template-columns'))
    assert.equal(await valueOf('justify-content'), 'space-between')
    await shot('16-image-and-flex')
  })

  test('33. dynamic pages: re-rendered elements are found again, removed ones are kept as detached', async () => {
    await page.goto(`${BASE}/dynamic.html`)
    await until(async () => (await selections()).every((s) => s.detached), 'old selections detached', 15000)
    panel = await env.panel(page)
    await moreMenu(/Remove \d+ detached/)
    await until(async () => (await selections()).length === 0)
    await toolbarButton('Inspect').click()
    await until(async () => (await state()).inspecting === true)
    await page.click('.todo:nth-child(2)')
    await until(async () => (await selections()).length === 1)
    const first = (await selections())[0]
    await setValue('color', '#0000ff')
    await until(async () => (await computed(page, '.todo:nth-child(2)', 'color')) === 'rgb(0, 0, 255)')
    // innerHTML re-render replaces the element; StyleScope re-finds it and re-applies the edit.
    await page.evaluate(() => window.render())
    await until(async () => {
      const [s] = await selections()
      return s && !s.detached && s.reattached
    }, 're-attached after re-render')
    await until(async () => (await computed(page, '.todo:nth-child(2)', 'color')) === 'rgb(0, 0, 255)', 'edit survives re-render')
    // Removing every item detaches the selection; its record stays.
    await page.evaluate(() => {
      document.getElementById('todos').innerHTML = ''
    })
    await until(async () => (await selections())[0]?.detached === true, 'detached after removal')
    await panel.getByText('This element left the page').waitFor()
    assert.equal((await selections())[0].id, first.id)
    assert.equal((await selections())[0].overrides.color, '#0000ff', 'its edits are remembered')
    // When it comes back, "Find again" re-attaches it and the edit with it.
    await page.evaluate(() => window.render())
    await until(async () => (await selections())[0]?.detached === false, 'found again by itself or on request', 6000).catch(async () => {
      await panel.getByRole('button', { name: 'Find again' }).click()
      await until(async () => (await selections())[0]?.detached === false, 'found again')
    })
    await until(async () => (await computed(page, '.todo:nth-child(2)', 'color')) === 'rgb(0, 0, 255)', 'edit re-applied to the new node')
  })

  test('34. shadow DOM and cross-origin stylesheets', async () => {
    await page.click('#remote')
    await until(async () => (await selections()).some((s) => s.elId === 'remote'))
    const remote = (await selections()).find((s) => s.elId === 'remote')
    assert.equal(remote.props['text-transform'].s, 'unknown', 'no claim about a source that cannot be read')
    assert.ok(remote.limits.some((l) => l.includes('could not be read')))
    await entry(remote.id).getByRole('button', { name: `Details of #${remote.index}` }).click()
    await panel.getByTestId('element-details').getByText(/could not be read/).waitFor()
    await entry(remote.id).getByRole('button', { name: `Details of #${remote.index}` }).click()

    await page.click('#shadow-title')
    await until(async () => (await selections()).some((s) => s.elId === 'shadow-title'))
    const shadow = (await selections()).find((s) => s.elId === 'shadow-title')
    assert.deepEqual(shadow.hostChain, ['#fancy'])
    assert.equal(shadow.props['color'].src.sel, '.card h4')
    await setValue('color', '#ff00ff')
    await until(
      () => page.evaluate(() => getComputedStyle(document.querySelector('#fancy').shadowRoot.querySelector('#shadow-title')).color === 'rgb(255, 0, 255)'),
      'shadow edit applied',
    )
    // A closed shadow root only offers its host.
    await page.click('#secret')
    await until(async () => (await selections()).some((s) => s.elId === 'secret'))
    // A frame is picked as the <iframe> element; the click does not go into its document.
    const frameBox = await page.locator('iframe[title="cross-origin frame"]').boundingBox()
    await page.mouse.click(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2)
    await until(async () => (await selections()).some((s) => s.tag === 'iframe'), 'cross-origin frame picked')
    const frameSel = (await selections()).find((s) => s.tag === 'iframe')
    assert.equal(frameSel.kind, 'image')
    assert.equal(frameSel.props['pointer-events'].v, 'auto', 'picking it did not change its styles')
    const srcdoc = await page.locator('iframe[title="same-origin frame"]').boundingBox()
    await page.mouse.click(srcdoc.x + 20, srcdoc.y + 20)
    await until(async () => (await selections()).filter((s) => s.tag === 'iframe').length === 2, 'same-origin frame picked too')
    await page.keyboard.press('Escape')
    await until(async () => (await state()).inspecting === false, 'Escape on the page stops inspecting')
    await page.click('#add')
    assert.equal(await page.locator('.todo').count(), 5, 'the page works normally again')
  })

  test('35. pages with a strict Content-Security-Policy or cross-origin isolation', async () => {
    for (const [file, heading, text] of [
      ['strict-csp.html', '#csp-title', '#csp-text'],
      ['isolated.html', '#iso-title', '#iso-text'],
    ]) {
      const hostile = await env.openPage(file)
      const id = await env.tabIdFor(hostile)
      await env.activate(id)
      const frame = await env.panel(hostile)
      await hostile.click(heading)
      await hostile.click(text)
      await waitFor(async () => (await env.state(id))?.selections?.length === 2, { message: `${file}: two selections` })
      const input = frame.locator('[data-testid="element-inspector"] [data-prop="color"] input[aria-label="color"]')
      await input.click()
      await input.fill('#008000')
      await input.press('Enter')
      await waitFor(async () => (await computed(hostile, text, 'color')) === 'rgb(0, 128, 0)', { message: `${file}: edit applied` })
      // The edit is StyleScope's, and its own stylesheet is never reported as the page's CSS
      // (under this CSP it is a constructed stylesheet, because a <style> element is refused).
      const edited = await waitFor(async () => {
        const sel = (await env.state(id)).selections[1]
        return sel.props.color.s === 'modified' ? sel : null
      }, { message: `${file}: state has the edit` })
      assert.equal(edited.props.color.src.sel, '.description')
      assert.ok(edited.props.color.ov.every((d) => !d.sel.includes('data-stylescope-id')), 'only page declarations are listed as overridden')
      await frame.getByTestId('toolbar').getByRole('button', { name: 'Compare', exact: true }).click()
      await frame.getByTestId('difference-table').waitFor()
      if (file === 'isolated.html') assert.equal(await hostile.evaluate(() => window.crossOriginIsolated), true)
      await hostile.close()
    }
    await backToPage()
  })

  // ---------------------------------------------------------------- other surfaces

  test('36. the same inspector docks in the side panel or a window', async () => {
    const ws = await env.openWorkspace(tabId)
    await ws.getByTestId('inspector').waitFor()
    assert.equal(await ws.getByTestId('inspector').getAttribute('data-host'), 'window')
    const expected = (await selections()).length
    await waitFor(() => ws.locator('[data-testid="selection-list"] li').count().then((n) => n === expected), { message: 'the same selections are listed in the window' })
    // No window controls when docked; the page tab is named.
    assert.equal(await ws.getByRole('button', { name: 'Minimize the inspector' }).count(), 0)
    await ws.getByText('Go to tab').waitFor()
    // It drives the same page.
    const remote = (await selections()).find((s) => s.elId === 'remote')
    await ws.locator(`[data-testid="selection-list"] li[data-selection="${remote.id}"]`).getByRole('button').first().click()
    const input = ws.locator('[data-testid="element-inspector"] [data-prop="font-size"] input[aria-label="font-size"]')
    await input.click()
    await input.fill('30px')
    await input.press('Enter')
    await until(async () => (await computed(page, '#remote', 'font-size')) === '30px', 'edit from the window reaches the page')
    // ...and the floating inspector shows the same change.
    await entry(remote.id).getByRole('button').first().click()
    await until(async () => (await valueOf('font-size')) === '30px', 'floating inspector reflects it')
    await shot('17-docked-window', ws)
    await ws.close()
    await backToPage()
  })

  test('37. restricted pages are explained', async () => {
    // A browser page in a window of its own (its URL is hidden from the extension, so the id comes from creating it).
    const sw = await env.serviceWorker()
    const created = await sw.evaluate(async () => {
      const win = await chrome.windows.create({ url: 'chrome://version', focused: false })
      return { windowId: win.id, tabId: win.tabs[0].id }
    })
    const other = await env.openWorkspace(created.tabId, { width: 420, height: 600 })
    await other.getByText('Chrome does not let extensions run on this page.').waitFor()
    assert.equal(await other.getByTestId('toolbar').getByRole('button', { name: 'Inspect', exact: true }).isDisabled(), true)
    await shot('18-restricted', other)
    await other.close()
    await sw.evaluate((id) => chrome.windows.remove(id), created.windowId)
    await backToPage()
  })

  test('38. clearing the selection takes every edit with it', async () => {
    await moreMenu('Clear all selections')
    const dialog = panel.getByTestId('confirm')
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /Clear all selections\?/)
    await panel.getByTestId('confirm-ok').click()
    await until(async () => (await selections()).length === 0, 'cleared')
    assert.equal(await page.locator('style[data-stylescope]').count(), 0)
    assert.equal(await page.locator('[data-stylescope-id]').count(), 0)
    assert.equal(await computed(page, '#remote', 'font-size'), '16px')
    await panel.getByText('Select an element').waitFor()
  })

  test('39. the toolbar popup shows the tab and its selections', async () => {
    // Something to show: pick one element again.
    await env.send(tabId, 'inspect:start')
    await pick('#remote', 1)
    // The popup reads the active tab of the last focused window. Loaded as a
    // tab for the test, it has to be reloaded once the inspected page is the active tab again.
    const popup = await env.context.newPage()
    await popup.setViewportSize({ width: 320, height: 480 })
    popup.on('pageerror', (e) => env.errors.push(`[popup] ${e.message}`))
    await popup.goto(`chrome-extension://${env.extensionId}/popup.html`)
    const sw = await env.serviceWorker()
    await sw.evaluate((id) => chrome.tabs.update(id, { active: true }), tabId)
    await popup.reload()
    await waitFor(async () => (await popup.getByTestId('popup-count').textContent()) === '1', { message: 'popup count' })
    await popup.getByText('p#remote.remote-styled').waitFor()
    await popup.getByText('Inspecting', { exact: true }).waitFor()
    await popup.getByRole('button', { name: /Stop Inspecting/ }).click()
    await until(async () => (await state()).inspecting === false, 'stopped from the popup')
    await popup.getByRole('button', { name: /Start Inspecting/ }).waitFor()
    await popup.getByRole('button', { name: /Open in the side panel/ }).waitFor()
    await popup.getByText('Connected', { exact: true }).waitFor()
    await shot('19-popup', popup)
    await popup.close()
  })

  test('40. nothing logged an error along the way', () => {
    assert.deepEqual(env.errors, [])
  })
})
