import { transfer } from '../lib/drafts'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  BookOpenText,
  Copy,
  Ellipsis,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  WandSparkles,
} from 'lucide-react'
import {
  Confirm,
  DisableOnSubmit,
  Dropdown,
  Empty,
  Filter,
  IconButton,
  Modal,
  PageTitle,
  SearchBox,
} from '../components/UI'
import { PromptForm } from '../components/Pickers'
import { save, useSpace, copy, problem } from '../lib/api'
import { suggestions, vars } from '../lib/prompts'
import type { Prompt } from '../lib/types'
import { ToolEditor } from './Tools'

function PromptEditor({ prompt, onClose }: { prompt: Prompt | null; onClose: () => void }) {
  const [title, setTitle] = useState(prompt?.title || '')
  const [body, setBody] = useState(prompt?.body || '')
  const [category, setCategory] = useState(prompt?.category || '自定义')
  const builtin = prompt?.id.startsWith('builtin-')
  const editing = prompt && !builtin
  const names = vars(body)
  return (
    <Modal
      title={editing ? '编辑提示词' : builtin ? '保存为我的提示词' : '新建提示词'}
      wide
      onClose={onClose}
    >
      <DisableOnSubmit
        onSubmit={async () => {
          await save(
            editing ? '/prompts/' + prompt.id : '/prompts',
            editing ? 'PUT' : 'POST',
            { title, body, category, favorite: prompt?.favorite || false },
            '提示词已保存',
          )
          onClose()
        }}
      >
        <div className="form-pair">
          <label className="labeled">
            名称
            <input
              required
              className="field"
              maxLength={80}
              placeholder="例如：每周工作总结"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="labeled">
            分类
            <input
              required
              className="field"
              maxLength={32}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </label>
        </div>
        <label className="labeled">
          提示词内容
          <textarea
            required
            rows={8}
            className="field"
            maxLength={12000}
            placeholder={'请帮我总结以下{{内容}}，并使用{{语气}}表达。'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <small>{'可以用 {{变量名}} 标注每次使用时要填写的信息。'}</small>
        </label>
        {names.length > 0 && <div className="notice">已识别变量 · {names.join('、')}</div>}
      </DisableOnSubmit>
    </Modal>
  )
}

function asTool(prompt: Prompt) {
  const names = vars(prompt.body)
  const hasContent = names.includes('内容')
  const template = hasContent
    ? prompt.body
    : !names.length
      ? prompt.body + '\n\n{{内容}}'
      : prompt.body.replace(/\{\{\s*([^{}\n]{1,32}?)\s*\}\}/g, (token, name: string) =>
          name.trim() === names[0] ? '{{内容}}' : token,
        )
  return { name: prompt.title, template }
}

export function Prompts() {
  const { prompts } = useSpace()
  const nav = useNavigate()
  const [q, search] = useState('')
  const [section, select] = useState('全部')
  const [edit, setEdit] = useState<Prompt | null>()
  const [remove, del] = useState<Prompt>()
  const [use, pick] = useState<Prompt>()
  const [convert, setConvert] = useState<Prompt>()
  const items = [...prompts, ...suggestions]
  const categories = [
    '全部',
    '我的提示词',
    '已收藏',
    ...new Set(items.map((p) => p.category).filter((c) => !['全部', '我的提示词', '已收藏'].includes(c))),
  ]
  const visible = items.filter(
    (p) =>
      (p.category + p.title + p.body).toLowerCase().includes(q.trim().toLowerCase()) &&
      (section === '全部' ||
        (section === '我的提示词' && !!p.updated) ||
        (section === '已收藏' && p.favorite) ||
        section === p.category),
  )
  function toggle(p: Prompt) {
    const data = { category: p.category, title: p.title, body: p.body, favorite: !p.favorite }
    void save('/prompts/' + p.id, 'PUT', data, p.favorite ? '已取消收藏' : '已收藏').catch(problem)
  }
  return (
    <>
      <PageTitle title="提示词库" sub="保存常用指令，填入变量后发送到对话，也可以把它做成工具。">
        <button className="btn primary" onClick={() => setEdit(null)}>
          <Plus size={17} />
          新建提示词
        </button>
      </PageTitle>
      <div className="library-bar">
        <Filter values={categories} select={select} active={section} />
        <SearchBox value={q} onChange={search} placeholder="搜索提示词" />
      </div>
      <div className="prompt-grid">
        {visible.map((p) => (
          <article key={p.id} className="panel prompt-card">
            <div className="row">
              <div className="prompt-symbol">
                <BookOpenText size={18} />
              </div>
              <h3 className="truncate" title={p.title}>
                {p.title}
              </h3>
              <div className="grow" />
              {p.updated && (
                <IconButton
                  label={p.favorite ? '取消收藏' : '收藏提示词'}
                  className={'star ' + (p.favorite ? 'on' : '')}
                  onClick={() => toggle(p)}
                >
                  <Star size={16} fill={p.favorite ? 'currentColor' : 'none'} />
                </IconButton>
              )}
              <Dropdown
                label={'管理' + p.title}
                trigger={<Ellipsis size={17} />}
                items={[
                  { icon: Copy, label: '复制提示词', onSelect: () => copy(p.body) },
                  {
                    icon: Pencil,
                    label: p.updated ? '编辑提示词' : '保存为我的提示词',
                    onSelect: () => setEdit(p),
                  },
                  { icon: WandSparkles, label: '转为工具', onSelect: () => setConvert(p) },
                  ...(p.updated
                    ? [
                        {
                          icon: Trash2,
                          label: '删除提示词',
                          danger: true,
                          divider: true,
                          onSelect: () => del(p),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
            <button className="prompt-excerpt" onClick={() => pick(p)}>
              {p.body}
            </button>
            <div className="row between">
              <span className="truncate muted small">
                {p.updated ? '我的' : '内置'} · {p.category}
              </span>
              <button onClick={() => pick(p)} className="text-link">
                使用
                <ArrowUpRight size={15} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!visible.length && (
        <Empty
          icon={q ? Search : BookOpenText}
          title={q ? '没有找到提示词' : section === '已收藏' ? '还没有收藏的提示词' : '还没有提示词'}
        >
          <button
            className="btn"
            onClick={() => {
              search('')
              select('全部')
            }}
          >
            查看全部
          </button>
        </Empty>
      )}
      {edit !== undefined && (
        <PromptEditor
          prompt={edit}
          onClose={() => {
            setEdit(undefined)
            select('全部')
            search('')
          }}
        />
      )}
      {remove && (
        <Confirm
          title={'删除「' + remove.title + '」？'}
          description="此操作无法撤销。使用它生成的历史记录及工具不受影响。"
          onClose={() => del(undefined)}
          onConfirm={() => save('/prompts/' + remove.id, 'DELETE', undefined, '已删除提示词')}
        />
      )}
      {use && (
        <PromptForm
          prompt={use}
          onUse={(text) => nav('/chat', { state: transfer({ text }) })}
          onClose={() => pick(undefined)}
        />
      )}
      {convert && <ToolEditor initial={asTool(convert)} onClose={() => setConvert(undefined)} />}
    </>
  )
}
