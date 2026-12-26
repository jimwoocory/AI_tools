import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { Doc } from './types'

export type DocumentHit = Doc & { excerpt?: string }
export type DocumentScope = 'all' | 'saved' | 'uploaded'

export function useDocumentSearch(q: string, scope: DocumentScope = 'all', page = 0, limit = 24) {
  const params = new URLSearchParams({ q, scope, limit: String(limit), offset: String(page * limit) })
  return useQuery({
    queryKey: ['documents', q, scope, page, limit],
    queryFn: ({ signal }) =>
      api<{ items: DocumentHit[]; total: number }>(
        '/documents/search?' + params,
        'GET',
        undefined,
        signal,
      ),
    enabled: !!q,
  })
}

// Search for a literal phrase. Indices use UTF-16 to agree with browser string slicing.
export function locations(text: string, keyword: string) {
  if (!keyword) return []
  const pattern = new RegExp(keyword.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&'), 'giu')
  return Array.from(text.matchAll(pattern), (match) => match.index)
}
