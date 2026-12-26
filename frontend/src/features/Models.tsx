import { useState } from 'react'
import {
  Activity,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Ellipsis,
  KeyRound,
  LockKeyhole,
  Pencil,
  Plus,
  RadioTower,
  ShieldCheck,
  Trash2,
  Unplug,
  Zap,
} from 'lucide-react'
import { api, explain, save, useSpace } from '../lib/api'
import { useAction } from '../lib/state'
import type { Model } from '../lib/types'
import { Confirm, DisableOnSubmit, Dropdown, Modal, PageTitle, Select } from '../components/UI'
import { Busy } from '../components/Pickers'

const names: Record<string, string> = {
  'api.openai.com': 'OpenAI',
  'api.anthropic.com': 'Anthropic',
  'api.deepseek.com': 'DeepSeek',
  'openrouter.ai': 'OpenRouter',
  'dashscope.aliyuncs.com': '通义千问',
  'ark.cn-beijing.volces.com': '火山方舟',
  'generativelanguage.googleapis.com': 'Gemini',
  '127.0.0.1': '本机 Ollama',
  localhost: '本机 Ollama',
}
export function providerName(url: string) {
  if (!url) return '本地演示'
  try {
    const { hostname, port } = new URL(url)
    if (['localhost', '127.0.0.1', '[::1]'].includes(hostname) && port !== '11434') return '本机服务'
    return Object.hasOwn(names, hostname) ? names[hostname] : hostname
  } catch {
    return url
  }
}
const protocols = {
  openai: 'OpenAI 兼容 · Chat Completions',
  openai_reasoning: 'OpenAI 推理模型 · max_completion_tokens',
  anthropic: 'Anthropic · Messages',
} as const
function protocolFor(base: string): Model['protocol'] {
  return base === 'https://api.anthropic.com/v1' ? 'anthropic' : 'openai'
}
type Probe = { models?: string[]; ok?: boolean }
type Editor = { model?: Model; copyFrom?: Model }
function ModelEditor({ model, copyFrom, onClose }: Editor & { onClose: () => void }) {
  const { providers } = useSpace()
  const source = model ?? copyFrom
  const [base, setBase] = useState(source?.api_base || providers[0])
  const [protocol, setProtocol] = useState<Model['protocol']>(source?.protocol || protocolFor(base))
  const [key, setKey] = useState('')
  const [name, setName] = useState(model?.name || '')
  const [id, setId] = useState(model?.model || '')
  const [input, setInput] = useState(model?.price_input?.toString() || '')
  const [output, setOutput] = useState(model?.price_output?.toString() || '')
  const [meter, measure] = useState(source?.send_usage ?? true)
  const [models, discover] = useState<string[]>([])
  const [busy, working] = useState('')
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const [makeDefault, mark] = useState(!source)
  const local = base.startsWith('http://')
  const exists = !!source?.has_key && base === source.api_base
  const choices = providers.map((u) => providerName(u) + ' · ' + u)
  const config = () => ({
    protocol,
    name: name.trim() || id.trim().slice(0, 80) || '连接测试',
    model: id.trim(),
    api_base: base,
    api_key: key.trim(),
    send_usage: meter,
    price_input: input === '' ? null : Number(input),
    price_output: output === '' ? null : Number(output),
  })
  async function probe(action: 'test' | 'discover') {
    if (busy) return
    setMessage(undefined)
    working(action)
    try {
      const data = await api<Probe>('/models/probe', 'POST', {
        ...config(),
        existing_id: source?.id,
        action,
      })
      if (data.models) {
        discover(data.models)
        setMessage({
          text: data.models.length
            ? '已获取 ' + data.models.length + ' 个模型，请选择支持对话的模型。'
            : '未返回可用模型，请手动填写。',
        })
      } else setMessage({ text: '连接成功，模型已响应测试请求。' })
    } catch (e) {
      setMessage({ text: explain(e), error: true })
    } finally {
      working('')
    }
  }
  return (
    <Modal
      wide
      onClose={onClose}
      title={model ? '编辑模型' : copyFrom ? '添加同服务模型' : '添加模型'}
      description={
        copyFrom
          ? '使用「' + copyFrom.name + '」的服务地址，选择另一个模型。'
          : '选择服务地址、接口协议和要使用的模型。'
      }
    >
      <DisableOnSubmit
        submit="保存模型"
        disabled={!!busy}
        onSubmit={async () => {
          if (busy) return
          await save<Model>(
            model ? '/models/' + model.id : '/models',
            model ? 'PUT' : 'POST',
            { ...config(), copy_from: copyFrom?.id, make_default: makeDefault },
            '模型已保存',
          )
          onClose()
        }}
      >
        <fieldset className="stack model-fields" disabled={!!busy}>
          {copyFrom ? (
            <label className="labeled">
              服务商与接口地址
              <input readOnly className="field" aria-label="服务商与接口地址" value={base} />
              <small>
                {copyFrom.has_key
                  ? '沿用此连接的 API Key。保存后两份密钥独立管理，修改或删除其中一份不会影响另一份。'
                  : '沿用此连接的免密设置。'}
              </small>
            </label>
          ) : (
            <label className="labeled">
              服务商与接口地址
              <Select
                label="服务商与接口地址"
                value={choices[providers.indexOf(base)] || base}
                options={choices}
                onChange={(choice) => {
                  const next = providers[choices.indexOf(choice)]
                  setBase(next)
                  setProtocol(protocolFor(next))
                  setKey('')
                  setId('')
                  discover([])
                  setMessage(undefined)
                }}
              />
              <small>可通过服务端 YUNYU_PROVIDERS 增加受信任的接口地址。</small>
            </label>
          )}
          <label className="labeled">
            接口协议
            <select
              className="field"
              aria-label="接口协议"
              value={protocol}
              onChange={(e) => {
                setProtocol(e.target.value as Model['protocol'])
                setMessage(undefined)
                discover([])
              }}
            >
              {Object.entries(protocols).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
            <small>
              {protocol === 'openai'
                ? '使用 max_tokens 和偏好设置中的温度。'
                : protocol === 'openai_reasoning'
                  ? '适用于使用 max_completion_tokens 的模型。请求会省略温度。'
                  : '采用原生 Messages 接口。使用服务默认温度。'}
            </small>
          </label>
          {!copyFrom && (
            <label className="labeled">
              API Key{local ? '（可选）' : ''}
              <input
                type="password"
                autoComplete="new-password"
                required={!local && !exists}
                className="field"
                placeholder={
                  exists ? '已加密保存，留空保持原密钥' : local ? '无须认证可留空' : '填写供应商密钥'
                }
                value={key}
                maxLength={2048}
                onChange={(e) => {
                  setKey(e.target.value)
                  setMessage(undefined)
                  discover([])
                }}
              />
            </label>
          )}
          <div className="labeled">
            <label htmlFor="model-id">模型 ID</label>
            <div className="row">
              <input
                list="available-models"
                id="model-id"
                className="field grow"
                required
                value={id}
                onChange={(e) => {
                  setId(e.target.value)
                  setMessage(undefined)
                }}
                placeholder="填写或从列表中选择"
                maxLength={200}
              />
              <datalist id="available-models">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              {models.length ? (
                <Dropdown
                  trigger={
                    <>
                      选择模型
                      <ChevronDown size={14} />
                    </>
                  }
                  className="btn"
                  label="从列表中选择模型"
                  items={models.map((m) => ({
                    label: m,
                    onSelect: () => {
                      setId(m)
                      setMessage(undefined)
                    },
                  }))}
                />
              ) : (
                <button
                  className="btn"
                  type="button"
                  disabled={!!busy || (!key && !exists && !local)}
                  onClick={() => probe('discover')}
                >
                  {busy === 'discover' && <Busy />}获取列表
                </button>
              )}
            </div>
          </div>
          <label className="labeled">
            显示名称
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
              placeholder="例如：日常写作模型"
            />
          </label>
          <details className="advanced">
            <summary>用量与计价设置（可选）</summary>
            {protocol !== 'anthropic' && (
              <label className="check">
                <input type="checkbox" checked={meter} onChange={(e) => measure(e.target.checked)} />
                请求返回 Token 用量
              </label>
            )}
            <p>
              {protocol !== 'anthropic' && '若接口不兼容 stream_options，可关闭此项。'}价格以美元 / 百万
              Token 计算，留空则不估价。
            </p>
            <div className="form-pair">
              <label className="labeled">
                输入单价
                <input
                  className="field"
                  type="number"
                  min="0"
                  max="100000"
                  step="any"
                  placeholder="未设置"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
              </label>
              <label className="labeled">
                输出单价
                <input
                  className="field"
                  type="number"
                  min="0"
                  max="100000"
                  step="any"
                  placeholder="未设置"
                  value={output}
                  onChange={(e) => setOutput(e.target.value)}
                />
              </label>
            </div>
          </details>
          <label className="check">
            <input type="checkbox" checked={makeDefault} onChange={(e) => mark(e.target.checked)} />
            保存后设为默认模型
          </label>
          <div className="row wrap">
            <button
              className="btn small"
              type="button"
              disabled={!!busy || !id.trim() || (!key && !exists && !local)}
              onClick={() => probe('test')}
            >
              {busy === 'test' ? <Busy /> : <Activity size={15} />}测试连接
            </button>
            <small className="muted">会发送一条简短测试消息，供应商可能计费。</small>
          </div>
        </fieldset>
        {message && (
          <div role="status" className={'notice ' + (message.error ? 'error' : 'good')}>
            {message.text}
          </div>
        )}
      </DisableOnSubmit>
    </Modal>
  )
}

function ModelCard({
  model,
  edit,
  duplicate,
  remove,
}: {
  model: Model
  edit: () => void
  duplicate: () => void
  remove: () => void
}) {
  const { profile } = useSpace()
  const { act, pending } = useAction()
  const [state, tested] = useState<{ error?: string }>()
  const demo = model.id === 'demo'
  const isDefault = profile.default_model === model.id
  function test() {
    void act(async () => {
      try {
        const { name, api_base, model: id, protocol } = model
        await api('/models/probe', 'POST', {
          name,
          api_base,
          protocol,
          model: id,
          existing_id: model.id,
          action: 'test',
        })
        tested({})
      } catch (e) {
        tested({ error: explain(e) })
      }
    })
  }
  return (
    <article className="panel model-card">
      <div className="model-row">
        <div className={'model-symbol ' + (demo ? 'demo' : '')}>{demo ? <Box /> : <RadioTower />}</div>
        <div className="model-name">
          <div className="row wrap">
            <h3>{model.name}</h3>
            {isDefault && (
              <span className="default">
                <Check size={12} />
                默认
              </span>
            )}
          </div>
          <p>
            {demo
              ? '使用本地规则展示工具流程，不连接外部 AI。'
              : providerName(model.api_base) +
                ' · ' +
                model.model +
                (model.protocol === 'anthropic'
                  ? ' · Messages'
                  : model.protocol === 'openai_reasoning'
                    ? ' · 推理模式'
                    : '')}
          </p>
        </div>
        <div className="row model-actions">
          {!demo && (
            <button className="btn small" onClick={test} disabled={pending}>
              {pending ? <Busy /> : <Zap size={15} />}测试连接
            </button>
          )}
          {!isDefault && (
            <button
              className="btn small"
              disabled={pending}
              onClick={() =>
                act(() => save('/settings', 'PATCH', { default_model: model.id }, '默认模型已更新'))
              }
            >
              设为默认
            </button>
          )}
          {!demo && (
            <Dropdown
              label={'管理' + model.name}
              trigger={<Ellipsis size={18} />}
              items={[
                { label: '编辑模型', icon: Pencil, onSelect: edit },
                { label: '添加同服务模型', icon: Plus, onSelect: duplicate },
                { label: '删除模型', icon: Trash2, danger: true, onSelect: remove },
              ]}
            />
          )}
        </div>
      </div>
      {!demo && (
        <div className="model-details">
          <span className="truncate">{model.api_base}</span>
          {model.has_key ? (
            <span>
              <LockKeyhole size={13} /> 密钥已加密
            </span>
          ) : (
            <span>
              <Unplug size={13} /> 无密钥
            </span>
          )}
          {state &&
            (state.error ? (
              <span className="red">{state.error}</span>
            ) : (
              <span className="good">
                <CheckCircle2 size={14} /> 测试成功
              </span>
            ))}
        </div>
      )}
    </article>
  )
}

export function Models() {
  const { models } = useSpace()
  const [editor, edit] = useState<Editor>()
  const [remove, del] = useState<Model>()
  return (
    <>
      <PageTitle title="模型管理" sub="对话和工具共享这里的模型。测试连接将发送一条可能计费的短消息。">
        <button className="btn primary" onClick={() => edit({})}>
          <Plus size={16} />
          添加模型
        </button>
      </PageTitle>
      <div className="stack">
        {models.map((m) => (
          <ModelCard
            key={JSON.stringify(m)}
            model={m}
            edit={() => edit({ model: m })}
            duplicate={() => edit({ copyFrom: m })}
            remove={() => del(m)}
          />
        ))}
        {models.length === 1 && (
          <div className="connect panel">
            <div className="connect-graphic">
              <KeyRound size={28} />
            </div>
            <h2>连接你的第一个 AI 模型</h2>
            <p>
              接入 OpenAI、Anthropic、DeepSeek、通义千问等服务，或连接本机 Ollama。本机服务可免填密钥。
            </p>
            <button className="btn" onClick={() => edit({})}>
              配置连接
              <ChevronDown size={14} />
            </button>
          </div>
        )}
        <div className="notice">
          <ShieldCheck size={16} /> 密钥由后端加密保存，保存后不会再通过接口返回。请只连接自己信任的服务。
        </div>
        <details className="advanced">
          <summary>
            <CircleHelp size={16} /> 如何选择模型？
          </summary>
          <p>
            新对话和新工具默认使用标记为「默认」的连接。已打开的对话优先沿用上次选择。每个连接对应一个模型
            ID，同一服务商可以添加多个连接。
          </p>
          <p>Ollama 需先启动本机服务并安装支持对话的模型。云端部署中的本机指运行后端的计算机。</p>
        </details>
      </div>
      {editor && <ModelEditor {...editor} onClose={() => edit(undefined)} />}
      {remove && (
        <Confirm
          title={'移除「' + remove.name + '」？'}
          description="这会移除模型配置和已保存的密钥，已有历史记录会保留。如果它是默认模型，将切回本地演示。"
          onClose={() => del(undefined)}
          onConfirm={() => save('/models/' + remove.id, 'DELETE', undefined, '模型已删除')}
        />
      )}
    </>
  )
}
