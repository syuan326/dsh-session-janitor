import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { runInNewContext } from 'node:vm'
import { buildJanitorConfig, listTrashEntries, restoreFromTrash, trashOneSession } from './janitor.js'

test('move one: require matching locked log, preserve unrelated sessions and expired trash', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'janitor-move-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const config = buildJanitorConfig({ dshHome: root, dryRun: false })
  const id = 'test-session-1'
  const dir = path.join(config.sessionsDir, 'project', id)
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'session.v4.jsonl.zstd')
  const unrelated = path.join(config.sessionsDir, 'other.jsonl')
  const expired = path.join(config.trashDir, 'deleted_old_other')
  await fs.mkdir(expired, { recursive: true })
  await fs.utimes(expired, 1, 1)
  await fs.writeFile(unrelated, 'other')
  await fs.writeFile(file, 'opaque log')
  let held = false
  const snapshot = { header: { id }, location: { kind: 'jsonl', path: file } }
  const persistence = {
    async reserveDeletion(target) {
      assert.equal(target, id)
      assert.equal(held, false)
      held = true
      return { release() { held = false } }
    },
    async stat() { assert.ok(held); return snapshot },
  }
  const options = { persistence, displayTitle: 'Target', isActive: () => false }
  await assert.rejects(trashOneSession('../other', config, options), /无效/)
  await assert.rejects(trashOneSession(id, { ...config, dryRun: true }, options), /预览/)
  await assert.rejects(trashOneSession(id, config, { ...options, isActive: () => true }), /使用/)
  await assert.rejects(trashOneSession(id, config, options), /保护期/)
  assert.equal(held, false)
  await fs.utimes(file, 1, 1)
  snapshot.header.id = 'other'
  await assert.rejects(trashOneSession(id, config, options), /未找到/)
  snapshot.header.id = id
  await assert.rejects(trashOneSession(id, config, { ...options, isActive: () => held }), /使用/)
  assert.equal(await fs.readFile(file, 'utf8'), 'opaque log')
  await trashOneSession(id, config, options)
  assert.equal(held, false)
  await assert.rejects(fs.stat(file), { code: 'ENOENT' })
  const trash = await listTrashEntries(config)
  assert.equal(trash.count, 2)
  assert.equal(trash.entries[0].title, 'Target')
  assert.equal(await fs.readFile(unrelated, 'utf8'), 'other')
  await restoreFromTrash(id, config)
  assert.equal(await fs.readFile(file, 'utf8'), 'opaque log')
})

test('session menu keeps clicked identity, respects access, cancel and dryRun, refreshes after success', async () => {
  const source = await fs.readFile(new URL('./client.js', import.meta.url), 'utf8')
  let provider, allowed = true, confirm = false, refreshed = 0, opened = false
  const requests = [], notices = []
  const sharedTrash = { dryRun: true, retentionDays: 14 }
  const register = runInNewContext(source.slice(source.indexOf('function registerTrashMenu'), source.indexOf('function TrashModalOverlay')) + '\nregisterTrashMenu', {
    PLUGIN_ID: 'janitor', sharedTrash,
    window: { confirm(text) { assert.match(text, /目标.*\n.*14/); return confirm } },
    postTrashApi: async (endpoint, body) => requests.push([endpoint, body.sessionId]),
    setModalOpen: (open, deleted) => { opened = open && deleted },
  })
  register({
    locale: { resolveText: text => text.zh },
    sessions: { async refresh() { refreshed++ } },
    slots: { inject() {} }, effect: fn => fn(),
    remoteAccess: { source: () => ({ getSnapshot: () => allowed }) },
    contextMenus: { register(value) { provider = value }, notify(...args) { notices.push(args) } },
  })
  assert.equal(provider.target, 'session')
  const row = { sessionId: 'only-this', displayTitle: '目标' }
  const [action] = provider.resolve(row)
  assert.equal(action.label, '放入回收站')
  row.sessionId = 'other'
  await action.run()
  assert.match(notices.at(-1)[0], /预览/)
  sharedTrash.dryRun = false
  await action.run()
  allowed = false
  confirm = true
  assert.equal(provider.resolve(row).length, 0)
  await action.run()
  assert.equal(requests.length, 0)
  allowed = true
  await Promise.all([action.run(), action.run()])
  assert.deepEqual(requests, [['/trash/move', 'only-this']])
  assert.equal(refreshed, 1)
  notices.at(-1)[2].run()
  assert.equal(opened, true)
})
