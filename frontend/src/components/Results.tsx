import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Download,
  FileDown,
  FileText,
  FolderPlus,
  Forward,
  MessageSquare,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  Text,
  X,
} from 'lucide-react'
import { api, copy, download, exportWord, problem, save, useSpace } from '../lib/api'
import { forgetDrafts, transfer, useDraft } from '../lib/drafts'
import { useAction, useGeneration } from '../lib/state'
import type { Doc, Run } from '../lib/types'
import { Sources } from './Evidence'
import { Art } from './Artwork'
import { Busy } from './Pickers'
import { RichText } from './RichText'
import { DisableOnSubmit, Dropdown, Empty, IconButton, Loading, Modal, SearchBox } from './UI'

function SendTo({
  text,
  source,
  fileId,
  onClose,
}: {
  text: string
  source?: string
  fileId?: string
  onClose: () => void
}) {
  const { tools } = useSpace()
  const [q, set] = useState('')
  const nav = useNavigate()
  const items = [{ id: 'chat', name: 'AI 对话', description: '在新对话中继续' }, ...tools].filter((t) =>
    (t.name + t.description).toLowerCase().includes(q.trim().toLowerCase()),
  )
  function open(id: string) {
    onClose()
    nav(id === 'chat' ? '/chat' : '/tools/' + id, {
      state: transfer({ text, file_ids: fileId ? [fileId] : [], source_id: source }),
    })
  }
  return (
    <Modal title="发送到" description="内容会填入新的输入框，确认后再运行。" onClose={onClose}>
      <div className="stack">
        <SearchBox value={q} onChange={set} placeholder="搜索工具" />
        <div className="pick-list prompts">
          {items.map((t) => (
            <button key={t.id} onClick={() => open(t.id)}>
              {t.id === 'chat' ? <MessageSquare size={22} /> : <Art id={t.id} size={27} />}
              <span>
                {t.name}
                <small>{t.description}</small>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
          {!items.length && <Empty icon={Search} title="没有找到工具" />}
        </div>
      </div>
    </Modal>
  )
}
export function ForwardButton({
  text,
  source,
  fileId,
  small = false,
  label = '发送到',
}: {
  text: string
  source?: string
  fileId?: string
  small?: boolean
  label?: string
}) {
  const [open, set] = useState(false)
  return (
    <>
      {small ? (
        <IconButton label="发送到其他工具" onClick={() => set(true)}>
          <Forward size={16} />
        </IconButton>
      ) : (
        <button className="btn small primary" onClick={() => set(true)}>
          <Forward size={15} />
          {label}
        </button>
      )}
      {open && <SendTo text={text} source={source} fileId={fileId} onClose={() => set(false)} />}
    </>
  )
}
export function ExportButton({
  text,
  name,
  small = false,
  plain = false,
}: {
  text: string
  name: string
  small?: boolean
  plain?: boolean
}) {
  const { act, pending } = useAction()
  const filename = name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 64) || '未命名'
  return (
    <Dropdown
      trigger={
        pending ? (
          <Busy />
        ) : (
          <>
            <Download size={15} />
            {!small && (
              <>
                导出
                <ChevronDown size={13} />
              </>
            )}
          </>
        )
      }
      label="导出结果"
      className={small ? 'icon-btn' : 'btn small'}
      items={[
        { label: 'Markdown (.md)', icon: FileDown, onSelect: () => download(filename + '.md', text) },
        { label: '纯文本 (.txt)', icon: Text, onSelect: () => download(filename + '.txt', text) },
        {
          label: 'Word (.docx)',
          icon: FileText,
          onSelect: () => {
            void act(() => exportWord(filename, text, plain))
          },
        },
      ]}
    />
  )
}
export function SaveButton({
  text,
  source,
  name,
  small = false,
  onSaved,
}: {
  text: string
  source: string
  name: string
  small?: boolean
  onSaved?: (doc: Doc) => void
}) {
  const [open, set] = useState(false)
  const [title, setTitle] = useState(name.slice(0, 60))
  return (
    <>
      {small ? (
        <IconButton label="保存到我的文件" onClick={() => set(true)}>
          <FolderPlus size={16} />
        </IconButton>
      ) : (
        <button className="btn small" onClick={() => set(true)}>
          <FolderPlus size={15} />
          保存文件
        </button>
      )}
      {open && (
        <Modal
          title="保存到我的文件"
          description="以 Markdown 副本保存。原始结果仍会保留在历史记录中。"
          onClose={() => set(false)}
        >
          <DisableOnSubmit
            onSubmit={async () => {
              const saved = await save<Doc>(
                '/documents/draft',
                'POST',
                { name: title, text, source_id: source },
                '已保存到我的文件',
              )
              onSaved?.(saved)
              set(false)
            }}
          >
            <label className="labeled">
              文件名
              <input
                autoFocus
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={80}
              />
            </label>
          </DisableOnSubmit>
        </Modal>
      )}
    </>
  )
}
export function SaveFavorite({ run }: { run: Pick<Run, 'id' | 'favorite'> }) {
  return (
    <IconButton
      label={run.favorite ? '取消收藏记录' : '收藏记录'}
      aria-pressed={run.favorite}
      onClick={() =>
        save(
          '/runs/' + run.id,
          'PATCH',
          { favorite: !run.favorite },
          run.favorite ? '已取消收藏' : '已收藏到历史记录',
        ).catch(problem)
      }
    >
      <Bookmark
        size={16}
        color={run.favorite ? 'var(--accent)' : undefined}
        fill={run.favorite ? 'currentColor' : 'none'}
      />
    </IconButton>
  )
}
export function RunNotice({ run }: { run: Run }) {
  return run.error ? (
    <div className="notice error" role="alert">
      <CircleAlert size={15} /> {run.error}
      {run.model_id !== 'demo' && run.model_id !== 'local' && (
        <>
          {' '}
          <Link to="/models" className="text-link">
            检查配置
          </Link>
        </>
      )}
    </div>
  ) : run.status === 'cancelled' ? (
    <p className="notice">已停止生成，保留了收到的内容。</p>
  ) : null
}
export function useRun(id?: string | null) {
  const active = useGeneration((s) => (s.peer?.id === id ? s.peer : s.active))
  const live = !!id && active?.id === id && active.status === 'running'
  const query = useQuery({
    queryKey: ['run', id],
    enabled: !!id && !live,
    queryFn: () => api<Run>('/runs/' + id),
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 1200 : false),
  })
  return { ...query, data: live ? active : query.data }
}
export function Result({
  run,
  onRetry,
  changed,
}: {
  run?: Run
  onRetry?: () => void
  changed?: boolean
}) {
  const { pathname } = useLocation()
  const prefix = 'edit:' + pathname + ':' + (run?.id ?? 'none') + ':'
  const [editing, setEditing] = useDraft(prefix + 'editing', false)
  const [draft, setDraft] = useDraft<string | undefined>(prefix + 'input', undefined)
  const [revised, setRevised] = useDraft<string | undefined>(prefix + 'revised', undefined)
  const [saved, setSaved] = useState<Doc>()
  const pending = useGeneration((s) => s.pending)
  const busy = run?.status === 'running'
  const value = revised ?? run?.output ?? ''
  const canUse = !!value && !busy
  return (
    <section className="panel result-panel">
      <div className="panel-title">
        <h3>输出结果</h3>
        {run && (
          <div className="row tight">
            {editing ? (
              <>
                <button
                  className="text-link"
                  onClick={() => {
                    setEditing(false)
                    setDraft(undefined)
                  }}
                >
                  <X size={15} />
                  取消
                </button>
                <button
                  className="btn primary small"
                  disabled={!draft?.trim()}
                  onClick={() => {
                    setRevised(draft)
                    setEditing(false)
                    setDraft(undefined)
                    setSaved(undefined)
                  }}
                >
                  <Check size={15} />
                  完成编辑
                </button>
              </>
            ) : (
              !busy && (
                <>
                  <SaveFavorite run={run} />
                  {canUse && (
                    <>
                      <IconButton
                        label="编辑副本"
                        onClick={() => {
                          setDraft(value)
                          setEditing(true)
                        }}
                      >
                        <PenLine size={16} />
                      </IconButton>
                      <IconButton label="复制结果" onClick={() => copy(value)}>
                        <Copy size={16} />
                      </IconButton>
                    </>
                  )}
                </>
              )
            )}
          </div>
        )}
      </div>
      <div className="result-body">
        {!run ? (
          <Empty icon={Sparkles} title="结果会显示在这里">
            <p>在输入区填写内容后运行工具</p>
          </Empty>
        ) : (
          <>
            {changed && !busy && <p className="notice">输入已修改，当前仍显示上一次的结果。</p>}
            {run.model_id === 'demo' && <span className="demo-tag">本地演示 · 规则生成</span>}
            {editing ? (
              <textarea
                className="edit-result field"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="编辑结果"
              />
            ) : (
              <>
                {revised !== undefined && (
                  <div className="notice">
                    {saved ? (
                      <Link to={'/files/' + saved.id} className="text-link">
                        副本已保存，查看文件
                      </Link>
                    ) : (
                      '编辑副本仅暂存于当前标签页，刷新前请保存。'
                    )}{' '}
                    <button
                      className="text-link"
                      onClick={() => {
                        setRevised(undefined)
                        forgetDrafts(prefix)
                      }}
                    >
                      恢复原文
                    </button>
                  </div>
                )}
                {busy && !value ? (
                  <Loading text="正在生成…" />
                ) : (
                  <RichText plain={busy || ['json', 'clean'].includes(run.tool_id || '')} value={value} />
                )}
                <RunNotice run={run} />
                <Sources run={run} />
              </>
            )}
          </>
        )}
      </div>
      {run && !busy && !editing && (
        <div className="panel-footer">
          {onRetry && (
            <IconButton label="重新运行" disabled={pending} onClick={onRetry}>
              <RefreshCw size={16} />
            </IconButton>
          )}
          <div className="grow" />
          {canUse && (
            <>
              <SaveButton
                onSaved={(doc) => {
                  setSaved(doc)
                  forgetDrafts(prefix)
                }}
                source={run.id}
                name={run.tool_name + ' - ' + run.title}
                text={value}
              />
              <ExportButton
                text={value}
                name={run.tool_name}
                plain={['json', 'clean'].includes(run.tool_id || '')}
              />
              <ForwardButton text={value} source={run.id} />
            </>
          )}
        </div>
      )}
    </section>
  )
}
