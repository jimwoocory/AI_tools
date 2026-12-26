import { describe, it, expect } from 'vitest'
import { fill, vars, suggestions } from './prompts'

describe('prompt interpolation', () => {
  it('deduplicates fields in order', () => {
    expect(vars('给 {{ 姓名 }} 发一封 {{类型}} 邮件，称呼{{姓名}}')).toEqual(['姓名', '类型'])
  })
  it('never interprets input as expressions or replacement patterns', () => {
    expect(fill('{{变量}} / {{变量}}', { 变量: '{{原样}}$&' })).toBe('{{原样}}$& / {{原样}}$&')
  })
  it('keeps all supplied prompts fillable and distinct', () => {
    expect(new Set(suggestions.map((p) => p.title)).size).toBe(suggestions.length)
    for (const p of suggestions) {
      const keys = vars(p.body)
      expect(keys.length).toBeGreaterThan(0)
      expect(fill(p.body, Object.fromEntries(keys.map((k) => [k, 'test'])))).not.toMatch(/[{}]/)
    }
  })
})

it('bounds repeated fields and only uses submitted values', () => {
  expect(fill('{{constructor}} {{toString}}', {})).toBe(' ')
  expect(() => fill('{{正文}}'.repeat(300), { 正文: '字'.repeat(60000) })).toThrow(/超过/)
})
