import { defineTool } from '@deepseek-ai/dsh-tools'
import Schema from '@deepseek-ai/schemastery'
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
  sweepExpiredTrash,
  trashOneSession,
} from './janitor.js'

export const name = 'dsh-session-janitor'
// 严格使用数组声明依赖；sessions 通过 ctx.inject 可选挂接，避免最小化运行模式下阻塞启动
export const inject = ['tools']

export const Config = Schema.object({
  dshHome: Schema.string().description('可选，显式指定 DSH_HOME 目录（留空自动读取 DSH_HOME 或 ~/.dsh）'),
  sessionsDir: Schema.string().description('可选，显式指定会话文件目录（默认 $DSH_HOME/sessions）'),
  trashDir: Schema.string().description('可选，软删除与瘦身备份回收站目录'),
  offloadDir: Schema.string().description('可选，大工具输出外置文本存放目录'),
  dryRun: Schema.boolean()
    .default(true)
    .description('全局安全开关：为 true 时强制只预览不改动磁盘文件；确认无误后改为 false 才允许写入'),
  activeGuardMinutes: Schema.number()
    .default(30)
    .description('活跃保护窗口（分钟）：最近 N 分钟内有写入的会话绝对跳过'),
  trashRetentionDays: Schema.number()
    .default(7)
    .description('回收站保留天数，超过后在下次 prune 时自动物理清除'),
  archivedOlderThanDays: Schema.number()
    .default(30)
    .description('已归档且超过 N 天未动的会话进入 prune 候选'),
  emptyOlderThanDays: Schema.number()
    .default(3)
    .description('仅 0~1 轮的废会话超过 N 天进入 prune 候选'),
  inactiveOlderThanDays: Schema.number()
    .default(90)
    .description('未归档但超过 N 天完全未活跃的会话进入 prune 候选'),
  keepWorkspaces: Schema.array(Schema.string())
    .default([])
    .description('保护工作区白名单（这些路径下的会话不参与自动 prune）'),
  stripAssistantStream: Schema.boolean()
    .default(true)
    .description('瘦身时剥离 assistant/message.data.stream 逐 token 流分片（保留完整正文与 usage）'),
  stripReadMetaLines: Schema.boolean()
    .default(true)
    .description('瘦身时清理 tool/result.data.meta.lines 双份冗余行数组'),
  offloadThresholdBytes: Schema.number()
    .default(20480)
    .description('单条 tool/result 文本超过该字节数时外置到外部 txt（默认 20 KiB）'),
  keepHeadChars: Schema.number().default(400).description('外置存根保留的头部字符数'),
  keepTailChars: Schema.number().default(200).description('外置存根保留的尾部字符数'),
})

function fmtMB(bytes) {
  return `${(bytes / 1048576).toFixed(2)} MiB`
}

function escapeCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

async function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function collectActiveSessionIds(sessionsSvc, recentlyDisposedAt) {
  const ids = new Set()
  if (sessionsSvc && typeof sessionsSvc.list === 'function') {
    try {
      for (const item of sessionsSvc.list()) {
        if (typeof item === 'string' && item) ids.add(item)
        else if (item && typeof item.id === 'string') ids.add(item.id)
      }
    } catch {
      // ignore runtime listing errors
    }
  }
  const now = Date.now()
  for (const [id, ts] of recentlyDisposedAt.entries()) {
    if (now - ts < 60_000) ids.add(id)
    else recentlyDisposedAt.delete(id)
  }
  return ids
}

export function apply(ctx, rawConfig = {}) {
  const config = buildJanitorConfig(rawConfig)
  const log = ctx.logger?.(name) ?? console
  const recentlyDisposedAt = new Map()
  // 未声明 inject 时禁止直接读取 ctx.sessions，只能在 ctx.inject 回调内部访问
  let liveSessionsSvc = null

  if (typeof ctx.inject === 'function') {
    ctx.inject(['sessions'], (sCtx) => {
      liveSessionsSvc = sCtx.sessions
      sCtx.effect?.(() => () => {
        if (liveSessionsSvc === sCtx.sessions) liveSessionsSvc = null
      })
    })
  }

  if (typeof ctx.on === 'function') {
    try {
      const d1 = ctx.on('session/disposed', (session) => {
        if (session?.id) recentlyDisposedAt.set(String(session.id), Date.now())
      })
      const d2 = ctx.on('api-session/removed', (sessionId) => {
        if (sessionId) recentlyDisposedAt.set(String(sessionId), Date.now())
      })
      ctx.effect?.(() => () => {
        if (typeof d1 === 'function') d1()
        if (typeof d2 === 'function') d2()
        recentlyDisposedAt.clear()
      })
    } catch {
      // event hooks optional on older runtimes
    }
  }

  const getProtectedIds = () => collectActiveSessionIds(liveSessionsSvc, recentlyDisposedAt)
  const changed = (sessionId) => {
    try { ctx.emit('session-persistence/flush', [sessionId]) }
    catch (error) { log.warn(`回收站变更后索引通知失败：${error}`) }
  }
  async function moveOne(sessionId, displayTitle) {
    const trashPath = await trashOneSession(sessionId, config, {
      persistence: ctx.get('sessionPersistence'), displayTitle,
      isActive: id => !liveSessionsSvc || !!liveSessionsSvc.get(id) || getProtectedIds().has(id),
    })
    changed(sessionId)
    return trashPath
  }
  async function restore(bucketName, sessionId) {
    const result = bucketName ? await restoreTrashBucket(bucketName, config) : await restoreFromTrash(sessionId, config)
    changed(result.sessionId)
    return result
  }

  // 1. 扫描会话磁盘占用与可回收空间
  ctx.tools.register(
    defineTool({
      name: 'janitor_scan',
      description:
        '只读扫描 DSH 会话存储占用（兼容 .jsonl 与 .jsonl.zstd），统计可无损回收的 stream 分片、read 冗余行与大载荷体积，以及可清理候选会话。',
      parameters: {
        topN: {
          type: 'integer',
          description: '展示体积最大的前 N 条会话，默认 10，最多 30。',
        },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const topN = Math.max(1, Math.min(30, Number(args?.topN) || 10))
        const [{ items, skipped }, trashSnap] = await Promise.all([
          scanSessions(config, getProtectedIds()),
          listTrashEntries(config),
        ])
        const totalDisk = items.reduce((s, i) => s + i.sizeBytes, 0)
        const totalStream = items.reduce((s, i) => s + i.streamBytes, 0)
        const totalMeta = items.reduce((s, i) => s + i.metaLinesBytes, 0)
        const totalOffload = items.reduce((s, i) => s + i.offloadableToolBytes, 0)
        const pruneCandidates = selectPruneCandidates(items, config)

        const lines = [
          `### DSH Session Janitor 扫描报告`,
          '',
          `- **会话目录**：\`${config.sessionsDir}\``,
          `- **全局模式**：${config.dryRun ? '`dryRun: true`（仅预览，安全锁定）' : '`dryRun: false`（允许执行写入）'}`,
          `- **会话总数**：${items.length} 条（总磁盘占用 **${fmtMB(totalDisk)}**，其中 ${items.filter((i) => i.archived).length} 条已归档，${items.filter((i) => i.isProtectedActive).length} 条受活跃锁保护）`,
          `- **可无损瘦身估算（未压缩字节）**：总计约 **${fmtMB(totalStream + totalMeta + totalOffload)}**`,
          `  - \`assistant/message.data.stream\`：${fmtMB(totalStream)}`,
          `  - \`tool/result.data.meta.lines\`：${fmtMB(totalMeta)}`,
          `  - 超过 ${(config.slim.offloadThresholdBytes / 1024).toFixed(0)} KiB 的大工具返回：${fmtMB(totalOffload)}`,
          `- **符合 Prune 软删条件**：${pruneCandidates.length} 条`,
          `- **回收站**：${trashSnap.count} 条备份（占用 **${fmtMB(trashSnap.totalBytes)}**，保留 ${trashSnap.retentionDays} 天，路径 \`${trashSnap.trashDir}\`）`,
        ]

        if (skipped.length > 0) {
          lines.push(`- **跳过文件**：${skipped.length} 个（首个原因：${skipped[0].reason}）`)
        }

        if (items.length > 0) {
          lines.push(
            '',
            `#### 体积 Top ${Math.min(topN, items.length)} 会话`,
            '',
            '| Session ID | 标题 | 磁盘占用 | 轮数 | 状态 | 可瘦身估算 |',
            '| --- | --- | --- | --- | --- | --- |',
            ...items.slice(0, topN).map((i) => {
              const slimEst = i.streamBytes + i.metaLinesBytes + i.offloadableToolBytes
              const stateTags = [
                i.isProtectedActive ? '活跃保护' : '可处理',
                i.archived ? '已归档' : '',
                i.isZstd ? 'zstd' : 'jsonl',
              ]
                .filter(Boolean)
                .join('/')
              return `| \`${escapeCell(i.sessionId)}\` | ${escapeCell(i.title.slice(0, 28))} | ${fmtMB(i.sizeBytes)} | ${i.turnCount} | ${stateTags} | ${fmtMB(slimEst)} |`
            }),
          )
        }
        return lines.join('\n')
      },
    }),
  )

  // 2. 会话无损瘦身
  ctx.tools.register(
    defineTool({
      name: 'janitor_slim',
      description:
        '对非活跃会话执行无损瘦身（剥离逐 token stream 分片、去重 read meta.lines、外置超长工具文本），严格保持 seq 与事件行数不变，覆盖前自动备份到回收站。默认仅预览，需传 apply: true 且配置 dryRun: false 才落盘。',
      parameters: {
        sessionId: {
          type: 'string',
          description: '可选，指定单个会话 ID；留空则按体积从大到小批量处理非活跃会话。',
        },
        limit: {
          type: 'integer',
          description: '批量处理的最大会话数，默认 10，最多 50。',
        },
        apply: {
          type: 'boolean',
          description: '是否实际落盘修改（默认 false 仅预览；若配置中 dryRun: true 仍强制仅预览）。',
        },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const protectedIds = getProtectedIds()
        const limit = Math.max(1, Math.min(50, Number(args?.limit) || 10))
        const { items } = await scanSessions(config, protectedIds)
        const targets = args?.sessionId
          ? items.filter((i) => i.sessionId === String(args.sessionId).trim())
          : items.filter((i) => !i.isProtectedActive).slice(0, limit)

        if (targets.length === 0) {
          return args?.sessionId
            ? `未找到会话 \`${args.sessionId}\`（或不在会话目录中）。`
            : '当前没有可瘦身的非活跃会话。'
        }

        const reports = []
        const errors = []
        for (const item of targets) {
          try {
            const report = await slimSessionFile(item.filePath, config, {
              apply: Boolean(args?.apply),
              activeSessionIds: protectedIds,
            })
            reports.push(report)
          } catch (err) {
            errors.push(`${item.sessionId}: ${err instanceof Error ? err.message : String(err)}`)
          }
        }

        const totalSaved = reports.reduce((s, r) => s + r.savedDiskBytes, 0)
        const actuallyApplied = reports.filter((r) => r.applied).length
        const lines = [
          `### Session Slim 报告（${actuallyApplied > 0 ? '已落盘执行' : '预览模式 Dry-Run'}）`,
          '',
          `- **处理条数**：${reports.length} 条（实际写入 ${actuallyApplied} 条）`,
          `- **预计/实际节省磁盘**：**${fmtMB(totalSaved)}**`,
        ]
        if (config.dryRun && args?.apply) {
          lines.push(
            `- **提示**：插件配置当前为 \`dryRun: true\`，已阻止写入。请先在 \`cordis.patch.yml\` 中将 \`dryRun\` 改为 \`false\` 后再执行。`,
          )
        }
        if (reports.length > 0) {
          lines.push(
            '',
            '| Session ID | 原体积 | 瘦身后 | 节省 | 剥离 stream / meta / 外置 | 已写入 |',
            '| --- | --- | --- | --- | --- | --- |',
            ...reports.map(
              (r) =>
                `| \`${escapeCell(r.sessionId)}\` | ${fmtMB(r.beforeDiskBytes)} | ${fmtMB(r.afterDiskBytes)} | ${fmtMB(r.savedDiskBytes)} | ${r.strippedStreams} / ${r.strippedMetaLines} / ${r.offloadedBlocks} | ${r.applied ? '是' : '否'} |`,
            ),
          )
        }
        if (errors.length > 0) {
          lines.push('', '#### 跳过 / 错误', ...errors.map((e) => `- ${e}`))
        }
        return lines.join('\n')
      },
    }),
  )

  // 3. 软删除会话移入回收站
  ctx.tools.register(
    defineTool({
      name: 'janitor_prune',
      description:
        '按规则或指定 sessionIds 将旧/废/已归档会话移入回收站（保留 trashRetentionDays 天，支持 janitor_restore 原路恢复）。默认仅预览。',
      parameters: {
        sessionIds: {
          type: 'array',
          items: { type: 'string' },
          description: '可选，显式指定要软删的会话 ID 列表；留空则按配置的老化与归档规则筛选。',
        },
        apply: {
          type: 'boolean',
          description: '是否实际执行移入回收站（默认 false 仅预览；受全局 dryRun 配置约束）。',
        },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const shouldApply = Boolean(args?.apply) && !config.dryRun
        if (shouldApply && Array.isArray(args.sessionIds) && args.sessionIds.length === 1 && ctx.get('sessionPersistence')?.reserveDeletion) {
          const [id] = args.sessionIds
          await moveOne(id)
          return `已将会话 \`${id}\` 放入回收站，保留 ${config.trashRetentionDays} 天。`
        }
        const protectedIds = getProtectedIds()
        const { items } = await scanSessions(config, protectedIds)
        const candidates = selectPruneCandidates(items, config, { sessionIds: args?.sessionIds })

        const moved = []
        let swept = []
        if (shouldApply) {
          for (const item of candidates) {
            const trashPath = await moveSessionToTrash(item, config)
            moved.push({ sessionId: item.sessionId, trashPath })
          }
          swept = await sweepExpiredTrash(config)
        }

        const lines = [
          `### Session Prune 报告（${shouldApply ? '已移入回收站' : '预览模式 Dry-Run'}）`,
          '',
          `- **命中候选**：${candidates.length} 条`,
          `- **已移入回收站**：${moved.length} 条（保留 ${config.trashRetentionDays} 天）`,
        ]
        if (swept.length > 0) {
          lines.push(`- **已物理清除过期回收站条目**：${swept.length} 个`)
        }
        if (config.dryRun && args?.apply) {
          lines.push(
            `- **提示**：插件配置当前为 \`dryRun: true\`，已阻止移动文件。请先确认候选列表并在配置中设 \`dryRun: false\`。`,
          )
        }
        if (moved.length > 0) {
          lines.push(
            `- **索引提示**：SQLite 查询索引未暴露删除接口；若侧边栏仍残留已移除条目，重启一次 DSH 即可收敛。`,
          )
        }
        if (candidates.length > 0) {
          lines.push(
            '',
            '| Session ID | 标题 | 体积 | 轮数 | 已归档 | 最后修改 |',
            '| --- | --- | --- | --- | --- | --- |',
            ...candidates.slice(0, 30).map(
              (c) =>
                `| \`${escapeCell(c.sessionId)}\` | ${escapeCell(c.title.slice(0, 26))} | ${fmtMB(c.sizeBytes)} | ${c.turnCount} | ${c.archived ? '是' : '否'} | ${new Date(c.mtimeMs).toISOString().slice(0, 10)} |`,
            ),
          )
        }
        return lines.join('\n')
      },
    }),
  )

  // 4. 查看回收站条目列表
  ctx.tools.register(
    defineTool({
      name: 'janitor_trash_list',
      description: '查看 dsh-session-janitor 回收站中的所有备份记录（包含已软删除会话与瘦身前原文件备份、体积、时间与剩余保留天数）。',
      parameters: {
        kind: {
          type: 'string',
          description: '可选过滤类型："all"（默认）、"deleted-session" 或 "slim-backup"。',
        },
        limit: {
          type: 'integer',
          description: '最多返回条数，默认 30，最多 100。',
        },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const snap = await listTrashEntries(config)
        const limit = Math.max(1, Math.min(100, Number(args?.limit) || 30))
        const kindFilter = args?.kind && args.kind !== 'all' ? String(args.kind) : null
        const entries = snap.entries.filter((e) => (!kindFilter ? true : e.kind === kindFilter))

        const lines = [
          `### 会话回收站（共 ${snap.count} 条，占用 ${fmtMB(snap.totalBytes)}）`,
          '',
          `- **目录**：\`${snap.trashDir}\``,
          `- **保留周期**：${snap.retentionDays} 天`,
        ]

        if (entries.length === 0) {
          lines.push('', '当前回收站为空（或无匹配类型的备份）。')
          return lines.join('\n')
        }

        lines.push(
          '',
          '| 类型 | Session ID | 标题 | 体积 | 备份时间 | 剩余天数 | 备份目录 |',
          '| --- | --- | --- | --- | --- | --- | --- |',
          ...entries.slice(0, limit).map((e) => {
            const kindLabel = e.kind === 'slim-backup' ? '瘦身备份' : '已删除'
            const dt = new Date(e.timestamp).toISOString().replace('T', ' ').slice(0, 16)
            const remain = e.expired ? '已过期' : `${e.remainingDays} 天`
            return `| ${kindLabel} | \`${escapeCell(e.sessionId)}\` | ${escapeCell(e.title.slice(0, 26))} | ${fmtMB(e.sizeBytes)} | ${dt} | ${remain} | \`${escapeCell(e.bucketName)}\` |`
          }),
        )
        return lines.join('\n')
      },
    }),
  )

  // 5. 从回收站恢复
  ctx.tools.register(
    defineTool({
      name: 'janitor_restore',
      description: '从 dsh-session-janitor 回收站按 sessionId 或精确 bucketName 原路恢复被软删除或瘦身前备份的会话文件。',
      parameters: {
        sessionId: {
          type: 'string',
          description: '可选（与 bucketName 二选一），要恢复的会话 ID（恢复该会话最新一次备份）。',
        },
        bucketName: {
          type: 'string',
          description: '可选（与 sessionId 二选一），回收站中精确的备份目录名（可由 janitor_trash_list 获取）。',
        },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const bucketName = String(args?.bucketName || '').trim()
        const sid = String(args?.sessionId || '').trim()
        if (!bucketName && !sid) throw new Error('必须提供 sessionId 或 bucketName')
        const res = await restore(bucketName, sid)
        return [
          `已从回收站恢复会话 \`${res.sessionId}\`（备份类型：\`${res.kind}\`）`,
          `- 恢复路径：\`${res.restoredPath}\``,
          ...(res.restoredProjCache ? [`- 投影缓存已同步恢复：\`${res.restoredProjCache}\``] : []),
          ...(res.kind === 'deleted-session'
            ? ['- 提示：若左侧会话列表未立即显示该会话，重启一次 DSH 让索引重新加载即可。']
            : []),
        ].join('\n')
      },
    }),
  )

  // 6. 注册 Web 回收站前端所需的受鉴权 HTTP API
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      const dispose = webCtx.webServer.register({
        kind: 'prefix',
        path: '/api/dsh-session-janitor',
        auth: 'required',
        handler: async (req, res) => {
          try {
            const url = new URL(req.url || '/', 'http://127.0.0.1')
            const pathname = url.pathname

            const buildTrashPayload = async () => {
              const snap = await listTrashEntries(config)
              return { ...snap, dryRun: config.dryRun }
            }

            if (req.method === 'GET' && pathname === '/api/dsh-session-janitor/trash') {
              sendJson(res, 200, { ok: true, data: await buildTrashPayload() })
              return
            }

            if (req.method === 'POST' && pathname === '/api/dsh-session-janitor/trash/move') {
              if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '') || req.headers['sec-fetch-site'] === 'cross-site') {
                return sendJson(res, 403, { ok: false, error: '请求来源或格式不受支持。' })
              }
              const body = await readJsonBody(req, 8192)
              try {
                await moveOne(body?.sessionId, body?.displayTitle)
              } catch (error) {
                return sendJson(res, 409, { ok: false, error: error.message })
              }
              return sendJson(res, 200, { ok: true, data: { trash: await buildTrashPayload() } })
            }

            if (req.method === 'POST' && pathname === '/api/dsh-session-janitor/trash/restore') {
              const body = await readJsonBody(req)
              const bucketName = String(body?.bucketName || '').trim()
              const sessionId = String(body?.sessionId || '').trim()
              if (!bucketName && !sessionId) {
                sendJson(res, 400, { ok: false, error: '缺少 bucketName 或 sessionId' })
                return
              }
              const restored = await restore(bucketName, sessionId)
              sendJson(res, 200, { ok: true, data: { restored, trash: await buildTrashPayload() } })
              return
            }

            if (req.method === 'POST' && pathname === '/api/dsh-session-janitor/trash/delete') {
              const body = await readJsonBody(req)
              const bucketName = String(body?.bucketName || '').trim()
              if (!bucketName) {
                sendJson(res, 400, { ok: false, error: '缺少 bucketName' })
                return
              }
              const deleted = await deleteTrashBucket(bucketName, config)
              sendJson(res, 200, { ok: true, data: { deleted, trash: await buildTrashPayload() } })
              return
            }

            if (req.method === 'POST' && pathname === '/api/dsh-session-janitor/trash/sweep') {
              const removed = await sweepExpiredTrash(config)
              sendJson(res, 200, { ok: true, data: { removed, trash: await buildTrashPayload() } })
              return
            }

            if (req.method === 'POST' && pathname === '/api/dsh-session-janitor/trash/empty') {
              const summary = await emptyTrash(config)
              sendJson(res, 200, { ok: true, data: { summary, trash: await buildTrashPayload() } })
              return
            }

            sendJson(res, 404, { ok: false, error: 'Not Found' })
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        },
      })

      if (typeof dispose === 'function') {
        webCtx.effect?.(() => dispose)
      }
    })
  }

  log.info(`[${name}] loaded (sessionsDir=${config.sessionsDir}, dryRun=${config.dryRun})`)
}
