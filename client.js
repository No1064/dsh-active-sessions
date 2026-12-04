// Client half of dsh-active-sessions.
//
// Two additive registrations over the shipped shell:
//   * `sidebar.panellist` — the「活动会话」row in the sidebar's global panel list,
//     which renders above the workspace/session browser;
//   * `main` — Session cards grouped by live sidebar status.
//
// Everything is read from shared Client stores (`sessions.list`,
// `workspaces.list`, `uiSession.sessionStatus`) and navigation goes through
// `uiWorkspace.openSession`, so
// this plugin keeps no state of its own and never touches the sidebar shell.
window.__ModuleLoader__.load({
  id: '@no1064/dsh-active-sessions',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Panel id shared by the sidebar row and the page it opens. */
    const PANEL_ID = 'active-sessions'
    /** Panel rows sort ascending: the highest order lands last, just above the shell's More launcher. */
    const ROW_ORDER = 100
    /** How often relative timestamps are refreshed. */
    const TICK_MS = 60 * 1000
    const RECENT_PAGE_SIZE = 20
    const RECENT_ROW_HEIGHT = 40
    const RECENT_LOAD_MORE_HEIGHT = 32
    const RECENT_LOAD_MORE_GAP = 6
    const RECENT_FOOTER_HEIGHT = RECENT_LOAD_MORE_HEIGHT + RECENT_LOAD_MORE_GAP

    const COPY = {
      label: '活动会话',
      untitled: '未命名会话',
      ungrouped: '未分组',
    }
    const GROUP_LABELS = {
      running: '进行中',
      pending: '待审核',
      completed: '已完成',
      recent: '最近会话',
    }
    const EMPTY_BY_GROUP = {
      running: '没有正在进行的会话',
      pending: '没有待审核的会话',
      completed: '没有完成未读的会话',
      recent: '没有其他会话',
    }
    const PENDING_LABELS = new Map([
      ['approval', '待审批'],
      ['plan-review', '待审阅'],
      ['question', '待回答'],
    ])

    const STYLE_ID = 'dsh-active-sessions-style'
    const CSS = `
      .dsh-act-page {
        display: flex;
        flex: auto;
        flex-direction: column;
        align-self: stretch;
        min-width: 0;
        min-height: 0;
        color: var(--dsw-alias-label-primary, #1f2329);
        background: var(--dsw-alias-bg-base, transparent);
        container-type: inline-size;
      }
      .dsh-act-head { flex: none; padding: 24px 24px 20px; }
      .dsh-act-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; }
      .dsh-act-body {
        display: flex;
        flex-direction: column;
        gap: 24px;
        flex: 1;
        min-height: 0;
        overflow: hidden;
        padding: 0 24px 24px;
      }
      .dsh-act-group { min-width: 0; }
      .dsh-act-groupRecent {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-height: 0;
        overflow: hidden;
      }
      .dsh-act-groupRecent .dsh-act-groupHead { flex: none; }
      .dsh-act-recentScroll {
        flex: 1;
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
      }
      .dsh-act-statusGroups {
        display: grid;
        flex: 0 0 44%;
        grid-template-rows: repeat(3, minmax(0, 1fr));
        align-content: stretch;
        align-items: stretch;
        gap: 12px;
        min-width: 0;
        min-height: 0;
      }
      .dsh-act-statusGroups > .dsh-act-group {
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      .dsh-act-statusGroups .dsh-act-groupHead { flex: none; }
      .dsh-act-statusGroups .dsh-act-list {
        align-content: start;
        min-height: 0;
        padding-inline-end: 8px;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-gutter: stable;
      }
      .dsh-act-statusGroups .dsh-act-list,
      .dsh-act-recentScroll { --dsh-scrollbar-thumb: transparent; }
      .dsh-act-statusGroups .dsh-act-list:hover,
      .dsh-act-statusGroups .dsh-act-list:focus-within,
      .dsh-act-statusGroups .dsh-act-list.dsh-act-scrolling,
      .dsh-act-recentScroll:hover,
      .dsh-act-recentScroll:focus-within,
      .dsh-act-recentScroll.dsh-act-scrolling { --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l1); }
      .dsh-act-groupHead {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0 0 10px;
        font-size: 14px;
        line-height: 20px;
        font-weight: 600;
      }
      .dsh-act-count {
        min-width: 20px;
        font-size: 11px;
        font-weight: 400;
        text-align: center;
        font-variant-numeric: tabular-nums;
        color: var(--dsw-alias-label-secondary, #61666b);
      }
      .dsh-act-list {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
        gap: 10px;
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .dsh-act-list > li { min-width: 0; }
      .dsh-act-card {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
        width: 100%;
        height: 100%;
        min-height: 92px;
        padding: 12px 14px;
        border: 1px solid var(--dsw-alias-border-l2, #e5e5e5);
        border-radius: 10px;
        background: var(--dsw-alias-card-fill, #fafafa);
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .dsh-act-card:hover { background: var(--dsw-alias-card-fill-hover, #f5f5f5); }
      .dsh-act-card:focus-visible, .dsh-act-recentRow:focus-visible, .dsh-act-loadMore:focus-visible {
        outline: 2px solid var(--dsw-alias-state-business-primary, #4176e6);
        outline-offset: -2px;
      }
      .dsh-act-name {
        width: 100%;
        overflow-wrap: anywhere;
        font-size: 14px;
        line-height: 20px;
        font-weight: 600;
      }
      .dsh-act-meta {
        display: flex;
        align-items: baseline;
        gap: 8px;
        width: 100%;
        margin-top: auto;
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary, #61666b);
      }
      .dsh-act-ws { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      .dsh-act-time { flex: none; margin-inline-start: auto; }
      .dsh-act-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 7px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--dsh-act-status-color) 14%, transparent);
        color: var(--dsw-alias-label-primary, #1f2329);
        font-size: 11px;
        line-height: 16px;
      }
      .dsh-act-running { --dsh-act-status-color: var(--dsw-alias-label-tertiary, #81858c); }
      .dsh-act-pending { --dsh-act-status-color: var(--dsw-alias-state-warn-primary, #f59e0b); }
      .dsh-act-completed { --dsh-act-status-color: var(--dsw-alias-state-success-primary, #22c55e); }
      .dsh-act-marker {
        flex: none;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--dsh-act-status-color);
      }
      .dsh-act-running .dsh-act-marker {
        box-sizing: border-box;
        width: 10px;
        height: 10px;
        border: 1.5px solid color-mix(in srgb, var(--dsh-act-status-color) 30%, transparent);
        border-inline-start-color: var(--dsh-act-status-color);
        border-block-start-color: var(--dsh-act-status-color);
        background: none;
        animation: dsh-act-spin 1.5s linear infinite;
      }
      .dsh-act-recentList {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .dsh-act-recentList > li + li {
        border-block-start: 1px solid var(--dsw-alias-border-l2, #e5e5e5);
      }
      .dsh-act-recentRow {
        box-sizing: border-box;
        display: grid;
        grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: ${RECENT_ROW_HEIGHT}px;
        padding: 8px 10px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .dsh-act-recentRow:hover { background: var(--dsw-alias-card-fill-hover, #f5f5f5); }
      .dsh-act-recentTitle {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: 13px;
        line-height: 20px;
      }
      .dsh-act-recentRow .dsh-act-ws, .dsh-act-recentRow .dsh-act-time {
        color: var(--dsw-alias-label-secondary, #61666b);
        font-size: 12px;
        line-height: 18px;
      }
      .dsh-act-loadMore {
        box-sizing: border-box;
        display: block;
        min-height: ${RECENT_LOAD_MORE_HEIGHT}px;
        margin: ${RECENT_LOAD_MORE_GAP}px auto 0;
        padding: 3px 16px;
        border: 1px solid var(--dsw-alias-border-l2, #e5e5e5);
        border-radius: 6px;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .dsh-act-loadMore:hover { background: var(--dsw-alias-card-fill-hover, #f5f5f5); }
      .dsh-act-empty {
        box-sizing: border-box;
        margin: 0;
        padding: 12px 14px;
        border: 1px dashed var(--dsw-alias-border-l2, #e5e5e5);
        border-radius: 10px;
        color: var(--dsw-alias-label-secondary, #61666b);
        font-size: 12px;
        line-height: 18px;
      }
      .dsh-act-emptyStatus {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 96px;
        padding: 10px 12px;
        text-align: center;
      }
      .dsh-act-emptyStatus .dsh-act-emptyArt { width: 56px; height: 44px; }
      .dsh-act-emptyArt {
        position: relative;
        flex: none;
        width: 64px;
        height: 52px;
        isolation: isolate;
        color: var(--dsh-act-status-color);
      }
      .dsh-act-emptyArt::before {
        content: '';
        position: absolute;
        inset: 6px 0 2px;
        border-radius: 50%;
        background: color-mix(in srgb, currentColor 15%, transparent);
      }
      .dsh-act-emptySheet {
        box-sizing: border-box;
        position: absolute;
        inset: 3px 19px 7px 13px;
        display: grid;
        align-content: center;
        justify-items: start;
        gap: 5px;
        padding-inline: 6px;
        border: 1px solid var(--dsw-alias-border-l3, #dedfe2);
        border-radius: 6px;
        background: var(--dsw-alias-bg-base, #fff);
      }
      .dsh-act-emptySheet::before, .dsh-act-emptySheet::after {
        content: '';
        width: 100%;
        height: 2px;
        border-radius: 2px;
        background: var(--dsw-alias-border-l4, #d4d6da);
      }
      .dsh-act-emptySheet::after { width: 65%; }
      .dsh-act-emptySymbol {
        position: absolute;
        inset-block-end: 4px;
        inset-inline-end: 8px;
        display: grid;
        place-items: center;
        width: 23px;
        height: 23px;
        border: 1px solid currentColor;
        border-radius: 50%;
        background: var(--dsw-alias-bg-base, #fff);
      }
      .dsh-act-emptyStatus .dsh-act-emptySheet,
      .dsh-act-emptyStatus .dsh-act-emptySymbol { background: var(--dsw-alias-bg-layer-1, #fff); }
      .dsh-act-emptySymbol::before { content: ''; display: block; }
      .dsh-act-runDot {
        position: absolute;
        top: -1px;
        inset-inline-end: -1px;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--dsh-act-status-color, var(--dsw-alias-label-tertiary, #81858c));
      }
      .dsh-act-summary {
        position: absolute;
        top: 50%;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transform: translateY(-50%);
        pointer-events: none;
        font-variant-numeric: tabular-nums;
      }
      .dsh-act-summaryItem {
        box-sizing: border-box;
        display: inline-grid;
        place-items: center;
        min-width: 15px;
        height: 15px;
        padding: 0 4px;
        border-radius: 999px;
        background: var(--dsh-act-status-color);
        color: #fff;
        font-size: 9px;
        font-weight: 600;
        line-height: 1;
      }
      .dsh-act-running .dsh-act-emptySymbol::before {
        width: 9px;
        height: 9px;
        border: 2px solid currentColor;
        border-inline-end-color: transparent;
        border-radius: 50%;
      }
      .dsh-act-pending .dsh-act-emptySymbol::before {
        width: 2px;
        height: 11px;
        border-radius: 2px;
        background: linear-gradient(to bottom, currentColor 60%, transparent 60% 81%, currentColor 81%);
      }
      .dsh-act-completed .dsh-act-emptySymbol::before {
        width: 9px;
        height: 5px;
        border: solid currentColor;
        border-width: 0 0 2px 2px;
        transform: translateY(-1px) rotate(-45deg);
      }
      @keyframes dsh-act-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) {
        .dsh-act-running .dsh-act-marker { animation: none; }
      }
      @container (min-width: 760px) {
        .dsh-act-statusGroups {
          grid-template-columns: repeat(3, minmax(0, 1fr));
          grid-template-rows: minmax(0, 1fr);
          gap: 16px;
        }

        .dsh-act-list { grid-template-columns: minmax(0, 1fr); }
        .dsh-act-groupRecent .dsh-act-empty { max-width: 360px; }
      }
      @container (width < 760px) {
        .dsh-act-emptyStatus { flex-direction: row; gap: 10px; padding-block: 4px; text-align: start; }
      }
      @container (max-width: 420px) {
        .dsh-act-head, .dsh-act-body { padding-inline: 16px; }
      }
      /* A collapsed macOS sidebar puts the window chrome over this page's
         top-left corner; the drawer does the same on a narrow window. */
      html[data-platform='darwin'] [data-sidebar-collapsed] .dsh-act-head,
      [data-sidebar-drawer] .dsh-act-head {
        padding-block-start: max(24px, calc(var(--dsh-frame-top-clearance, 0px) + 8px));
      }
    `

    /** Install the panel styles once per document. */
    function ensureStyle() {
      if (typeof document === 'undefined') return
      const existing = document.getElementById(STYLE_ID)
      if (existing !== null) {
        existing.textContent = CSS
        return
      }
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }

    /** Read one observable store into React state; services resolve lazily. */
    function useStore(pick) {
      const [snapshot, setSnapshot] = React.useState(function () {
        const store = pick()
        return store === undefined ? undefined : store.getSnapshot()
      })
      React.useEffect(function () {
        const store = pick()
        if (store === undefined) return undefined
        setSnapshot(store.getSnapshot())
        const off = store.subscribe(function () { setSnapshot(store.getSnapshot()) })
        return function () { if (typeof off === 'function') off() }
      }, [])
      return snapshot
    }

    /** A coarse clock so the window and the relative times stay honest. */
    function useNow() {
      const [now, setNow] = React.useState(function () { return Date.now() })
      React.useEffect(function () {
        const timer = window.setInterval(function () { setNow(Date.now()) }, TICK_MS)
        return function () { window.clearInterval(timer) }
      }, [])
      return now
    }

    /** "刚刚" / "12 分钟前" / "3 小时前" / "2 天前". */
    function relativeTime(updatedAt, now) {
      const diff = Math.max(0, now - updatedAt)
      if (diff < 60 * 1000) return '刚刚'
      if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + ' 分钟前'
      if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / (60 * 60 * 1000)) + ' 小时前'
      return Math.floor(diff / (24 * 60 * 60 * 1000)) + ' 天前'
    }

    /** Match the sidebar's primary state: pending > running (including children) > unread completion. */
    function sessionStateOf(sessionId, row, sessionState, statuses) {
      const status = statuses?.get(sessionId)
      const pendingLabel = PENDING_LABELS.get(status?.pendingInteraction?.kind)
      if (pendingLabel !== undefined) return { group: 'pending', badge: pendingLabel }

      const children = sessionState.projectionsBySession?.[sessionId]?.values.subagentCatalog
      if ((status?.running ?? row.running) === true || children?.some(function (child) {
        return (statuses?.get(child.id)?.running ?? sessionState.byId?.[child.id]?.running) === true
      })) return { group: 'running', badge: GROUP_LABELS.running }

      if (status?.completionUnread === true) return { group: 'completed', badge: '完成未读' }
      return undefined
    }

    function buildGroups(sessionState, workspaceState, statuses) {
      const groups = { running: [], pending: [], completed: [], recent: [] }
      if (!Array.isArray(sessionState?.ids)) return groups
      const archived = new Set(workspaceState?.archivedSessionIds)
      const workspaceBySession = new Map()
      for (const workspace of workspaceState?.items ?? []) {
        for (const id of workspace.sessionIds ?? []) {
          if (!workspaceBySession.has(id)) workspaceBySession.set(id, workspace)
        }
      }
      for (const sessionId of sessionState.ids) {
        const row = sessionState.byId?.[sessionId]
        if (row === undefined || row.blank || row.parentId !== undefined || row.origin === 'subagent' || archived.has(sessionId)) continue
        const status = sessionStateOf(sessionId, row, sessionState, statuses)
        const group = status?.group ?? 'recent'
        groups[group].push({
          sessionId: sessionId,
          title: row.displayTitle?.trim() || row.title?.trim() || COPY.untitled,
          updatedAt: row.updatedAt,
          status: status,
          workspaceTitle: workspaceBySession.get(sessionId)?.title ?? COPY.ungrouped,
        })
      }
      for (const rows of Object.values(groups)) {
        rows.sort(function (a, b) { return b.updatedAt - a.updatedAt })
      }
      return groups
    }

    /** Aggregate the live states shown in the page, for the sidebar row's summary badge. */
    function summarize(sessionState, workspaceState, statuses) {
      const counts = { running: 0, pending: 0, completed: 0 }
      if (sessionState === undefined || !Array.isArray(sessionState.ids)) return counts
      const archived = new Set(workspaceState === undefined ? [] : workspaceState.archivedSessionIds)
      for (const sessionId of sessionState.ids) {
        const row = sessionState.byId === undefined ? undefined : sessionState.byId[sessionId]
        if (row === undefined || row.blank === true || row.parentId !== undefined) continue
        if (row.origin === 'subagent' || archived.has(sessionId)) continue
        const state = sessionStateOf(sessionId, row, sessionState, statuses)
        if (state !== undefined) counts[state.group] += 1
      }
      return counts
    }

    /**
     * Build the two registrations against one plugin lifetime.
     * @param ctx - Client root Context.
     */
    function createComponents(ctx) {
      /** Resolve the Session list store through the Client Controller. */
      const sessionStore = function () {
        const sessions = ctx.get('sessions')
        return sessions === undefined || sessions === null ? undefined : sessions.list
      }
      /** Resolve the Workspace list store through the Client Controller. */
      const workspaceStore = function () {
        const workspaces = ctx.get('workspaces')
        return workspaces === undefined || workspaces === null ? undefined : workspaces.list
      }

      const sessionStatusStore = function () {
        return ctx.get('uiSession')?.sessionStatus
      }

      /** Select a Session and show its Conversation, panel selection included. */
      function open(sessionId) {
        const navigation = ctx.get('uiWorkspace')
        if (navigation !== undefined && navigation !== null && typeof navigation.openSession === 'function') {
          navigation.openSession(sessionId)
          return
        }
        /* Without the navigation service the page can still reveal the main view. */
        const layout = ctx.get('layout')
        if (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function') layout.selectPanel(null)
      }

      /** Reveal the themed scrollbar while a list scrolls, then fade it back. */
      function revealScrollbar(event) {
        const element = event.currentTarget
        element.classList.add('dsh-act-scrolling')
        window.clearTimeout(element.__dshActScrollTimer)
        element.__dshActScrollTimer = window.setTimeout(function () {
          element.classList.remove('dsh-act-scrolling')
        }, 700)
      }

      function SessionCard({ row, now }) {
        return h('li', null,
          h('button', {
            type: 'button',
            className: 'dsh-act-card',
            onClick: function () { open(row.sessionId) },
          },
          h('span', { className: 'dsh-act-name' }, row.title),
          h('span', { className: 'dsh-act-badge dsh-act-' + row.status.group },
            h('span', { className: 'dsh-act-marker', 'aria-hidden': 'true' }),
            row.status.badge),
          h('span', { className: 'dsh-act-meta' },
            h('span', { className: 'dsh-act-ws', title: row.workspaceTitle }, row.workspaceTitle),
            h('span', { className: 'dsh-act-time' }, relativeTime(row.updatedAt, now)))))
      }

      function RecentSessionRow({ row, now }) {
        return h('li', null,
          h('button', {
            type: 'button',
            className: 'dsh-act-recentRow',
            onClick: function () { open(row.sessionId) },
          },
          h('span', { className: 'dsh-act-recentTitle', title: row.title }, row.title),
          h('span', { className: 'dsh-act-ws', title: row.workspaceTitle }, row.workspaceTitle),
          h('span', { className: 'dsh-act-time' }, relativeTime(row.updatedAt, now))))
      }

      function Group({ group, rows, now }) {
        const headingId = 'dsh-act-heading-' + group
        return h('section', { className: 'dsh-act-group', 'aria-labelledby': headingId },
          h('h2', { className: 'dsh-act-groupHead', id: headingId },
            GROUP_LABELS[group],
            h('span', { className: 'dsh-act-count' }, rows.length)),
          rows.length === 0
            ? h('p', { className: 'dsh-act-empty dsh-act-emptyStatus' },
              h('span', { className: 'dsh-act-emptyArt dsh-act-' + group, 'aria-hidden': 'true' },
                h('span', { className: 'dsh-act-emptySheet' }),
                h('span', { className: 'dsh-act-emptySymbol' })),
              EMPTY_BY_GROUP[group])
            : h('ul', { className: 'dsh-act-list', role: 'list', onScroll: revealScrollbar },
              rows.map(function (row) {
                return h(SessionCard, { key: row.sessionId, row: row, now: now })
              })))
      }

      function RecentGroup({ rows, total, now, loadMore, scrollRef }) {
        const headingId = 'dsh-act-heading-recent'
        return h('section', { className: 'dsh-act-group dsh-act-groupRecent', 'aria-labelledby': headingId },
          h('h2', { className: 'dsh-act-groupHead', id: headingId },
            GROUP_LABELS.recent,
            h('span', { className: 'dsh-act-count' }, loadMore ? rows.length + ' / ' + total : total)),
          h('div', { className: 'dsh-act-recentScroll', ref: scrollRef, onScroll: revealScrollbar },
            rows.length === 0
              ? h('p', { className: 'dsh-act-empty' }, EMPTY_BY_GROUP.recent)
              : h('ul', { className: 'dsh-act-recentList', role: 'list' },
                rows.map(function (row) {
                  return h(RecentSessionRow, { key: row.sessionId, row: row, now: now })
                }))),
          loadMore && h('button', { type: 'button', className: 'dsh-act-loadMore', onClick: loadMore }, '加载更多'))
      }

      function ActiveSessionsPage() {
        const sessionState = useStore(sessionStore)
        const workspaceState = useStore(workspaceStore)
        const statuses = useStore(sessionStatusStore)
        const now = useNow()
        const groups = buildGroups(sessionState, workspaceState, statuses)
        const recentRef = React.useRef(null)
        const [listHeight, setListHeight] = React.useState(0)
        const [loadedLimit, setLoadedLimit] = React.useState(0)
        React.useLayoutEffect(function () {
          const scroll = recentRef.current
          if (!scroll) return

          function measureList() { setListHeight(scroll.clientHeight) }

          measureList()
          if (typeof ResizeObserver === 'undefined') return
          const observer = new ResizeObserver(measureList)
          observer.observe(scroll)
          return function () { observer.disconnect() }
        }, [])

        const recent = groups.recent
        const rowStep = RECENT_ROW_HEIGHT + 1
        const capacity = Math.floor(listHeight / rowStep)
        const allFit = recent.length <= capacity
        const firstPage = allFit ? recent.length : capacity
        const recentLimit = Math.max(1, firstPage, loadedLimit)
        return h('div', { className: 'dsh-act-page' },
          h('header', { className: 'dsh-act-head' },
            h('h1', { className: 'dsh-act-title' }, COPY.label)),
          h('div', { className: 'dsh-act-body' },
            h('div', { className: 'dsh-act-statusGroups' },
              ['running', 'pending', 'completed'].map(function (group) {
                return h(Group, { key: group, group: group, rows: groups[group], now: now })
              })),
            h(RecentGroup, {
              rows: recent.slice(0, recentLimit),
              total: recent.length,
              now: now,
              scrollRef: recentRef,
              loadMore: recentLimit < recent.length
                ? function () { setLoadedLimit(limit => Math.max(limit, recentLimit) + RECENT_PAGE_SIZE) }
                : undefined,
            })))
      }

      /** The sidebar row glyph, plus the per-state summary shown after the row label. */
      function ActiveSessionsIcon(props) {
        const size = props !== undefined && typeof props.size === 'number' ? props.size : 18
        const sessionState = useStore(sessionStore)
        const workspaceState = useStore(workspaceStore)
        const statuses = useStore(sessionStatusStore)
        const counts = summarize(sessionState, workspaceState, statuses)
        const glyphRef = React.useRef(null)
        /* The rail renders the icon alone; only the labelled row has room for counts. */
        const [wide, setWide] = React.useState(props !== undefined && props.size === 16)
        const [labelEdge, setLabelEdge] = React.useState(null)
        React.useLayoutEffect(function () {
          const glyph = glyphRef.current
          if (glyph === null || glyph === undefined) return
          const row = glyph.closest('button')
          if (row === null) return
          /* The label is remounted when the sidebar folds, so resolve it per measurement. */
          function measure() {
            setWide(row.clientWidth > 80)
            const label = row.children.length > 1 ? row.children[1] : null
            if (label === null) { setLabelEdge(null); return }
            const rowRect = row.getBoundingClientRect()
            const labelRect = label.getBoundingClientRect()
            if (labelRect.width === 0 && labelRect.height === 0) { setLabelEdge(null); return }
            const rtl = window.getComputedStyle(row).direction === 'rtl'
            setLabelEdge(Math.round((rtl ? rowRect.right - labelRect.left : labelRect.right - rowRect.left) + 8))
          }
          measure()
          const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
          if (resize !== undefined) resize.observe(row)
          const mutation = typeof MutationObserver === 'undefined'
            ? undefined
            : new MutationObserver(measure)
          if (mutation !== undefined) mutation.observe(row, { childList: true })
          return function () {
            if (resize !== undefined) resize.disconnect()
            if (mutation !== undefined) mutation.disconnect()
          }
        }, [])
        const summary = [
          counts.running > 0 ? { tone: 'running', count: counts.running, title: counts.running + ' 个进行中' } : null,
          counts.pending > 0 ? { tone: 'pending', count: counts.pending, title: counts.pending + ' 个待审核' } : null,
          counts.completed > 0 ? { tone: 'completed', count: counts.completed, title: counts.completed + ' 个完成未读' } : null,
        ].filter(function (item) { return item !== null })
        const railTone = counts.pending > 0 ? 'pending' : counts.completed > 0 ? 'completed' : counts.running > 0 ? 'running' : undefined
        return h('span', {
          className: 'dsh-act-glyph',
          ref: glyphRef,
          style: { position: wide ? 'static' : 'relative', display: 'inline-flex', width: size, height: size },
          'aria-hidden': 'true',
        },
        h('svg', {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          focusable: 'false',
        },
        h('path', {
          d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        })),
        wide
          ? (summary.length === 0
            ? null
            : h('span', {
              className: 'dsh-act-summary',
              style: labelEdge === null || labelEdge < 24
                ? { insetInlineEnd: '38px' }
                : { insetInlineStart: labelEdge + 'px' },
            },
              summary.map(function (item) {
                return h('span', {
                  key: item.tone,
                  className: 'dsh-act-summaryItem dsh-act-' + item.tone,
                  title: item.title,
                },
                String(item.count > 99 ? '99+' : item.count))
              })))
          : (railTone === undefined
            ? null
            : h('span', { className: 'dsh-act-runDot dsh-act-' + railTone, 'aria-hidden': 'true' })))
      }

      return { ActiveSessionsPage: ActiveSessionsPage, ActiveSessionsIcon: ActiveSessionsIcon }
    }

    /** Cordis plugin object consumed by the Client module system. */
    return {
      name: '@no1064/dsh-active-sessions',
      inject: ['slots'],
      apply(ctx) {
        ensureStyle()
        const components = createComponents(ctx)
        ctx.effect(
          function () {
            return ctx.slots.inject('sidebar.panellist', function () {
              return ctx.slots.register(
                {
                  name: 'sidebar.panellist',
                  id: PANEL_ID,
                  order: ROW_ORDER,
                  label: function () { return COPY.label },
                  registrant: '@no1064/dsh-active-sessions',
                },
                components.ActiveSessionsIcon,
              )
            })
          },
          '@no1064/dsh-active-sessions: sidebar row',
        )
        ctx.effect(
          function () {
            return ctx.slots.inject('main', function () {
              return ctx.slots.register(
                { name: 'main', key: PANEL_ID, registrant: '@no1064/dsh-active-sessions' },
                components.ActiveSessionsPage,
              )
            })
          },
          '@no1064/dsh-active-sessions: main panel',
        )
      },
    }
  },
})
