import { beforeEach, describe, expect, test } from 'vitest'
import { describe as describeEl, elementKind, isStableToken, parentOf, resolveSelector, textPreview, uniqueSelector } from '../../src/content/dom-utils.js'

beforeEach(() => {
  document.body.innerHTML = `
    <main>
      <section class="hero" id="hero">
        <h1 class="heading" id="hero-title">Build   Better
          Products</h1>
        <p class="description">Create amazing digital experiences.</p>
        <p class="description css-1x2y3z">Second description</p>
        <button class="primary-button sc-bdVaJa">Get Started</button>
      </section>
      <ul><li>One</li><li>Two</li><li>Three</li></ul>
      <div id="ember123"><span>generated id</span></div>
    </main>`
})

describe('dom-utils', () => {
  test('stable token heuristics', () => {
    expect(isStableToken('hero-title')).toBe(true)
    expect(isStableToken('primary-button')).toBe(true)
    expect(isStableToken('css-1x2y3z')).toBe(false)
    expect(isStableToken('sc-bdVaJa')).toBe(false)
    expect(isStableToken('Hero_title__3xYz9')).toBe(false)
    expect(isStableToken('md:flex')).toBe(false)
    expect(isStableToken('ember123')).toBe(false)
  })

  test('unique selectors prefer ids, then unique classes, then paths', () => {
    const q = (s) => document.querySelector(s)
    expect(uniqueSelector(q('h1'))).toBe('#hero-title')
    expect(uniqueSelector(q('button'))).toBe('.primary-button')
    const [first, second] = document.querySelectorAll('p.description')
    expect(document.querySelectorAll(uniqueSelector(first))).toHaveLength(1)
    expect(document.querySelector(uniqueSelector(first))).toBe(first)
    expect(document.querySelector(uniqueSelector(second))).toBe(second)
    const li = document.querySelectorAll('li')[1]
    expect(uniqueSelector(li)).toBe('li:nth-of-type(2)')
    const span = q('#ember123 span')
    expect(document.querySelector(uniqueSelector(span))).toBe(span)
  })

  test('labels and text previews', () => {
    expect(describeEl(document.querySelector('h1')).label).toBe('h1#hero-title.heading')
    expect(textPreview(document.querySelector('h1'))).toBe('Build Better Products')
    expect(textPreview(document.querySelector('main'), 20)).toHaveLength(20)
  })

  test('resolves selectors through shadow roots', () => {
    const host = document.createElement('div')
    host.id = 'host'
    document.body.appendChild(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<p class="inner">x</p>'
    const inner = root.querySelector('.inner')
    expect(parentOf(inner)).toBe(host)
    expect(resolveSelector('.inner', ['#host'])).toBe(inner)
    expect(resolveSelector('.missing', ['#host'])).toBeNull()
  })
})

describe('elementKind: what an element is to the inspector', () => {
  const kind = (html, selector) => {
    document.body.innerHTML = html
    return elementKind(document.querySelector(selector))
  }

  test('headings, paragraphs and anything holding its own text are text', () => {
    expect(kind('<h1>Title</h1>', 'h1')).toBe('text')
    expect(kind('<p>Some <strong>bold</strong> words</p>', 'p')).toBe('text')
    expect(kind('<p><em>only inline children</em></p>', 'p')).toBe('text')
    expect(kind('<div>Loose text in a div</div>', 'div')).toBe('text')
    expect(kind('<ul><li>Item</li></ul>', 'li')).toBe('text')
    expect(kind('<a href="#">a link</a>', 'a')).toBe('text')
    expect(kind('<label>Name</label>', 'label')).toBe('text')
  })

  test('buttons, including inputs and links that are styled as buttons', () => {
    expect(kind('<button>Go</button>', 'button')).toBe('button')
    expect(kind('<input type="submit" value="Send">', 'input')).toBe('button')
    expect(kind('<div role="button">Menu</div>', 'div')).toBe('button')
    expect(kind('<a class="btn btn-primary" href="#">Buy</a>', 'a')).toBe('button')
    expect(kind('<a class="cta" href="#"><span>Start</span></a>', 'a')).toBe('button')
  })

  test('form fields', () => {
    expect(kind('<input type="text">', 'input')).toBe('field')
    expect(kind('<input>', 'input')).toBe('field')
    expect(kind('<textarea></textarea>', 'textarea')).toBe('field')
    expect(kind('<select><option>a</option></select>', 'select')).toBe('field')
  })

  test('images and other media', () => {
    expect(kind('<img alt="">', 'img')).toBe('image')
    expect(kind('<svg></svg>', 'svg')).toBe('image')
    expect(kind('<video></video>', 'video')).toBe('image')
    expect(kind('<canvas></canvas>', 'canvas')).toBe('image')
    expect(kind('<input type="image" alt="">', 'input')).toBe('image')
  })

  test('everything that only arranges other elements is a container', () => {
    expect(kind('<section><h2>T</h2><p>x</p></section>', 'section')).toBe('container')
    expect(kind('<div><div>inner</div></div>', 'div')).toBe('container')
    expect(kind('<ul><li>a</li><li>b</li></ul>', 'ul')).toBe('container')
    expect(kind('<p><img alt=""></p>', 'p')).toBe('container')
    expect(kind('<div></div>', 'div')).toBe('container')
    expect(elementKind(document.body)).toBe('container')
    expect(elementKind(null)).toBe('container')
  })
})

