import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')

test('sidebar action does not watch, scan or measure the page', () => {
  assert.match(source, /sidebar\.workspaces\.header\.action/)
  assert.doesNotMatch(source, /MutationObserver|ResizeObserver|createTreeWalker|document\.body|querySelector|requestAnimationFrame/)
  assert.doesNotMatch(source, /getBoundingClientRect|getComputedStyle|offsetWidth|clientWidth|innerText/)
})

test('trash is a clickable labeled control, not a hover-only action', () => {
  const action = source.slice(source.indexOf('function TrashHeaderAction'), source.indexOf('function registerTrashMenu'))
  assert.match(action, /'aria-label': title/)
  assert.match(action, /disabled: busy/)
  assert.match(action, /onClick: \(\) => setModalOpen\(true\)/)
  assert.match(action, /count > 99 \? '99\+' : String\(count\)/)
})

test('both root slots supply callable inject factories and the dialog escapes the drawer', () => {
  const entries = new Map()
  const ctx = {
    effect() {},
    inject(deps, apply) { if (deps.includes('slots')) apply(ctx) },
    locale: { resolveText: text => text.zh },
    sessions: { refresh: () => 'refreshed' },
    slots: {
      inject(name, register) { register() },
      register(options) { entries.set(options.name, options) },
    },
  }
  const window = { __ModuleLoader__: { load({ factory }) { factory(() => ({})).apply(ctx) } } }
  runInNewContext(source, { window })
  assert.equal(entries.get('sidebar.workspaces.header.action').inject().resolveText({ zh: '测试' }), '测试')
  assert.equal(entries.get('shell.overlay').inject().refreshSessions(), 'refreshed')
  assert.match(source, /const Portal = useDocumentPortal\(\)/)
  assert.match(source, /return h\(Portal, null, backdrop\)/)
})
