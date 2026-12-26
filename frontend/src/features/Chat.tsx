import { suggestions } from '../lib/prompts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { Composer } from '../components/Composer'
import { ExportButton, ForwardButton, RunNotice, SaveButton, SaveFavorite } from '../components/Results'
import { RichText } from '../components/RichText'
import { Confirm, DisableOnSubmit, Dropdown, Failure, IconButton, Loading, Modal } from '../components/UI'
import { api, save, refresh, copy, useSpace, problem } from '../lib/api'
import { readTransfer } from '../lib/drafts'
import { selectModel, useGeneration } from '../lib/state'
import type { Conversation, Flow, Run, Thread, Prompt } from '../lib/types'

export function ConversationMenu({ item, onDelete }: { item: Conversation; onDelete: () => void }) {
  const [mode, set] = useState<'rename' | 'remove'>()
  const [title, rename] = useState(item.title)
  const url = '/conversations/' + item.id
  return (
    <>
      <Dropdown
        label="对话选项"
        trigger={<Ellipsis size={18} />}
        items={[
          {
            label: '重命名',
            icon: Pencil,
            onSelect: () => {
              rename(item.title)
              set('rename')
            },
          },
          {
            label: item.pinned ? '取消置顶' : '置顶对话',
            icon: item.pinned ? PinOff : Pin,
            onSelect: () => save(url, 'PATCH', { pinned: !item.pinned }).catch(problem),
          },
          { label: '删除对话', icon: Trash2, danger: true, divider: true, onSelect: () => set('remove') },
        ]}
      />
      {mode === 'rename' && (
        <Modal title="重命名对话" onClose={() => set(undefined)}>
          <DisableOnSubmit
            onSubmit={async () => {
              await save(url, 'PATCH', { title }, '已重命名')
              set(undefined)
            }}
          >
            <input
              aria-label="对话名称"
              className="field"
              value={title}
              onChange={(e) => rename(e.target.value)}
              required
              maxLength={80}
            />
          </DisableOnSubmit>
        </Modal>
      )}
      {mode === 'remove' && (
        <Confirm
          title="删除整段对话？"
          description="所有消息、重新生成的版本及相应历史记录将一并删除。已保存的文件和用量统计会保留。"
          onClose={() => set(undefined)}
          onConfirm={async () => {
            await api(url, 'DELETE')
            onDelete()
            await refresh()
          }}
        />
      )}
    </>
  )
}

function groupVersions(runs: Run[]) {
  const all: Run[][] = []
  const byId = new Map<string, Run[]>()
  for (const run of runs) {
    const group = run.replaces_id ? byId.get(run.replaces_id) : undefined
    if (group) {
      group.push(run)
      byId.set(run.id, group)
    } else {
      const first = [run]
      all.push(first)
      byId.set(run.id, first)
    }
  }
  return all
}

function Exchange({
  versions,
  current,
  last,
  onRetry,
  onChange,
}: {
  versions: Run[]
  current: number
  last: boolean
  onRetry: () => void
  onChange: (n: number) => void
}) {
  const item = versions[current]
  const pending = useGeneration((s) => s.pending)
  return (
    <article className="exchange" id={'run-' + item.id}>
      <div className="question">
        {item.attachments.length > 0 && (
          <div className="row wrap">
            {item.attachments.map((f) => (
              <span className="file-pill" key={f.id}>
                <FileText size={14} />
                <span>{f.name}</span>
              </span>
            ))}
          </div>
        )}
        {item.text && <div>{item.text}</div>}
      </div>
      <div className="answer">
        <img src="/logo.svg" alt="" width={27} />
        <div className="answer-body">
          <div className="answer-label">
            {item.model_name}
            {item.model_id === 'demo' && <small>未调用 AI</small>}
            {versions.length > 1 && (
              <div className="versions">
                <IconButton label="上一版本" disabled={!current} onClick={() => onChange(current - 1)}>
                  <ChevronLeft size={15} />
                </IconButton>
                {current + 1} / {versions.length}
                <IconButton
                  label="下一版本"
                  disabled={current === versions.length - 1}
                  onClick={() => onChange(current + 1)}
                >
                  <ChevronRight size={15} />
                </IconButton>
              </div>
            )}
          </div>
          {item.status === 'running' && !item.output ? (
            <div role="status" className="thinking">
              正在生成…
            </div>
          ) : (
            <RichText value={item.output} plain={item.status === 'running'} />
          )}
          <RunNotice run={item} />
          {item.status !== 'running' && (
            <div className="row tight answer-actions">
              {item.output && (
                <>
                  <IconButton label="复制回复" onClick={() => copy(item.output)}>
                    <Copy size={16} />
                  </IconButton>
                  <SaveFavorite run={item} />
                  <SaveButton text={item.output} name={item.title} source={item.id} small />
                  <ExportButton text={item.output} name={item.title} small />
                  <ForwardButton text={item.output} source={item.id} small />
                </>
              )}
              {last && (
                <IconButton label="重新生成" onClick={onRetry} disabled={pending}>
                  <RefreshCw size={16} />
                </IconButton>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

function ThreadView({ id }: { id: string }) {
  const nav = useNavigate()
  const { hash, state } = useLocation()
  const space = useSpace()
  const { active: mainJob, peer, begin } = useGeneration()
  const active = peer?.conversation_id === id ? peer : mainJob
  const { data, error } = useQuery({
    queryKey: ['chat', id],
    queryFn: () => api<Thread>('/conversations/' + id),
    refetchInterval: (q) =>
      q.state.data?.runs.some((r) => r.status === 'running') && !active ? 1200 : false,
  })
  const feed = useRef<HTMLDivElement>(null)
  const follow = useRef(!hash)
  const [scrolled, scroll] = useState(false)
  const [versions, show] = useState<Record<string, number>>({})
  const [model, select] = useState<string>()
  const runs = data?.runs.slice() || []
  if (active?.conversation_id === id) {
    const i = runs.findIndex((r) => r.id === active.id)
    if (i === -1) runs.push(active)
    else runs[i] = active
  }
  const last = runs.at(-1)
  const grouped = groupVersions(runs)
  const currentModel = selectModel(space, model ?? last?.model_id ?? state?.model_id)
  const ready = !!data
  useLayoutEffect(() => {
    if (!feed.current || !ready) return
    if (hash && !active) {
      const target = document.getElementById(hash.slice(1))
      if (target) {
        target.scrollIntoView({ block: 'start' })
        return
      }
    }
    if (follow.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [ready, hash, active, last?.id])
  useEffect(() => {
    if (!active || active.conversation_id !== id) return
    if (!active.output) {
      follow.current = true
      scroll(false)
    }
  }, [active, id])
  if (!data) return error ? <Failure error={error} back="/history" /> : <Loading />
  function retry() {
    if (!last) return
    show({})
    if (hash) nav('/chat/' + id, { replace: true })
    void begin(
      {
        text: last.text,
        file_ids: last.attachments.map((doc) => doc.id),
        conversation_id: id,
        model_id: currentModel.id,
        replaces_id: last.id,
      },
      () => {},
    )
  }
  function selectedVersion(v: Run[]) {
    const requested = hash ? v.findIndex((x) => '#run-' + x.id === hash) : -1
    const choice = versions[v[0].id] ?? (requested >= 0 ? requested : v.length - 1)
    return v.at(-1)?.status === 'running' ? v.length - 1 : Math.min(v.length - 1, choice)
  }
  const full = grouped
    .map((v) => {
      const r = v[selectedVersion(v)]
      const files = r.attachments.map((f) => '附件 · ' + f.name + '\n').join('')
      return '## 我\n\n' + files + r.text + '\n\n## ' + r.model_name + '\n\n' + r.output
    })
    .join('\n\n---\n\n')
  return (
    <div className="thread">
      <div className="thread-head">
        <MessageSquare size={16} />
        <h3 className="truncate">{data.conversation.title}</h3>
        <div className="grow" />
        {runs[0]?.peer_id && (
          <Link to={'/compare/' + runs[0].id} className="text-link">
            查看对比
          </Link>
        )}
        <ExportButton name={data.conversation.title} text={full} small />
        <ConversationMenu item={data.conversation} onDelete={() => nav('/chat', { replace: true })} />
      </div>
      <div
        className="thread-body"
        ref={feed}
        onScroll={(e) => {
          const n = e.currentTarget
          follow.current = n.scrollHeight - n.scrollTop - n.clientHeight < 110
          scroll(!follow.current)
        }}
      >
        {grouped.map((v, i) => {
          const group = v[0].id
          return (
            <Exchange
              versions={v}
              key={group}
              current={selectedVersion(v)}
              last={i === grouped.length - 1}
              onRetry={retry}
              onChange={(n) => show({ ...versions, [group]: n })}
            />
          )
        })}
      </div>
      <div className="thread-composer">
        {scrolled && (
          <button
            className="to-bottom"
            aria-label="滚动到最新消息"
            onClick={() => {
              const n = feed.current
              if (n) n.scrollTop = n.scrollHeight
            }}
          >
            <ArrowDown size={17} />
          </button>
        )}
        <Composer conversation={id} preferred={currentModel.id} onModel={select} />
        <small>对话带入最近 10 轮可容纳的记录，每轮使用最新成功版本。切换版本仅影响查看和导出。</small>
      </div>
    </div>
  )
}

function NewChat({ flow }: { flow: Flow }) {
  const { prompts, models } = useSpace()
  const [picked, pick] = useState<Prompt>()
  return (
    <div className="new-thread">
      <img src="/logo.svg" width={53} alt="" />
      <h1>有什么可以帮你？</h1>
      <Composer flow={flow} initialPrompt={picked} dismiss={() => pick(undefined)} />
      <div className="chat-tips">
        {[...prompts, ...suggestions].slice(0, 3).map((p) => (
          <button key={p.id} onClick={() => pick(p)}>
            {p.title}
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
      <small className="muted">
        {models.length === 1 ? '本地演示仅展示交互流程。' : '发送前可在输入框中切换模型。'}
        <Link className="text-link" to="/models">
          {models.length === 1 ? '连接 AI 模型' : '管理模型'}
        </Link>
      </small>
    </div>
  )
}

export function Chat() {
  const { id } = useParams()
  const { state, key } = useLocation()
  return id ? <ThreadView id={id} key={id} /> : <NewChat flow={readTransfer(state)} key={key} />
}
