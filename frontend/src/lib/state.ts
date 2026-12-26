import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { toast } from 'sonner'
import { api, cache, problem, refresh, stream } from './api'
import type { Input, Run, Workspace, CompareInput } from './types'

export type Theme = 'light' | 'dark' | 'system'
type UI = {
  theme: Theme
  setTheme: (theme: Theme) => void
  collapsed: boolean
  toggle: () => void
  search: boolean
  showSearch: (v: boolean) => void
  drawer: boolean
  showDrawer: (v: boolean) => void
}
export const useUI = create<UI>((set) => ({
  theme: (localStorage.getItem('theme') as Theme) || 'light',
  setTheme(theme) {
    localStorage.setItem('theme', theme)
    set({ theme })
  },
  collapsed: localStorage.getItem('rail') === 'true',
  toggle() {
    set(({ collapsed }) => {
      localStorage.setItem('rail', String(!collapsed))
      return { collapsed: !collapsed }
    })
  },
  search: false,
  showSearch(search) {
    set({ search })
  },
  drawer: false,
  showDrawer(drawer) {
    set({ drawer })
  },
}))

export function applyTheme(theme: Theme) {
  const dark =
    theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}
applyTheme(useUI.getState().theme)

export function useAction() {
  const [pending, set] = useState(false)
  const locked = useRef(false)
  async function act(fn: () => Promise<unknown>) {
    if (locked.current) return
    set(true)
    locked.current = true
    try {
      await fn()
    } catch (err) {
      problem(err)
    } finally {
      set(false)
      locked.current = false
    }
  }
  return { pending, act }
}

export function useDebounced<T>(value: T, ms = 200) {
  const [state, set] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => set(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return state
}

interface Generation {
  pending: boolean
  stopping: boolean
  active: Run | null
  peer: Run | null
  controller: AbortController | null
  begin: (input: Input | CompareInput, onStart: (run: Run) => void) => Promise<void>
  stop: () => Promise<void>
  stopOne: (id: string) => Promise<void>
}
export const useGeneration = create<Generation>((set, get) => ({
  pending: false,
  stopping: false,
  active: null,
  peer: null,
  controller: null,
  async begin(input, onStart) {
    if (get().pending) {
      toast.info('请等上一次生成结束，或先停止生成。')
      return
    }
    const controller = new AbortController()
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    set({ pending: true, controller, active: null, peer: null, stopping: false })
    try {
      const models = cache.getQueryData<Workspace>(['space'])?.models || []
      const ids = 'model_ids' in input ? input.model_ids : [input.model_id]
      const expected_models = Object.fromEntries(
        models
          .filter((m) => m.id !== 'demo' && ids.includes(m.id))
          .map(({ id, api_base, model, protocol }) => [id, { api_base, model, protocol }]),
      )
      await stream(
        { ...input, id, expected_models },
        (frame) => {
          if (frame.type === 'delta') {
            const slot = frame.id === id ? 'active' : 'peer'
            const current = get()[slot]
            if (current) set({ [slot]: { ...current, output: current.output + frame.text } })
            return
          }
          const primary = frame.run.id === id
          set(primary ? { active: frame.run } : { peer: frame.run })
          if (frame.type === 'start') {
            if (primary) {
              onStart(frame.run)
              void cache.invalidateQueries({ queryKey: ['space'] })
            }
          } else {
            cache.setQueryData(['run', frame.run.id], frame.run)
            if (frame.run.status === 'cancelled') toast.info(frame.run.model_name + ' 已停止生成')
          }
        },
        controller.signal,
      )
    } catch (err) {
      if (!controller.signal.aborted) problem(err)
    } finally {
      await refresh()
      set({ pending: false, controller: null, active: null, peer: null, stopping: false })
    }
  },
  async stopOne(id) {
    try {
      await api('/runs/' + id + '/stop', 'POST')
    } catch (err) {
      problem(err)
    }
  },
  async stop() {
    const { active, peer, controller } = get()
    set({ stopping: true })
    if (active) {
      try {
        await Promise.all(
          [active, peer]
            .filter((job) => job?.status === 'running')
            .map((job) => api('/runs/' + job!.id + '/stop', 'POST')),
        )
      } catch {
        controller?.abort()
      }
    } else controller?.abort()
  },
}))

export function selectModel(space: Workspace, preferred?: string) {
  // If a previous connection disappeared, avoid sending personal context to a different address.
  return space.models.find((m) => m.id === (preferred ?? space.profile.default_model)) ?? space.models[0]
}

export function timeAgo(date: string) {
  const value = new Date(date),
    seconds = (Date.now() - value.getTime()) / 1000
  if (seconds < 60) return '刚刚'
  if (seconds < 3600) return Math.floor(seconds / 60) + ' 分钟前'
  if (seconds < 86400) return Math.floor(seconds / 3600) + ' 小时前'
  return value.toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
    ...(value.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  })
}
export function sizeLabel(n: number) {
  if (n < 1024) return n + ' B'
  if (n < 1024 ** 2) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 ** 2).toFixed(1) + ' MB'
}
export const statusLabel = { running: '生成中', success: '已完成', error: '未完成', cancelled: '已停止' }
export const shortcut = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl'
