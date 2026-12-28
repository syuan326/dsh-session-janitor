import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import {
  buildJanitorConfig,
  deleteTrashBucket,
  emptyTrash,
  listTrashEntries,
  moveSessionToTrash,
  restoreFromTrash,
  restoreTrashBucket,
  scanSessions,
  selectPruneCandidates,
  slimSessionFile,
} from './janitor.js'

function makeSampleV4Lines(sessionId) {
  const bigText = 'A'.repeat(12000) + 'MIDDLE' + 'Z'.repeat(12000)
  return [
    JSON.stringify({
      type: 'session',
      version: 4,
      id: sessionId,
      createdAt: Date.now() - 40 * 86_400_000,
      cwd: '/root/dsh/work-space',
    }),
    JSON.stringify({ type: 'turn/start', seq: 1, time: Date.now(), data: { turn: 1 } }),
    JSON.stringify({ type: 'session/title', seq: 2, time: Date.now(), data: { title: '测试会话' } }),
    JSON.stringify({
      type: 'assistant/message',
      seq: 3,
      time: Date.now(),
      data: {
        turn: 1,
        step: 1,
        message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] },
        usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
        stream: Array.from({ length: 80 }, (_, i) => ({ type: 'chunk', index: i, text: 'x'.repeat(20) })),
      },
    }),
    JSON.stringify({
      type: 'tool/result',
      seq: 4,
      time: Date.now(),
      data: {
        turn: 1,
        step: 1,
        message: { role: 'tool', content: [{ type: 'text', text: bigText }] },
        meta: {
          path: '/tmp/foo.txt',
          lines: Array.from({ length: 100 }, (_, i) => ({ number: i + 1, text: 'line ' + i })),
        },
      },
    }),
  ].join('\n') + '\n'
}

test('dsh-session-janitor: scan, slim (jsonl + zstd), prune & restore', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-janitor-test-'))
  const sessionsDir = path.join(root, 'sessions')
  const storagesDir = path.join(root, 'storages')
  const projCacheDir = path.join(storagesDir, 'session_projcache', 'sessions')
  await fs.mkdir(sessionsDir, { recursive: true })
  await fs.mkdir(projCacheDir, { recursive: true })

  const s1 = 'session-test-plain-001'
  const s2 = 'session-test-zstd-002'
  const s1Path = path.join(sessionsDir, `${s1}.jsonl`)
  const s2Path = path.join(sessionsDir, `${s2}.jsonl.zstd`)

  await fs.writeFile(s1Path, makeSampleV4Lines(s1), 'utf8')
  await fs.writeFile(path.join(projCacheDir, `${s1}.json`), JSON.stringify({ id: s1 }), 'utf8')
  await fs.writeFile(
    path.join(storagesDir, 'workspace.json'),
    JSON.stringify({ global: { archivedSessionIds: [s1] }, tables: {
      workspaces: { ws: { defaultEnvironmentId: 'env', sessionIds: [s1] } },
      environments: { env: { resources: [{ kind: 'dir', path: '/main' }, { kind: 'dir', path: '/secondary' }] } },
    } }),
    'utf8',
  )

  const oldTime = new Date(Date.now() - 40 * 86_400_000)
  await fs.utimes(s1Path, oldTime, oldTime)

  const hasZstd = typeof zlib.zstdCompressSync === 'function' && typeof zlib.zstdDecompressSync === 'function'
  if (hasZstd) {
    // 对齐 DSH 0.3：header 单独成帧 + 事件批次各自成帧的级联 zstd 容器
    const sample = makeSampleV4Lines(s2)
    const newline = sample.indexOf('\n')
    const headerFrame = zlib.zstdCompressSync(Buffer.from(sample.slice(0, newline + 1), 'utf8'))
    const bodyFrame = zlib.zstdCompressSync(Buffer.from(sample.slice(newline + 1), 'utf8'))
    await fs.writeFile(s2Path, Buffer.concat([headerFrame, bodyFrame]))
    await fs.utimes(s2Path, oldTime, oldTime)
  }

  const config = buildJanitorConfig({
    dshHome: root,
    dryRun: false,
    activeGuardMinutes: 5,
    offloadThresholdBytes: 10000,
  })

  // 1. 活跃锁验证
  const { items: lockedScan } = await scanSessions(config, new Set([s1]))
  const lockedS1 = lockedScan.find((x) => x.sessionId === s1)
  assert.equal(lockedS1.isProtectedActive, true)
  assert.equal(lockedS1.archived, true)

  // 2. 正常扫描 + 瘦身
  const { items } = await scanSessions(config, new Set())
  const target = items.find((x) => x.sessionId === s1)
  assert.equal(target.isProtectedActive, false)
  for (const dir of ['/main', '/secondary']) {
    const protectedConfig = buildJanitorConfig({ dshHome: root, keepWorkspaces: [dir] })
    assert.deepEqual(selectPruneCandidates([target], protectedConfig), [])
  }
  assert.ok(target.streamBytes > 0)
  assert.ok(target.metaLinesBytes > 0)
  assert.ok(target.offloadableToolBytes > 20000)

  if (hasZstd) {
    const zstdTarget = items.find((x) => x.sessionId === s2)
    assert.equal(zstdTarget.turnCount, 1)
    assert.equal(zstdTarget.title, '测试会话')
    assert.ok(zstdTarget.streamBytes > 0)
  }

  const slimReport = await slimSessionFile(s1Path, config, { apply: true })
  assert.equal(slimReport.applied, true)
  assert.equal(slimReport.strippedStreams, 1)
  assert.equal(slimReport.strippedMetaLines, 1)
  assert.equal(slimReport.offloadedBlocks, 1)
  assert.ok(slimReport.savedDiskBytes > 20000)

  // 验证行数与 seq 未破坏
  const afterLines = (await fs.readFile(s1Path, 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(afterLines.length, 5)
  assert.equal(afterLines[3].seq, 3)
  assert.equal(afterLines[3].data.stream, undefined)
  assert.equal(afterLines[3].data.usage.totalTokens, 120)
  assert.equal(afterLines[4].data.meta.lines, undefined)
  assert.match(afterLines[4].data.message.content[0].text, /^\[Offloaded by dsh-session-janitor:/)

  // 3. zstd 兼容瘦身验证
  if (hasZstd) {
    const zstdReport = await slimSessionFile(s2Path, config, { apply: true })
    assert.equal(zstdReport.applied, true)
    assert.equal(zstdReport.isZstd, true)
    const raw = await fs.readFile(s2Path)
    let offset = 0
    const plains = []
    while (offset < raw.length) {
      const next = raw.indexOf(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), offset + 1)
      const end = next === -1 ? raw.length : next
      plains.push(zlib.zstdDecompressSync(raw.subarray(offset, end)).toString('utf8'))
      offset = end
    }
    assert.equal(plains[0].trim().split('\n').length, 1)
    assert.equal(plains.join('').trim().split('\n').length, 5)
  }

  // 4. Prune + Restore 验证
  const { items: afterSlimItems } = await scanSessions(config, new Set())
  // slim 后 mtime 会更新为当前时间，重新调回 40 天前以验证 prune
  await fs.utimes(s1Path, oldTime, oldTime)
  const { items: pruneItems } = await scanSessions(config, new Set())
  const candidates = selectPruneCandidates(pruneItems, config)
  assert.ok(candidates.some((c) => c.sessionId === s1))

  const itemToTrash = candidates.find((c) => c.sessionId === s1)
  await moveSessionToTrash(itemToTrash, config)
  await assert.rejects(() => fs.stat(s1Path))
  await assert.rejects(() => fs.stat(path.join(projCacheDir, `${s1}.json`)))

  // 5. 回收站列表、按 bucketName 恢复、单条删除与清空验证
  const trashSnap = await listTrashEntries(config)
  assert.ok(trashSnap.count >= 2)
  assert.ok(trashSnap.totalBytes > 0)
  const deletedEntry = trashSnap.entries.find((e) => e.sessionId === s1 && e.kind === 'deleted-session')
  const slimEntry = trashSnap.entries.find((e) => e.sessionId === s1 && e.kind === 'slim-backup')
  assert.ok(deletedEntry)
  assert.ok(slimEntry)
  assert.equal(deletedEntry.hasProjCache, true)
  assert.equal(slimEntry.title, '测试会话')

  const restoredByBucket = await restoreTrashBucket(deletedEntry.bucketName, config)
  assert.equal(restoredByBucket.restoredPath, s1Path)
  await fs.stat(s1Path)
  await fs.stat(path.join(projCacheDir, `${s1}.json`))

  await fs.appendFile(s1Path, 'new content\n')
  await assert.rejects(restoreFromTrash(s1, config), /已存在/)
  assert.match(await fs.readFile(s1Path, 'utf8'), /new content/)

  const delRes = await deleteTrashBucket(slimEntry.bucketName, config)
  assert.equal(delRes.bucketName, slimEntry.bucketName)
  assert.ok(delRes.freedBytes > 0)

  const afterDelSnap = await listTrashEntries(config)
  assert.equal(afterDelSnap.entries.some((e) => e.bucketName === slimEntry.bucketName), false)

  const emptyRes = await emptyTrash(config)
  assert.ok(emptyRes.removedCount >= 1)
  const afterEmptySnap = await listTrashEntries(config)
  assert.equal(afterEmptySnap.count, 0)

  await fs.rm(root, { recursive: true, force: true })
  assert.ok(afterSlimItems.length >= 1)
})
