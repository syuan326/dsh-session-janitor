import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const interval = 60000

function setup(hidden = false) {
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { hidden })
  const navigator = { onLine: true }
  const requests = []
  const timers = new Set()
  let now = 1000
  const { start, open } = runInNewContext(`
    const API_BASE = ''
    let sharedTrash = {}
    function notifyAll() {}
    let modalOpen = false
    ${source.slice(source.indexOf('function setModalOpen'), source.indexOf('async function postTrashApi'))}
    ;({ start: startPolling, open: setModalOpen })`, {
    window, document, navigator, AbortController,
    Date: { now: () => now },
    setTimeout(fn, ms) { const id = { fn, ms }; timers.add(id); return id },
    clearTimeout(id) { timers.delete(id) },
    fetch: (_, { signal }) => new Promise((resolve, reject) => {
      requests.push({ signal, resolve, reject })
      signal.addEventListener('abort', () => reject(signal.reason))
    }),
  })
  const dispose = start()
  return {
    requests, timers, dispose, open,
    advance(ms) { now += ms },
    visible(value) { document.hidden = !value; document.dispatchEvent(new Event('visibilitychange')) },
    online(value) { navigator.onLine = value; window.dispatchEvent(new Event(value ? 'online' : 'offline')) },
    focus() { window.dispatchEvent(new Event('focus')) },
    async reply(data = {}) {
      requests.at(-1).resolve({ ok: true, json: async () => ({ ok: true, data }) })
      await new Promise(setImmediate)
    },
    tick(ms) {
      assert.equal(timers.size, 1)
      const [timer] = timers
      assert.equal(timer.ms, ms)
      timers.delete(timer)
      now += ms
      timer.fn()
    },
  }
}

test('visibility, focus, reconnect, single flight and disposal', async () => {
  assert.match(source, /ctx.effect\(startPolling\)/)
  assert.doesNotMatch(source, /setInterval\(/)
  const app = setup(true)
  assert.equal(app.requests.length, 0)
  app.visible(true)
  const count = app.requests.length
  app.focus()
  assert.equal(app.requests.length, count)
  await app.reply()
  app.focus()
  assert.equal(app.requests.length, count)
  app.tick(interval)
  app.online(false)
  assert.equal(app.requests.at(-1).signal.aborted, true)
  assert.equal(app.timers.size, 0)
  app.online(true)
  assert.equal(app.requests.length, count + 2)
  app.dispose()
  assert.equal(app.requests.at(-1).signal.aborted, true)
  app.visible(false); app.visible(true); app.focus()
  await new Promise(setImmediate)
  assert.equal(app.timers.size, 0)
  assert.equal(app.requests.length, count + 2)
})

test('brief background and focus keep deadline; opening bypasses it without duplicate requests', async () => {
  const app = setup()
  await app.reply()
  app.visible(false)
  app.advance(12000)
  app.visible(true)
  app.focus()
  assert.equal(app.requests.length, 1)
  app.tick(interval - 12000)
  await app.reply()
  app.open(true)
  assert.equal(app.requests.length, 3)
  app.open(false); app.open(true)
  assert.equal(app.requests.length, 3)
  await app.reply()
  app.visible(false)
  app.advance(interval + 1)
  app.visible(true)
  assert.equal(app.requests.length, 4)
  app.dispose()
})

test('timeout and failures back off, success restores cadence', async () => {
  const app = setup()
  app.tick(15000)
  await new Promise(setImmediate)
  app.focus()
  app.visible(false); app.visible(true)
  app.tick(interval * 2)
  app.requests.at(-1).reject(new Error('network'))
  await new Promise(setImmediate)
  app.tick(interval * 4)
  await app.reply()
  app.tick(interval)
  await app.reply()
  app.visible(false)
  assert.equal(app.timers.size, 0)
  app.dispose()
  assert.equal(app.timers.size, 0)
})
