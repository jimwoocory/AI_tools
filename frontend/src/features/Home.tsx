import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  CalendarCheck2,
  ChevronRight,
  Compass,
  GraduationCap,
  MessagesSquare,
  RefreshCw,
  ScrollText,
  Sparkles,
  Star,
  type LucideIcon,
} from 'lucide-react'
import { Art, Sky } from '../components/Artwork'
import { Composer } from '../components/Composer'
import { urlFor } from '../components/Shell'
import { useSpace } from '../lib/api'
import { timeAgo } from '../lib/state'
import { suggestions } from '../lib/prompts'
import type { Prompt, Summary } from '../lib/types'

const promptIcons: LucideIcon[] = [
  CalendarCheck2,
  Compass,
  GraduationCap,
  ScrollText,
  MessagesSquare,
  Sparkles,
  GraduationCap,
  MessagesSquare,
  ScrollText,
  Compass,
  Sparkles,
  ScrollText,
]
function greeting() {
  const h = new Date().getHours()
  if (h < 5) return '你好'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}
export function Recent({ items }: { items: Summary[] }) {
  return (
    <div className="recent">
      {items.map((r) => (
        <Link className="recent-item" key={r.id} to={urlFor(r)}>
          {r.tool_id ? <Art id={r.tool_id} size={26} /> : <MessagesSquare size={21} className="accent" />}
          <span className="recent-title">{r.title}</span>
          {r.favorite && <Star size={14} fill="#ffc058" color="#ffc058" />}
          <span className="recent-desc">{r.tool_name}</span>
          <span className="recent-model">{r.model_name}</span>
          <small>{timeAgo(r.created)}</small>
        </Link>
      ))}
    </div>
  )
}
export function Home() {
  const { tools, profile, recent } = useSpace()
  const [page, set] = useState(0)
  const [prompt, pick] = useState<Prompt>()
  const pinned = profile.favorite_tools
  const tiles = [...tools]
    .sort(
      (a, b) =>
        (pinned.includes(a.id) ? pinned.indexOf(a.id) : Infinity) -
        (pinned.includes(b.id) ? pinned.indexOf(b.id) : Infinity),
    )
    .slice(0, 8)
  return (
    <div className="home">
      <section className="hero">
        <Sky />
        <h1>{greeting()}，今天想做点什么？</h1>
        <Composer home initialPrompt={prompt} dismiss={() => pick(undefined)} />
      </section>
      <section>
        <div className="section-label">
          <h2>常用工具</h2>
          <Link className="more" to="/tools">
            全部工具
            <ChevronRight size={15} />
          </Link>
        </div>
        <div className="quick-grid">
          {tiles.map((t) => (
            <Link key={t.id} to={'/tools/' + t.id} className="quick-card">
              <Art id={t.id} />
              <div>
                <h3>{t.name}</h3>
                <p>{t.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
      {recent.length > 0 ? (
        <section>
          <div className="section-label">
            <h2>最近记录</h2>
            <Link className="more" to="/history">
              查看全部
              <ChevronRight size={15} />
            </Link>
          </div>
          <Recent items={recent.slice(0, 4)} />
        </section>
      ) : null}
      <section>
        <div className="section-label">
          <h2>推荐提示词</h2>
          <button className="more" onClick={() => set((p) => (p + 3) % suggestions.length)}>
            <RefreshCw size={14} />
            换一组
          </button>
        </div>
        <div className="suggestions">
          {suggestions.slice(page, page + 3).map((p, i) => {
            const Icon = promptIcons[page + i]
            return (
              <button
                className="inspiration"
                key={p.id}
                onClick={() => {
                  document.querySelector('main')?.scrollTo({ top: 0 })
                  pick(p)
                }}
              >
                <span className="inspiration-head">
                  <Icon size={18} />
                  {p.title}
                  <ArrowUpRight size={17} />
                </span>
                <span className="inspiration-body">{p.body.replaceAll(/[{}]/g, '').split('\n')[0]}</span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
