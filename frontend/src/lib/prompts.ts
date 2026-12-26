import type { Prompt } from './types'

const inspiration = [
  [
    '周报生成器',
    '办公',
    '根据以下工作记录，生成一份周报，分为本周成果、遇到的困难和下周计划。\n\n{{工作记录}}',
  ],
  [
    '旅行规划师',
    '生活',
    '请根据目的地和旅行天数安排每天的路线，并给出当地交通和餐饮建议。\n\n目的地：{{目的地}}\n天数：{{天数}}',
  ],
  [
    '学习小助手',
    '学习',
    '用简单的语言向初学者解释「{{概念}}」，搭配两个生活实例，最后出三道自测题，先不要给答案。',
  ],
  [
    '文章大纲',
    '写作',
    '围绕「{{主题}}」设计一篇面向{{目标读者}}的文章大纲。列出标题、要点和每节需要的材料。',
  ],
  [
    '会议准备清单',
    '办公',
    '根据会议主题「{{主题}}」整理一份 30 分钟的议程，并列出需要所有人提前阅读的材料。',
  ],
  [
    '产品命名',
    '创意',
    '为{{产品说明}}构思 10 个易读、好记的中文名字。逐个解释命名逻辑，不要承诺商标可用性。',
  ],
  [
    '面试模拟',
    '学习',
    '扮演一位{{岗位}}的面试官。每次只提一个问题，等待我的回答，再给出简短反馈并继续。',
  ],
  [
    '双语邮件',
    '办公',
    '根据以下内容写一封语气自然、清晰的商务邮件，先中文再英文。保留所有人名、日期和数字。\n\n{{内容}}',
  ],
  [
    '阅读伙伴',
    '学习',
    '根据这段阅读笔记，提炼核心观点、列出支持观点的证据和三个值得思考的问题。\n\n{{内容}}',
  ],
  [
    '代码审阅',
    '开发',
    '请检查下面的代码，指出可能的逻辑错误与边界情况，给出最小的修正方案以及对应的测试。\n\n{{内容}}',
  ],
  [
    '灵感发散',
    '创意',
    '为「{{主题}}」想出 6 个角度各异的创作方向，每个方向包括一个标题、一句话简介和目标受众。',
  ],
  ['文风调整', '写作', '调整下文为{{风格}}，保留事实与原意。最后列出三条关键改动。\n\n{{内容}}'],
]
export const suggestions: Prompt[] = inspiration.map(([title, category, body], i) => ({
  id: 'builtin-' + i,
  title,
  category,
  body,
  favorite: false,
}))
export function vars(body: string) {
  return Array.from(
    new Set([...body.matchAll(/\{\{\s*([^{}\n]{1,32}?)\s*\}\}/g)].map((m) => m[1].trim())),
  )
}
export function fill(body: string, values: Record<string, string>) {
  let length = body.length
  return body.replace(/\{\{\s*([^{}\n]{1,32}?)\s*\}\}/g, (token, s: string) => {
    const name = s.trim()
    const value = Object.hasOwn(values, name) ? values[name] : ''
    length += value.length - token.length
    if (length > 90000) throw new Error('提示词展开后超过 9 万字符，请缩短内容。')
    return value
  })
}
