import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight,
  ArrowRightLeft,
  Columns2,
  Copy,
  FileText,
  MessageSquare,
  Plus,
  Settings2,
  Square,
} from 'lucide-react'
import { Attach, Attachments, Busy } from '../components/Pickers'
import {
  ExportButton,
  ForwardButton,
  RunNotice,
  SaveButton,
  SaveFavorite,
  useRun,
} from '../components/Results'
import { RichText } from '../components/RichText'
import { Empty, Failure, IconButton, Loading, PageTitle } from '../components/UI'
import { forgetDrafts, readTransfer, transfer, useDraft, type Replay } from '../lib/drafts'
import { copy, useSpace } from '../lib/api'
import { statusLabel, useGeneration } from '../lib/state'
import type { Model, Run } from '../lib/types'

function ModelChoice({
  label,
  models,
  value,
  select,
}: {
  label: string
  models: Model[]
  value: string
  select: (id: string) => void
}) {
  const current = models.find((m) => m.id === value)
  return (
    <label className="model-choice">
      <span className="side-letter">{label}</span>
      <span className="labeled">
        <select
          className="field"
          aria-label={'模型 ' + label}
          required
          value={current?.id || ''}
          onChange={(e) => select(e.target.value)}
        >
          {!current && <option value="">请选择模型</option>}
          {models.map((m) => (
            <option value={m.id} key={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        {current && (
          <small className="truncate">
            {new URL(current.api_base).host} · {current.model}
          </small>
        )}
      </span>
    </label>
  )
}

function CompareForm({ replay }: { replay?: Replay }) {
  const { models, profile } = useSpace()
  const connected = models.filter((m) => m.id !== 'demo')
  const primary = connected.find((m) => m.id === profile.default_model) || connected[0]
  const { key } = useLocation()
  const prefix = 'comparison:' + (replay ? key : 'new') + ':'
  const [left, setLeft] = useDraft(prefix + 'a', replay?.left || primary?.id || '')
  const [right, setRight] = useDraft(
    prefix + 'b',
    replay?.right || connected.find((m) => m.id !== left)?.id || '',
  )
  const [text, set] = useDraft(prefix + 'text', replay?.text || '')
  const [files, setFiles] = useDraft<string[]>(prefix + 'files', replay?.files || [])
  const nav = useNavigate()
  const { pending, begin } = useGeneration()
  const a = connected.find((m) => m.id === left)
  const b = connected.find((m) => m.id === right)
  const same = !!a && a.api_base === b?.api_base && a.model === b.model
  const ready = !!a && !!b && !same && !!(text.trim() || files.length) && !pending
  const available = connected.length >= 2
  function submit() {
    if (!ready) return
    const origin = location.href
    void begin({ text: text.trim(), file_ids: files, model_ids: [left, right] }, (run) => {
      forgetDrafts(prefix)
      if (location.href === origin) nav('/compare/' + run.id)
    })
  }
  return (
    <>
      <PageTitle title="模型对比" sub="同一个问题，两份独立回答。选中更合适的结果继续追问。">
        <Link to="/models" className="btn small">
          <Settings2 size={15} />
          管理模型
        </Link>
      </PageTitle>
      {!available ? (
        <section className="panel compare-welcome">
          <Empty
            icon={Columns2}
            title={connected.length ? '再添加一个模型即可对比' : '先连接两个 AI 模型'}
          >
            <p>你可以比较不同服务商，也可以比较同一服务商的两个模型。每一侧都会单独保存对话和用量。</p>
            <Link className="btn primary" to="/models">
              去连接模型
              <ArrowRight size={16} />
            </Link>
          </Empty>
        </section>
      ) : (
        <form
          className="panel compare-form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="choices">
            <ModelChoice label="A" models={connected} value={left} select={setLeft} />
            <IconButton
              label="交换模型"
              onClick={() => {
                setLeft(right)
                setRight(left)
              }}
            >
              <ArrowRightLeft size={17} />
            </IconButton>
            <ModelChoice label="B" models={connected} value={right} select={setRight} />
          </div>
          {same && (
            <p role="alert" className="notice error">
              两个连接指向同一个模型，请更换其中一个。
            </p>
          )}
          <div className="compare-input">
            <Attachments files={files} setFiles={setFiles} />
            <textarea
              className="field"
              aria-label="共同问题"
              placeholder="输入要对比的问题，或添加相同的文档…"
              rows={7}
              value={text}
              onChange={(e) => set(e.target.value)}
              maxLength={90000}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) submit()
              }}
            />
          </div>
          <small className="muted">
            问题和附件正文会同时发送至上方两个接口，计入 2 次调用。供应商可能分别收费。
          </small>
          <div className="row between wrap">
            <Attach files={files} setFiles={setFiles} showLabel />
            <button className="btn primary" disabled={!ready}>
              {pending ? <Busy /> : <Columns2 size={16} />}开始对比
            </button>
          </div>
        </form>
      )}
    </>
  )
}

function Answer({ run, label }: { run: Run; label: string }) {
  const { stopOne } = useGeneration()
  const busy = run.status === 'running'
  const usage = run.usage
  return (
    <article className="panel compare-answer" aria-label={'回答 ' + label}>
      <div className="panel-title">
        <div className="row grow">
          <span className="side-letter">{label}</span>
          <div className="truncate">
            <h3 className="truncate">{run.model_name}</h3>
            <small className="muted">
              {statusLabel[run.status]}
              {usage?.latency_ms != null && ' · ' + (usage.latency_ms / 1000).toFixed(2) + ' 秒'}
              {usage?.output_tokens != null && ' · 输出 ' + usage.output_tokens + ' Token'}
              {usage?.cost != null && ' · $' + usage.cost.toFixed(6)}
            </small>
          </div>
        </div>
        {busy ? (
          <button className="btn small" onClick={() => stopOne(run.id)}>
            <Square size={14} />
            停止
          </button>
        ) : (
          <SaveFavorite run={run} />
        )}
      </div>
      <div className="result-body">
        {busy && !run.output ? (
          <Loading text="正在生成…" />
        ) : (
          <RichText value={run.output} plain={busy} />
        )}
        <RunNotice run={run} />
      </div>
      {!busy && (
        <div className="panel-footer wrap">
          {run.output && (
            <div className="row tight">
              <IconButton label="复制回答" onClick={() => copy(run.output)}>
                <Copy size={16} />
              </IconButton>
              <SaveButton
                text={run.output}
                name={run.model_name + ' - ' + run.title}
                source={run.id}
                small
              />
              <ExportButton text={run.output} name={run.model_name + ' - ' + run.title} small />
              <ForwardButton text={run.output} source={run.id} small />
            </div>
          )}
          <Link to={'/chat/' + run.conversation_id} className="btn small">
            <MessageSquare size={15} />
            继续对话
          </Link>
        </div>
      )}
    </article>
  )
}

function Comparison({ id }: { id: string }) {
  const nav = useNavigate()
  const first = useRun(id)
  const second = useRun(first.data?.peer_id)
  const pending = useGeneration((s) => s.pending)
  if (!first.data) return first.error ? <Failure error={first.error} back="/compare" /> : <Loading />
  if (!first.data.peer_id || second.error)
    return (
      <Empty title="另一份回答不可用" icon={Columns2}>
        <p>仍可单独查看这条历史记录。</p>
        <Link to={'/history/' + id} className="btn">
          查看历史记录
        </Link>
      </Empty>
    )
  if (!second.data) return <Loading text="正在打开对比…" />
  const [left, right] = [first.data, second.data].sort((x, y) => x.created.localeCompare(y.created))
  const replay: Replay = {
    left: left.model_id,
    right: right.model_id,
    text: left.text,
    files: left.attachments.map((f) => f.id),
  }
  return (
    <>
      <PageTitle title="模型对比">
        <Link to="/compare" className="btn small">
          <Plus size={15} />
          新对比
        </Link>
      </PageTitle>
      <section className="panel compare-question">
        <div className="row between wrap">
          <h3>共同问题</h3>
          {!pending && (
            <button
              type="button"
              onClick={() => nav('/compare', { state: transfer({ replay }) })}
              className="text-link"
            >
              调整问题或模型
            </button>
          )}
        </div>
        {left.text && <div className="plain">{left.text}</div>}
        {left.attachments.length > 0 && (
          <div className="row wrap">
            {left.attachments.map((d) => (
              <span className="file-pill" key={d.id}>
                <FileText size={15} />
                <span>{d.name}</span>
              </span>
            ))}
          </div>
        )}
      </section>
      <div className="compare-grid">
        <Answer run={left} label="A" />
        <Answer run={right} label="B" />
      </div>
    </>
  )
}

export function Compare() {
  const { id } = useParams()
  const { key, state } = useLocation()
  return id ? <Comparison id={id} /> : <CompareForm key={key} replay={readTransfer(state).replay} />
}
