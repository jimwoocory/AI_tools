import { expect, it } from 'vitest'
import { locations } from './documents'

it('finds repeated literal text and does not interpret regex syntax', () => {
  expect(locations('岛。[ABC?].*\n[abc?].*', '[abc?].*')).toEqual([2, 11])
  expect(locations('🛶本周 50%_通过。本周 ', '本周')).toEqual([2, 12])
  expect(locations('没有匹配', '')).toEqual([])
  expect(locations('包含\\d+和123', '\\d+')).toEqual([2])
})
