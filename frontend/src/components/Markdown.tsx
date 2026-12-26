import { useRef, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Copy } from 'lucide-react'
import 'highlight.js/styles/github-dark.css'
import { copy } from '../lib/api'

function Code({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  return (
    <div className="code-block">
      <button
        className="copy-code"
        aria-label="复制代码"
        onClick={() => copy(ref.current?.textContent ?? '')}
      >
        <Copy size={14} />
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  )
}

export default function Formatted({ value }: { value: string }) {
  return (
    <div className="rich-text">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false }]]}
        components={{
          img: ({ alt }) => <span>[图片：{alt || '外部资源'}]</span>,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          pre: ({ children }) => <Code>{children}</Code>,
          table: ({ children }) => (
            <div className="table-scroll" role="region" aria-label="表格内容" tabIndex={0}>
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {value}
      </Markdown>
    </div>
  )
}
