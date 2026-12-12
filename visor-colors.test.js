import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const files = ['style.css', 'visor.html', 'main.js', 'controls.js', 'decision-view.js',
  'city.js', 'geometry.js', 'material.js', 'shell.js', 'shell.css', 'datos-trabajo.css',
  'workspace.css', 'office.css', 'datos.js', 'funcionarios.js', 'public/tectra.svg', 'public/tectra-nombre.svg']
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')

test('La geometría, los logos y los colores literales de la interfaz conservan una base neutra', () => {
  const colors = new Set()
  for (const file of files) {
    const source = read(file)
      .replace(/(?:\$|querySelector(?:All)?)\(\s*['"`]#[\w-]+/g, '')
    for (const [literal, hex, rgb] of source.matchAll(/#([a-f\d]{3,4}|[a-f\d]{6}(?:[a-f\d]{2})?)(?![\w-])|\brgba?\(([\d.%\s,/]+)\)/gi)) {
      const channels = hex
        ? hex.toLowerCase().match(hex.length <= 4 ? /./g : /../g)
        : rgb.trim().split(/[\s,/]+/)
      if (new Set(channels.slice(0, 3)).size > 1) colors.add(file + ' ' + literal)
    }
  }
  assert.deepEqual([...colors], [])
})

// Machado, Oliveira y Fernandes (2009), severidad 1.0, sobre RGB lineal.
// Se simulan el texto y el fondo antes de comparar sus luminancias.
const vision = {
  original: null,
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998]
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.011820, 0.042940, 0.968881]
  ]
}

function luminance(hex, matrix) {
  const linear = hex.slice(1).match(/../g).map(part => {
    const v = parseInt(part, 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const [r, g, b] = matrix ? matrix.map(row => {
    const channel = row.reduce((sum, weight, i) => sum + weight * linear[i], 0)
    return Math.min(1, Math.max(0, channel))
  }) : linear
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const signals = read('signals.css').replace(/\/\*[\s\S]*?\*\//g, '')
function palette(selector) {
  const colors = {}
  for (const [, selectors, body] of signals.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(',').some(s => s.trim() === selector)) continue
    for (const [, name, value] of body.matchAll(/--((?:good|warn|bad)(?:-bg)?)\s*:\s*([^;]+)/g)) {
      colors[name] = value.trim()
    }
  }
  return colors
}

const themes = [
  {name: 'claro', selectors: [':root'], surfaces: ['#f7f7f7', '#ffffff', '#eeeeee']},
  {name: 'oscuro', selectors: ['.terrain', '#header', '.balance', '.solution'], surfaces: ['#101010', '#313131']}
]
for (const {name, selectors, surfaces} of themes) {
  for (const state of ['good', 'warn', 'bad']) {
    test(`--${state} en tema ${name} supera 4,5:1 en los fondos de estado y de la interfaz`, () => {
      const failures = []
      for (const selector of selectors) {
        const colors = palette(selector)
        const text = colors[state], background = colors[state + '-bg']
        assert.match(text, /^#[a-f\d]{6}$/i, selector + ' --' + state)
        assert.match(background, /^#[a-f\d]{6}$/i, selector + ' --' + state + '-bg')
        for (const [mode, matrix] of Object.entries(vision)) {
          const a = luminance(text, matrix)
          for (const surface of [background, ...surfaces]) {
            const b = luminance(surface, matrix)
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            if (!(ratio > 4.5)) failures.push(`${selector} ${mode} · ${text} sobre ${surface} · ${ratio.toFixed(3)}:1`)
          }
        }
      }
      assert.deepEqual(failures, [])
    })
  }
}
