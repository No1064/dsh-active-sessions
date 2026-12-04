// Offline smoke test: loads the client bundle with a tiny React stub and a
// fake Client Context, then renders the page over fixture stores.
// Run with: node test/smoke.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

/** Minimal hook surface the panel uses. */
const pageState = []
let pageHookIndex
let measureLayout
let recentSectionHeight = 153
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.flat() } }
  },
  useState(init) {
    const initial = typeof init === 'function' ? init() : init
    if (pageHookIndex === undefined) return [initial, () => {}]
    const index = pageHookIndex++
    if (!(index in pageState)) pageState[index] = initial
    return [pageState[index], update => {
      pageState[index] = typeof update === 'function' ? update(pageState[index]) : update
    }]
  },
  useRef(current) { return { current } },
  useEffect() {},
  useLayoutEffect(effect) { measureLayout = effect },
}

let factory
const styleCalls = []
globalThis.window = {
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  getComputedStyle: () => ({ marginBottom: '10px' }),
  __ModuleLoader__: { load: (row) => { factory = row.factory } },
}
globalThis.document = {
  getElementById: () => null,
  createElement: () => ({ id: '', textContent: '' }),
  head: { appendChild: (node) => { styleCalls.push(node) } },
}

const bundle = new URL('../client.js', import.meta.url)
await readFile(bundle, 'utf8')
await import(bundle.href)

assert.ok(factory, 'bundle registered a factory')
const plugin = factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})
assert.equal(plugin.name, '@no1064/dsh-active-sessions')
assert.deepEqual(plugin.inject, ['slots'])

const NOW = Date.UTC(2026, 11, 3, 6, 0, 0)
const minute = 60 * 1000
const hour = 60 * minute
const day = 24 * hour

const sessionsSnapshot = {
  ids: ['s1', 's2', 'done', 'idle', 'idle2', 'oldidle', 'blank', 'child', 'parent', 'archived', 'plan', 'question'],
  byId: {
    s1: { displayTitle: '修复登录跳转', running: true, updatedAt: NOW - 4 * minute },
    s2: { displayTitle: '导出报表', running: true, updatedAt: NOW - 2 * hour },
    done: { title: '旧的完成未读会话', running: false, updatedAt: NOW - 3 * day },
    idle: { title: '最近读过的会话', running: false, updatedAt: NOW - minute },
    idle2: { title: '稍早读过的会话', running: false, updatedAt: NOW - 5 * minute },
    oldidle: { title: '很久以前读过的会话', running: false, updatedAt: NOW - 2 * day },
    blank: { title: '空白草稿', running: true, updatedAt: NOW, blank: true },
    child: { title: '独立子智能体卡片', running: true, updatedAt: NOW, origin: 'subagent', parentId: 'parent' },
    parent: { title: '子任务仍在运行', running: false, updatedAt: NOW - minute },
    archived: { title: '已归档会话', running: true, updatedAt: NOW },
    plan: { title: '编写迁移计划', running: false, updatedAt: NOW - day },
    question: { title: '确认导出范围', running: false, updatedAt: NOW - 4 * day },
  },
  projectionsBySession: {
    parent: { values: { subagentCatalog: [{ id: 'child' }] } },
  },
}
const statuses = new Map([
  ['s2', { running: true, pendingInteraction: { kind: 'approval' }, completionUnread: true }],
  ['done', { running: false, completionUnread: true }],
  ['idle', { running: false, completionUnread: false }],
  ['parent', { running: false, completionUnread: true }],
  ['plan', { pendingInteraction: { kind: 'plan-review' } }],
  ['question', { pendingInteraction: { kind: 'question' } }],
])
const workspacesSnapshot = {
  items: [
    { workspaceId: 'w1', title: 'AgentWork/dsh', sessionIds: ['s1', 'done', 'blank'] },
    { workspaceId: 'w2', title: '其它项目', sessionIds: ['s2'] },
  ],
  archivedSessionIds: ['archived'],
}

function store(snapshot) {
  return { getSnapshot: () => snapshot, subscribe: () => () => {} }
}

const registrations = []
const opened = []
const ctx = {
  get: (name) => {
    if (name === 'sessions') return { list: store(sessionsSnapshot) }
    if (name === 'workspaces') return { list: store(workspacesSnapshot) }
    if (name === 'uiSession') return { sessionStatus: store(statuses) }
    if (name === 'uiWorkspace') return { openSession: (id) => { opened.push(id) } }
    return undefined
  },
  effect: (fn) => { fn() },
  slots: {
    inject: (hole, callback) => { callback(); return () => {} },
    register: (meta, component) => {
      registrations.push({ meta, component })
      return { dispose() {} }
    },
  },
}
plugin.apply(ctx)

assert.equal(registrations.length, 2, 'two registrations: sidebar row and main panel')
assert.equal(registrations[0].meta.name, 'sidebar.panellist')
assert.equal(registrations[0].meta.id, 'active-sessions')
assert.equal(registrations[0].meta.label(), '活动会话')
assert.equal(registrations[0].meta.order, 100, 'sits last among the panel rows')
assert.equal(registrations[1].meta.name, 'main')
assert.equal(registrations[1].meta.key, 'active-sessions')
assert.ok(styleCalls.length === 1 && styleCalls[0].textContent.includes('.dsh-act-card'), 'panel styles installed once')

/** Render a function-component tree into a plain text outline. */
function outline(node) {
  if (node === null || node === undefined || node === false) return []
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap(outline)
  if (typeof node.type === 'function') return outline(node.type(node.props))
  const children = node.props.children === undefined ? [] : node.props.children
  return [node.type + '(' + outline(children).join(' | ') + ')']
}

const Page = registrations[1].component
function renderGroups() {
  pageHookIndex = 0
  const initialBody = Page({}).props.children[1]
  initialBody.props.children[1].props.scrollRef.current = { clientHeight: recentSectionHeight }
  measureLayout()
  pageHookIndex = 0
  const body = Page({}).props.children[1]
  pageHookIndex = undefined
  const [statusGroups, recent] = body.props.children
  assert.equal(statusGroups.props.className, 'dsh-act-statusGroups')
  return [...statusGroups.props.children, recent].map(group => group.type(group.props))
}
const [running, pending, completed, recent] = renderGroups()
const runningText = outline(running).join(' ')
const pendingText = outline(pending).join(' ')
const completedText = outline(completed).join(' ')
const recentText = outline(recent).join(' ')
assert.match(runningText, /进行中.*子任务仍在运行.*修复登录跳转.*AgentWork\/dsh/)
assert.match(pendingText, /待审核.*导出报表.*待审批.*其它项目.*编写迁移计划.*待审阅.*确认导出范围.*待回答/)
assert.match(completedText, /已完成.*旧的完成未读会话.*完成未读/)
assert.match(recentText, /最近会话.*3.*最近读过的会话.*稍早读过的会话.*很久以前读过的会话/, 'all eligible sessions are sorted newest first')
assert.ok(recentText.indexOf('最近读过的会话') < recentText.indexOf('稍早读过的会话'), 'recent group is ordered by recency')
assert.equal(recent.props.className, 'dsh-act-group dsh-act-groupRecent')
assert.doesNotMatch(runningText, /导出报表/, 'pending takes precedence over running')
assert.doesNotMatch(completedText, /导出报表|子任务仍在运行/, 'pending and live child activity take precedence over unread')
assert.doesNotMatch([runningText, pendingText, completedText, recentText].join(' '), /空白草稿|独立子智能体卡片|已归档会话/)

const firstCard = running.props.children[1].props.children[0]
const button = firstCard.type(firstCard.props).props.children[0]
assert.equal(button.type, 'button')
assert.equal(button.props.className, 'dsh-act-card')
button.props.onClick()
const recentScroll = recent.props.children[1]
assert.equal(recentScroll.props.className, 'dsh-act-recentScroll')
const recentList = recentScroll.props.children[0]
assert.equal(recentList.type, 'ul')
assert.equal(recentList.props.className, 'dsh-act-recentList')
const recentItem = recentList.props.children[0]
const recentButton = recentItem.type(recentItem.props).props.children[0]
assert.equal(recentButton.type, 'button')
assert.equal(recentButton.props.className, 'dsh-act-recentRow')
assert.deepEqual(recentButton.props.children.map(child => child.props.className), [
  'dsh-act-recentTitle', 'dsh-act-ws', 'dsh-act-time',
])
recentButton.props.onClick()
assert.deepEqual(opened, ['parent', 'idle'])

statuses.set('done', { running: false, completionUnread: false })
const emptyCompleted = renderGroups()[2]
assert.match(outline(emptyCompleted).join(' '), /已完成.*0.*没有完成未读的会话/)
const emptyArt = emptyCompleted.props.children[1].props.children[0]
assert.equal(emptyArt.props.className, 'dsh-act-emptyArt dsh-act-completed')
assert.equal(emptyArt.props['aria-hidden'], 'true')
assert.doesNotMatch(outline(renderGroups()[2]).join(' '), /旧的完成未读会话/)

statuses.set('idle', { running: true })
statuses.set('idle2', { running: true })
statuses.set('oldidle', { running: true })
statuses.set('done', { running: true })
assert.match(outline(renderGroups()[3]).join(' '), /最近会话.*0.*没有其他会话/)

for (let index = 0; index < 35; index++) {
  const id = 'history-' + index
  sessionsSnapshot.ids.push(id)
  sessionsSnapshot.byId[id] = { title: id, updatedAt: NOW - (index + 1) * day }
}
function recentPage() {
  const section = renderGroups()[3]
  const [, scroll, loadMore] = section.props.children
  const list = scroll.props.children[0]
  return { ids: list.props.children.map(item => item.props.row.sessionId), loadMore }
}
recentSectionHeight = 5 * 41
const initialPage = recentPage()
assert.equal(initialPage.ids.length, 5)
assert.equal(initialPage.ids[0], 'history-0')
assert.deepEqual(initialPage.loadMore.props.children, ['加载更多'])
initialPage.loadMore.props.onClick()
const secondPage = recentPage()
assert.equal(secondPage.ids.length, 25)
assert.deepEqual(secondPage.ids.slice(0, 5), initialPage.ids)
assert.equal(secondPage.ids[5], 'history-5')
secondPage.loadMore.props.onClick()
const lastPage = recentPage()
assert.equal(lastPage.ids.length, 35)
assert.equal(lastPage.ids[34], 'history-34')
assert.equal(lastPage.loadMore, undefined)

const Icon = registrations[0].component
statuses.clear()
statuses.set('s1', { running: true })
statuses.set('parent', { running: true })
statuses.set('s2', { pendingInteraction: { kind: 'approval' } })
statuses.set('plan', { pendingInteraction: { kind: 'plan-review' } })
statuses.set('question', { pendingInteraction: { kind: 'question' } })
statuses.set('done', { completionUnread: true })

function summaryOf() {
  const glyph = Icon({ size: 16 })
  assert.equal(glyph.type, 'span')
  assert.equal(glyph.props.children[0].type, 'svg')
  const summary = glyph.props.children[1]
  if (summary === null) return null
  assert.equal(summary.props.className, 'dsh-act-summary')
  return summary.props.children.map(item => ({
    className: item.props.className,
    text: item.props.children[0],
    title: item.props.title,
  }))
}

assert.deepEqual(summaryOf(), [
  { className: 'dsh-act-summaryItem dsh-act-running', text: '2', title: '2 个进行中' },
  { className: 'dsh-act-summaryItem dsh-act-pending', text: '3', title: '3 个待审核' },
  { className: 'dsh-act-summaryItem dsh-act-completed', text: '1', title: '1 个完成未读' },
], 'all three states show at once')

assert.equal(Icon({ size: 18 }).props.children[1].props.className, 'dsh-act-runDot dsh-act-pending', 'rail keeps one priority dot')

statuses.set('s2', { running: false })
statuses.set('plan', { running: false })
statuses.set('question', { running: false })
assert.deepEqual(summaryOf().map(item => item.text), ['2', '1'], 'a cleared state drops its badge')
assert.equal(Icon({ size: 18 }).props.children[1].props.className, 'dsh-act-runDot dsh-act-completed')

statuses.set('done', { completionUnread: false })
assert.deepEqual(summaryOf(), [{ className: 'dsh-act-summaryItem dsh-act-running', text: '2', title: '2 个进行中' }])

for (const id of ['s1', 's2', 'parent', 'child', 'done', 'idle', 'idle2', 'oldidle']) statuses.set(id, { running: false })
assert.equal(summaryOf(), null, 'nothing shown when there is nothing to report')
assert.equal(Icon({ size: 18 }).props.children[1], null)

console.log('smoke OK')
