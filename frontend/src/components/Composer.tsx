import { useEffect, useRef, useState } from 'react'
import { ArrowUp, BookOpenText, Square } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { transfer, useDraft } from '../lib/drafts'
import { selectModel, useGeneration } from '../lib/state'
import { useSpace } from '../lib/api'
import { Modal } from './UI'
import type { Flow, Prompt, Model } from '../lib/types'
import { Attach, Attachments, Busy, ModelPicker, PromptForm, PromptPicker } from './Pickers'

export function Composer({
  flow,
  conversation,
  initialPrompt,
  dismiss,
  home = false,
  preferred,
  onModel,
}: {
  flow?: Flow
  conversation?: string
  initialPrompt?: Prompt
  dismiss?: () => void
  home?: boolean
  preferred?: string
  onModel?: (m: string) => void
}) {
  const space = useSpace()
  const nav = useNavigate()
  const { key } = useLocation()
  const scoped = !!(flow?.text || flow?.file_ids || flow?.source_id || flow?.prompt)
  const prefix = scoped ? 'forward:' + key + ':' : 'chat:' + (conversation || 'new') + ':'
  const [value, set] = useDraft(prefix + 'text', flow?.text || '')
  const [model, setModel] = useDraft<string | undefined>(prefix + 'model', flow?.model_id)
  const [files, setFiles] = useDraft<string[]>(prefix + 'files', flow?.file_ids ?? [])
  const [picker, show] = useState(false)
  const [switching, confirmSwitch] = useState<Model>()
  const [initial, setInitial] = useState(!value ? flow?.prompt : undefined)
  const form = initialPrompt || initial
  const { begin, pending, active, peer, stopping, stop, stopOne } = useGeneration()
  const job = peer?.conversation_id === conversation ? peer : active
  const box = useRef<HTMLTextAreaElement>(null)
  const selected = selectModel(space, preferred ?? model)
  const sending =
    pending && job?.conversation_id === conversation && !!conversation && job?.status === 'running'
  function changeModel(id: string) {
    const next = space.models.find((m) => m.id === id)
    if (conversation && next && id !== selected.id && id !== 'demo') {
      confirmSwitch(next)
      return
    }
    if (onModel) onModel(id)
    else setModel(id)
  }
  function insert(text: string) {
    if (text.length + value.length + (value ? 1 : 0) > 90000) {
      toast.error('合并后超出输入上限，请缩短内容。')
      return
    }
    set((prev) => (prev.trim() ? prev + '\n' + text : text))
    show(false)
    setInitial(undefined)
    dismiss?.()
    requestAnimationFrame(() => box.current?.focus())
  }
  useEffect(() => {
    if (!box.current) return
    box.current.style.height = 'auto'
    box.current.style.height = Math.min(box.current.scrollHeight, home ? 125 : 190) + 'px'
  }, [value, home])
  useEffect(() => {
    if (!home && (!conversation || flow?.text)) box.current?.focus()
  }, [home, conversation, flow])
  function submit() {
    if (!value.trim() && !files.length) {
      box.current?.focus()
      return
    }
    if (pending) {
      toast.info('请先等待生成完毕')
      return
    }
    const origin = location.pathname
    void begin(
      {
        text: value.trim(),
        model_id: selected.id,
        file_ids: files,
        conversation_id: conversation,
        source_id: flow?.source_id,
      },
      (run) => {
        set((now) => (now === value ? '' : now))
        setFiles((now) => (now === files ? [] : now))
        setModel(undefined)
        if (conversation && location.hash && location.pathname === origin) nav(origin, { replace: true })
        if (!conversation && location.pathname === origin)
          nav('/chat/' + run.conversation_id, { state: { model_id: selected.id }, replace: !home })
      },
    )
  }
  return (
    <div className={'composer ' + (home ? 'hero-composer' : '')}>
      <Attachments files={files} setFiles={setFiles} />
      {selected.id !== 'demo' && (
        <small className="send-disclosure">
          {files.length ? '输入和附件正文' : '本次内容'}将发送至 {new URL(selected.api_base).host}
        </small>
      )}
      <textarea
        ref={box}
        aria-label="对话内容"
        placeholder={home ? '输入问题，或添加文件开始对话…' : '输入消息，Shift + Enter 换行…'}
        rows={1}
        value={value}
        maxLength={90000}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            if (matchMedia('(pointer:coarse)').matches && !e.ctrlKey && !e.metaKey) return
            e.preventDefault()
            submit()
          }
        }}
      />
      <div className="composer-actions">
        <Attach files={files} setFiles={setFiles} />
        <button className="prompt-btn" onClick={() => show(true)} aria-label="插入提示词">
          <BookOpenText size={18} />
          <span>提示词</span>
        </button>
        <span className="vline" />
        <ModelPicker value={selected.id} onChange={changeModel} />
        <div className="grow" />
        {sending ? (
          <button
            className="send"
            type="button"
            disabled={stopping}
            onClick={() => (job?.peer_id ? stopOne(job.id) : stop())}
            aria-label="停止生成"
          >
            <Square size={16} fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            className="send"
            aria-label="发送消息"
            onClick={submit}
            disabled={pending}
          >
            {pending ? <Busy /> : <ArrowUp size={21} strokeWidth={2.4} />}
          </button>
        )}
      </div>
      {switching && (
        <Modal
          title={'切换到「' + switching.name + '」'}
          onClose={() => confirmSwitch(undefined)}
          description={
            '继续当前对话时，下一次发送将把最近的成功回答、提问和之前引用的附件正文发给 ' +
            new URL(switching.api_base).host +
            '。'
          }
        >
          <div className="stack">
            <p className="notice">新建对话只带入当前输入和新选的附件。两种选择都不会立即发出请求。</p>
            <div className="row wrap end">
              <button
                className="btn"
                onClick={() => {
                  onModel?.(switching.id)
                  confirmSwitch(undefined)
                }}
              >
                继续当前对话
              </button>
              <button
                className="btn primary"
                onClick={() =>
                  nav('/chat', {
                    state: transfer({ model_id: switching.id, text: value, file_ids: files }),
                  })
                }
              >
                新建对话
              </button>
            </div>
          </div>
        </Modal>
      )}
      {picker && <PromptPicker onClose={() => show(false)} onUse={insert} />}
      {form && (
        <PromptForm
          prompt={form}
          onClose={() => {
            dismiss?.()
            setInitial(undefined)
          }}
          onUse={insert}
        />
      )}
    </div>
  )
}
