import { afterEach, expect, it } from 'vitest'
import { transfer, readTransfer, forgetDrafts } from './drafts'

afterEach(() => forgetDrafts())

it('keeps forwarded text in memory and discards it on logout', () => {
  const text = 'private draft'
  const state = transfer({ text, file_ids: ['doc1'] })
  expect(JSON.stringify(state)).not.toContain(text)
  expect(JSON.stringify(state)).not.toContain('doc1')
  expect(readTransfer(JSON.parse(JSON.stringify(state)))).toEqual({ text, file_ids: ['doc1'] })
  forgetDrafts()
  expect(readTransfer(state)).toEqual({})
})

it('ignores raw or invalid navigation data, even after another transfer', () => {
  const a = transfer({ text: 'A' })
  const b = transfer({ text: 'B' })
  expect(readTransfer(a).text).toBe('A')
  expect(readTransfer(b).text).toBe('B')
  for (const state of [
    { text: 'disk data' },
    null,
    'invalid',
    { ref: 'unknown', text: 'B' },
    { ref: 42 },
  ])
    expect(readTransfer(state)).toEqual({})
})
