import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import {
  Blocks,
  BookOpenText,
  Box,
  ChartNoAxesColumn,
  Columns2,
  ChevronRight,
  Clock3,
  Command,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  LoaderCircle,
  Square,
  Menu,
  MessageSquare,
  Moon,
  PanelLeft,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react'
import { api, cache, problem, useSpace } from '../lib/api'
import { forgetDrafts, transfer } from '../lib/drafts'
import { useDocumentSearch } from '../lib/documents'
import { suggestions } from '../lib/prompts'
import { applyTheme, shortcut, useDebounced, useUI, useGeneration } from '../lib/state'
import type { Feed, Flow, Summary } from '../lib/types'
import { Art } from './Artwork'
import { Empty, IconButton, Modal } from './UI'

type NavItem = [string, string, LucideIcon]
const primary: NavItem[] = [
  ['/', '工作台', LayoutDashboard],
  ['/tools', '工具箱', Blocks],
  ['/compare', '模型对比', Columns2],
  ['/prompts', '提示词库', BookOpenText],
  ['/files', '我的文件', FolderOpen],
  ['/history', '历史记录', Clock3],
]
const secondary: NavItem[] = [
  ['/models', '模型管理', Box],
  ['/usage', '用量统计', ChartNoAxesColumn],
  ['/settings', '偏好设置', Settings],
]
const nav = [...primary, ...secondary]
export function urlFor(row: Summary) {
  return row.peer_id
    ? '/compare/' + row.id
    : row.conversation_id
      ? '/chat/' + row.conversation_id + '#run-' + row.id
      : '/history/' + row.id
}

const sessionChannel = 'yunyu-workspace-session'
let leaving = false

function leaveWorkspace() {
  if (leaving) return
  leaving = true
  useGeneration.getState().controller?.abort()
  forgetDrafts()
  cache.clear()
  window.location.replace('/')
}

async function logout() {
  try {
    await api('/logout', 'POST')
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(sessionChannel)
      channel.postMessage('logout')
      channel.close()
    }
    leaveWorkspace()
  } catch (e) {
    problem(e)
  }
}

function Rail({ compact = false }: { compact?: boolean }) {
  const { profile, secured, conversations } = useSpace()
  const { showDrawer } = useUI()
  const navigate = useNavigate()
  const link = ([to, label, Icon]: NavItem) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      className={({ isActive }) => 'nav-link ' + (isActive ? 'selected' : '')}
      aria-label={label}
      title={compact ? label : undefined}
    >
      <Icon size={19} />
      <span>{label}</span>
    </NavLink>
  )
  return (
    <div className={'rail ' + (compact ? 'compact' : '')}>
      <Link to="/" className="brand" aria-label="云屿 AI 首页">
        <img src="/logo.svg" width={34} height={34} alt="" />
        <span>
          云屿 <b>AI</b>
        </span>
      </Link>
      <button
        className="new-chat"
        aria-label="新建对话"
        onClick={() => navigate('/chat', { state: { new: true } })}
        title="新建对话"
      >
        <Plus size={19} strokeWidth={2.2} />
        <span>新建对话</span>
      </button>
      <nav aria-label="功能" className="nav-group">
        {primary.map(link)}
      </nav>
      <div className="nav-recent">
        {!compact && conversations.length > 0 && (
          <>
            <div className="side-label">最近对话</div>
            {conversations.slice(0, 6).map((c) => (
              <NavLink className="nav-link" key={c.id} to={'/chat/' + c.id}>
                {c.pinned ? <Pin size={14} /> : <MessageSquare size={14} />}
                <span>{c.title}</span>
              </NavLink>
            ))}
          </>
        )}
      </div>
      <nav aria-label="管理" className="nav-group lower">
        {secondary.map(link)}
      </nav>
      <div className="profile">
        <button
          className="profile-button"
          onClick={() => {
            showDrawer(false)
            navigate('/settings')
          }}
          aria-label={compact ? '个人信息' : undefined}
        >
          <span className="avatar" />
          <span className="user-info">
            <b>{profile.name}</b>
            <small>
              <i />
              本地工作区
            </small>
          </span>
        </button>
        {!compact && secured && (
          <IconButton label="退出登录" onClick={logout}>
            <LogOut size={16} />
          </IconButton>
        )}
      </div>
    </div>
  )
}

type Hit = {
  label: string
  path: string
  kind: string
  icon: ReactNode
  state?: Flow & { documentQuery?: string }
}
function SearchPanel() {
  const { tools, prompts, conversations } = useSpace()
  const navigate = useNavigate()
  const { showSearch } = useUI()
  const [value, setValue] = useState('')
  const [index, setIndex] = useState(0)
  const key = value.trim().toLowerCase()
  const term = useDebounced(key)
  const { data, isLoading } = useQuery({
    queryKey: ['search', term],
    queryFn: ({ signal }) =>
      api<Feed>('/runs?limit=8&q=' + encodeURIComponent(term), 'GET', undefined, signal),
    enabled: !!term,
  })
  const files = useDocumentSearch(term, 'all', 0, 5)
  const matches = (s: string) => s.toLowerCase().includes(key)
  const hits: Hit[] = [
    ...tools
      .filter((t) => matches(t.name + t.description))
      .slice(0, key ? 8 : 4)
      .map((t) => ({
        label: t.name,
        path: '/tools/' + t.id,
        kind: '工具',
        icon: <Art id={t.id} size={24} />,
      })),
    ...nav
      .filter(([, n]) => matches(n))
      .map(([p, n, I]) => ({ label: n, path: p, kind: '页面', icon: <I size={18} /> })),
    ...(key
      ? [
          ...(key === term ? files.data?.items || [] : []).map((d) => ({
            label: d.name,
            kind: matches(d.name) ? '文件' : '文件正文',
            path: '/files/' + d.id,
            state: { documentQuery: key },
            icon: <FolderOpen size={18} />,
          })),
          ...[...prompts, ...suggestions]
            .filter((p) => matches(p.title + p.body))
            .slice(0, 5)
            .map((p) => ({
              label: p.title,
              kind: '提示词',
              path: '/chat',
              state: { prompt: p },
              icon: <BookOpenText size={18} />,
            })),
          ...conversations
            .filter((c) => matches(c.title))
            .slice(0, 4)
            .map((c) => ({
              label: c.title,
              path: '/chat/' + c.id,
              kind: '对话',
              icon: <MessageSquare size={18} />,
            })),
          ...(key === term ? data?.items || [] : []).map((r) => ({
            label: r.title,
            path: urlFor(r),
            kind: r.tool_name,
            icon: <Clock3 size={18} />,
          })),
        ]
      : []),
  ]
  const pick = (hit?: Hit) => {
    if (hit) {
      showSearch(false)
      navigate(hit.path, { state: hit.state?.prompt ? transfer(hit.state) : hit.state })
    }
  }
  function move(i: number) {
    if (!hits.length) return
    const position = (i + hits.length) % hits.length
    setIndex(position)
    document.getElementById('hit-' + position)?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <Modal title="全局搜索" className="search-panel" onClose={() => showSearch(false)}>
      <label className="search-input">
        <Search size={20} />
        <input
          placeholder="搜索工具、提示词、文件或对话"
          autoFocus
          maxLength={150}
          value={value}
          aria-label="全局搜索"
          onChange={(e) => {
            setValue(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              move(index + 1)
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              move(index - 1)
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              pick(hits[index])
            }
          }}
        />
      </label>
      <div className="search-results">
        {!key && <p>快速访问</p>}
        {hits.map((hit, i) => (
          <button
            id={'hit-' + i}
            className={index === i ? 'selected' : ''}
            key={i}
            onMouseMove={() => setIndex(i)}
            onClick={() => pick(hit)}
          >
            {hit.icon}
            <span>{hit.label}</span>
            <small>{hit.kind}</small>
          </button>
        ))}
        {!hits.length && !isLoading && !files.isLoading && key === term && (
          <Empty icon={Search} title="没有匹配的内容" />
        )}
      </div>
      <footer>
        ↑ ↓ 选择 <span>Enter 打开</span> <span>Esc 关闭</span>
      </footer>
    </Modal>
  )
}

function BackgroundRun() {
  const { pathname, search } = useLocation()
  const active = useGeneration((s) => s.active)
  const pending = useGeneration((s) => s.pending)
  const stopping = useGeneration((s) => s.stopping)
  const stop = useGeneration((s) => s.stop)
  if (!active || !pending) return null
  const destination = active.peer_id
    ? '/compare/' + active.id
    : active.conversation_id
      ? '/chat/' + active.conversation_id
      : '/tools/' + active.tool_id + '?run=' + active.id
  if (destination === pathname + search) return null
  return (
    <div className="job-progress">
      <Link className="row" to={destination} aria-label="查看进行中的任务">
        <LoaderCircle className="spin" size={16} />
        <span>{active.peer_id ? '模型对比中' : '正在生成'}</span>
      </Link>
      <IconButton label="停止后台任务" onClick={stop} disabled={stopping}>
        <Square size={13} />
      </IconButton>
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname, hash, key } = useLocation()
  const { theme, setTheme, collapsed, toggle, search, showSearch, drawer, showDrawer } = useUI()
  const { tools, conversations, secured } = useSpace()
  useEffect(() => {
    if (!secured) return
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(sessionChannel) : undefined
    if (channel)
      channel.onmessage = (event) => {
        if (event.data === 'logout') leaveWorkspace()
      }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', restored)
    return () => {
      channel?.close()
      window.removeEventListener('pageshow', restored)
    }
  }, [secured])
  const [, page, id] = pathname.split('/')
  const title =
    nav.find(([path]) => path === '/' + page)?.[1] ?? (page === 'chat' ? 'AI 对话' : '云屿 AI')
  const sub =
    page === 'tools'
      ? tools.find((t) => t.id === id)?.name
      : page === 'chat'
        ? conversations.find((c) => c.id === id)?.title
        : id
          ? '查看详情'
          : null
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!hash) main.current?.scrollTo(0, 0)
    showDrawer(false)
  }, [key, hash, showDrawer])
  useEffect(() => {
    document.title = (sub || title) + ' · 云屿 AI'
  }, [sub, title])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => applyTheme(theme)
    apply()
    media.addEventListener('change', apply)
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.isComposing) {
        e.preventDefault()
        if (!document.querySelector('[role="dialog"]') || useUI.getState().search)
          showSearch(!useUI.getState().search)
      }
    }
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('keydown', keys)
      media.removeEventListener('change', apply)
    }
  }, [theme, showSearch])
  const dark =
    theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  return (
    <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
      <aside>
        <Rail compact={collapsed} />
      </aside>
      <Dialog.Root open={drawer} onOpenChange={showDrawer}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content aria-describedby={undefined} className="drawer">
            <Dialog.Title className="sr">导航</Dialog.Title>
            <Dialog.Close aria-label="关闭菜单" className="icon-btn">
              <X size={16} />
            </Dialog.Close>
            <Rail />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="body">
        <header className="topbar">
          <IconButton
            className="desktop-only"
            label={collapsed ? '展开侧栏' : '收起侧栏'}
            onClick={toggle}
          >
            <PanelLeft size={18} />
          </IconButton>
          <IconButton className="mobile-only" label="打开导航" onClick={() => showDrawer(true)}>
            <Menu size={20} />
          </IconButton>
          <span className="vline" />
          {sub ? (
            <>
              <Link className="trail" to={'/' + page}>
                {title}
              </Link>
              <ChevronRight size={14} className="muted" />
              <span className="page-label">{sub}</span>
            </>
          ) : (
            <span className="page-label">{title}</span>
          )}
          <div className="grow" />
          <BackgroundRun />
          <button
            type="button"
            className="global-search"
            aria-label={'搜索工具、文件、对话 ' + shortcut + ' K 全局搜索'}
            onClick={() => showSearch(true)}
          >
            <Search size={16} />
            <span>搜索工具、文件、对话</span>
            <kbd>{shortcut === '⌘' ? <Command size={12} /> : shortcut} K</kbd>
          </button>
          <IconButton
            label={dark ? '浅色模式' : '深色模式'}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </IconButton>
        </header>
        <main ref={main} className={page === 'chat' ? 'chat-main' : ''}>
          <div className="page">{children}</div>
        </main>
      </div>
      {search && <SearchPanel />}
    </div>
  )
}
