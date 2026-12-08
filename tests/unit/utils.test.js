import { describe, expect, test } from 'vitest'
import { formatColor, formatColorsIn, parseColor, toHex, withAlphaOf } from '../../src/shared/utils/color.js'
import { parseNumeric, stepValue, withUnit } from '../../src/shared/utils/values.js'
import { isStructurallySafe, stripImportant, validateDeclaration } from '../../src/shared/utils/css-value.js'
import { classifyInjectError, classifyUrl, originPattern, samePage } from '../../src/shared/utils/url.js'

describe('colour', () => {
  test('parses rgb, rgba and hex', () => {
    expect(parseColor('rgb(17, 17, 17)')).toEqual({ r: 17, g: 17, b: 17, a: 1 })
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual({ r: 0, g: 0, b: 0, a: 0.5 })
    expect(parseColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 })
    expect(parseColor('#abc')).toEqual({ r: 170, g: 187, b: 204, a: 1 })
    expect(parseColor('oklch(0.7 0.1 200)')).toBeNull()
  })
  test('formats to hex (with alpha) and rgb', () => {
    expect(toHex({ r: 255, g: 0, b: 0, a: 1 })).toBe('#ff0000')
    expect(formatColor('rgba(0, 0, 0, 0.2)', 'hex')).toBe('#00000033')
    expect(formatColor('rgb(17, 17, 17)', 'rgb')).toBe('rgb(17, 17, 17)')
    expect(formatColor('rgb(17, 17, 17)', 'raw')).toBe('rgb(17, 17, 17)')
  })
  test('reformats colours inside compound values', () => {
    expect(formatColorsIn('rgba(79, 70, 229, 0.35) 0px 2px 6px 0px')).toBe('#4f46e559 0px 2px 6px 0px')
  })
  test('keeps alpha when a picker changes the hue', () => {
    expect(withAlphaOf('#ff0000', 'rgba(0, 0, 0, 0.5)')).toBe('rgba(255, 0, 0, 0.5)')
    expect(withAlphaOf('#ff0000', '#000')).toBe('#ff0000')
  })
})

describe('numeric values', () => {
  test('parses a single number with unit', () => {
    expect(parseNumeric('16px')).toEqual({ num: 16, unit: 'px' })
    expect(parseNumeric('-0.02em')).toEqual({ num: -0.02, unit: 'em' })
    expect(parseNumeric('1.5')).toEqual({ num: 1.5, unit: '' })
    expect(parseNumeric('0px 4px')).toBeNull()
    expect(parseNumeric('auto')).toBeNull()
  })
  test('steps with bounds and integers', () => {
    expect(stepValue('16px', 1)).toBe('17px')
    expect(stepValue('0.1', -0.1, { min: 0 })).toBe('0')
    expect(stepValue('0.95', 0.1, { max: 1 })).toBe('1')
    expect(stepValue('3', 0.4, { integer: true })).toBe('3')
    expect(stepValue('auto', 1)).toBeNull()
    expect(withUnit('16px', 'rem')).toBe('16rem')
  })
})

describe('declaration safety', () => {
  test('rejects values that could escape the rule', () => {
    expect(isStructurallySafe('red; } body { display: none')).toBe(false)
    expect(isStructurallySafe('red}')).toBe(false)
    expect(isStructurallySafe('url("a;b")')).toBe(true)
    expect(isStructurallySafe('url(data:image/svg+xml;utf8,x)')).toBe(true)
    expect(isStructurallySafe('"unterminated')).toBe(false)
  })
  test('validates with CSS.supports and strips !important', () => {
    const supports = (p, v) => !(p === 'color' && v === 'banana')
    expect(validateDeclaration('color', 'red !important', supports)).toEqual({ ok: true, value: 'red' })
    expect(validateDeclaration('color', 'banana', supports).ok).toBe(false)
    expect(validateDeclaration('color', '   ', supports).empty).toBe(true)
    expect(validateDeclaration('bad prop', 'x', supports).ok).toBe(false)
    expect(validateDeclaration('--brand', 'anything goes', () => false).ok).toBe(true)
    expect(stripImportant('1px ! important')).toBe('1px')
  })
})

describe('urls', () => {
  test('classifies pages', () => {
    expect(classifyUrl('https://example.com/')).toBe('ok')
    expect(classifyUrl('chrome://version')).toBe('restricted')
    expect(classifyUrl('https://chromewebstore.google.com/detail/x')).toBe('restricted')
    expect(classifyUrl('file:///tmp/a.html')).toBe('file')
    expect(classifyUrl(undefined)).toBe('unknown')
  })
  test('classifies injection errors', () => {
    expect(classifyInjectError(new Error('Cannot access a chrome:// URL'))).toBe('restricted')
    expect(classifyInjectError(new Error('The extensions gallery cannot be scripted.'))).toBe('restricted')
    expect(classifyInjectError(new Error('Cannot access contents of the page. Extension manifest must request permission to access the respective host.'))).toBe('permission')
    expect(classifyInjectError(new Error('Frame with ID 0 is showing error page'))).toBe('error-page')
  })
  test('origin patterns and page identity', () => {
    expect(originPattern('https://a.example.com:8443/x?y')).toBe('https://a.example.com/*')
    expect(originPattern('chrome://version')).toBeNull()
    expect(samePage('https://a.com/x?1#top', 'https://a.com/x?2')).toBe(true)
    expect(samePage('https://a.com/x', 'https://a.com/y')).toBe(false)
  })
})
