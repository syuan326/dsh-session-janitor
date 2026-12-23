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
    const HOST_ATTR = 'data-dsh-janitor-trash-host'
    const API_BASE = '/api/dsh-session-janitor'
    const SESSION_HEADER_RE = /^(会话|sessions|workspaces|工作区)$/i

    const CSS_TEXT = `
.dsh-jt-host {
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  margin-right: auto;
  flex: 0 0 auto;
  min-width: 0;
}

.dsh-jt-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, var(--dsw-alias-text-secondary, rgba(127, 127, 127, 0.85)));
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.dsh-jt-trigger:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  color: var(--dsw-alias-label-primary, var(--dsw-alias-text-primary, inherit));
}

.dsh-jt-trigger.has-items {
  color: var(--dsw-alias-label-primary, var(--dsw-alias-text-primary, inherit));
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.08));
}

.dsh-jt-trigger:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #3b82f6);
  outline-offset: 1px;
}

.dsh-jt-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(239, 68, 68, 0.14);
  color: #ef4444;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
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

    function isEnglishUi() {
      if (typeof document === 'undefined') return false
      const lang = String(document.documentElement?.lang || '').toLowerCase()
      return lang.startsWith('en')
    }

    // 模块内轻量状态总线：同步侧栏入口徽标与弹窗状态
    let sharedTrash = { count: 0, totalBytes: 0, retentionDays: 7, dryRun: true, trashDir: '', entries: [] }
    let modalOpen = false
    let fetchInFlight = null
    const stateListeners = new Set()

    function notifyAll() {
      for (const fn of stateListeners) {
        try {
          fn({ trash: sharedTrash, open: modalOpen })
        } catch {}
      }
    }

    function subscribe(fn) {
      stateListeners.add(fn)
      fn({ trash: sharedTrash, open: modalOpen })
      return () => stateListeners.delete(fn)
    }

    function setModalOpen(next) {
      if (modalOpen === next) return
      modalOpen = next
      notifyAll()
      if (next) {
        refreshTrash().catch(() => {})
      }
    }

    async function refreshTrash() {
      if (fetchInFlight) return fetchInFlight
      fetchInFlight = fetch(`${API_BASE}/trash`, { credentials: 'same-origin' })
        .then(async (resp) => {
          const json = await resp.json().catch(() => null)
          if (!resp.ok || !json?.ok) {
            throw new Error(json?.error || `HTTP ${resp.status}`)
          }
          sharedTrash = json.data
          notifyAll()
          return json.data
        })
        .finally(() => {
          fetchInFlight = null
        })
      return fetchInFlight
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

    /**
     * 定位左侧边栏“会话”标题行（位于“会话”文字与右侧搜索/筛选/新建图标之间）
     * 优先在 [data-sidebar-scrollport] 内查找，若“会话”标题位于滚动区外则自动回退到侧栏父容器与 document.body
     */
    function findSessionsHeaderAnchorInRoot(root, requireLeftZone) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) {
        const text = (node.nodeValue || '').trim()
        if (!text || !SESSION_HEADER_RE.test(text)) continue

        const parent = node.parentElement
        if (!parent) continue
        if (parent.closest(`[${HOST_ATTR}="1"]`) || parent.closest('.dsh-jt-backdrop')) continue
        if (parent.closest('button')) continue

        const pRect = parent.getBoundingClientRect()
        if (pRect.width === 0 && pRect.height === 0) continue
        if (requireLeftZone && (pRect.left > 320 || pRect.right > 440)) continue

        let row = parent.parentElement
        for (let depth = 0; depth < 4 && row && row !== document.body; depth++) {
          const rRect = row.getBoundingClientRect()
          if (rRect.height >= 18 && rRect.height <= 56 && rRect.width >= 130 && rRect.width <= 440) {
            const buttons = [...row.querySelectorAll('button')].filter(
              (btn) => !btn.closest(`[${HOST_ATTR}="1"]`),
            )
            if (buttons.length >= 1) {
              // 找到直接挂在 row 下的“会话”标签子节点，将回收站按钮插在它后面（紧邻“会话”与右侧图标之间）
              let labelChild = parent
              while (labelChild && labelChild.parentElement !== row) {
                labelChild = labelChild.parentElement
              }
              if (labelChild && labelChild.parentElement === row) {
                return { row, labelChild }
              }
            }
          }
          row = row.parentElement
        }
      }
      return null
    }

    function findSessionsHeaderAnchor() {
      if (typeof document === 'undefined' || !document.body) return null
      const scrollport = document.querySelector('[data-sidebar-scrollport]')
      if (scrollport) {
        const hit = findSessionsHeaderAnchorInRoot(scrollport, false)
        if (hit) return hit
        const sidebarContainer = scrollport.closest('aside, nav') || scrollport.parentElement
        if (sidebarContainer && sidebarContainer !== document.body) {
          const parentHit = findSessionsHeaderAnchorInRoot(sidebarContainer, true)
          if (parentHit) return parentHit
        }
      }
      return findSessionsHeaderAnchorInRoot(document.body, true)
    }

    function createTrashSvgElement() {
      const NS = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(NS, 'svg')
      svg.setAttribute('width', '13')
      svg.setAttribute('height', '13')
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('fill', 'none')
      svg.setAttribute('stroke', 'currentColor')
      svg.setAttribute('stroke-width', '2')
      svg.setAttribute('stroke-linecap', 'round')
      svg.setAttribute('stroke-linejoin', 'round')
      svg.setAttribute('aria-hidden', 'true')
      for (const d of [
        'M3 6h18',
        'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2',
        'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
        'M10 11v6',
        'M14 11v6',
      ]) {
        const p = document.createElementNS(NS, 'path')
        p.setAttribute('d', d)
        svg.appendChild(p)
      }
      return svg
    }

    function createSidebarTrashAnchor() {
      if (typeof document === 'undefined') return () => {}

      let hostEl = null
      let btnEl = null
      let labelEl = null
      let countEl = null
      let observer = null
      let rafId = null
      let pollTimer = null

      function ensureHostElements() {
        if (hostEl) return hostEl
        hostEl = document.createElement('span')
        hostEl.setAttribute(HOST_ATTR, '1')
        hostEl.className = 'dsh-jt-host'

        btnEl = document.createElement('button')
        btnEl.type = 'button'
        btnEl.className = 'dsh-jt-trigger'
        btnEl.appendChild(createTrashSvgElement())

        labelEl = document.createElement('span')
        btnEl.appendChild(labelEl)

        countEl = document.createElement('span')
        countEl.className = 'dsh-jt-count'
        countEl.style.display = 'none'
        btnEl.appendChild(countEl)

        btnEl.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          setModalOpen(true)
        })

        hostEl.appendChild(btnEl)
        return hostEl
      }

      function updateButtonVisual() {
        if (!btnEl || !labelEl || !countEl) return
        const en = isEnglishUi()
        const count = Number(sharedTrash?.count) || 0
        labelEl.textContent = en ? 'Trash' : '回收站'
        if (count > 0) {
          countEl.textContent = String(count)
          countEl.style.display = 'inline-flex'
          btnEl.classList.add('has-items')
          btnEl.title = en
            ? `Session Trash (${count} items, ${fmtSize(sharedTrash.totalBytes)})`
            : `会话回收站（${count} 条备份，共 ${fmtSize(sharedTrash.totalBytes)}）`
        } else {
          countEl.style.display = 'none'
          btnEl.classList.remove('has-items')
          btnEl.title = en ? 'Open Session Trash' : '打开会话回收站'
        }
      }

      function syncMount() {
        const anchor = findSessionsHeaderAnchor()
        if (!anchor) {
          if (hostEl && hostEl.isConnected) hostEl.remove()
          return
        }
        const el = ensureHostElements()
        const { row, labelChild } = anchor
        const targetNext = labelChild.nextSibling
        if (el.parentElement !== row || el.previousSibling !== labelChild) {
          row.insertBefore(el, targetNext)
        }
        updateButtonVisual()
      }

      function scheduleSync() {
        if (rafId != null) return
        rafId = requestAnimationFrame(() => {
          rafId = null
          syncMount()
        })
      }

      function isAnchorStillValid() {
        if (!hostEl || !hostEl.isConnected) return false
        const prev = hostEl.previousElementSibling
        if (!prev) return false
        if (!SESSION_HEADER_RE.test((prev.textContent || '').trim())) return false
        const rowRect = hostEl.parentElement?.getBoundingClientRect()
        if (!rowRect || rowRect.width < 130) return false
        return true
      }

      const unsubscribe = subscribe(() => {
        updateButtonVisual()
        if (!isAnchorStillValid()) scheduleSync()
      })

      observer = new MutationObserver(() => {
        if (!isAnchorStillValid()) {
          scheduleSync()
        }
      })
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true })
      }

      const onFocus = () => {
        refreshTrash().catch(() => {})
        scheduleSync()
      }
      window.addEventListener('focus', onFocus)
      window.addEventListener('resize', scheduleSync)

      syncMount()
      refreshTrash().catch(() => {})
      pollTimer = setInterval(() => {
        refreshTrash().catch(() => {})
      }, 30000)

      return () => {
        unsubscribe()
        if (observer) observer.disconnect()
        if (rafId != null) cancelAnimationFrame(rafId)
        if (pollTimer) clearInterval(pollTimer)
        window.removeEventListener('focus', onFocus)
        window.removeEventListener('resize', scheduleSync)
        if (hostEl && hostEl.isConnected) hostEl.remove()
      }
    }

    function TrashModalOverlay() {
      const [snap, setSnap] = useState(() => ({ trash: sharedTrash, open: modalOpen }))
      const [filterKind, setFilterKind] = useState('all')
      const [keyword, setKeyword] = useState('')
      const [busyKey, setBusyKey] = useState('')
      const [confirmDeleteKey, setConfirmDeleteKey] = useState('')
      const [confirmEmpty, setConfirmEmpty] = useState(false)
      const [banner, setBanner] = useState(null)
      const searchRef = useRef(null)

      useEffect(() => subscribe(setSnap), [])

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
          const extra =
            r?.kind === 'deleted-session'
              ? '（若左侧会话列表未立即显示，重启一次 DSH 即可重新加载索引）'
              : '（已覆盖回原会话文件）'
          setBanner({
            type: 'ok',
            text: `已恢复「${r?.title || item.title}」→ ${r?.restoredPath || item.originalPath} ${extra}`,
          })
        } catch (err) {
          setBanner({ type: 'err', text: `恢复失败：${err instanceof Error ? err.message : String(err)}` })
        } finally {
          setBusyKey('')
        }
      }, [])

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

      return h(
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
                h('span', { className: 'dsh-jt-badge neutral' }, `保留 ${trash.retentionDays || 7} 天`),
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
                          '使用 janitor_prune 软删除旧会话，或使用 janitor_slim 瘦身前生成的原文件备份都会自动保存在这里，可随时一键原路恢复。',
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
    }

    exports.name = PLUGIN_ID
    exports.inject = ['slots']
    exports.apply = function apply(ctx) {
      const disposeStyles = ensureStyles()
      const disposeAnchor = createSidebarTrashAnchor()

      ctx.effect(() => () => {
        disposeAnchor()
        disposeStyles()
      })

      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          {
            name: 'shell.overlay',
            id: `${PLUGIN_ID}-trash-modal`,
            order: 50,
            label: '会话回收站',
          },
          TrashModalOverlay,
        ),
      )
    }

    return module.exports
  },
})
