import { useState, useMemo, useRef, useEffect } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Ellipsis,
  FileText,
  FolderOpen,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { api, copy, refresh, useSpace } from '../lib/api'
import { locations, useDocumentSearch, type DocumentHit, type DocumentScope } from '../lib/documents'
import { transfer } from '../lib/drafts'
import { sizeLabel, timeAgo, useDebounced } from '../lib/state'
import type { Doc } from '../lib/types'
import {
  Confirm,
  Dropdown,
  Empty,
  Failure,
  Filter,
  IconButton,
  Loading,
  PageTitle,
  SearchBox,
} from '../components/UI'
import { ForwardButton } from '../components/Results'
import { FilePicker } from '../components/Pickers'

function DeleteDocument({
  item,
  onClose,
  goBack = false,
}: {
  item: Doc
  onClose: () => void
  goBack?: boolean
}) {
  const nav = useNavigate()
  return (
    <Confirm
      title={'删除「' + item.name + '」？'}
      description="原件和提取文字将被删除。已生成的回答仍会保留，后续对话将无法再引用此附件。"
      onClose={onClose}
      onConfirm={async () => {
        await api('/documents/' + item.id, 'DELETE')
        if (goBack) nav('/files', { replace: true })
        await refresh()
      }}
    />
  )
}
function badge(doc: Doc) {
  const type = doc.name.split('.').at(-1)?.toUpperCase()
  return (
    <span className={'file-icon t-' + type}>
      <FileText size={18} />
      {type}
    </span>
  )
}

export function Files() {
  const { documents } = useSpace()
  const [q, set] = useState('')
  const [page, go] = useState(0)
  const query = q.trim()
  const keyword = useDebounced(query)
  const [tab, filter] = useState('全部')
  const [picker, open] = useState(false)
  const [remove, del] = useState<Doc>()
  const nav = useNavigate()
  const scope: DocumentScope = tab === '全部' ? 'all' : tab === '已上传' ? 'uploaded' : 'saved'
  const results = useDocumentSearch(keyword, scope, page)
  const visible: DocumentHit[] = query
    ? (results.data?.items ?? [])
    : documents.filter((d) => tab === '全部' || (tab === '已上传' ? !d.source_id : !!d.source_id))
  const pages = Math.ceil((results.data?.total || 0) / 24)
  return (
    <>
      <PageTitle
        title="我的文件"
        sub={
          '共 ' +
          documents.length +
          ' 份文件 · ' +
          sizeLabel(documents.reduce((n, d) => n + d.size, 0)) +
          ' · 仅保存在当前工作区'
        }
      >
        <button className="btn primary" onClick={() => open(true)}>
          <Upload size={16} />
          上传文件
        </button>
      </PageTitle>
      <div className="library-bar">
        <Filter
          values={['全部', '已上传', '已保存的结果']}
          active={tab}
          select={(v) => {
            filter(v)
            go(0)
          }}
        />
        <SearchBox
          value={q}
          onChange={(v) => {
            set(v)
            go(0)
          }}
          placeholder="搜索文件名或正文"
        />
      </div>
      <div className="panel list-panel">
        {query && (results.isLoading || query !== keyword) ? (
          <Loading text="正在搜索正文…" />
        ) : query && results.error ? (
          <Failure error={results.error} />
        ) : !visible.length ? (
          <Empty
            icon={q ? Search : FolderOpen}
            title={
              q ? '未找到匹配的文件' : tab === '已保存的结果' ? '还没有保存的结果' : '还没有上传文件'
            }
          >
            <p>
              {q
                ? '试试其他关键词'
                : tab === '已保存的结果'
                  ? '在工具结果或对话中选择「保存文件」，就能在这里继续使用。'
                  : '支持 PDF、DOCX、TXT、Markdown、CSV 和 JSON，每个文件最多 10 MB。'}
            </p>
            {!q && tab !== '已保存的结果' && (
              <button className="btn" onClick={() => open(true)}>
                <Plus size={16} />
                添加第一份文件
              </button>
            )}
          </Empty>
        ) : (
          visible.map((d) => (
            <div className="file-row" key={d.id}>
              <Link to={'/files/' + d.id} state={{ documentQuery: keyword }} className="row">
                {badge(d)}
                <span className="truncate">
                  {d.name}
                  <small>
                    {sizeLabel(d.size)} · {d.chars.toLocaleString()} 字符
                  </small>
                  {d.excerpt && (
                    <small className="file-excerpt">
                      <Excerpt text={d.excerpt} keyword={keyword} />
                    </small>
                  )}
                </span>
              </Link>
              <small className="muted">{timeAgo(d.created)}</small>
              <ForwardButton text="" fileId={d.id} small />
              <Dropdown
                label="文件选项"
                trigger={<Ellipsis size={17} />}
                items={[
                  { label: '查看正文', icon: FileText, onSelect: () => nav('/files/' + d.id) },
                  {
                    label: '带入对话',
                    icon: MessageSquare,
                    onSelect: () => nav('/chat', { state: transfer({ file_ids: [d.id] }) }),
                  },
                  {
                    label: '下载原件',
                    icon: Download,
                    onSelect: () => {
                      location.assign('/api/documents/' + d.id + '/download')
                    },
                  },
                  {
                    label: '删除文件',
                    icon: Trash2,
                    danger: true,
                    divider: true,
                    onSelect: () => del(d),
                  },
                ]}
              />
            </div>
          ))
        )}
      </div>
      {query && (pages > 1 || page > 0) && (
        <div className="row pager">
          <IconButton label="上一页" disabled={!page} onClick={() => go(page - 1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <span>
            {page + 1} / {Math.max(page + 1, pages)}
          </span>
          <IconButton label="下一页" disabled={page + 1 >= pages} onClick={() => go(page + 1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      )}
      {picker && (
        <FilePicker
          onPick={(docs) => {
            open(false)
            if (docs.length === 1) {
              nav('/files/' + docs[0].id)
              return
            }
            filter('已上传')
            set('')
            go(0)
            toast.success('已上传 ' + docs.length + ' 个文件')
          }}
          onClose={() => open(false)}
        />
      )}
      {remove && <DeleteDocument item={remove} onClose={() => del(undefined)} />}
    </>
  )
}

export function DocumentView() {
  const { id } = useParams()
  const { state, key } = useLocation()
  const { data: d, error } = useQuery({
    queryKey: ['file', id],
    queryFn: () => api<Doc & { text: string }>('/documents/' + id),
  })
  const [remove, del] = useState(false)
  if (!d) return error ? <Failure error={error} back="/files" /> : <Loading />
  return (
    <div className="stack">
      <Link to="/files" className="back-link">
        <ArrowLeft size={16} />
        我的文件
      </Link>
      <PageTitle
        title={d.name}
        sub={
          <>
            {d.chars.toLocaleString()} 字符 · {sizeLabel(d.size)} ·{' '}
            {new Date(d.created).toLocaleString('zh-CN')}
            {d.source_deleted ? (
              <> · 来源记录已删除</>
            ) : (
              d.source_id && (
                <>
                  {' '}
                  ·{' '}
                  <Link to={'/history/' + d.source_id} className="text-link">
                    查看来源
                  </Link>
                </>
              )
            )}
          </>
        }
      >
        <ForwardButton fileId={d.id} text="" />
        <a className="btn small" href={'/api/documents/' + d.id + '/download'}>
          <Download size={15} />
          下载原件
        </a>
        <button className="btn small" onClick={() => del(true)}>
          <Trash2 size={15} />
          删除
        </button>
      </PageTitle>
      <DocumentText
        key={key}
        text={d.text}
        excerpt={state?.excerpt}
        initialQuery={state?.documentQuery || ''}
      />
      {remove && <DeleteDocument item={d} onClose={() => del(false)} goBack />}
    </div>
  )
}

function Excerpt({ text, keyword }: { text: string; keyword: string }) {
  const [position] = locations(text, keyword)
  if (position === undefined) return text
  const start = Math.max(0, position - 10)
  return (
    <>
      {start > 0 ? '…' : ''}
      {text.slice(start, position)}
      <mark>{text.slice(position, position + keyword.length)}</mark>
      {text.slice(position + keyword.length)}
    </>
  )
}

function DocumentText({
  text,
  initialQuery,
  excerpt,
}: {
  text: string
  initialQuery: string
  excerpt?: { start: number; end: number; index: number }
}) {
  const [focus, focusExcerpt] = useState(excerpt)
  const [q, set] = useState(initialQuery)
  const [index, move] = useState(0)
  const [selected, select] = useState('')
  const container = useRef<HTMLPreElement>(null)
  const mark = useRef<HTMLElement>(null)
  const keyword = q.trim()
  const range = useMemo(() => {
    if (!focus) return undefined
    const codepoints = Array.from(text)
    if (focus.start < 0 || focus.start >= focus.end || focus.end > codepoints.length) return undefined
    return {
      start: codepoints.slice(0, focus.start).join('').length,
      size: codepoints.slice(focus.start, focus.end).join('').length,
    }
  }, [text, focus])
  const positions = useMemo(
    () => (range ? [range.start] : locations(text, keyword)),
    [text, keyword, range],
  )
  const markSize = range?.size ?? keyword.length
  const position = positions[index]
  function step(offset: number) {
    if (positions.length) move((index + offset + positions.length) % positions.length)
  }
  useEffect(() => {
    const body = container.current
    const hit = mark.current
    if (body && hit) {
      const distance = hit.getBoundingClientRect().top - body.getBoundingClientRect().top
      body.scrollTop += distance - body.clientHeight / 2
    }
  }, [position, keyword])
  useEffect(() => {
    function capture() {
      const range = window.getSelection()
      if (
        range &&
        !range.isCollapsed &&
        container.current?.contains(range.anchorNode) &&
        container.current?.contains(range.focusNode)
      ) {
        select(range.toString().trim())
      }
    }
    document.addEventListener('selectionchange', capture)
    return () => document.removeEventListener('selectionchange', capture)
  }, [])
  return (
    <section className="panel doc-panel">
      <div className="panel-title">
        <h3>已提取的正文</h3>
        <button className="text-link" onClick={() => copy(text)}>
          复制全文
        </button>
      </div>
      <div className="doc-toolbar row wrap between">
        <div
          className="row tight doc-find"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              step(e.shiftKey ? -1 : 1)
            }
          }}
        >
          <SearchBox
            value={q}
            onChange={(v) => {
              focusExcerpt(undefined)
              set(v)
              move(0)
            }}
            placeholder="在正文中查找"
          />
          {focus && (
            <button className="text-link" onClick={() => focusExcerpt(undefined)}>
              片段 [{focus.index}] · 清除
            </button>
          )}
          {keyword && (
            <>
              <small className="muted" aria-live="polite">
                {positions.length ? index + 1 : 0} / {positions.length}
              </small>
              <IconButton label="上一处" disabled={positions.length < 2} onClick={() => step(-1)}>
                <ChevronUp size={15} />
              </IconButton>
              <IconButton label="下一处" disabled={positions.length < 2} onClick={() => step(1)}>
                <ChevronDown size={15} />
              </IconButton>
            </>
          )}
        </div>
        {selected ? (
          <div className="row wrap">
            <small className="muted">已选 {[...selected].length.toLocaleString()} 字符</small>
            <button className="text-link" onClick={() => select('')}>
              清除选段
            </button>
            <ForwardButton text={selected} label="仅发送选段" />
          </div>
        ) : (
          <small className="muted">选中部分文字，可单独发给工具或对话</small>
        )}
      </div>
      <pre ref={container} className="doc-text plain" tabIndex={0} aria-label="文档正文">
        {position === undefined ? (
          text
        ) : (
          <>
            {text.slice(0, position)}
            <mark ref={mark}>{text.slice(position, position + markSize)}</mark>
            {text.slice(position + markSize)}
          </>
        )}
      </pre>
    </section>
  )
}
