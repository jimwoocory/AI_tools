import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  Blocks,
  Ellipsis,
  FileInput,
  History,
  LockKeyhole,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Art } from '../components/Artwork'
import { Attach, Attachments, Busy, ModelPicker } from '../components/Pickers'
import { EvidencePicker } from '../components/Evidence'
import { Result, useRun } from '../components/Results'
import {
  Confirm,
  DisableOnSubmit,
  Dropdown,
  Empty,
  Failure,
  Filter,
  IconButton,
  Loading,
  Modal,
  PageTitle,
  SearchBox,
  Select,
} from '../components/UI'
import { save, useSpace } from '../lib/api'
import { forgetDrafts, readTransfer, useDraft } from '../lib/drafts'
import { vars } from '../lib/prompts'
import { selectModel, useAction, useGeneration } from '../lib/state'
import type { Flow, Run, Tool, Excerpt } from '../lib/types'

export function ToolEditor({
  tool,
  initial,
  onClose,
}: {
  tool?: Tool
  initial?: { name: string; template: string }
  onClose: () => void
}) {
  const nav = useNavigate()
  const [name, setName] = useState(tool?.name || initial?.name.slice(0, 32) || '')
  const [description, setDescription] = useState(tool?.description || '')
  const [template, set] = useState(
    tool?.template || initial?.template || '请根据以下内容完成任务：\n\n{{内容}}',
  )
  const names = vars(template)
  return (
    <Modal
      wide
      title={tool ? '编辑工具' : '创建工具'}
      description="用自己的提示词创建一个可重复使用的 AI 工具。"
      onClose={onClose}
    >
      <DisableOnSubmit
        submit={tool ? '保存修改' : '创建并打开'}
        onSubmit={async () => {
          const result = await save<Tool>(
            tool ? '/tools/' + tool.id : '/tools',
            tool ? 'PUT' : 'POST',
            {
              name: name.trim(),
              description: description.trim() || '我的自定义工具',
              template: template.trim(),
            },
            tool ? '工具已更新' : '已创建工具',
          )
          onClose()
          if (!tool) nav('/tools/' + result.id)
        }}
      >
        <label className="labeled">
          工具名称
          <input
            className="field"
            placeholder="例如：品牌文案助手"
            value={name}
            required
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="labeled">
          简短描述
          <input
            className="field"
            value={description}
            placeholder="简单说明工具的用途（选填）"
            maxLength={100}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="labeled">
          提示词模板
          <textarea
            className="field"
            rows={7}
            maxLength={12000}
            value={template}
            onChange={(e) => set(e.target.value)}
            required
          />
          <small>
            {'用 {{内容}} 接收正文和附件。再写入 {{语气}}、{{读者}} 等变量，便会自动生成输入项。'}
          </small>
        </label>
        <div className="notice">
          已识别变量 {names.length ? names.join('、') : '无'}
          {!names.includes('内容') && (
            <button type="button" className="text-link" onClick={() => set(template + '\n\n{{内容}}')}>
              {' '}
              补充内容变量
            </button>
          )}
        </div>
      </DisableOnSubmit>
    </Modal>
  )
}

function StarButton({ tool }: { tool: Tool }) {
  const { profile } = useSpace()
  const { pending, act } = useAction()
  const ids = profile.favorite_tools
  const checked = ids.includes(tool.id)
  function toggle() {
    const favorite_tools = checked ? ids.filter((id) => id !== tool.id) : [tool.id, ...ids]
    void act(() =>
      save('/settings', 'PATCH', { favorite_tools }, checked ? '已取消收藏' : '已收藏，首页将优先显示'),
    )
  }
  return (
    <IconButton
      className={'star ' + (checked ? 'on' : '')}
      label={(checked ? '取消收藏' : '收藏') + tool.name}
      aria-pressed={checked}
      disabled={pending}
      onClick={toggle}
    >
      <Star size={17} fill={checked ? 'currentColor' : 'none'} />
    </IconButton>
  )
}

export function Tools() {
  const { tools, profile } = useSpace()
  const [q, setQ] = useState('')
  const [category, filter] = useState('全部')
  const [editor, edit] = useState<Tool | 'new'>()
  const [remove, del] = useState<Tool>()
  const categories = [
    '全部',
    '已收藏',
    ...new Set(tools.filter((t) => t.builtin).map((t) => t.category)),
    '自定义',
  ]
  const list = tools.filter(
    (t) =>
      (category === '全部' ||
        (category === '已收藏' && profile.favorite_tools.includes(t.id)) ||
        category === t.category) &&
      (t.name + t.description + t.category).toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <div>
      <PageTitle title="工具箱" sub="收藏的工具会优先显示在工作台。">
        <button className="btn primary" onClick={() => edit('new')}>
          <Plus size={17} />
          创建工具
        </button>
      </PageTitle>
      <div className="library-bar">
        <Filter active={category} select={filter} values={categories} />
        <SearchBox placeholder="搜索工具" value={q} onChange={setQ} />
      </div>
      <div className="tool-grid">
        {list.map((t) => (
          <article className="tool-card" key={t.id}>
            <div className="tool-card-top">
              <Art id={t.id} size={44} />
              <div className="grow" />
              {!t.builtin && (
                <Dropdown
                  label={'管理' + t.name}
                  trigger={<Ellipsis size={17} />}
                  items={[
                    { icon: Pencil, label: '编辑工具', onSelect: () => edit(t) },
                    { icon: Trash2, label: '删除工具', onSelect: () => del(t), danger: true },
                  ]}
                />
              )}
              <StarButton tool={t} />
            </div>
            <Link to={'/tools/' + t.id}>
              <h3>{t.name}</h3>
              <p>{t.description}</p>
              <div className="row between">
                <span className="tool-type">
                  {t.category}
                  {t.mode === 'local' && ' · 本地处理'}
                </span>
                <ArrowUpRight size={16} />
              </div>
            </Link>
          </article>
        ))}
      </div>
      {list.length === 0 && (
        <Empty
          icon={q ? Search : Blocks}
          title={
            q ? '没有匹配的工具' : category === '已收藏' ? '还没有收藏的工具' : '创建第一个自定义工具'
          }
        >
          <button
            className="btn small"
            onClick={() => {
              if (category === '自定义' && !q) edit('new')
              else {
                setQ('')
                filter('全部')
              }
            }}
          >
            {category === '自定义' && !q ? '创建工具' : '查看全部工具'}
          </button>
        </Empty>
      )}
      {editor && (
        <ToolEditor tool={editor === 'new' ? undefined : editor} onClose={() => edit(undefined)} />
      )}
      {remove && (
        <Confirm
          title={'删除「' + remove.name + '」？'}
          description="删除后无法再运行此工具。已经生成的结果保留在历史记录中。"
          onClose={() => del(undefined)}
          onConfirm={() => save('/tools/' + remove.id, 'DELETE', undefined, '工具已删除')}
        />
      )}
    </div>
  )
}

function Workbench({ tool, previous, flow }: { tool: Tool; previous?: Run; flow: Flow }) {
  const space = useSpace()
  const nav = useNavigate()
  const { key } = useLocation()
  const scoped = !!(flow.text || flow.file_ids || flow.source_id || flow.params)
  const prefix =
    'tool:' + tool.id + ':' + tool.version + ':' + (previous?.id ?? (scoped ? key : 'new')) + ':'
  const [text, set] = useDraft(prefix + 'text', previous?.text ?? flow.text ?? '')
  const [files, setFiles] = useDraft(
    prefix + 'files',
    previous?.attachments.map((f) => f.id) ?? flow.file_ids ?? [],
  )
  const [selected, select] = useDraft(prefix + 'model', previous?.model_id ?? flow.model_id)
  const [params, setParams] = useDraft<Record<string, string>>(prefix + 'params', () =>
    Object.fromEntries(
      tool.fields.map((f) => {
        const old = previous?.params[f.name] ?? flow.params?.[f.name]
        return [f.name, old && (!f.options.length || f.options.includes(old)) ? old : f.options[0] || '']
      }),
    ),
  )
  const [editing, edit] = useState(false)
  const [scope, setScope] = useState('先选择相关片段')
  const [choosing, choose] = useState(false)
  const questions = tool.id === 'qa' && files.length > 0
  const preview = questions && scope === '先选择相关片段'
  const { pending, active, begin, stop, stopping } = useGeneration()
  const form = useRef<HTMLFormElement>(null)
  const output = useRef<HTMLDivElement>(null)
  const model = selectModel(space, selected)
  const local = tool.mode === 'local'
  const live = previous?.status === 'running' && active?.id === previous.id
  const changed =
    !!previous &&
    (text !== previous.text ||
      files.join() !== previous.attachments.map((f) => f.id).join() ||
      tool.fields.some((f) => params[f.name] !== previous.params[f.name]) ||
      (!local && model.id !== previous.model_id))
  const source = previous?.source_id ?? flow.source_id

  useEffect(() => {
    if (live && matchMedia('(max-width: 980px)').matches)
      output.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [live])

  function submit() {
    if (!text.trim() && !files.length) {
      toast.info('请先输入内容或选择文件。')
      return
    }
    if (preview) {
      choose(true)
      return
    }
    runNow()
  }

  function runNow(excerpts?: Excerpt[]) {
    const selectedFiles = excerpts
      ? files.filter((f) => excerpts.some((item) => item.file_id === f))
      : files
    const origin = location.href
    void begin(
      {
        tool_id: tool.id,
        model_id: local ? 'local' : model.id,
        text,
        params,
        file_ids: selectedFiles,
        excerpts,
        source_id: previous?.id ?? source,
      },
      (run) => {
        forgetDrafts(prefix)
        if (location.href === origin) nav('/tools/' + tool.id + '?run=' + run.id, { replace: true })
      },
    )
  }

  function example() {
    set(tool.example)
    setFiles([])
    if (tool.id === 'qa') setParams({ 问题: '林晨负责什么？' })
  }

  return (
    <>
      <PageTitle
        title={
          <span className="row">
            <Art id={tool.id} size={38} />
            {tool.name}
          </span>
        }
      >
        <StarButton tool={tool} />
        {!tool.builtin && (
          <button className="btn small" onClick={() => edit(true)}>
            <Pencil size={15} />
            编辑工具
          </button>
        )}
        <Link className="btn small" to={'/history?q=' + encodeURIComponent(tool.name)}>
          <History size={15} />
          历史记录
        </Link>
      </PageTitle>
      <div className="work-grid">
        <form
          ref={form}
          className="panel input-panel"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="panel-title">
            <h3>输入内容</h3>
            <div className="row">
              {tool.example && (
                <button type="button" className="text-link" onClick={example}>
                  <FileInput size={14} />
                  填入示例
                </button>
              )}
              {(text || files.length > 0) && (
                <IconButton
                  label="清空输入"
                  onClick={() => {
                    set('')
                    setFiles([])
                  }}
                >
                  <X size={16} />
                </IconButton>
              )}
            </div>
          </div>
          <div className="work-input">
            <Attachments files={files} setFiles={setFiles} />
            <textarea
              readOnly={pending && !active}
              aria-label="输入内容"
              value={text}
              maxLength={150000}
              onChange={(e) => set(e.target.value)}
              placeholder={tool.placeholder}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.current?.requestSubmit()
              }}
            />
            <div className="row between">
              <Attach files={files} setFiles={setFiles} showLabel />
              <small className="muted">{[...text].length.toLocaleString()} 字符</small>
            </div>
          </div>
          {tool.fields.length > 0 && (
            <div className="tool-fields">
              {tool.fields.map((f) => (
                <label className="labeled" key={f.name}>
                  {f.name}
                  {f.options.length ? (
                    <Select
                      label={f.name}
                      options={f.options}
                      value={params[f.name] || ''}
                      onChange={(value) => setParams({ ...params, [f.name]: value })}
                    />
                  ) : (
                    <input
                      className="field"
                      required
                      maxLength={2000}
                      value={params[f.name] || ''}
                      placeholder={'填写' + f.name}
                      onChange={(e) => setParams({ ...params, [f.name]: e.target.value })}
                    />
                  )}
                </label>
              ))}
              {questions && (
                <label className="labeled">
                  附件范围
                  <Select
                    label="附件范围"
                    value={scope}
                    options={['先选择相关片段', '使用完整正文']}
                    onChange={setScope}
                  />
                </label>
              )}
            </div>
          )}
          <div className="work-meta">
            {preview ? (
              <>
                <LockKeyhole size={14} />
                先在本地检索。确认选段前不会调用模型。
              </>
            ) : local ? (
              <>
                <LockKeyhole size={14} />
                仅在本地执行，不调用模型
              </>
            ) : model.id === 'demo' ? (
              <>
                本地演示仅用于试用流程，<Link to="/models">连接模型</Link> 后可使用 AI
              </>
            ) : (
              <>内容将发送至 {new URL(model.api_base).host} 处理</>
            )}
            {previous?.source_deleted ? (
              <span> · 来源记录已删除</span>
            ) : (
              source && (
                <Link to={'/history/' + source} className="source-link">
                  查看来源
                </Link>
              )
            )}
          </div>
          <div className="panel-footer">
            {!local && <ModelPicker value={model.id} onChange={select} />}
            <span className="grow" />
            {live ? (
              <button type="button" className="btn" disabled={stopping} onClick={stop}>
                <Square size={14} />
                停止生成
              </button>
            ) : (
              <button type="submit" className="btn primary" disabled={pending}>
                {pending ? <Busy /> : local ? <WandSparkles size={16} /> : <Sparkles size={16} />}
                {preview
                  ? '查找相关片段'
                  : local
                    ? '开始处理'
                    : model.id === 'demo'
                      ? '运行演示'
                      : '开始生成'}
              </button>
            )}
          </div>
        </form>
        <div ref={output} className="output-wrap">
          <Result run={previous} changed={changed} onRetry={() => form.current?.requestSubmit()} />
        </div>
      </div>
      {choosing && (
        <EvidencePicker
          text={text}
          files={files}
          question={params['问题']}
          model={model}
          onClose={() => choose(false)}
          onUse={runNow}
        />
      )}
      {editing && <ToolEditor tool={tool} onClose={() => edit(false)} />}
    </>
  )
}

export function ToolPage() {
  const { toolId } = useParams()
  const space = useSpace()
  const tool = space.tools.find((t) => t.id === toolId)
  const [search] = useSearchParams()
  const runId = search.get('run')
  const { data, error } = useRun(runId)
  const { key, state } = useLocation()
  if (!tool) return <Failure error={new Error('该工具不存在或已被删除。')} back="/tools" />
  if (runId && !data) return error ? <Failure error={error} back="/tools" /> : <Loading />
  if (data && data.tool_id !== toolId)
    return <Failure error={new Error('历史记录与当前工具不匹配。')} back="/tools" />
  return (
    <Workbench
      key={key + '-' + tool.version}
      tool={tool}
      previous={data ?? undefined}
      flow={readTransfer(state)}
    />
  )
}
