import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const utf8Bytes = (s) => Buffer.byteLength(s, 'utf8')
const OFFLOAD_PREFIX = '[Offloaded by dsh-session-janitor:'
const ZSTD_MAGIC = 0xfd2fb528

function zstdOptions() {
  const checksum = zlib.constants?.ZSTD_c_checksumFlag
  return checksum === undefined ? undefined : { params: { [checksum]: 1 } }
}

/**
 * 扫描级联的 Zstandard 帧（DSH 0.3 会话日志由 header 帧 + 多个事件批次帧拼接）。
 * Node 的 zstdDecompressSync 只解压第一帧，必须逐帧解压后拼接。
 */
function scanZstdFrames(buffer) {
  const frames = []
  let offset = 0

  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) {
      throw new Error(`corrupt zstd session log: invalid frame magic at byte ${offset}`)
    }
    offset += 4

    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) {
      throw new Error(`corrupt zstd session log: reserved frame-header bit at byte ${offset - 1}`)
    }

    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0
      ? (singleSegment ? 1 : 0)
      : 1 << contentSizeFlag
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start }
    offset += remainingHeaderBytes

    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) {
        throw new Error(`corrupt zstd session log: reserved block type at byte ${offset - 3}`)
      }
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) return { frames, tornStart: start }
      offset += payloadBytes
      if (lastBlock) break
    }

    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start }
      offset += 4
    }
    frames.push({ start, end: offset })
  }

  return { frames }
}

function decodeZstdSession(buffer) {
  if (typeof zlib.zstdDecompressSync !== 'function') {
    throw new Error('当前 Node.js 运行时不支持 zlib.zstdDecompressSync')
  }
  const { frames, tornStart } = scanZstdFrames(buffer)
  if (frames.length === 0) {
    throw new Error('zstd 会话日志为空或缺少 header 帧')
  }
  if (tornStart !== undefined) {
    throw new Error(`zstd 会话日志存在不完整尾帧（byte ${tornStart}），请先由 DSH 自行修复后再瘦身`)
  }
  const parts = frames.map((f) => zlib.zstdDecompressSync(buffer.subarray(f.start, f.end)))
  return Buffer.concat(parts)
}

function encodeZstdSession(text) {
  if (typeof zlib.zstdCompressSync !== 'function') {
    throw new Error('当前 Node.js 运行时不支持 zlib.zstdCompressSync，跳过写回 .zstd 文件')
  }
  const newline = text.indexOf('\n')
  const headerText = newline === -1 ? `${text}\n` : `${text.slice(0, newline)}\n`
  const bodyText = newline === -1 ? '' : text.slice(newline + 1)
  const options = zstdOptions()
  const headerFrame = zlib.zstdCompressSync(Buffer.from(headerText, 'utf8'), options)
  if (!bodyText) return headerFrame
  const bodyFrame = zlib.zstdCompressSync(Buffer.from(bodyText, 'utf8'), options)
  // DSH 要求第一帧必须且仅包含 header 行，其余事件独立成帧
  return Buffer.concat([headerFrame, bodyFrame])
}

export function resolveDshHome(config = {}) {
  return path.resolve(config?.dshHome || process.env.DSH_HOME || path.join(os.homedir(), '.dsh'))
}

export function buildJanitorConfig(raw = {}) {
  const dshHome = resolveDshHome(raw)
  return {
    dshHome,
    sessionsDir: raw.sessionsDir ? path.resolve(raw.sessionsDir) : path.join(dshHome, 'sessions'),
    trashDir: raw.trashDir
      ? path.resolve(raw.trashDir)
      : path.join(dshHome, 'storages', 'dsh-session-janitor-trash'),
    offloadDir: raw.offloadDir
      ? path.resolve(raw.offloadDir)
      : path.join(dshHome, 'storages', 'dsh-session-janitor-offloaded'),
    workspaceJsonPath: raw.workspaceJsonPath
      ? path.resolve(raw.workspaceJsonPath)
      : path.join(dshHome, 'storages', 'workspace.json'),
    projCacheDir: raw.projCacheDir
      ? path.resolve(raw.projCacheDir)
      : path.join(dshHome, 'storages', 'session_projcache', 'sessions'),
    dryRun: raw.dryRun !== false,
    activeGuardMinutes: Math.max(1, Number(raw.activeGuardMinutes) || 30),
    trashRetentionDays: Math.max(1, Number(raw.trashRetentionDays) || 7),
    prune: {
      archivedOlderThanDays: Math.max(0, Number(raw.archivedOlderThanDays ?? raw.prune?.archivedOlderThanDays ?? 30)),
      emptyOlderThanDays: Math.max(0, Number(raw.emptyOlderThanDays ?? raw.prune?.emptyOlderThanDays ?? 3)),
      inactiveOlderThanDays: Math.max(1, Number(raw.inactiveOlderThanDays ?? raw.prune?.inactiveOlderThanDays ?? 90)),
      keepWorkspaces: Array.isArray(raw.keepWorkspaces ?? raw.prune?.keepWorkspaces)
        ? [...new Set((raw.keepWorkspaces ?? raw.prune?.keepWorkspaces).map((x) => String(x || '').trim()).filter(Boolean))]
        : [],
    },
    slim: {
      enabled: raw.slimEnabled !== false && raw.slim?.enabled !== false,
      stripAssistantStream: raw.stripAssistantStream !== false && raw.slim?.stripAssistantStream !== false,
      stripReadMetaLines: raw.stripReadMetaLines !== false && raw.slim?.stripReadMetaLines !== false,
      offloadThresholdBytes: Math.max(
        2048,
        Number(raw.offloadThresholdBytes ?? raw.slim?.offloadThresholdBytes ?? 20480),
      ),
      keepHeadChars: Math.max(64, Number(raw.keepHeadChars ?? raw.slim?.keepHeadChars ?? 400)),
      keepTailChars: Math.max(0, Number(raw.keepTailChars ?? raw.slim?.keepTailChars ?? 200)),
    },
  }
}

async function readWorkspaceIndex(workspaceJsonPath) {
  const archived = new Set()
  const workspacePaths = new Map()
  try {
    const raw = await fs.readFile(workspaceJsonPath, 'utf8')
    const wsJson = JSON.parse(raw)
    if (!wsJson || typeof wsJson !== 'object') return { archived, workspacePaths }

    // A v3 member's cwd may differ from every directory in its workspace.
    const tables = wsJson.tables ?? wsJson
    for (const ws of Object.values(tables.workspaces ?? {})) {
      if (!Array.isArray(ws?.sessionIds)) continue
      const resources = tables.environments?.[ws.defaultEnvironmentId]?.resources
      const dirs = Array.isArray(resources)
        ? resources.filter(r => r?.kind === 'dir').map(r => r.path) : [ws.path]
      const paths = dirs.filter(dir => typeof dir === 'string' && dir)
      for (const id of ws.sessionIds) workspacePaths.set(id, paths)
    }

    const lists = [
      wsJson.archivedSessions,
      wsJson.archived,
      wsJson.global?.archivedSessionIds,
    ]
    for (const item of lists) {
      if (Array.isArray(item)) {
        for (const id of item) {
          if (typeof id === 'string' && id) archived.add(id)
        }
      } else if (item && typeof item === 'object') {
        for (const [id, val] of Object.entries(item)) {
          if (val) archived.add(id)
        }
      }
    }

    const sessions = wsJson.sessions || wsJson.sessionWorkspaces || wsJson.sessionMap
    if (Array.isArray(sessions)) {
      for (const s of sessions) {
        const id = s?.id || s?.sessionId
        if (id && s?.archived === true) archived.add(id)
      }
    } else if (sessions && typeof sessions === 'object') {
      for (const [id, val] of Object.entries(sessions)) {
        if (val && typeof val === 'object' && val.archived === true) archived.add(id)
      }
    }
  } catch {
    // workspace.json absent or unreadable
  }
  return { archived, workspacePaths }
}

export async function readArchivedSessionIds(workspaceJsonPath) {
  return (await readWorkspaceIndex(workspaceJsonPath)).archived
}

async function listSessionFiles(rootDir, maxDepth = 4) {
  const results = []
  async function walk(dir, depth) {
    if (depth > maxDepth) return
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(full, depth + 1)
      } else if (entry.isFile() && /\.jsonl(?:\.zstd)?$/i.test(entry.name)) {
        results.push(full)
      }
    }
  }
  await walk(rootDir, 0)
  return results
}

async function readSessionText(filePath) {
  const isZstd = /\.zstd$/i.test(filePath)
  if (!isZstd) {
    return { isZstd: false, text: await fs.readFile(filePath, 'utf8') }
  }
  if (typeof zlib.zstdDecompressSync !== 'function') {
    return { isZstd: true, text: null, warning: '当前 Node.js 运行时不支持 zlib.zstdDecompressSync' }
  }
  const buf = await fs.readFile(filePath)
  return { isZstd: true, text: decodeZstdSession(buf).toString('utf8') }
}

async function writeSessionText(targetPath, text, isZstd) {
  if (!isZstd) {
    await fs.writeFile(targetPath, text, 'utf8')
    return utf8Bytes(text)
  }
  const compressed = encodeZstdSession(text)
  await fs.writeFile(targetPath, compressed)
  return compressed.length
}

function buildOffloadStub(originalBytes, offloadFile, text, headChars, tailChars) {
  const kb = (originalBytes / 1024).toFixed(1)
  const head = text.slice(0, headChars)
  const tail = tailChars > 0 && text.length > headChars + tailChars ? text.slice(-tailChars) : ''
  return [
    `${OFFLOAD_PREFIX} ${kb} KB -> ${offloadFile}]`,
    '--- HEAD ---',
    head,
    ...(tail ? ['--- TAIL ---', tail] : []),
  ].join('\n')
}

export async function scanSessions(config, activeSessionIds = new Set()) {
  const [files, { archived: archivedSet, workspacePaths }] = await Promise.all([
    listSessionFiles(config.sessionsDir),
    readWorkspaceIndex(config.workspaceJsonPath),
  ])
  const guardMs = config.activeGuardMinutes * 60_000
  const now = Date.now()
  const items = []
  const skipped = []

  for (const filePath of files) {
    let stat
    try {
      stat = await fs.stat(filePath)
    } catch {
      continue
    }

    let decoded
    try {
      decoded = await readSessionText(filePath)
    } catch (err) {
      skipped.push({ filePath, reason: err instanceof Error ? err.message : String(err) })
      continue
    }

    if (decoded.text === null) {
      skipped.push({ filePath, reason: decoded.warning || '无法解码会话文件' })
      continue
    }

    const lines = decoded.text.split(/\r?\n/).filter((l) => l.length > 0)
    if (lines.length === 0) continue

    let header
    try {
      header = JSON.parse(lines[0])
      if (header?.type !== 'session' || typeof header.id !== 'string') continue
    } catch {
      continue
    }

    let turnCount = 0
    let title = ''
    let streamBytes = 0
    let metaLinesBytes = 0
    let offloadableToolBytes = 0

    for (let i = 1; i < lines.length; i++) {
      let ev
      try {
        ev = JSON.parse(lines[i])
      } catch {
        continue
      }
      if (!ev || typeof ev !== 'object') continue
      if (ev.type === 'turn/start') turnCount += 1
      if (ev.type === 'session/title' && typeof ev.data?.title === 'string' && ev.data.title.trim()) {
        title = ev.data.title.trim()
      }
      if (ev.type === 'assistant/message' && Array.isArray(ev.data?.stream)) {
        streamBytes += utf8Bytes(JSON.stringify(ev.data.stream))
      }
      if (ev.type === 'tool/result' && ev.data) {
        if (Array.isArray(ev.data.meta?.lines)) {
          metaLinesBytes += utf8Bytes(JSON.stringify(ev.data.meta.lines))
        }
        const parts = ev.data.message?.content
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (part?.type !== 'text' || typeof part.text !== 'string') continue
            if (part.text.startsWith(OFFLOAD_PREFIX)) continue
            const b = utf8Bytes(part.text)
            if (b >= config.slim.offloadThresholdBytes) {
              offloadableToolBytes += b
            }
          }
        }
      }
    }

    const isProtectedActive = activeSessionIds.has(header.id) || now - stat.mtimeMs < guardMs
    items.push({
      filePath,
      isZstd: decoded.isZstd,
      sessionId: header.id,
      version: Number(header.version) || 0,
      title: title || header.id,
      cwd: String(header.cwd || ''),
      workspacePaths: workspacePaths.get(header.id) ?? [],
      origin: String(header.origin || ''),
      archived: archivedSet.has(header.id),
      createdAt: Number(header.createdAt) || stat.birthtimeMs || stat.mtimeMs,
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      uncompressedBytes: utf8Bytes(decoded.text),
      lineCount: lines.length,
      turnCount,
      streamBytes,
      metaLinesBytes,
      offloadableToolBytes,
      isProtectedActive,
    })
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes)
  return { items, skipped }
}

export async function slimSessionFile(filePath, config, opts = {}) {
  const activeSessionIds = opts.activeSessionIds ?? new Set()
  const stat = await fs.stat(filePath)
  const decoded = await readSessionText(filePath)
  if (decoded.text === null) {
    throw new Error(decoded.warning || `Unable to decode ${filePath}`)
  }

  const rawLines = decoded.text.split(/\r?\n/).filter((l) => l.length > 0)
  if (rawLines.length === 0) {
    throw new Error(`Empty session file: ${filePath}`)
  }

  const header = JSON.parse(rawLines[0])
  if (header?.type !== 'session' || typeof header.id !== 'string') {
    throw new Error(`Invalid session header in ${filePath}`)
  }

  const guardMs = config.activeGuardMinutes * 60_000
  if (activeSessionIds.has(header.id) || Date.now() - stat.mtimeMs < guardMs) {
    throw new Error(`Refusing to slim active/recent session: ${header.id}`)
  }

  let strippedStreams = 0
  let strippedMetaLines = 0
  let offloadedBlocks = 0
  let sessionTitle = ''
  const pendingOffloads = []
  const outputLines = [rawLines[0]]

  for (let i = 1; i < rawLines.length; i++) {
    const line = rawLines[i]
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      outputLines.push(line)
      continue
    }

    if (ev?.type === 'session/title' && typeof ev.data?.title === 'string' && ev.data.title.trim()) {
      sessionTitle = ev.data.title.trim()
    }

    let mutated = false

    // 1. 剥离 assistant/message 中体积最大的逐 token stream 数组（完整保留 message 与 usage）
    if (
      config.slim.stripAssistantStream &&
      ev?.type === 'assistant/message' &&
      Array.isArray(ev.data?.stream)
    ) {
      delete ev.data.stream
      strippedStreams += 1
      mutated = true
    }

    // 2. 清理 tool/result 中的双份冗余 meta.lines 及超长正文外置
    if (ev?.type === 'tool/result' && ev.data) {
      if (config.slim.stripReadMetaLines && Array.isArray(ev.data.meta?.lines)) {
        delete ev.data.meta.lines
        strippedMetaLines += 1
        mutated = true
      }

      const parts = ev.data.message?.content
      if (Array.isArray(parts)) {
        for (let idx = 0; idx < parts.length; idx++) {
          const part = parts[idx]
          if (part?.type !== 'text' || typeof part.text !== 'string') continue
          if (part.text.startsWith(OFFLOAD_PREFIX)) continue

          const bytes = utf8Bytes(part.text)
          if (bytes >= config.slim.offloadThresholdBytes) {
            const seqLabel = typeof ev.seq === 'number' ? `seq_${ev.seq}` : `line_${i}`
            const offloadPath = path.join(config.offloadDir, header.id, `${seqLabel}_part_${idx}.txt`)
            pendingOffloads.push({ targetPath: offloadPath, content: part.text })
            part.text = buildOffloadStub(
              bytes,
              offloadPath,
              part.text,
              config.slim.keepHeadChars,
              config.slim.keepTailChars,
            )
            offloadedBlocks += 1
            mutated = true
          }
        }
      }
    }

    outputLines.push(mutated ? JSON.stringify(ev) : line)
  }

  const nextText = `${outputLines.join('\n')}\n`
  const beforeUncompressedBytes = utf8Bytes(decoded.text)
  const afterUncompressedBytes = utf8Bytes(nextText)
  const beforeDiskBytes = stat.size
  const hasChange = strippedStreams > 0 || strippedMetaLines > 0 || offloadedBlocks > 0
  const shouldApply = Boolean(opts.apply) && !config.dryRun && hasChange && afterUncompressedBytes < beforeUncompressedBytes

  let afterDiskBytes = decoded.isZstd
    ? Math.round((beforeDiskBytes * afterUncompressedBytes) / Math.max(1, beforeUncompressedBytes))
    : afterUncompressedBytes
  let backupPath = ''

  if (shouldApply) {
    if (outputLines.length !== rawLines.length) {
      throw new Error(`Line count mismatch during slim: ${rawLines.length} -> ${outputLines.length}`)
    }

    for (const item of pendingOffloads) {
      await fs.mkdir(path.dirname(item.targetPath), { recursive: true })
      await fs.writeFile(item.targetPath, item.content, 'utf8')
    }

    // 保留 zstd 扩展名，保证临时文件的读回校验走解压分支
    const tmpPath = `${filePath}.janitor.${process.pid}.tmp${decoded.isZstd ? '.zstd' : ''}`
    try {
      afterDiskBytes = await writeSessionText(tmpPath, nextText, decoded.isZstd)
      // 读回临时文件验证首尾行可解析与行数一致
      const verify = await readSessionText(tmpPath)
      const verifyLines = (verify.text || '').split(/\r?\n/).filter((l) => l.length > 0)
      if (verifyLines.length !== rawLines.length) {
        throw new Error(`Verify line count mismatch: ${verifyLines.length} !== ${rawLines.length}`)
      }
      JSON.parse(verifyLines[0])
      JSON.parse(verifyLines[verifyLines.length - 1])
      if (decoded.isZstd) {
        // DSH 读取 zstd 会话时要求第一帧只包含 header 行
        const verifyBuf = await fs.readFile(tmpPath)
        const { frames: verifyFrames } = scanZstdFrames(verifyBuf)
        const firstPlain = zlib.zstdDecompressSync(
          verifyBuf.subarray(verifyFrames[0].start, verifyFrames[0].end),
        )
        if (firstPlain.length === 0 || firstPlain.indexOf(0x0a) !== firstPlain.length - 1) {
          throw new Error('Verify failed: first zstd frame is not exactly one header line')
        }
      }

      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const backupDir = path.join(config.trashDir, `slim-backup_${stamp}_${header.id}`)
      await fs.mkdir(backupDir, { recursive: true })
      backupPath = path.join(backupDir, path.basename(filePath))
      await fs.copyFile(filePath, backupPath)
      await fs.writeFile(
        path.join(backupDir, 'manifest.json'),
        JSON.stringify(
          {
            kind: 'slim-backup',
            sessionId: header.id,
            title: sessionTitle || header.id,
            cwd: String(header.cwd || ''),
            originalPath: filePath,
            beforeDiskBytes,
            afterDiskBytes,
            createdAt: Date.now(),
          },
          null,
          2,
        ),
        'utf8',
      )

      await fs.rename(tmpPath, filePath)
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => {})
      throw err
    }
  }

  return {
    sessionId: header.id,
    filePath,
    isZstd: decoded.isZstd,
    applied: shouldApply,
    beforeDiskBytes,
    afterDiskBytes,
    savedDiskBytes: Math.max(0, beforeDiskBytes - afterDiskBytes),
    beforeUncompressedBytes,
    afterUncompressedBytes,
    strippedStreams,
    strippedMetaLines,
    offloadedBlocks,
    backupPath: backupPath || undefined,
  }
}

// Point lookup only. Never fall back to the age-based prune rules on a missing id.
export async function trashOneSession(sessionId, config, { persistence, isActive, displayTitle }) {
  if (typeof sessionId !== 'string' || !/^[\w-][\w.-]{0,159}$/.test(sessionId)) throw new Error('无效的会话 ID')
  if (config.dryRun) throw new Error('回收站处于仅预览模式，请先在插件设置中关闭 dryRun。')
  if (!persistence?.reserveDeletion) throw new Error('当前存储服务不支持安全移动会话。')
  const checkActive = () => {
    if (isActive(sessionId)) throw new Error('会话仍在使用或刚刚关闭，请切换到其他会话，稍后再试。')
  }
  checkActive()
  // Only use the write lease. The native delete operation would destroy history.
  const lease = await persistence.reserveDeletion(sessionId)
  try {
    const snapshot = await persistence.stat(sessionId)
    if (!snapshot || snapshot.header.id !== sessionId) throw new Error('未找到该会话，请刷新会话列表。')
    if (snapshot.location?.kind !== 'jsonl') throw new Error('仅支持已保存的 JSONL 会话。')
    const filePath = snapshot.location.path
    const root = await fs.realpath(config.sessionsDir)
    const relative = path.relative(root, await fs.realpath(filePath))
    const stat = await fs.lstat(filePath)
    if (!stat.isFile() || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !/\.jsonl(?:\.zstd)?$/.test(filePath)) {
      throw new Error('会话文件不在受管目录内。')
    }
    if (/^session\.v\d+\.jsonl/.test(path.basename(filePath))) {
      const logs = (await fs.readdir(path.dirname(filePath))).filter(n => /^session\.v\d+\.jsonl(?:\.zstd)?$/.test(n))
      if (logs.length !== 1) throw new Error('该会话有多个版本的日志，未移动任何文件。')
    }
    const remaining = stat.mtimeMs + config.activeGuardMinutes * 60_000 - Date.now()
    if (remaining > 0) throw new Error(`会话刚有更新，仍在保护期内，请约 ${Math.ceil(remaining / 60_000)} 分钟后再试。`)
    checkActive()
    return await moveSessionToTrash({
      sessionId, filePath, cwd: snapshot.header.cwd || '',
      title: typeof displayTitle === 'string' && displayTitle.trim() ? displayTitle.trim().slice(0, 512) : sessionId,
    }, config)
  } finally {
    await lease.release()
  }
}

export async function moveSessionToTrash(item, config) {
  if (item.isProtectedActive) {
    throw new Error(`Session ${item.sessionId} is active or within guard window`)
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const bucketDir = path.join(config.trashDir, `deleted_${stamp}_${item.sessionId}`)
  await fs.mkdir(config.trashDir, { recursive: true })
  await fs.mkdir(bucketDir, { mode: 0o700 })

  // Persist the restore instructions before moving the only copy of the log.
  const projPath = path.join(config.projCacheDir, `${item.sessionId}.json`)
  const manifestPath = path.join(bucketDir, 'manifest.json')
  const cache = await fs.lstat(projPath).catch(() => null)
  try {
    await fs.writeFile(manifestPath, JSON.stringify({
      kind: 'deleted-session', sessionId: item.sessionId, title: item.title,
      originalPath: item.filePath, projCacheOriginal: cache?.isFile() ? projPath : null,
      cwd: item.cwd, movedAt: Date.now(),
    }, null, 2), { flag: 'wx', flush: true })
    await fs.rename(item.filePath, path.join(bucketDir, path.basename(item.filePath)))
  } catch (error) {
    await fs.unlink(manifestPath).catch(() => {})
    await fs.rmdir(bucketDir).catch(() => {})
    throw error
  }
  if (cache?.isFile()) await fs.rename(projPath, path.join(bucketDir, `${item.sessionId}.projcache.json`)).catch(() => {})
  return bucketDir
}

async function getDirSizeBytes(dirPath) {
  let total = 0
  const entries = await fs.readdir(dirPath, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      total += await getDirSizeBytes(full)
    } else if (entry.isFile()) {
      const st = await fs.stat(full).catch(() => null)
      if (st) total += st.size
    }
  }
  return total
}

function assertSafeBucketName(bucketName) {
  const name = String(bucketName || '').trim()
  if (!name || name !== path.basename(name) || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new Error(`非法的回收站目录名：${bucketName}`)
  }
  return name
}

function resolveBucketDir(bucketName, config) {
  const safeName = assertSafeBucketName(bucketName)
  const trashRoot = path.resolve(config.trashDir)
  const bucketDir = path.resolve(trashRoot, safeName)
  if (path.dirname(bucketDir) !== trashRoot) {
    throw new Error(`非法的回收站路径：${bucketName}`)
  }
  return { safeName, bucketDir }
}

export async function listTrashEntries(config) {
  const trashRoot = path.resolve(config.trashDir)
  const dirents = await fs.readdir(trashRoot, { withFileTypes: true }).catch(() => [])
  const retentionMs = config.trashRetentionDays * 86_400_000
  const now = Date.now()
  const entries = []

  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue
    const bucketName = dirent.name
    const bucketDir = path.join(trashRoot, bucketName)
    const stat = await fs.stat(bucketDir).catch(() => null)
    if (!stat) continue

    let manifest = null
    try {
      manifest = JSON.parse(await fs.readFile(path.join(bucketDir, 'manifest.json'), 'utf8'))
    } catch {
      // ignore invalid manifest
    }

    const sizeBytes = await getDirSizeBytes(bucketDir)
    const fallbackKind = bucketName.startsWith('slim-backup_') ? 'slim-backup' : 'deleted-session'
    const fallbackSessionId = bucketName.replace(/^(?:deleted|slim-backup)_[^_]+_/, '')
    const timestamp = Number(manifest?.movedAt ?? manifest?.createdAt ?? stat.mtimeMs)
    const expiresAt = timestamp + retentionMs
    const remainingMs = Math.max(0, expiresAt - now)

    entries.push({
      bucketName,
      kind: manifest?.kind || fallbackKind,
      sessionId: String(manifest?.sessionId || fallbackSessionId || bucketName),
      title: String(manifest?.title || manifest?.sessionId || fallbackSessionId || bucketName),
      cwd: String(manifest?.cwd || ''),
      originalPath: String(manifest?.originalPath || ''),
      hasProjCache: Boolean(manifest?.projCacheOriginal),
      beforeDiskBytes: Number.isFinite(Number(manifest?.beforeDiskBytes)) ? Number(manifest.beforeDiskBytes) : null,
      afterDiskBytes: Number.isFinite(Number(manifest?.afterDiskBytes)) ? Number(manifest.afterDiskBytes) : null,
      sizeBytes,
      timestamp,
      expiresAt,
      remainingDays: +(remainingMs / 86_400_000).toFixed(1),
      expired: now > expiresAt,
    })
  }

  entries.sort((a, b) => b.timestamp - a.timestamp || b.bucketName.localeCompare(a.bucketName))
  const totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0)

  return {
    trashDir: trashRoot,
    retentionDays: config.trashRetentionDays,
    count: entries.length,
    totalBytes,
    entries,
  }
}

export async function restoreTrashBucket(bucketName, config) {
  const { safeName, bucketDir } = resolveBucketDir(bucketName, config)
  const manifestPath = path.join(bucketDir, 'manifest.json')
  let manifest
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
  } catch {
    throw new Error(`回收站条目 ${safeName} 缺少或损坏 manifest.json`)
  }
  if (!manifest?.originalPath) {
    throw new Error(`回收站条目 ${safeName} 缺少 originalPath`)
  }

  const sessionId = String(manifest.sessionId || '')
  const savedFile = path.join(bucketDir, path.basename(manifest.originalPath))
  await fs.mkdir(path.dirname(manifest.originalPath), { recursive: true })
  // Restoring an old trash entry must not overwrite a resumed conversation.
  const mode = manifest.kind === 'deleted-session' ? fs.constants.COPYFILE_EXCL : 0
  try {
    await fs.copyFile(savedFile, manifest.originalPath, mode)
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('该会话已存在，未覆盖现有记录。')
    throw error
  }

  let restoredProjCache = null
  if (manifest.projCacheOriginal && sessionId) {
    const savedProj = path.join(bucketDir, `${sessionId}.projcache.json`)
    try {
      await fs.mkdir(path.dirname(manifest.projCacheOriginal), { recursive: true })
      await fs.copyFile(savedProj, manifest.projCacheOriginal, mode)
      restoredProjCache = manifest.projCacheOriginal
    } catch {
      // ignore missing projcache backup
    }
  }

  return {
    bucketName: safeName,
    sessionId,
    title: String(manifest.title || sessionId),
    kind: manifest.kind || 'deleted-session',
    bucketDir,
    restoredPath: manifest.originalPath,
    restoredProjCache,
  }
}

export async function restoreFromTrash(sessionId, config) {
  const dirs = await fs.readdir(config.trashDir).catch(() => [])
  // 回收站同时存在 slim-backup_* 与 deleted_* 两类目录，按 manifest 时间戳选最新一次操作
  const candidates = []
  for (const d of dirs.filter((name) => name.endsWith(`_${sessionId}`))) {
    const dirPath = path.join(config.trashDir, d)
    const stat = await fs.stat(dirPath).catch(() => null)
    if (!stat) continue
    let ts = stat.mtimeMs
    try {
      const m = JSON.parse(await fs.readFile(path.join(dirPath, 'manifest.json'), 'utf8'))
      ts = Number(m.movedAt ?? m.createdAt ?? ts)
    } catch {
      // fall back to directory mtime
    }
    candidates.push({ dir: d, ts })
  }
  candidates.sort((a, b) => b.ts - a.ts || b.dir.localeCompare(a.dir))
  const matched = candidates[0]?.dir
  if (!matched) {
    throw new Error(`未在回收站中找到会话 ${sessionId} 的备份记录`)
  }

  return restoreTrashBucket(matched, config)
}

export async function deleteTrashBucket(bucketName, config) {
  const { safeName, bucketDir } = resolveBucketDir(bucketName, config)
  const stat = await fs.stat(bucketDir).catch(() => null)
  if (!stat || !stat.isDirectory()) {
    throw new Error(`回收站条目不存在：${safeName}`)
  }
  const freedBytes = await getDirSizeBytes(bucketDir)
  await fs.rm(bucketDir, { recursive: true, force: true })
  return { bucketName: safeName, freedBytes }
}

export async function emptyTrash(config) {
  const snap = await listTrashEntries(config)
  let removedCount = 0
  let freedBytes = 0
  for (const item of snap.entries) {
    const res = await deleteTrashBucket(item.bucketName, config)
    removedCount += 1
    freedBytes += res.freedBytes
  }
  return { removedCount, freedBytes }
}

export async function sweepExpiredTrash(config) {
  const dirs = await fs.readdir(config.trashDir).catch(() => [])
  const expireMs = config.trashRetentionDays * 86_400_000
  const removed = []

  for (const name of dirs) {
    const full = path.join(config.trashDir, name)
    const stat = await fs.stat(full).catch(() => null)
    if (stat && Date.now() - stat.mtimeMs > expireMs) {
      await fs.rm(full, { recursive: true, force: true })
      removed.push(name)
    }
  }
  return removed
}

export function selectPruneCandidates(items, config, opts = {}) {
  const now = Date.now()
  const keepSet = new Set(config.prune.keepWorkspaces.map((w) => path.resolve(w)))
  const explicitIds = Array.isArray(opts.sessionIds) && opts.sessionIds.length > 0 ? new Set(opts.sessionIds) : null

  return items.filter((item) => {
    if (item.isProtectedActive) return false
    if (explicitIds) return explicitIds.has(item.sessionId)
    if (item.cwd && keepSet.has(path.resolve(item.cwd))) return false
    if (item.workspacePaths?.some(dir => keepSet.has(path.resolve(dir)))) return false

    const ageDays = (now - item.mtimeMs) / 86_400_000
    if (item.archived && ageDays >= config.prune.archivedOlderThanDays) return true
    if (item.turnCount <= 1 && ageDays >= config.prune.emptyOlderThanDays) return true
    if (ageDays >= config.prune.inactiveOlderThanDays) return true
    return false
  })
}
