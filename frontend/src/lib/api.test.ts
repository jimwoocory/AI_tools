import { afterEach, expect, it, vi } from 'vitest'
import { api, stream, type Frame } from './api'

afterEach(() => vi.unstubAllGlobals())
const payload = { id: 'a'.repeat(20), text: '测试', model_id: 'demo' }
it('delivers split UTF-8 SSE frames in order across network chunk boundaries', async () => {
  const body = new ReadableStream({
    start(controller) {
      const bytes = new TextEncoder().encode(
        ': keep-alive\n\ndata: {"type":"delta","text":"你好"}\r\n\r\ndata: {"type":"done","run":{}}\n\n',
      )
      for (const b of bytes) controller.enqueue(Uint8Array.of(b))
      controller.close()
    },
  })
  vi.stubGlobal('fetch', async () => new Response(body))
  const frames: Frame[] = []
  await stream(payload, (frame) => frames.push(frame), new AbortController().signal)
  expect(frames).toEqual([
    { type: 'delta', text: '你好' },
    { type: 'done', run: {} },
  ])
})
it('detects a prematurely ended stream', async () => {
  vi.stubGlobal('fetch', async () => new Response('data: {"type":"delta","text":"开头"}\n\n'))
  await expect(stream(payload, () => {}, new AbortController().signal)).rejects.toThrow(/断开/)
})
it('surfaces the safe API message on validation errors', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response(JSON.stringify({ detail: '文件过大' }), { status: 413 }),
  )
  await expect(api('/documents')).rejects.toThrow('文件过大')
})

it('requires separate terminal events from both models', async () => {
  const body = 'data: {"type":"done","run":{"id":"a"}}\n\n'
  vi.stubGlobal('fetch', async () => new Response(body + body))
  await expect(
    stream(
      { id: 'x', text: '同一个问题', model_ids: ['a', 'b'] },
      () => {},
      new AbortController().signal,
    ),
  ).rejects.toThrow(/断开/)
})
