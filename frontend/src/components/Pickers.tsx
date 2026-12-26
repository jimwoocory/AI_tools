import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box,
  Check,
  ChevronDown,
  FileText,
  FileUp,
  Folder,
  HardDrive,
  LoaderCircle,
  Paperclip,
  Plus,
  Search,
  X,
  Quote,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { api, explain, refresh, useSpace, problem } from '../lib/api'
import { fill, suggestions, vars } from '../lib/prompts'
import { selectModel, sizeLabel, useAction } from '../lib/state'
import type { Doc, Prompt } from '../lib/types'
import { Dropdown, Empty, IconButton, Loading, Modal, SearchBox } from './UI'

export function ModelPicker({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const space = useSpace()
  const navigate = useNavigate()
  const model = selectModel(space, value)
  return (
    <Dropdown
      align="start"
      label={'选择模型，当前' + model.name}
      title="本次使用的模型"
      className="model-picker"
      trigger={
        <>
          {model.id === 'demo' ? <Box size={17} /> : <Sparkles size={16} />}
          <span>{model.name}</span>
          <ChevronDown size={14} />
        </>
      }
      items={[
        ...space.models.map((m) => ({
          label: m.name,
          hint: m.id === 'demo' ? '仅使用本地规则，不调用 AI' : m.model,
          icon: m.id === 'demo' ? HardDrive : Box,
          checked: model.id === m.id,
          onSelect: () => onChange(m.id),
        })),
        { icon: Plus, label: '管理模型', divider: true, onSelect: () => navigate('/models') },
      ]}
    />
  )
}

const accepted = '.pdf,.docx,.txt,.md,.csv,.json'

async function uploadFile(file: File, signal: AbortSignal) {
  if (file.size > 10 * 1024 ** 2) throw new Error('单个文件不能超过 10 MB。')
  const form = new FormData()
  form.set('file', file)
  return api<Doc>('/documents', 'POST', form, signal)
}

type PickerProps = {
  selected?: string[]
  onPick: (docs: Doc[]) => void
  onClose: () => void
}

export function FilePicker({ selected, onPick, onClose }: PickerProps) {
  const { documents } = useSpace()
  const [q, setQ] = useState('')
  const [drag, setDrag] = useState(false)
  const [many, setMany] = useState(false)
  const [chosen, choose] = useState<Doc[]>([])
  const [failures, report] = useState<string[]>([])
  const [progress, update] = useState('')
  const { act, pending } = useAction()
  const operation = useRef<AbortController | null>(null)
  useEffect(() => () => operation.current?.abort(), [])
  const id = useId()
  const library = selected === undefined
  const limit = library ? 10 : 3 - selected.length
  const left = limit - chosen.length
  const list = library
    ? []
    : documents.filter(
        (d) => !selected.includes(d.id) && d.name.toLowerCase().includes(q.trim().toLowerCase()),
      )

  function upload(batch: FileList | null) {
    // Snapshot the browser's live FileList before the input is reset.
    const files = Array.from(batch ?? [])
    if (!files.length || pending) return
    if (files.length > left) {
      report(['所选 ' + files.length + ' 个文件尚未上传。本次还可以添加 ' + left + ' 个文件。'])
      return
    }
    void act(async () => {
      const saved: Doc[] = []
      const errors: string[] = []
      const controller = new AbortController()
      operation.current = controller
      report([])
      // Process sequentially so a batch cannot start ten PDF parsers at once.
      for (const [i, file] of files.entries()) {
        if (controller.signal.aborted) break
        update('正在提取文字 ' + (i + 1) + ' / ' + files.length)
        try {
          saved.push(await uploadFile(file, controller.signal))
        } catch (error) {
          if (!controller.signal.aborted) errors.push(file.name + ' · ' + explain(error))
        }
      }
      await refresh()
      if (controller.signal.aborted) return
      operation.current = null
      const all = [...chosen, ...saved]
      if (errors.length || many) {
        report(errors)
        choose(all)
        if (!library && all.length) setMany(true)
      } else onPick(all)
    })
  }

  function toggle(doc: Doc, checked: boolean) {
    if (!many) {
      onPick([doc])
      return
    }
    if (checked) choose(chosen.filter((d) => d.id !== doc.id))
    else if (left > 0) choose([...chosen, doc])
  }

  const footer = (many || chosen.length > 0) && (
    <>
      <button type="button" className="btn" onClick={onClose}>
        关闭
      </button>
      <button
        type="button"
        className="btn primary"
        disabled={pending || !chosen.length}
        onClick={() => onPick(chosen)}
      >
        {library ? '查看已上传文件' : '添加 ' + chosen.length + ' 个文件'}
      </button>
    </>
  )
  return (
    <Modal
      title={library ? '上传文件' : '添加文件'}
      description={
        library
          ? '每批最多 10 个文件。提取的文字和原件保存在当前工作区。'
          : '每次最多附带 3 个文件。使用真实模型时，所选正文会发送给该模型。'
      }
      footer={footer}
      onClose={onClose}
    >
      <div className="stack">
        <button
          className={'dropzone ' + (drag ? 'drag' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            upload(e.dataTransfer.files)
          }}
          type="button"
          disabled={pending || left === 0}
          onClick={() => document.getElementById(id)?.click()}
        >
          {pending ? (
            <Loading text={progress} />
          ) : (
            <>
              <FileUp size={24} />
              <strong>{left ? '选择文件或拖放到这里' : '已达到本次文件上限'}</strong>
              <small>PDF、DOCX、TXT、MD、CSV、JSON · 每个最大 10 MB</small>
            </>
          )}
        </button>
        <input
          type="file"
          hidden
          id={id}
          multiple
          accept={accepted}
          onChange={(e) => {
            upload(e.target.files)
            e.target.value = ''
          }}
        />
        {pending && (
          <small role="status" className="muted">
            关闭会停止后续上传。已提交的文件仍可能保存到「我的文件」。
          </small>
        )}
        {failures.length > 0 && (
          <div className="notice error upload-errors" role="alert">
            {failures.map((msg, i) => (
              <div key={i}>{msg}</div>
            ))}
            {library && chosen.length > 0 && <div>成功上传的 {chosen.length} 个文件已保存。</div>}
          </div>
        )}
        {!library && documents.length > selected.length && (
          <>
            <div className="row">
              <Folder size={17} />
              从我的文件选择
              <span className="grow" />
              {limit > 1 && (
                <button
                  type="button"
                  className="text-link"
                  disabled={pending}
                  onClick={() => {
                    setMany(!many)
                    choose([])
                    report([])
                  }}
                >
                  {many ? '取消多选' : '多选'}
                </button>
              )}
            </div>
            {many && !pending && chosen.length > 0 && (
              <Attachments
                files={chosen.map((d) => d.id)}
                setFiles={(ids) => choose(chosen.filter((d) => ids.includes(d.id)))}
              />
            )}
            <SearchBox value={q} onChange={setQ} placeholder="搜索文件" />
            <div className="pick-list">
              {list.map((d) => {
                const checked = chosen.some((c) => c.id === d.id)
                return (
                  <button
                    type="button"
                    key={d.id}
                    aria-pressed={many ? checked : undefined}
                    disabled={pending || (!checked && !left)}
                    onClick={() => toggle(d, checked)}
                  >
                    <FileText size={19} />
                    <span>
                      {d.name}
                      <small>
                        {sizeLabel(d.size)} · {d.chars.toLocaleString()} 字符
                      </small>
                    </span>
                    {checked ? <Check size={16} /> : <Plus size={16} />}
                  </button>
                )
              })}
              {!list.length && <p className="muted">没有匹配的可选文件</p>}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

export function Attachments({ files, setFiles }: { files: string[]; setFiles: (ids: string[]) => void }) {
  const { documents } = useSpace()
  if (!files.length) return null
  return (
    <div className="attachments">
      {files.map((id) => {
        const doc = documents.find((d) => d.id === id)
        return (
          <div key={id} className={'file-pill ' + (!doc ? 'lost' : '')}>
            <FileText size={15} />
            <span>{doc?.name || '文件已删除'}</span>
            <button
              type="button"
              aria-label={'移除' + (doc?.name || '附件')}
              onClick={() => setFiles(files.filter((v) => v !== id))}
            >
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
export function Attach({
  files,
  setFiles,
  showLabel = false,
}: {
  files: string[]
  setFiles: (ids: string[]) => void
  showLabel?: boolean
}) {
  const [open, set] = useState(false)
  function pick() {
    if (files.length >= 3) {
      toast.info('每次最多可添加 3 个文件')
      return
    }
    set(true)
  }
  return (
    <>
      {showLabel ? (
        <button type="button" className="btn small" onClick={pick}>
          <Paperclip size={15} />
          添加文件
        </button>
      ) : (
        <IconButton label="添加文件" onClick={pick}>
          <Paperclip size={19} />
        </IconButton>
      )}
      {open && (
        <FilePicker
          selected={files}
          onPick={(docs) => {
            setFiles([...files, ...docs.map((d) => d.id)])
            set(false)
          }}
          onClose={() => set(false)}
        />
      )}
    </>
  )
}

export function PromptForm({
  prompt,
  onUse,
  onClose,
}: {
  prompt: Prompt
  onUse: (text: string) => void
  onClose: () => void
}) {
  const names = vars(prompt.body)
  const [values, set] = useState<Record<string, string>>({})
  const [direct, setDirect] = useState(prompt.body)
  const field = (name: string) => (Object.hasOwn(values, name) ? values[name] : '')
  function submit() {
    try {
      onUse(names.length ? fill(prompt.body, values) : direct)
    } catch (e) {
      problem(e)
    }
  }
  return (
    <Modal title={prompt.title} onClose={onClose} description="填好后放入输入框，你可以继续修改再发送。">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {names.length ? (
          <>
            <div className="prompt-preview">{prompt.body}</div>
            {names.map((name) => (
              <label className="labeled" key={name}>
                {name}
                <textarea
                  required
                  rows={names.length > 1 ? 2 : 5}
                  className="field"
                  placeholder={'请输入' + name}
                  value={field(name)}
                  maxLength={90000}
                  onChange={(e) => set({ ...values, [name]: e.target.value })}
                />
              </label>
            ))}
          </>
        ) : (
          <textarea
            className="field"
            rows={8}
            value={direct}
            onChange={(e) => setDirect(e.target.value)}
            required
          />
        )}
        <div className="row end">
          <button
            className="btn primary"
            disabled={names.some((n) => !field(n).trim()) || !direct.trim()}
          >
            <Check size={16} />
            使用提示词
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function PromptPicker({ onUse, onClose }: { onUse: (text: string) => void; onClose: () => void }) {
  const { prompts } = useSpace()
  const [q, setQ] = useState('')
  const [pick, set] = useState<Prompt>()
  if (pick) return <PromptForm prompt={pick} onUse={onUse} onClose={() => set(undefined)} />
  const list = [...prompts, ...suggestions].filter((p) =>
    (p.title + p.body + p.category).toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <Modal title="插入提示词" onClose={onClose}>
      <div className="stack">
        <SearchBox value={q} onChange={setQ} placeholder="搜索名称或内容" />
        <div className="pick-list prompts">
          {list.map((p) => (
            <button type="button" key={p.id} onClick={() => set(p)}>
              <Quote size={17} />
              <span>
                {p.title}
                <small>{p.body}</small>
              </span>
              <Plus size={16} />
            </button>
          ))}
          {!list.length && <Empty icon={Search} title="没有找到提示词" />}
        </div>
      </div>
    </Modal>
  )
}

export function Busy() {
  return <LoaderCircle className="spin" size={16} />
}
