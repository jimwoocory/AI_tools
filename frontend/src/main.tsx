import { StrictMode, lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Routes, Route } from 'react-router-dom'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import * as Tooltip from '@radix-ui/react-tooltip'
import { Toaster } from 'sonner'
import { SearchX } from 'lucide-react'
import type { Workspace as Space } from './lib/types'
import { forgetDrafts } from './lib/drafts'
import { api, cache } from './lib/api'
import { useUI, useAction } from './lib/state'
import { Shell } from './components/Shell'
import { Empty, Failure, Loading } from './components/UI'
import { Home } from './features/Home'
import './base.css'
import './shell.css'
import './home.css'
import './work.css'

const Tools = lazy(() => import('./features/Tools').then((m) => ({ default: m.Tools })))
const ToolPage = lazy(() => import('./features/Tools').then((m) => ({ default: m.ToolPage })))
const Compare = lazy(() => import('./features/Compare').then((m) => ({ default: m.Compare })))
const Chat = lazy(() => import('./features/Chat').then((m) => ({ default: m.Chat })))
const Prompts = lazy(() => import('./features/Prompts').then((m) => ({ default: m.Prompts })))
const Files = lazy(() => import('./features/Files').then((m) => ({ default: m.Files })))
const DocumentView = lazy(() => import('./features/Files').then((m) => ({ default: m.DocumentView })))
const History = lazy(() => import('./features/History').then((m) => ({ default: m.History })))
const HistoryDetail = lazy(() => import('./features/History').then((m) => ({ default: m.HistoryDetail })))
const Models = lazy(() => import('./features/Models').then((m) => ({ default: m.Models })))
const Settings = lazy(() => import('./features/Settings').then((m) => ({ default: m.Settings })))
const UsagePage = lazy(() => import('./features/Settings').then((m) => ({ default: m.UsagePage })))

function Login() {
  useEffect(() => {
    forgetDrafts()
    cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
    document.title = '登录云屿 AI'
  }, [])
  const [password, set] = useState('')
  const { pending, act } = useAction()
  function submit(event: FormEvent) {
    event.preventDefault()
    void act(async () => {
      await api('/login', 'POST', { password })
      await cache.invalidateQueries({ queryKey: ['session'] })
    })
  }
  return (
    <div className="centered">
      <form onSubmit={submit} className="login stack">
        <img width={48} src="/logo.svg" alt="" />
        <h1>登录云屿 AI</h1>
        <label className="labeled">
          工作区密码
          <input
            autoFocus
            className="field"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={pending}>
          进入工作台
        </button>
      </form>
    </div>
  )
}

function Workspace() {
  const state = useQuery({
    queryKey: ['space'],
    queryFn: () => api<Space>('/workspace'),
    staleTime: Infinity,
  })
  if (!state.data)
    return (
      <div className="centered">
        {state.error ? <Failure error={state.error} /> : <Loading text="正在打开工作区…" />}
      </div>
    )
  return (
    <Shell>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chat/:id?" element={<Chat />} />
          <Route path="/compare/:id?" element={<Compare />} />
          <Route path="/prompts" element={<Prompts />} />
          <Route path="/files" element={<Files />} />
          <Route path="/files/:id" element={<DocumentView />} />
          <Route path="/history" element={<History />} />
          <Route path="/history/:id" element={<HistoryDetail />} />
          <Route path="/models" element={<Models />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/usage" element={<UsagePage />} />
          <Route path="/tools" element={<Tools />} />
          <Route path="/tools/:toolId" element={<ToolPage />} />
          <Route
            path="*"
            element={
              <Empty icon={SearchX} title="没有找到此页面">
                <Link className="btn" to="/">
                  返回工作台
                </Link>
              </Empty>
            }
          />
        </Routes>
      </Suspense>
    </Shell>
  )
}
function App() {
  const { data, error } = useQuery({
    queryKey: ['session'],
    queryFn: () => api<{ authenticated: boolean; secured: boolean }>('/session'),
    refetchOnWindowFocus: (q) => (q.state.data?.secured ? 'always' : false),
  })
  const theme = useUI((s) => s.theme)
  return (
    <Tooltip.Provider delayDuration={380}>
      {data ? (
        data.authenticated ? (
          <Workspace />
        ) : (
          <Login />
        )
      ) : (
        <div className="centered">{error ? <Failure error={error} /> : <Loading />}</div>
      )}
      <Toaster richColors position="top-center" theme={theme} closeButton duration={3200} />
    </Tooltip.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
