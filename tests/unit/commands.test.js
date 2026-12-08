import { describe, expect, test } from 'vitest'
import { needsConfirmation, normalizeValue, parseCommand, resolveProperty, wordsToNumbers } from '../../src/shared/utils/commands.js'

const COLORS = new Set(['black', 'red', 'darkblue', 'lightgray', 'rebeccapurple'])
const supports = (prop, value) => COLORS.has(value)
const parse = (text) => parseCommand(text, { supports, isProperty: (p) => p === 'text-shadow' })

describe('the example commands from the spec', () => {
  test('compare these two elements', () => {
    expect(parse('Compare these two elements.')).toEqual({ type: 'compare' })
  })
  test('show typography', () => {
    expect(parse('Show typography')).toEqual({ type: 'show', what: 'typography' })
  })
  test('show only different properties', () => {
    expect(parse('Show only different properties')).toEqual({ type: 'show', what: 'differences' })
  })
  test('change font size to 24 pixels', () => {
    expect(parse('Change font size to 24 pixels')).toEqual({ type: 'set', prop: 'font-size', value: '24px', target: 'active' })
  })
  test('change text color to black', () => {
    expect(parse('Change text color to black.')).toEqual({ type: 'set', prop: 'color', value: 'black', target: 'active' })
  })
  test('copy styles from element A to element B', () => {
    expect(parse('Copy styles from element A to element B')).toEqual({ type: 'copy', from: 'a', to: 'b' })
  })
  test('reset this element', () => {
    expect(parse('Reset this element')).toEqual({ type: 'reset', scope: 'element', target: 'active' })
  })
})

describe('setting a property', () => {
  test.each([
    ['set font size to 24px', 'font-size', '24px'],
    ['set font size to 24', 'font-size', '24px'],
    ['change the font size to twenty four pixels', 'font-size', '24px'],
    ['set line height to 1.5', 'line-height', '1.5'],
    ['set line height to one point five', 'line-height', '1.5'],
    ['change letter spacing to 2 pixels', 'letter-spacing', '2px'],
    ['change letter spacing to minus 0.5 pixels', 'letter-spacing', '-0.5px'],
    ['set width to 50 percent', 'width', '50%'],
    ['set font size to 1.5 rem', 'font-size', '1.5rem'],
    ['set font weight to bold', 'font-weight', '700'],
    ['set font weight to semi bold', 'font-weight', '600'],
    ['set the weight to 300', 'font-weight', '300'],
    ['change text color to dark blue', 'color', 'darkblue'],
    ['change color to light grey', 'color', 'lightgray'],
    ['set color to #ff0000', 'color', '#ff0000'],
    ['set color to hex ff0000', 'color', '#ff0000'],
    ['set background to red', 'background-color', 'red'],
    ['set text transform to upper case', 'text-transform', 'uppercase'],
    ['set text align to centre', 'text-align', 'center'],
    ['set opacity to 0.5', 'opacity', '0.5'],
    ['set z index to 10', 'z-index', '10'],
    ['set border radius to 8', 'border-radius', '8px'],
    ['set margin to 0', 'margin', '0'],
    ['set display to flex', 'display', 'flex'],
    ['set text shadow to none', 'text-shadow', 'none'],
  ])('%s', (text, prop, value) => {
    expect(parse(text)).toEqual({ type: 'set', prop, value, target: 'active' })
  })

  test('without "to", with a colon, or with no verb', () => {
    expect(parse('font size 24 pixels')).toMatchObject({ type: 'set', prop: 'font-size', value: '24px' })
    expect(parse('color: red')).toMatchObject({ type: 'set', prop: 'color', value: 'red' })
    expect(parse('make the font size 18 pixels')).toMatchObject({ type: 'set', prop: 'font-size', value: '18px' })
    expect(parse('display flex')).toMatchObject({ type: 'set', prop: 'display', value: 'flex' })
    expect(parse('font weight bold')).toMatchObject({ type: 'set', prop: 'font-weight', value: '700' })
  })

  test('names the element it is for', () => {
    expect(parse('set the color of element b to red')).toMatchObject({ prop: 'color', value: 'red', target: 'b' })
    expect(parse('change font size to 20 pixels on element a')).toMatchObject({ prop: 'font-size', value: '20px', target: 'a' })
    expect(parse("set element a's font weight to 700")).toMatchObject({ prop: 'font-weight', value: '700', target: 'a' })
    expect(parse('set font size of element 3 to 12px')).toMatchObject({ prop: 'font-size', target: 3 })
    expect(parse('set font size to 12px for the second element')).toMatchObject({ prop: 'font-size', target: 2 })
    expect(parse('set color of b to red')).toMatchObject({ prop: 'color', target: 'b' })
  })

  test('adjectives', () => {
    expect(parse('make it bold')).toEqual({ type: 'set', prop: 'font-weight', value: '700', target: 'active' })
    expect(parse('make it uppercase')).toMatchObject({ prop: 'text-transform', value: 'uppercase' })
    expect(parse('make element b italic')).toEqual({ type: 'set', prop: 'font-style', value: 'italic', target: 'b' })
    expect(parse('align text center')).toMatchObject({ prop: 'text-align', value: 'center' })
    expect(parse('center the text')).toMatchObject({ prop: 'text-align', value: 'center' })
  })

  test('keeps the case of font names and urls', () => {
    expect(parse('set font family to Inter, sans-serif')).toMatchObject({ prop: 'font-family', value: 'Inter, sans-serif' })
    expect(parse('set background image to url(/Img/Hero.PNG)')).toMatchObject({ prop: 'background-image', value: 'url(/Img/Hero.PNG)' })
  })

  test('refuses a property it does not know', () => {
    expect(parse('change banana to 24 pixels')).toMatchObject({ type: 'unknown', reason: expect.stringContaining('banana') })
  })
})

describe('other commands', () => {
  test('compare', () => {
    expect(parse('compare')).toEqual({ type: 'compare' })
    expect(parse('compare a and b')).toEqual({ type: 'compare', pair: ['a', 'b'] })
    expect(parse('compare element 1 with element 3')).toEqual({ type: 'compare', pair: [1, 3] })
    expect(parse('compare updated styles')).toEqual({ type: 'compare' })
  })
  test('show and collapse', () => {
    expect(parse('show differences')).toEqual({ type: 'show', what: 'differences' })
    expect(parse('differences only')).toEqual({ type: 'show', what: 'differences' })
    expect(parse('show all properties')).toEqual({ type: 'show', what: 'all' })
    expect(parse('show layout')).toEqual({ type: 'show', what: 'layout' })
    expect(parse('show background')).toEqual({ type: 'show', what: 'background' })
    expect(parse('show border and effects')).toEqual({ type: 'show', what: 'border' })
    expect(parse('show flexbox')).toEqual({ type: 'show', what: 'flexgrid' })
    expect(parse('inspect advanced typography')).toEqual({ type: 'show', what: 'advanced-typography' })
    expect(parse('open history')).toEqual({ type: 'show', what: 'history' })
    expect(parse('collapse all')).toEqual({ type: 'collapse' })
  })
  test('copy', () => {
    expect(parse('copy styles from b to a')).toEqual({ type: 'copy', from: 'b', to: 'a' })
    expect(parse('copy font size from a to b')).toEqual({ type: 'copy', from: 'a', to: 'b', prop: 'font-size' })
    expect(parse('copy a to b')).toEqual({ type: 'copy', from: 'a', to: 'b' })
    expect(parse('copy css')).toEqual({ type: 'copy-css', modified: false })
    expect(parse('copy modified css')).toEqual({ type: 'copy-css', modified: true })
  })
  test('reset', () => {
    expect(parse('reset font size')).toEqual({ type: 'reset', scope: 'property', prop: 'font-size', target: 'active' })
    expect(parse('reset the color of element b')).toEqual({ type: 'reset', scope: 'property', prop: 'color', target: 'b' })
    expect(parse('reset element a')).toEqual({ type: 'reset', scope: 'element', target: 'a' })
    expect(parse('reset all')).toEqual({ type: 'reset', scope: 'all' })
    expect(parse('reset everything')).toEqual({ type: 'reset', scope: 'all' })
  })
  test('history, inspect mode and selection', () => {
    expect(parse('undo')).toEqual({ type: 'undo' })
    expect(parse('redo')).toEqual({ type: 'redo' })
    expect(parse('start inspecting')).toEqual({ type: 'inspect', on: true })
    expect(parse('stop inspecting')).toEqual({ type: 'inspect', on: false })
    expect(parse('clear selections')).toEqual({ type: 'clear' })
    expect(parse('remove element 2')).toEqual({ type: 'remove', target: 2 })
    expect(parse('select parent')).toEqual({ type: 'select-parent', target: 'active' })
    expect(parse('help')).toEqual({ type: 'help' })
  })
  test('politeness and punctuation are ignored', () => {
    expect(parse('Please, change font size to 24 pixels!')).toMatchObject({ type: 'set', prop: 'font-size', value: '24px' })
    expect(parse('  UNDO  ')).toEqual({ type: 'undo' })
  })
  test('nonsense is unknown, empty is empty', () => {
    expect(parse('hello world')).toEqual({ type: 'unknown', text: 'hello world' })
    expect(parse('what is the weather')).toMatchObject({ type: 'unknown' })
    expect(parse('   ')).toEqual({ type: 'empty' })
  })
})

describe('helpers', () => {
  test('wordsToNumbers', () => {
    expect(wordsToNumbers('twenty four pixels')).toBe('24 pixels')
    expect(wordsToNumbers('one point five')).toBe('1.5')
    expect(wordsToNumbers('one hundred and twenty')).toBe('120')
    expect(wordsToNumbers('sixteen')).toBe('16')
    expect(wordsToNumbers('red')).toBe('red')
  })
  test('resolveProperty', () => {
    expect(resolveProperty('font size')).toBe('font-size')
    expect(resolveProperty('the text color')).toBe('color')
    expect(resolveProperty('corner radius')).toBe('border-radius')
    expect(resolveProperty('banana')).toBeNull()
    expect(resolveProperty('scroll margin top', (p) => p === 'scroll-margin-top')).toBe('scroll-margin-top')
  })
  test('normalizeValue', () => {
    expect(normalizeValue('font-size', '24 pixels')).toBe('24px')
    expect(normalizeValue('line-height', '2')).toBe('2')
    expect(normalizeValue('transition', '200 milliseconds')).toBe('200ms')
    expect(normalizeValue('font-weight', 'extra bold')).toBe('800')
  })
  test('confirmation is asked for what throws work away', () => {
    expect(needsConfirmation(parse('reset this element'))).toBe(true)
    expect(needsConfirmation(parse('reset all'))).toBe(true)
    expect(needsConfirmation(parse('clear selections'))).toBe(true)
    expect(needsConfirmation(parse('copy styles from a to b'))).toBe(true)
    expect(needsConfirmation(parse('copy font size from a to b'))).toBe(false)
    expect(needsConfirmation(parse('reset font size'))).toBe(false)
    expect(needsConfirmation(parse('change font size to 24 pixels'))).toBe(false)
  })
})
