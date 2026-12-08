/**
 * Client-half smoke test: loads client.js with a minimal React/hook shim,
 * checks the module contract, then renders the panel once to catch reference
 * errors in the initial paint. Run with `node scripts/client-smoke-test.mjs`.
 */
import { readFile } from 'node:fs/promises'

const code = await readFile(new URL('../client.js', import.meta.url), 'utf8')

let registered = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      registered = definition
    },
  },
}

function element(type, props, ...children) {
  return { type, props: props ?? {}, children: children.flat() }
}

let hookIndex = 0
const hookStates = []
const React = {
  createElement: element,
  Fragment: 'Fragment',
  useState(initial) {
    const index = hookIndex++
    if (!(index in hookStates)) hookStates[index] = typeof initial === 'function' ? initial() : initial
    const set = (next) => {
      hookStates[index] = typeof next === 'function' ? next(hookStates[index]) : next
    }
    return [hookStates[index], set]
  },
  useRef(value) {
    const index = hookIndex++
    if (!(index in hookStates)) hookStates[index] = { current: value }
    return hookStates[index]
  },
  useEffect() {},
  useMemo(fn) {
    return fn()
  },
  useCallback(fn) {
    return fn
  },
}

const require = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
}

new Function('window', 'require', code)(globalThis.window, require)
if (!registered) throw new Error('client.js did not call __ModuleLoader__.load')
if (registered.id !== 'dsh-asciidoc-studio') throw new Error(`unexpected module id ${registered.id}`)
const exportsValue = registered.factory(require)
if (typeof exportsValue.apply !== 'function') throw new Error('module.apply missing')
if (!Array.isArray(exportsValue.inject) || !exportsValue.inject.includes('slots')) throw new Error('module.inject missing slots')

const slots = []
const ctx = {
  effect(fn) {
    fn()
  },
  slots: {
    register(definition, component) {
      slots.push({ definition, component })
      return () => {}
    },
    inject(name, fn) {
      fn()
      return () => {}
    },
  },
}
exportsValue.apply(ctx)
if (slots.length !== 2) throw new Error(`expected 2 slot registrations, got ${slots.length}`)
const names = slots.map((slot) => slot.definition.name).sort().join(',')
if (names !== 'main,sidebar.panellist') throw new Error(`unexpected slots: ${names}`)
console.log('  ok  module contract + slot registrations (' + names + ')')

globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
}
globalThis.document = { title: '' }
globalThis.fetch = () => new Promise(() => {})
globalThis.setTimeout = setTimeout
hookIndex = 0
hookStates.length = 0
const mainSlot = slots.find((slot) => slot.definition.name === 'main')
const Panel = mainSlot.component({})
if (typeof Panel.type !== 'function') throw new Error('main slot did not return a component element')
const tree = Panel.type(Panel.props)
if (!tree || tree.type !== 'div') throw new Error('panel did not render a root element')
function expand(node) {
  if (node == null || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(expand)
  if (typeof node.type === 'function') return expand(node.type(node.props || {}))
  return { type: node.type, props: node.props, children: expand(node.children) }
}
const flat = JSON.stringify(expand(tree))
for (const needle of ['AsciiDoc 工作台', '生成 PDF', 'AI 写作', '另存为', '预览', 'Kroki']) {
  if (!flat.includes(needle)) throw new Error(`panel markup missing ${needle}`)
}
console.log('  ok  panel renders toolbar, preview and settings surface')
console.log('\nCLIENT SMOKE TEST PASSED')
