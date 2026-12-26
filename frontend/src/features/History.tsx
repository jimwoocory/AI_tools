import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  MessageSquare,
  Search,
  Trash2,
} from 'lucide-react'
import { api, refresh, useSpace } from '../lib/api'
import { timeAgo, useDebounced, statusLabel } from '../lib/state'
import type { Feed, Run, Summary } from '../lib/types'
import { Art } from '../components/Artwork'
import {
  Confirm,
  Empty,
  Failure,
  Filter,
  IconButton,
  Loading,
  PageTitle,
  SearchBox,
} from '../components/UI'
import { Result, SaveFavorite, useRun } from '../components/Results'
import { ConversationMenu } from './Chat'

function DeleteRun({
  item,
  close,
  detail = false,
}: {
  item: Summary
  close: () => void
  detail?: boolean
}) {
  const nav = useNavigate()
  return (
    <Confirm
      title="删除这条历史记录？"
      description="输入和结果将一并删除。已保存的文件和用量统计会保留。"
      onClose={close}
      onConfirm={async () => {
        await api('/runs/' + item.id, 'DELETE')
        if (detail) nav('/history', { replace: true })
        await refresh()
      }}
    />
  )
}
const tabs = ['全部', 'AI 对话', '工具记录', '已收藏']
const scopes = ['all', 'chat', 'tool', 'favorite']
const perPage = 16

export function History() {
  const [search, update] = useSearchParams()
  const { conversations } = useSpace()
  const [remove, del] = useState<Summary>()
  const q = search.get('q') ?? ''
  const key = useDebounced(q)
  const scope = scopes.includes(search.get('scope') || '') ? search.get('scope')! : 'all'
  const page = Math.max(1, Number.parseInt(search.get('page') || '1') || 1)
  const params = new URLSearchParams({
    scope,
    q: key,
    limit: String(perPage),
    offset: String((page - 1) * perPage),
  })
  const { data, error } = useQuery({
    queryKey: ['feed', key, scope, page],
    queryFn: ({ signal }) => api<Feed>('/runs?' + params, 'GET', undefined, signal),
  })
  const go = (page: number) => update({ page: String(page), scope, q })
  const pages = Math.ceil((data?.total || 0) / perPage)
  return (
    <>
      <PageTitle title="历史记录" sub="按对话轮次和工具运行保存，支持搜索输入与输出全文。" />
      <div className="library-bar">
        <Filter
          values={tabs}
          active={tabs[scopes.indexOf(scope)]}
          select={(v) => update({ scope: scopes[tabs.indexOf(v)], q })}
        />
        <SearchBox
          value={q}
          onChange={(v) => {
            update({ scope, q: v }, { replace: true })
          }}
          placeholder="搜索历史记录"
        />
      </div>
      <section className="panel list-panel">
        {!data ? (
          error ? (
            <Failure error={error} />
          ) : (
            <Loading />
          )
        ) : !data.items.length ? (
          <Empty
            icon={q ? Search : Clock3}
            title={q ? '未找到匹配的记录' : scope === 'favorite' ? '还没有收藏的记录' : '还没有记录'}
          >
            {page > 1 ? (
              <button className="btn small" onClick={() => go(page - 1)}>
                返回上一页
              </button>
            ) : q || scope !== 'all' ? (
              <button
                className="btn small"
                onClick={() => {
                  update({})
                }}
              >
                查看全部
              </button>
            ) : (
              <Link to="/tools" className="btn small">
                去工具箱
              </Link>
            )}
          </Empty>
        ) : (
          data.items.map((item) => {
            const thread = conversations.find((c) => c.id === item.conversation_id)
            return (
              <article className="history-row" key={item.id}>
                <Link className="row" to={'/history/' + item.id}>
                  {item.tool_id ? (
                    <Art id={item.tool_id} size={34} />
                  ) : (
                    <span className="prompt-symbol">
                      <MessageSquare size={18} />
                    </span>
                  )}
                  <div className="truncate">
                    {item.title}
                    <small>
                      {item.tool_name} · {item.model_name} · {timeAgo(item.created)}
                      {thread ? ' · ' + thread.title : ''}
                    </small>
                  </div>
                </Link>
                <span className={'status-tag ' + item.status}>{statusLabel[item.status]}</span>
                <SaveFavorite run={item} />
                {thread ? (
                  <ConversationMenu item={thread} onDelete={() => {}} />
                ) : (
                  <IconButton label="删除记录" onClick={() => del(item)}>
                    <Trash2 size={16} />
                  </IconButton>
                )}
              </article>
            )
          })
        )}
      </section>
      {pages > 1 && (
        <div className="row pager">
          <IconButton label="上一页" disabled={page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <span>
            {page} / {pages}
          </span>
          <IconButton label="下一页" disabled={page >= pages} onClick={() => go(page + 1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      )}
      {remove && <DeleteRun item={remove} close={() => del(undefined)} />}
    </>
  )
}

function RecordInput({ run }: { run: Run }) {
  const { documents } = useSpace()
  const usage = run.usage
  return (
    <section className="panel">
      <div className="panel-title">
        <h3>本次输入</h3>
        <span className={'status-tag ' + run.status}>{statusLabel[run.status]}</span>
      </div>
      <div className="result-body stack">
        {run.text && <div className="plain">{run.text}</div>}
        {run.attachments.map((d) =>
          documents.some((item) => item.id === d.id) ? (
            <Link className="text-link file-link" to={'/files/' + d.id} key={d.id}>
              <FileText size={15} />
              {d.name}
            </Link>
          ) : (
            <span key={d.id} className="muted">
              {d.name}（已删除）
            </span>
          ),
        )}
        <dl className="props">
          <div>
            <dt>来源</dt>
            <dd>
              {run.tool_name}
              {run.tool_version ? ' V' + run.tool_version : ''}
            </dd>
          </div>
          <div>
            <dt>模型</dt>
            <dd>{run.model_name}</dd>
          </div>
          {Object.entries(run.params).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          {usage && (
            <>
              <div>
                <dt>耗时</dt>
                <dd>{usage.latency_ms == null ? '—' : (usage.latency_ms / 1000).toFixed(2) + ' 秒'}</dd>
              </div>
              {usage.input_tokens != null && (
                <div>
                  <dt>Token</dt>
                  <dd>
                    输入 {usage.input_tokens} / 输出 {usage.output_tokens ?? '—'}
                  </dd>
                </div>
              )}
              {usage.cost != null && (
                <div>
                  <dt>预估费用</dt>
                  <dd>${usage.cost.toFixed(6)}</dd>
                </div>
              )}
            </>
          )}
        </dl>
        {run.source_deleted ? (
          <span className="muted">来源记录已删除</span>
        ) : (
          run.source_id && (
            <Link className="back-link" to={'/history/' + run.source_id}>
              查看上一条来源记录
              <ArrowUpRight size={16} />
            </Link>
          )
        )}
      </div>
    </section>
  )
}

export function HistoryDetail() {
  const { id } = useParams()
  const { data: run, error } = useRun(id)
  const { tools } = useSpace()
  const [remove, del] = useState(false)
  if (!run) return error ? <Failure error={error} back="/history" /> : <Loading />
  const exists = tools.some((t) => t.id === run.tool_id)
  return (
    <div className="stack">
      <Link to="/history" className="back-link">
        <ArrowLeft size={16} />
        历史记录
      </Link>
      <PageTitle title={run.tool_name} sub={new Date(run.created).toLocaleString('zh-CN')}>
        {run.peer_id && (
          <Link className="btn" to={'/compare/' + run.id}>
            查看对比
          </Link>
        )}
        {run.conversation_id ? (
          <Link className="btn primary" to={'/chat/' + run.conversation_id + '#run-' + run.id}>
            打开对话
            <ArrowUpRight size={15} />
          </Link>
        ) : (
          <>
            <button className="btn" onClick={() => del(true)}>
              <Trash2 size={15} />
              删除
            </button>
            {exists && (
              <Link className="btn primary" to={'/tools/' + run.tool_id + '?run=' + run.id}>
                再次使用
                <ArrowUpRight size={15} />
              </Link>
            )}
          </>
        )}
      </PageTitle>
      <div className="work-grid record-detail">
        <RecordInput run={run} />
        <Result key={run.id} run={run} />
      </div>
      {remove && <DeleteRun item={run} detail close={() => del(false)} />}
    </div>
  )
}
