import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { Flow } from './types'

// Only keep unfinished work in the current tab's memory. Do not persist it to disk,
// browser storage, the server or a URL. Callers remount when the draft scope changes.
const drafts = new Map<string, unknown>()

export type Replay = { text: string; files: string[]; left: string; right: string }
type Transfer = Flow & { replay?: Replay }
const transfers = new Map<string, Transfer>()

// Browsers may persist history.state to disk. Pass an opaque reference between
// routes and keep the text here, including prompts and edited comparison inputs.
export function transfer(data: Transfer) {
  const ref = crypto.getRandomValues(new Uint32Array(4)).join('-')
  transfers.set(ref, data)
  return { ref }
}

export function readTransfer(state: unknown): Transfer {
  if (!state || typeof state !== 'object' || !('ref' in state) || typeof state.ref !== 'string') return {}
  return transfers.get(state.ref) ?? {}
}

export function forgetDrafts(prefix = '') {
  if (!prefix) transfers.clear()
  for (const key of drafts.keys()) if (key.startsWith(prefix)) drafts.delete(key)
}

export function useDraft<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [current, put] = useState<T>(() => {
    if (drafts.has(key)) return drafts.get(key) as T
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  const snapshot = useRef(current)
  const change = useCallback<Dispatch<SetStateAction<T>>>(
    (update) => {
      const value =
        typeof update === 'function' ? (update as (previous: T) => T)(snapshot.current) : update
      snapshot.current = value
      // An intentionally cleared field must not bring its original input back on remount.
      if (value === undefined) drafts.delete(key)
      else drafts.set(key, value)
      put(value)
    },
    [key],
  )
  return [current, change]
}
