window.__ModuleLoader__.load({
  id: 'dsh-session-janitor',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo, useRef } = React

    const PLUGIN_ID = 'dsh-session-janitor'
    const STYLE_ID = 'dsh-session-janitor-styles'
    const API_BASE = '/api/dsh-session-janitor'

    const CSS_TEXT = `
:where(button.dsh-jt-trigger) {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: inherit;
  padding: 0;
  background: transparent;
  border: none;
  cursor: pointer;
}

.dsh-jt-count {
  position: absolute;
  top: 0;
  right: 0;
  min-width: 13px;
  padding: 0 2px;
  box-sizing: border-box;
  border-radius: 999px;
  background: var(--dsw-alias-brand-primary, Highlight);
  color: var(--dsw-alias-label-inverse, HighlightText);
  font: 600 9px/13px system-ui;
  text-align: center;
  pointer-events: none;
}

.dsh-jt-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9600;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  font-family: inherit;
}

.dsh-jt-modal {
  --jt-bg: var(--dsw-alias-bg-elevated, var(--dsw-alias-button-elevated-fill, #ffffff));
  --jt-surface: var(--dsw-alias-bg-layer, rgba(127, 127, 127, 0.06));
  --jt-surface-2: var(--dsw-alias-bg-subtle, rgba(127, 127, 127, 0.11));
  --jt-border: var(--dsw-alias-border-l3, var(--dsw-alias-border-default, rgba(127, 127, 127, 0.22)));
  --jt-text: var(--dsw-alias-label-primary, var(--dsw-alias-text-primary, #111827));
  --jt-text-2: var(--dsw-alias-label-secondary, var(--dsw-alias-text-secondary, rgba(107, 114, 128, 0.92)));
  --jt-accent: var(--dsw-alias-brand-primary, #3b82f6);
  --jt-accent-soft: rgba(59, 130, 246, 0.14);
  --jt-danger: #ef4444;
  --jt-danger-soft: rgba(239, 68, 68, 0.14);
  --jt-ok: #10b981;
  --jt-ok-soft: rgba(16, 185, 129, 0.14);
  --jt-warn: #f59e0b;
  --jt-warn-soft: rgba(245, 158, 11, 0.14);

  width: min(760px, 100%);
  max-height: min(82vh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--jt-bg);
  color: var(--jt-text);
  border: 1px solid var(--jt-border);
  border-radius: 16px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}

.dsh-jt-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 14px;
  border-bottom: 1px solid var(--jt-border);
}

.dsh-jt-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.dsh-jt-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dsh-jt-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
}

.dsh-jt-sub {
  font-size: 12px;
  color: var(--jt-text-2);
  word-break: break-all;
}

.dsh-jt-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.dsh-jt-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 20px;
  border-bottom: 1px solid var(--jt-border);
  background: var(--jt-surface);
}

.dsh-jt-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dsh-jt-tab {
  border: 1px solid transparent;
  background: transparent;
  color: var(--jt-text-2);
  padding: 5px 10px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.dsh-jt-tab:hover {
  color: var(--jt-text);
  background: var(--jt-surface-2);
}

.dsh-jt-tab.active {
  color: var(--jt-text);
  background: var(--jt-bg);
  border-color: var(--jt-border);
  font-weight: 600;
}

.dsh-jt-search {
  flex: 1 1 180px;
  max-width: 260px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--jt-border);
  border-radius: 8px;
  background: var(--jt-bg);
  color: var(--jt-text);
  font: inherit;
  font-size: 12.5px;
  outline: none;
}

.dsh-jt-search:focus {
  border-color: var(--jt-accent);
}

.dsh-jt-banner {
  margin: 12px 20px 0;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.dsh-jt-banner.ok {
  background: var(--jt-ok-soft);
  color: var(--jt-ok);
}

.dsh-jt-banner.err {
  background: var(--jt-danger-soft);
  color: var(--jt-danger);
}

.dsh-jt-banner.info {
  background: var(--jt-warn-soft);
  color: var(--jt-warn);
}

.dsh-jt-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 14px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dsh-jt-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border: 1px solid var(--jt-border);
  border-radius: 12px;
  background: var(--jt-surface);
}

@media (max-width: 600px) {
  .dsh-jt-card {
    flex-direction: column;
    align-items: stretch;
  }
}

.dsh-jt-card-main {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.dsh-jt-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.dsh-jt-card-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--jt-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.dsh-jt-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  font-size: 11.5px;
  color: var(--jt-text-2);
}

.dsh-jt-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--jt-surface-2);
  color: var(--jt-text);
  cursor: pointer;
}

.dsh-jt-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.dsh-jt-badge.deleted {
  background: var(--jt-danger-soft);
  color: var(--jt-danger);
}

.dsh-jt-badge.slim {
  background: var(--jt-accent-soft);
  color: var(--jt-accent);
}

.dsh-jt-badge.expired {
  background: var(--jt-warn-soft);
  color: var(--jt-warn);
}

.dsh-jt-badge.neutral {
  background: var(--jt-surface-2);
  color: var(--jt-text-2);
}

.dsh-jt-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.dsh-jt-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--jt-border);
  background: var(--jt-bg);
  color: var(--jt-text);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.14s ease;
}

.dsh-jt-btn:hover:not(:disabled) {
  border-color: var(--jt-accent);
  background: var(--jt-accent-soft);
  color: var(--jt-accent);
}

.dsh-jt-btn.primary {
  background: var(--jt-accent);
  border-color: var(--jt-accent);
  color: #ffffff;
}

.dsh-jt-btn.primary:hover:not(:disabled) {
  opacity: 0.92;
  background: var(--jt-accent);
  color: #ffffff;
}

.dsh-jt-btn.danger:hover:not(:disabled),
.dsh-jt-btn.danger-confirm {
  border-color: var(--jt-danger);
  background: var(--jt-danger-soft);
  color: var(--jt-danger);
}

.dsh-jt-btn.icon-only {
  width: 29px;
  padding: 0;
}

.dsh-jt-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dsh-jt-empty {
  border: 1px dashed var(--jt-border);
  border-radius: 12px;
  padding: 36px 20px;
  text-align: center;
  color: var(--jt-text-2);
  font-size: 13px;
  line-height: 1.7;
}
`

    function ensureStyles() {
      if (typeof document === 'undefined') return () => {}
      let el = document.getElementById(STYLE_ID)
      if (!el) {
        el = document.createElement('style')
        el.id = STYLE_ID
        el.textContent = CSS_TEXT
        document.head.appendChild(el)
      }
      return () => {
        const node = document.getElementById(STYLE_ID)
        if (node) node.remove()
      }
    }

    function fmtSize(bytes) {
      const n = Number(bytes) || 0
      if (n < 1024) return `${n} B`
      if (n < 1048576) return `${(n / 1024).toFixed(1)} KiB`
      return `${(n / 1048576).toFixed(2)} MiB`
    }

    function fmtTime(ms) {
      if (!ms || !Number.isFinite(ms)) return '-'
      const diff = Math.max(0, Date.now() - ms)
      const mins = Math.floor(diff / 60000)
      if (mins < 1) return '刚刚'
      if (mins < 60) return `${mins} 分钟前`
      const hours = Math.floor(mins / 60)
      if (hours < 24) return `${hours} 小时前`
      const days = Math.floor(hours / 24)
      if (days < 30) return `${days} 天前`
      return new Date(ms).toISOString().slice(0, 10)
    }

    // 模块内轻量状态总线：同步侧栏入口徽标与弹窗状态
    let sharedTrash = { count: 0, totalBytes: 0, trashDir: '', entries: [] }
    let modalOpen = false
    const stateListeners = new Set()

    function notifyAll(showDeleted = false) {
      for (const fn of stateListeners) {
        try {
          fn({ trash: sharedTrash, open: modalOpen }, showDeleted)
        } catch {}
      }
    }

    function subscribe(fn) {
      stateListeners.add(fn)
      fn({ trash: sharedTrash, open: modalOpen })
      return () => stateListeners.delete(fn)
    }

    function setModalOpen(next, showDeleted = false) {
      if (modalOpen === next && !showDeleted) return
      modalOpen = next
      notifyAll(showDeleted)
      if (next) {
        refreshTrash().catch(() => {})
      }
    }

    // 每个插件只维护一条请求链，槽位切换不重建轮询。
    let polling = false
    let timer = null
    let pending = null
    let failures = 0

    let nextPollAt = 0

    function resume() {
      if (navigator.onLine === false && pending) {
        pending.controller.abort()
        pending = null
        nextPollAt = 0
      }
      if (pending) return // Keep the in-flight timeout intact.
      clearTimeout(timer)
      if (!polling || document.hidden || navigator.onLine === false) return
      const delay = nextPollAt - Date.now()
      if (delay > 0) timer = setTimeout(resume, delay)
      else refreshTrash().catch(() => {})
    }

    function startPolling() {
      polling = true
      failures = 0
      nextPollAt = 0
      window.addEventListener('focus', resume)
      window.addEventListener('online', resume)
      window.addEventListener('offline', resume)
      document.addEventListener('visibilitychange', resume)
      resume()
      return () => {
        polling = false
        clearTimeout(timer)
        pending?.controller.abort()
        pending = null
        window.removeEventListener('focus', resume)
        window.removeEventListener('online', resume)
        window.removeEventListener('offline', resume)
        document.removeEventListener('visibilitychange', resume)
      }
    }

    async function refreshTrash() {
      if (pending) return pending.promise
      if (!polling || navigator.onLine === false) throw new Error('离线，恢复连接后将自动同步')
      clearTimeout(timer)
      const controller = new AbortController()
      const before = sharedTrash
      const request = { controller }
      pending = request
      timer = setTimeout(() => controller.abort(), 15_000)
      request.promise = fetch(`${API_BASE}/trash`, { credentials: 'same-origin', signal: controller.signal })
        .then(async (resp) => {
          const json = await resp.json().catch(() => null)
          if (!resp.ok || !json?.ok) throw new Error(json?.error || `HTTP ${resp.status}`)
          if (pending !== request) return sharedTrash
          failures = 0
          // 请求期间写操作已返回更新的快照时，忽略旧 GET。
          if (before !== sharedTrash) return sharedTrash
          sharedTrash = json.data
          notifyAll()
          return json.data
        })
        .catch((err) => {
          if (pending === request) failures = Math.min(6, failures + 1)
          throw err
        })
        .finally(() => {
          if (pending !== request) return
          pending = null
          nextPollAt = Date.now() + Math.min(240_000, 60_000 * 2 ** failures)
          resume()
        })
      return request.promise
    }

    async function postTrashApi(endpoint, payload = {}) {
      const resp = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await resp.json().catch(() => null)
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || `HTTP ${resp.status}`)
      }
      if (json.data?.trash) {
        sharedTrash = json.data.trash
        notifyAll()
      }
      return json.data
    }

    const trashPaths = [
      'M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2',
      'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6',
    ]

    function TrashMenuIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, trashPaths.map(d => h('path', { key: d, d })))
    }

    function TrashHeaderAction({ busy, resolveText }) {
      const [badge, setBadge] = useState(() => ({ count: sharedTrash.count, totalBytes: sharedTrash.totalBytes }))
      useEffect(() => subscribe(({ trash: { count, totalBytes } }) => {
        setBadge(prev => prev.count === count && prev.totalBytes === totalBytes ? prev : { count, totalBytes })
      }), [])
      const { count, totalBytes } = badge
      const title = resolveText(count > 0 ? {
        zh: `会话回收站（${count} 条备份，共 ${fmtSize(totalBytes)}）`,
        en: `Session Trash (${count} items, ${fmtSize(totalBytes)})`,
      } : { zh: '打开会话回收站', en: 'Open Session Trash' })
      return h('button', {
        type: 'button', className: 'dsh-jt-trigger', title, 'aria-label': title,
        'aria-haspopup': 'dialog', disabled: busy, onClick: () => setModalOpen(true),
      }, h(TrashMenuIcon), count > 0 && h('span', { className: 'dsh-jt-count', 'aria-hidden': true },
        count > 99 ? '99+' : String(count)))
    }

    function registerTrashMenu(ctx) {
      const key = `${PLUGIN_ID}.move`
      const t = (zh, en) => ctx.locale.resolveText({ zh, en })
      const access = id => ctx.remoteAccess.source('session', id, 'workspace/archiveSession')
      const moving = new Set()
      ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key }, TrashMenuIcon))
      ctx.effect(() => ctx.contextMenus.register({
        id: key, target: 'session', order: 700,
        observe: ({ sessionId }) => [ctx.locale, access(sessionId)],
        resolve: ({ sessionId, displayTitle }) => {
          if (!sessionId || !access(sessionId).getSnapshot()) return []
          return [{
            id: 'move', label: t('放入回收站', 'Move to Trash'), icon: { key },
            afterContent: true, danger: true, disabled: moving.has(sessionId),
            run: async () => {
              if (moving.has(sessionId) || !access(sessionId).getSnapshot()) return
              const title = displayTitle?.trim().replace(/\s+/g, ' ') || sessionId
              const name = title.length > 80 ? `${title.slice(0, 79)}…` : title
              moving.add(sessionId)
              try {
                const trash = sharedTrash.dryRun === undefined ? await refreshTrash() : sharedTrash
                if (trash.dryRun) {
                  ctx.contextMenus.notify(t('仅预览模式，请先在插件设置中关闭 dryRun。', 'Turn off dryRun in plugin settings first.'), false)
                  return
                }
                const days = trash.retentionDays
                if (!window.confirm(t(`将「${name}」放入回收站？\n可在 ${days} 天内从会话回收站恢复。`,
                  `Move “${name}” to Trash?\nYou can restore it from Trash within ${days} days.`))) return
                await postTrashApi('/trash/move', { sessionId, displayTitle: title.slice(0, 512) })
                ctx.contextMenus.notify(t('已放入回收站', 'Moved to Trash'), true, {
                  label: t('查看回收站', 'View Trash'), run: () => setModalOpen(true, true),
                  failureLabel: t('无法打开回收站', 'Could not open Trash'),
                })
                await ctx.sessions.refresh().catch(() => ctx.contextMenus.notify(t('已移入，请刷新会话列表。', 'Moved. Refresh the session list.'), false))
              } catch (error) {
                ctx.contextMenus.notify(t(`未能放入回收站：${error.message}`, `Could not move to Trash: ${error.message}`), false)
              } finally {
                moving.delete(sessionId)
              }
            },
          }]
        },
      }))
    }

    function TrashModalOverlay({ refreshSessions, useDocumentPortal }) {
      const Portal = useDocumentPortal()
      const [snap, setSnap] = useState(() => ({ trash: sharedTrash, open: modalOpen }))
      const [filterKind, setFilterKind] = useState('all')
      const [keyword, setKeyword] = useState('')
      const [busyKey, setBusyKey] = useState('')
      const [confirmDeleteKey, setConfirmDeleteKey] = useState('')
      const [confirmEmpty, setConfirmEmpty] = useState(false)
      const [banner, setBanner] = useState(null)
      const searchRef = useRef(null)

      useEffect(() => subscribe((next, showDeleted) => {
        if (showDeleted) {
          setFilterKind('deleted-session')
          setKeyword('')
          setBanner(null)
          setConfirmEmpty(false)
          setConfirmDeleteKey('')
        }
        setSnap(prev => !prev.open && !next.open ? prev : next)
      }), [])

      useEffect(() => {
        if (!snap.open) {
          setConfirmDeleteKey('')
          setConfirmEmpty(false)
          return
        }
        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            setModalOpen(false)
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [snap.open])

      const entries = snap.trash?.entries || []
      const filtered = useMemo(() => {
        const kw = keyword.trim().toLowerCase()
        return entries.filter((item) => {
          if (filterKind !== 'all' && item.kind !== filterKind) return false
          if (!kw) return true
          return (
            String(item.title || '').toLowerCase().includes(kw) ||
            String(item.sessionId || '').toLowerCase().includes(kw) ||
            String(item.cwd || '').toLowerCase().includes(kw) ||
            String(item.bucketName || '').toLowerCase().includes(kw)
          )
        })
      }, [entries, filterKind, keyword])

      const deletedCount = useMemo(
        () => entries.filter((e) => e.kind === 'deleted-session').length,
        [entries],
      )
      const slimCount = useMemo(
        () => entries.filter((e) => e.kind === 'slim-backup').length,
        [entries],
      )
      const expiredCount = useMemo(() => entries.filter((e) => e.expired).length, [entries])

      const handleRefresh = useCallback(async () => {
        setBusyKey('refresh')
        try {
          await refreshTrash()
          setBanner(null)
        } catch (err) {
          setBanner({ type: 'err', text: `刷新失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [])

      const handleRestore = useCallback(async (item) => {
        setBusyKey(`restore:${item.bucketName}`)
        setConfirmDeleteKey('')
        try {
          const data = await postTrashApi('/trash/restore', { bucketName: item.bucketName })
          const r = data?.restored
          let extra = '（已覆盖回原会话文件）'
          if (r?.kind === 'deleted-session') {
            extra = '（回收站中仍保留备份）'
            try { await refreshSessions() } catch { extra = '（备份仍保留，请刷新页面更新列表）' }
          }
          setBanner({
            type: 'ok',
            text: `已恢复「${r?.title || item.title}」→ ${r?.restoredPath || item.originalPath} ${extra}`,
          })
        } catch (err) {
          setBanner({ type: 'err', text: `恢复失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [refreshSessions])

      const handleDelete = useCallback(async (item) => {
        if (confirmDeleteKey !== item.bucketName) {
          setConfirmDeleteKey(item.bucketName)
          return
        }
        setBusyKey(`delete:${item.bucketName}`)
        setConfirmDeleteKey('')
        try {
          const data = await postTrashApi('/trash/delete', { bucketName: item.bucketName })
          setBanner({
            type: 'ok',
            text: `已彻底删除备份「${item.title}」，释放 ${fmtSize(data?.deleted?.freedBytes || 0)}`,
          })
        } catch (err) {
          setBanner({ type: 'err', text: `删除失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [confirmDeleteKey])

      const handleSweep = useCallback(async () => {
        setBusyKey('sweep')
        try {
          const data = await postTrashApi('/trash/sweep')
          const count = data?.removed?.length || 0
          setBanner({
            type: 'ok',
            text: count > 0 ? `已清理 ${count} 条过期回收站备份` : '当前没有已过期的备份条目',
          })
        } catch (err) {
          setBanner({ type: 'err', text: `清理过期失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [])

      const handleEmpty = useCallback(async () => {
        if (!confirmEmpty) {
          setConfirmEmpty(true)
          return
        }
        setBusyKey('empty')
        setConfirmEmpty(false)
        try {
          const data = await postTrashApi('/trash/empty')
          const s = data?.summary || {}
          setBanner({
            type: 'ok',
            text: `已清空回收站：移除 ${s.removedCount || 0} 条备份，释放 ${fmtSize(s.freedBytes || 0)}`,
          })
        } catch (err) {
          setBanner({ type: 'err', text: `清空失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [confirmEmpty])

      const handleCopyId = useCallback((sid) => {
        navigator.clipboard?.writeText(sid).then(() => {
          setBanner({ type: 'ok', text: `已复制会话 ID：${sid}` })
        }).catch(() => {})
      }, [])

      if (!snap.open) return null

      const trash = snap.trash || {}

      const backdrop = h(
        'div',
        {
          className: 'dsh-jt-backdrop',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '会话回收站',
          onMouseDown: (e) => {
            if (e.target === e.currentTarget) setModalOpen(false)
          },
        },
        h(
          'div',
          { className: 'dsh-jt-modal' },
          // Header
          h(
            'div',
            { className: 'dsh-jt-header' },
            h(
              'div',
              { className: 'dsh-jt-title-wrap' },
              h(
                'div',
                { className: 'dsh-jt-title-row' },
                h('h2', { className: 'dsh-jt-title' }, '会话回收站'),
                h('span', { className: 'dsh-jt-badge neutral' }, `${trash.count || 0} 条 · ${fmtSize(trash.totalBytes || 0)}`),
                trash.retentionDays && h('span', { className: 'dsh-jt-badge neutral' }, `保留 ${trash.retentionDays} 天`),
                trash.dryRun && h('span', { className: 'dsh-jt-badge expired' }, 'dryRun 预览锁定'),
              ),
              h('div', { className: 'dsh-jt-sub' }, trash.trashDir || '$DSH_HOME/storages/dsh-session-janitor-trash'),
            ),
            h(
              'div',
              { className: 'dsh-jt-header-actions' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-jt-btn',
                  disabled: Boolean(busyKey),
                  onClick: handleRefresh,
                },
                busyKey === 'refresh' ? '刷新中…' : '刷新',
              ),
              expiredCount > 0 &&
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-jt-btn',
                    disabled: Boolean(busyKey),
                    onClick: handleSweep,
                  },
                  `清理过期 (${expiredCount})`,
                ),
              entries.length > 0 &&
                h(
                  'button',
                  {
                    type: 'button',
                    className: `dsh-jt-btn ${confirmEmpty ? 'danger-confirm' : 'danger'}`,
                    disabled: Boolean(busyKey),
                    onClick: handleEmpty,
                    onBlur: () => setConfirmEmpty(false),
                  },
                  confirmEmpty ? '再次点击确认清空' : '清空',
                ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-jt-btn icon-only',
                  title: '关闭 (Esc)',
                  'aria-label': '关闭',
                  onClick: () => setModalOpen(false),
                },
                '✕',
              ),
            ),
          ),

          // Toolbar
          h(
            'div',
            { className: 'dsh-jt-toolbar' },
            h(
              'div',
              { className: 'dsh-jt-tabs' },
              h(
                'button',
                {
                  type: 'button',
                  className: `dsh-jt-tab${filterKind === 'all' ? ' active' : ''}`,
                  onClick: () => setFilterKind('all'),
                },
                `全部 (${entries.length})`,
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: `dsh-jt-tab${filterKind === 'deleted-session' ? ' active' : ''}`,
                  onClick: () => setFilterKind('deleted-session'),
                },
                `已删除 (${deletedCount})`,
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: `dsh-jt-tab${filterKind === 'slim-backup' ? ' active' : ''}`,
                  onClick: () => setFilterKind('slim-backup'),
                },
                `瘦身备份 (${slimCount})`,
              ),
            ),
            h('input', {
              ref: searchRef,
              type: 'search',
              className: 'dsh-jt-search',
              placeholder: '筛选标题 / Session ID / 工作区…',
              value: keyword,
              onChange: (e) => setKeyword(e.target.value),
            }),
          ),

          // Banner
          banner &&
            h(
              'div',
              { className: `dsh-jt-banner ${banner.type}` },
              h('span', null, banner.text),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-jt-btn icon-only',
                  style: { height: '22px', width: '22px' },
                  onClick: () => setBanner(null),
                },
                '✕',
              ),
            ),

          // Body
          h(
            'div',
            { className: 'dsh-jt-body' },
            filtered.length === 0
              ? h(
                  'div',
                  { className: 'dsh-jt-empty' },
                  entries.length === 0
                    ? h(
                        React.Fragment,
                        null,
                        h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, '回收站当前为空'),
                        h(
                          'div',
                          null,
                          '点击会话右侧的「…」→「放入回收站」，就能在这里找到并恢复会话。瘦身前的备份也会保存在这里。',
                        ),
                        trash.dryRun &&
                          h(
                            'div',
                            { style: { marginTop: '6px', color: 'var(--jt-warn)' } },
                            '提示：当前插件配置 dryRun 为 true（仅预览），将配置改为 dryRun: false 后执行的瘦身或软删才会写入回收站。',
                          ),
                      )
                    : '没有符合当前筛选条件的备份条目。',
                )
              : filtered.map((item) => {
                  const isSlim = item.kind === 'slim-backup'
                  const restoring = busyKey === `restore:${item.bucketName}`
                  const deleting = busyKey === `delete:${item.bucketName}`
                  const confirmingDel = confirmDeleteKey === item.bucketName
                  return h(
                    'div',
                    { key: item.bucketName, className: 'dsh-jt-card' },
                    h(
                      'div',
                      { className: 'dsh-jt-card-main' },
                      h(
                        'div',
                        { className: 'dsh-jt-card-top' },
                        h(
                          'span',
                          { className: `dsh-jt-badge ${isSlim ? 'slim' : 'deleted'}` },
                          isSlim ? '瘦身备份' : '已删除',
                        ),
                        item.expired && h('span', { className: 'dsh-jt-badge expired' }, '已过期'),
                        item.hasProjCache && h('span', { className: 'dsh-jt-badge neutral' }, '含投影缓存'),
                        h('span', { className: 'dsh-jt-card-title', title: item.title }, item.title),
                      ),
                      h(
                        'div',
                        { className: 'dsh-jt-meta' },
                        h(
                          'span',
                          {
                            className: 'dsh-jt-code',
                            title: '点击复制完整 Session ID',
                            onClick: () => handleCopyId(item.sessionId),
                          },
                          item.sessionId,
                        ),
                        h('span', null, `体积：${fmtSize(item.sizeBytes)}`),
                        h('span', { title: new Date(item.timestamp).toLocaleString() }, `备份于：${fmtTime(item.timestamp)}`),
                        h('span', null, item.expired ? '待清理' : `剩余 ${item.remainingDays} 天`),
                        item.cwd && h('span', { title: item.cwd }, `工作区：${item.cwd}`),
                      ),
                    ),
                    h(
                      'div',
                      { className: 'dsh-jt-card-actions' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-jt-btn primary',
                          disabled: Boolean(busyKey),
                          onClick: () => handleRestore(item),
                        },
                        restoring ? '恢复中…' : '恢复',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: `dsh-jt-btn ${confirmingDel ? 'danger-confirm' : 'danger'}`,
                          disabled: Boolean(busyKey),
                          onClick: () => handleDelete(item),
                          onBlur: () => {
                            if (confirmingDel) setConfirmDeleteKey('')
                          },
                        },
                        deleting ? '删除中…' : confirmingDel ? '确认删除?' : '彻底删除',
                      ),
                    ),
                  )
                }),
          ),
        ),
      )
      // The mobile drawer sits above shell.overlay, regardless of its children's z-index.
      return h(Portal, null, backdrop)
    }

    exports.name = PLUGIN_ID
    exports.inject = ['slots', 'sessions']
    exports.apply = function apply(ctx) {
      ctx.inject(['contextMenus', 'locale', 'remoteAccess'], registerTrashMenu)
      ctx.effect(startPolling)
      ctx.effect(ensureStyles)
      ctx.inject(['locale', 'slots'], ctx => {
        const name = 'sidebar.workspaces.header.action'
        ctx.slots.inject(name, () => ctx.slots.register({
          name, id: `${PLUGIN_ID}-trash`, inject: () => ({ resolveText: text => ctx.locale.resolveText(text) }),
        }, TrashHeaderAction))
      })

      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          {
            name: 'shell.overlay',
            id: `${PLUGIN_ID}-trash-modal`,
            order: 50,
            label: '会话回收站',
            inject: () => ({ refreshSessions: () => ctx.sessions.refresh() }),
          },
          TrashModalOverlay,
        ),
      )
    }

    return module.exports
  },
})
