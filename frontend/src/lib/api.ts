import { QueryClient, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { Workspace, Run, Input, CompareInput, Model } from './types'

export class RequestError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 15000 } },
})

async function request(path: string, method: string, data?: unknown, signal?: AbortSignal) {
  const upload = data instanceof FormData
  let response: Response
  try {
    response = await fetch('/api' + path, {
      method,
      signal,
      headers: {
        'X-Yunyu': '1',
        ...(!upload && data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: upload ? data : JSON.stringify(data),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new Error('无法连接工作台，请确认后端服务正在运行。', { cause: err })
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    if (response.status === 401 && path !== '/login')
      cache.setQueryData(['session'], { authenticated: false, secured: true })
    throw new RequestError(
      typeof error?.detail === 'string' ? error.detail : '请求失败，请重试。',
      response.status,
    )
  }
  return response
}
export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return (await request(path, method, data, signal)).json()
}
export function refresh() {
  return cache.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
}
export async function save<T>(path: string, method: string, data?: unknown, notice?: string) {
  const result = await api<T>(path, method, data)
  await refresh()
  if (notice) toast.success(notice)
  return result
}
export function useSpace() {
  return useQuery({
    queryKey: ['space'],
    queryFn: () => api<Workspace>('/workspace'),
    staleTime: Infinity,
  }).data!
}
export function explain(e: unknown) {
  return e instanceof Error ? e.message : '发生意外错误，请重试。'
}
export function problem(e: unknown) {
  toast.error(explain(e))
}
export function download(name: string, data: Blob | string) {
  const href = URL.createObjectURL(
    typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data,
  )
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
export async function exportWord(name: string, text: string, plain = false) {
  if ([...text].length > 150000) throw new Error('Word 最多支持 15 万字符，请改用 Markdown 或 TXT 下载。')
  const response = await request('/export/docx', 'POST', { text, plain, name: name.slice(0, 80) })
  download(name + '.docx', await response.blob())
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('已复制到剪贴板')
  } catch {
    toast.error('无法访问剪贴板，请选择文字后手动复制。')
  }
}

export type Frame = { type: 'start' | 'done'; run: Run } | { type: 'delta'; text: string; id: string }
export async function stream(
  input: (Input | CompareInput) & {
    id: string
    expected_models?: Record<string, Pick<Model, 'api_base' | 'model' | 'protocol'>>
  },
  receive: (frame: Frame) => void,
  signal: AbortSignal,
) {
  const comparing = 'model_ids' in input
  const resp = await request(comparing ? '/comparisons' : '/runs', 'POST', input, signal)
  if (!resp.body) throw new Error('当前浏览器不支持流式响应。')
  const reader = resp.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  const finished = new Set<string>()
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    const packets = (rest + value).split(/\r?\n\r?\n/)
    rest = packets.pop() ?? ''
    for (const packet of packets) {
      if (!packet.startsWith('data:')) continue
      const frame: Frame = JSON.parse(packet.slice(5))
      receive(frame)
      if (frame.type === 'done') finished.add(frame.run.id)
    }
  }
  if (finished.size !== (comparing ? 2 : 1))
    throw new Error('生成连接已断开，可在历史记录中查看已保存的内容。')
}
