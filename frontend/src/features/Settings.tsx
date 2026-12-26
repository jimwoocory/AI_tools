import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Download, LaptopMinimal, Moon, Sun } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api, save, useSpace } from '../lib/api'
import { useAction, useUI } from '../lib/state'
import type { Usage } from '../lib/types'
import { Empty, Failure, Filter, Loading, PageTitle, Select } from '../components/UI'
import { ChartNoAxesColumn } from 'lucide-react'

export function Settings() {
  const { profile, models, secured } = useSpace()
  const { theme, setTheme } = useUI()
  const [name, setName] = useState(profile.name)
  const [temperature, setT] = useState(profile.temperature)
  const [tokens, setTokens] = useState(String(profile.max_tokens))
  const [prompt, setPrompt] = useState(profile.system_prompt)
  const [model, setModel] = useState(profile.default_model)
  const [limit, setLimit] = useState(String(profile.daily_limit))
  const { pending, act } = useAction()
  const themes = [
    ['light', '浅色', Sun],
    ['dark', '深色', Moon],
    ['system', '跟随系统', LaptopMinimal],
  ] as const
  const current = models.find((m) => m.id === model) ?? models[0]
  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault()
        void act(() =>
          save(
            '/settings',
            'PATCH',
            {
              name,
              temperature,
              max_tokens: Number(tokens),
              system_prompt: prompt,
              daily_limit: Number(limit),
              default_model: current.id,
            },
            '偏好设置已保存',
          ),
        )
      }}
    >
      <PageTitle title="偏好设置" sub="管理个人工作区与模型的默认参数。">
        <button className="btn primary" type="submit" disabled={pending}>
          保存设置
        </button>
      </PageTitle>
      <div className="stack">
        <section className="panel pref-panel">
          <h2>个人工作区</h2>
          <div className="form-pair">
            <label className="labeled">
              工作区名称
              <input
                className="field"
                required
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="labeled">
              界面主题（立即生效）
              <div className="themes">
                {themes.map(([id, label, Icon]) => (
                  <button type="button" key={id} aria-pressed={theme === id} onClick={() => setTheme(id)}>
                    <Icon size={16} />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="panel pref-panel">
          <div className="row between">
            <h2>模型与用量</h2>
            <Link to="/models" className="text-link">
              模型管理
              <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="form-pair">
            <label className="labeled">
              默认模型
              <Select
                label="默认模型"
                options={models.map((m) => m.name)}
                value={current.name}
                onChange={(name) => setModel(models.find((m) => m.name === name)!.id)}
              />
            </label>
            <label className="labeled">
              每日模型调用上限
              <input
                className="field"
                required
                type="number"
                min={0}
                max={100000}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
              <small>
                0 表示不限。按 UTC 日期计，包含失败与停止的运行，不含本地处理、演示和连接测试。
              </small>
            </label>
            <label className="labeled">
              最大输出 Token
              <input
                className="field"
                type="number"
                min={32}
                max={32768}
                required
                value={tokens}
                onChange={(e) => setTokens(e.target.value)}
              />
            </label>
            <label className="labeled">
              温度{' '}
              <span className="temp">
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setT(Number(e.target.value))}
                />
                <output>{temperature.toFixed(1)}</output>
              </span>
              <small>仅用于标准 OpenAI 兼容接口。较低的温度通常会让输出更稳定。</small>
            </label>
          </div>
          <label className="labeled">
            对话系统提示词
            <textarea
              className="field"
              maxLength={5000}
              rows={4}
              placeholder="例如：用简洁、自然的中文回答，区分事实与推测。"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <small>在下一次真实对话时生效，工具仍使用各自的模板。</small>
          </label>
          <div className="row end">
            <button className="btn primary" type="submit" disabled={pending}>
              保存参数
            </button>
          </div>
        </section>
        <section className="panel pref-panel">
          <h2>数据与安全</h2>
          <div className="row between wrap">
            <div>
              <h3>导出个人数据</h3>
              <p>ZIP 包含对话、工具、提示词、文件与用量，不包含 API 密钥。请妥善保管。</p>
            </div>
            <a className="btn small" href="/api/export" download>
              <Download size={15} />
              导出 ZIP
            </a>
          </div>
          <details className="advanced">
            <summary>如何备份和恢复工作区？</summary>
            <p>
              上面的 ZIP 供阅读和迁移内容使用。要恢复完整工作区，请在项目目录执行{' '}
              <code>python manage.py backup backups/today</code>，妥善保管备份和工作区密钥。
            </p>
            <p>
              执行 <code>python manage.py restore backups/today backups/restored</code>{' '}
              校验并恢复到新目录，设置 YUNYU_DATA_DIR 指向该目录后重启。Docker 部署请参阅项目说明。
            </p>
          </details>
          <div className="notice">
            {secured ? '已启用工作区密码。' : '当前为单机模式，未启用工作区密码。请勿将服务开放到公网。'}{' '}
            已保存的数据留在工作区。未发送的文本和编辑副本只暂存在当前标签页，刷新或关闭后清空。
          </div>
        </section>
      </div>
    </form>
  )
}
const periods = ['近 7 天', '近 30 天', '近 90 天']
const amount = (n: number) => (n > 0 && n < 0.0001 ? '＜ $0.0001' : '$' + n.toFixed(4))
function Breakdown({ rows, title }: { rows: Usage['tools']; title: string }) {
  return (
    <section className="panel pref-panel">
      <h2>{title}</h2>
      <div className="table-scroll" role="region" aria-label={title} tabIndex={0}>
        <table className="usage-table">
          <thead>
            <tr>
              <th>名称</th>
              <th>次数</th>
              <th>成功率</th>
              <th>Token</th>
              <th>预估费用</th>
            </tr>
          </thead>
          <tbody>
            {rows
              .slice()
              .sort((a, b) => b.count - a.count)
              .map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>{row.count}</td>
                  <td>{Math.round((row.success / row.count) * 100)}%</td>
                  <td>
                    {row.external === row.unmetered ? '—' : (row.input + row.output).toLocaleString()}
                  </td>
                  <td>{row.unpriced === row.external ? '—' : amount(row.cost)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function UsagePage() {
  const [period, select] = useState(periods[0])
  const days = [7, 30, 90][periods.indexOf(period)]
  const { data, error } = useQuery({
    queryKey: ['usage', days],
    queryFn: () => api<Usage>('/usage?days=' + days),
  })
  const { profile } = useSpace()
  if (!data) return error ? <Failure error={error} /> : <Loading />
  const { daily, total, models, tools } = data
  const max = Math.max(1, ...daily.map((d) => d.count))
  const today = daily.at(-1)!
  const stats = [
    [
      '累计运行',
      total.count.toLocaleString(),
      '含 ' + (total.count - total.external) + ' 次演示或本地处理',
    ],
    [
      '模型调用',
      total.external.toLocaleString(),
      '今日 ' + today.external + ' / ' + (profile.daily_limit || '不限'),
    ],
    [
      '已统计 Token',
      (total.input + total.output).toLocaleString(),
      '输入 ' + total.input + ' · 输出 ' + total.output,
    ],
    [
      '预估费用',
      total.external > 0 && total.unpriced === total.external ? '—' : amount(total.cost),
      '美元 · ' + total.unpriced + ' 次未计价',
    ],
  ]
  return (
    <div>
      <PageTitle title="用量统计" sub="按 UTC 日期统计，费用仅作参考，实际以供应商账单为准。">
        <Filter values={periods} active={period} select={select} />
      </PageTitle>
      <div className="stack">
        <div className="stats">
          {stats.map(([name, value, desc]) => (
            <div key={name} className="panel stat">
              <p>{name}</p>
              <b>{value}</b>
              <small>{desc}</small>
            </div>
          ))}
        </div>
        {!total.count ? (
          <div className="panel">
            <Empty icon={ChartNoAxesColumn} title="这段时间还没有运行记录">
              <p>运行工具或发送一条消息，就能在这里查看实际用量。</p>
              <Link className="btn" to="/tools">
                打开工具箱
              </Link>
            </Empty>
          </div>
        ) : (
          <>
            <section className="panel pref-panel">
              <div className="row between wrap">
                <h2>运行趋势</h2>
                <div className="row muted small">
                  <span className="legend" />
                  模型调用
                  <span className="legend pale" />
                  演示与本地处理
                </div>
              </div>
              <div className="chart">
                {daily.map((d, i) => {
                  const label =
                    d.name + ' · 模型 ' + d.external + ' 次，本地 ' + (d.count - d.external) + ' 次'
                  return (
                    <div className="column" key={d.name} title={label} aria-label={label} role="img">
                      {days === 7 && <span>{d.count}</span>}
                      <div className="bar" style={{ height: (d.count / max) * 88 + '%' }}>
                        <div style={{ height: (d.external / (d.count || 1)) * 100 + '%' }} />
                      </div>
                      {(i % Math.ceil(days / 7) === 0 || days === 7) && (
                        <small>{d.name.slice(5).replace('-', '/')}</small>
                      )}
                    </div>
                  )
                })}
              </div>
              <small className="muted">
                成功 {total.success} 次 · 平均耗时 {(total.avg_ms / 1000).toFixed(2)} 秒 ·{' '}
                {total.unmetered} 次调用未返回完整用量
              </small>
            </section>
            <Breakdown title="按模型" rows={models} />
            <Breakdown title="按工具" rows={tools} />
          </>
        )}
      </div>
    </div>
  )
}
