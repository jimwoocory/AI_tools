import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileSearch, FileText, Sparkles } from 'lucide-react'
import { api, useSpace } from '../lib/api'
import type { Excerpt, Model, Run } from '../lib/types'
import { useGeneration } from '../lib/state'
import { Empty, Failure, Loading, Modal } from './UI'

type Passage = Excerpt & { text: string; name: string }

export function EvidencePicker({
  files,
  question,
  model,
  text,
  onClose,
  onUse,
}: {
  files: string[]
  question: string
  model: Model
  text: string
  onClose: () => void
  onUse: (items: Excerpt[]) => void
}) {
  const { data, error } = useQuery({
    queryKey: ['passages', files, question],
    queryFn: ({ signal }) =>
      api<{ items: Passage[] }>('/documents/retrieve', 'POST', { file_ids: files, question }, signal),
  })
  const [checked, check] = useState<number[]>([])
  const pending = useGeneration((s) => s.pending)
  const items = data?.items || []
  const chosen = items.filter((_, i) => checked.includes(i))
  const size = chosen.reduce((sum, x) => sum + x.end - x.start, 0)
  function confirm() {
    onUse(chosen.map(({ file_id, start, end }) => ({ file_id, start, end })))
  }
  return (
    <Modal
      wide
      title="选择参考片段"
      description="已在工作区按关键词检索。请勾选需要的原文，本次只使用选中的片段。"
      onClose={onClose}
      footer={
        items.length > 0 ? (
          <div className="row wrap between evidence-actions">
            <small className="muted">
              已选 {chosen.length} 段 · {size.toLocaleString()} 字符
            </small>
            <button
              type="button"
              className="btn primary"
              onClick={confirm}
              disabled={!chosen.length || pending}
            >
              <Sparkles size={15} />
              {model.id === 'demo' ? '查看选段' : '发送选段并提问'}
            </button>
          </div>
        ) : undefined
      }
    >
      {!data ? (
        error ? (
          <Failure error={error} />
        ) : (
          <Loading text="正在本地检索…" />
        )
      ) : !items.length ? (
        <Empty icon={FileSearch} title="没有匹配到相关段落">
          <p>试试文档中出现的人名、项目或具体词语。本次没有调用模型。</p>
          <button className="btn" onClick={onClose}>
            修改问题
          </button>
        </Empty>
      ) : (
        <div className="stack">
          <div className="notice">
            <div className="evidence-question">{question}</div>
            {model.id === 'demo' ? (
              '本地演示只展示选中的原文，不调用 AI。'
            ) : (
              <>
                问题、选段和文件名将发送至 {new URL(model.api_base).host}。
                {text.trim() && <>输入框中的 {[...text].length.toLocaleString()} 个字符也会一起发送。</>}
              </>
            )}
          </div>
          <div className="row between">
            <strong>匹配到 {items.length} 段</strong>
            <button
              type="button"
              className="text-link"
              onClick={() => check(checked.length === items.length ? [] : items.map((_, i) => i))}
            >
              {checked.length === items.length ? '取消全选' : '全选'}
            </button>
          </div>
          <div className="evidence-list">
            {items.map((item, index) => (
              <label key={item.file_id + '-' + item.start} className="passage">
                <input
                  type="checkbox"
                  checked={checked.includes(index)}
                  onChange={(e) =>
                    check(e.target.checked ? [...checked, index] : checked.filter((n) => n !== index))
                  }
                />
                <span>
                  <strong>
                    <FileText size={14} /> {item.name}
                  </strong>
                  {item.text}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}

export function Sources({ run }: { run: Run }) {
  const { documents } = useSpace()
  const sources = run.attachments
    .flatMap((d) => (d.excerpts || []).map((ex) => ({ ...ex, id: d.id, name: d.name })))
    .sort((a, b) => a.index - b.index)
  if (!sources.length) return null
  return (
    <div className="sources">
      <strong>本次参考的原文</strong>
      {sources.map((s) =>
        documents.some((d) => d.id === s.id) ? (
          <Link to={'/files/' + s.id} state={{ excerpt: s }} key={s.index} className="row">
            <FileText size={15} />
            <span className="truncate">
              [{s.index}] {s.name}
            </span>
            <small>{s.end - s.start} 字符</small>
          </Link>
        ) : (
          <small key={s.index}>
            [{s.index}] {s.name}（已删除）
          </small>
        ),
      )}
    </div>
  )
}
