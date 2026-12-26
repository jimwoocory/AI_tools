import { useId } from 'react'
import {
  Braces,
  CaseSensitive,
  Eraser,
  ListChecks,
  Lightbulb,
  FileSearch,
  WandSparkles,
} from 'lucide-react'

// All of the workspace artwork lives in the bundle. No remote image requests.
export function Sky() {
  return (
    <div className="sky" aria-hidden>
      <svg className="mountains" viewBox="0 0 1160 252" preserveAspectRatio="none">
        <defs>
          <linearGradient id="far" x1="0" y1="1" x2="0.92" y2=".16">
            <stop stopColor="#b4d9ff" stopOpacity=".15" />
            <stop offset="1" stopColor="#85b8f8" />
          </linearGradient>
          <linearGradient id="near" x1="0" x2=".95" y1=".64" y2="0">
            <stop stopColor="#9ed8ff" stopOpacity=".08" />
            <stop offset="1" stopColor="#6dacea" />
          </linearGradient>
          <linearGradient id="fog" x1=".42" y1="0" x2=".52" y2="1">
            <stop stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity=".15" />
          </linearGradient>
        </defs>
        <g fill="url(#fog)" opacity=".68">
          <path d="M1160 2q-21 0-40 17-34-14-65 6-24-2-51 7h156M701 49c-27-6-33-2-49-4-28-9-50-9-69 1q-29-3-52 7z" />
          <path d="M875 78q45-14 67-11c23-17 41-21 66-16q9-6 28-4c26-30 58-30 87-17q20-12 37-10v62z" />
        </g>
        <path
          fill="url(#far)"
          opacity=".76"
          d="M0 104q66 8 136 17 80-18 190-4 94-5 165-27 50-15 121-4 67 8 149 2 84-5 144-14 30-4 63 0 41 7 78-2 49-10 71-21L1160 39V252H0Z"
        />
        <path
          fill="url(#near)"
          d="M0 126q75 7 198 12 263-1 361-14 56-8 129-25 63-14 116-5 105 17 160-3c48-14 70-18 111-18q35-1 85-23v202H0Z"
        />
        <path
          opacity=".78"
          fill="url(#fog)"
          d="M0 98q70 20 99 44l550 1c101-38 147-39 206-40 79 0 88-20 115-18 3 0 12-9 24-5 21-14 35-9 45-2 12-1 20-6 29 1 38 1 78-23 92-26v199H0Z"
        />
        <path fill="#d6f2ff" opacity=".66" d="M0 125c120 17 890 24 990-7s123-14 170-40v174H0z" />
        <path fill="#90c9ff" opacity=".5" d="M1160 98q-103-5-243 52t-615 102h858z" />
      </svg>
      <svg viewBox="0 0 550 144" className="flight" fill="none">
        <defs>
          <linearGradient id="wing" x1=".1" y1=".57" x2=".92" y2=".64">
            <stop stopColor="#407aff" />
            <stop offset="1" stopColor="#62bcff" />
          </linearGradient>
          <linearGradient id="tip" x1="0" x2=".58" y1="1" y2="0">
            <stop stopColor="#2554eb" />
            <stop offset=".52" stopColor="#3179fa" />
            <stop offset="1" stopColor="#77c7ff" />
          </linearGradient>
          <linearGradient id="fold" x1="0" y1="1" x2=".76" y2="0">
            <stop stopColor="#a7e0ff" />
            <stop offset=".45" stopColor="#e9f8ff" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
        </defs>
        <path
          d="M6 96C69 57 152 99 172 64C191 31 134 25 139 53C144 81 214 114 301 72"
          stroke="#538de9"
          strokeWidth="1.65"
          strokeDasharray="5 7"
          strokeLinecap="round"
          opacity=".8"
        />
        <g className="paper-plane">
          <path
            d="m267 44 135-30-63 77-22-26z"
            fill="#85bfff"
            opacity=".55"
            transform="translate(-1 7)"
          />
          <path d="m266 44 136-30-92 45-44-12q-4-1 0-3Z" fill="url(#wing)" />
          <path d="M310 59 402 14 326 91Z" fill="#214ad3" />
          <path d="m326 91 3-29 73-48Z" fill="#122fa6" />
          <path d="m310 59 16 32 3-29 73-48Z" fill="url(#fold)" />
          <path d="m326 91 3-29 73-48Z" fill="#174ada" opacity=".78" />
          <path d="m329 62 73-48-39 79a2.5 2.5 0 0 1-4 1Z" fill="url(#tip)" />
          <path d="m266 44 136-30-73 48 30 32" stroke="white" strokeOpacity=".48" strokeWidth="1.2" />
        </g>
        <g fill="white">
          <path d="M453 46q2 10 11 11-9 1-11 11-1-10-10-11 9-1 10-11M216 16q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8" />
          <circle cx="438" cy="33" r="2.5" />
          <circle cx="251" cy="71" r="3.5" />
          <circle cx="91" cy="66" r="2.5" />
        </g>
      </svg>
    </div>
  )
}

const colors: Record<string, string[]> = {
  polish: ['#73baff', '#3066fa', '#1a49d4'],
  translate: ['#5bd8c4', '#11b09f', '#098074'],
  summary: ['#ffca72', '#ff893c', '#e7562b'],
  write: ['#bc9cff', '#885af9', '#5936cf'],
  meeting: ['#ff99b4', '#f3537e', '#d02e5d'],
  code: ['#7b9bff', '#5365e8', '#304cbd'],
  extract: ['#46d2f6', '#1399e5', '#1761cf'],
  email: ['#ffbc6b', '#fc763f', '#d85020'],
  title: ['#ffe086', '#eb9219', '#b85d01'],
  todo: ['#4ad9be', '#0ab587', '#166c60'],
  qa: ['#b190ff', '#8654f1', '#6130d0'],
  json: ['#ffae81', '#ee6c4d', '#ca4021'],
  count: ['#70cfff', '#328dec', '#2562b3'],
  clean: ['#69dec3', '#19b19a', '#018176'],
  custom: ['#9eacff', '#7259ff', '#4331cd'],
}
const extras: Record<string, typeof Lightbulb> = {
  title: Lightbulb,
  todo: ListChecks,
  qa: FileSearch,
  json: Braces,
  count: CaseSensitive,
  clean: Eraser,
}
export function Art({ id, size = 48 }: { id: string; size?: number }) {
  const seed = useId().replace(/:/g, '')
  const [light, base, deep] = colors[id] ?? colors.custom
  const paint = 'url(#' + seed + ')',
    glow = 'url(#' + seed + '-lite)'
  const Extra = extras[id] ?? WandSparkles
  const paper = (x: number, y: number, w: number, h: number, fill: string, r = 6) => (
    <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
  )
  let icon
  switch (id) {
    case 'polish':
      icon = (
        <>
          <path d="M9 41Q4 42 5 37L8 20Q9 15 14 14L33 9L43 19L35 38Q34 42 30 42Z" fill={glow} />
          <path
            d="M7 42c1-6 2-14 6-21C19 10 34 3 45 4c-1 6-2 10-6 15l-8 3 6 .3q-5 8-13 11L11 36z"
            fill={paint}
          />
          <path d="M5 44Q20 22 42 7Q22 25 11 43Z" fill={deep} />
          <path d="M7 41Q20 22 42 7Q22 25 11 39Z" fill="white" opacity=".92" />
          <path d="M36 31q1.5 6 7 7-5.5.7-7 7-1-6-7-7 6-1 7-7Z" fill={light} />
        </>
      )
      break
    case 'translate':
      icon = (
        <>
          <g transform="rotate(-9 17 19)">
            {paper(3, 5, 28, 29, paint)}
            <path
              d="M9 15h15m-8-4v4m-4 2q2 7 10 9m-1-11q-1 8-11 11"
              stroke="white"
              strokeWidth="2.3"
              strokeLinecap="round"
              fill="none"
            />
          </g>
          <g transform="rotate(8 33 30)">
            {paper(18, 17, 27, 26, glow)}
            <path
              d="m26 36 5-13h1.5l5 13m-10-4h8"
              fill="none"
              stroke={deep}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </>
      )
      break
    case 'summary':
      icon = (
        <>
          <g transform="rotate(-10 21 24)">{paper(7, 5, 29, 37, glow)}</g>
          <g transform="rotate(6 26 24)">
            <path d="M17 5h14l10 10v22a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V10a5 5 0 0 1 5-5Z" fill={paint} />
            <path d="M31 5v7a3 3 0 0 0 3 3h7Z" fill="#ffe7bf" />
            <path
              d="M19 21h15m-15 6h15m-15 6h9"
              fill="none"
              stroke="white"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          </g>
        </>
      )
      break
    case 'write':
      icon = (
        <>
          {paper(5, 9, 32, 34, glow, 8)}
          <path d="M12 18h13M12 25h9m-9 10h15" stroke={light} strokeWidth="2.8" strokeLinecap="round" />
          <g transform="rotate(39 31 21)">
            {paper(26, 0, 11, 31, paint, 3)}
            <path d="M26 29h11l-5.5 10Z" fill={deep} />
            <path d="M26 7h11" stroke="white" strokeWidth="2.4" />
          </g>
        </>
      )
      break
    case 'meeting':
      icon = (
        <>
          {paper(4, 6, 40, 36, glow, 12)}
          <g stroke={paint} strokeWidth="4" strokeLinecap="round">
            <path d="M11 20v8m6.5-13v18M24 11v26m6.5-21v16M37 21v6" />
          </g>
        </>
      )
      break
    case 'code':
      icon = (
        <>
          <g transform="rotate(-6 24 24)">{paper(4, 5, 38, 32, glow)}</g>
          <g transform="rotate(5 24 24)">
            {paper(4, 10, 40, 31, paint, 7)}
            <path
              d="m17 20-6 6 6 5m14-11 6 6-6 5m-5-13-4 15"
              fill="none"
              strokeWidth="2.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke="white"
            />
          </g>
        </>
      )
      break
    case 'extract':
      icon = (
        <>
          <g transform="rotate(7 26 23)">{paper(11, 4, 31, 35, glow)}</g>
          <g transform="rotate(-6 21 28)">
            {paper(5, 9, 32, 34, paint)}
            <path
              d="M17 18h13M17 26h13M17 34h9M12 18h.3M12 26h.3M12 34h.3"
              stroke="white"
              strokeLinecap="round"
              strokeWidth="2.6"
            />
          </g>
        </>
      )
      break
    case 'email':
      icon = (
        <>
          <path d="M4 18 20 6q4-3 8 0l16 12v17a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z" fill={deep} />
          {paper(10, 9, 28, 24, '#ffead5', 4)}
          <path d="M16 16h16m-16 5h9" stroke={light} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M4 18 24 30 44 18v17a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6Z" fill={paint} />
          <path d="m6 39 18-12 18 12" fill={light} opacity=".48" />
        </>
      )
      break
    default:
      icon = (
        <>
          {paper(4, 5, 40, 38, paint, 11)}
          <Extra x={12} y={12} color="white" strokeWidth={2.3} />
        </>
      )
  }
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 48 48" className="tool-art">
      <defs>
        <linearGradient id={seed} x1=".22" y1="0" x2=".75" y2="1">
          <stop stopColor={light} />
          <stop offset=".7" stopColor={base} />
          <stop offset="1" stopColor={deep} />
        </linearGradient>
        <linearGradient id={seed + '-lite'} x1="0" y1="0" x2=".84" y2="1">
          <stop stopColor={light} stopOpacity=".18" />
          <stop offset=".48" stopColor={light} stopOpacity=".55" />
          <stop offset="1" stopColor={light} />
        </linearGradient>
      </defs>
      {icon}
    </svg>
  )
}
