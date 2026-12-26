import { test, expect, type Page } from '@playwright/test'
const errors: string[] = []
test.beforeEach(({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
})
test.afterEach(() => {
  expect(errors).toEqual([])
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const menu = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

test('首页搜索、折叠与本地主题', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.quick-card')).toHaveCount(8)
  await button(page, '收起侧栏').click()
  await page.reload()
  await expect(button(page, '展开侧栏')).toBeVisible()
  await button(page, '深色模式').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: '全局搜索' })
  await expect(search).toBeFocused()
  await search.fill('JSON')
  await search.press('Enter')
  await expect(heading(page, 'JSON 格式化')).toBeVisible()
  await button(page, '填入示例').click()
  await button(page, '开始处理').click()
  await expect(page.locator('.result-body')).toContainText('"name": "云屿"')
  await page.reload()
  await expect(page.locator('.result-body')).toContainText('"name": "云屿"')
})

test('文件 → 会议纪要 → 编辑 → 保存、导出和转到下一工具', async ({ page }) => {
  await page.goto('/files')
  await button(page, '上传文件').click()
  await page.locator('input[type=file]').setInputFiles({
    name: '周二会议.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('我们决定发布第一版。李华负责周五前提交文档。'),
  })
  await expect(heading(page, '周二会议.md')).toBeVisible()
  await button(page, '发送到').click()
  await page.getByRole('dialog').getByText('会议纪要').click()
  await expect(page.locator('.attachments')).toContainText('周二会议.md')
  await button(page, '运行演示').click()
  await expect(heading(page, '待办事项')).toBeVisible()
  await expect(page.locator('.task-list-item')).toContainText('李华负责')
  await button(page, '编辑副本').click()
  await page.getByLabel('编辑结果').fill('更新后的文稿，存为独立副本。')
  await button(page, '完成编辑').click()
  await button(page, '保存文件').click()
  await page.getByLabel('文件名').fill('会议副本')
  await button(page, '保存').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, '导出结果').click()
  const download = page.waitForEvent('download')
  await menu(page, 'Word (.docx)').click()
  expect((await download).suggestedFilename()).toMatch(/docx$/)
  await button(page, '发送到').click()
  await page.getByRole('dialog').getByText('字数统计').click()
  await expect(page.getByLabel('输入内容')).toHaveValue('更新后的文稿，存为独立副本。')
  await button(page, '开始处理').click()
  await expect(page.getByRole('cell', { name: '汉字' })).toBeVisible()
  await page.getByText('查看来源').click()
  await expect(heading(page, '待办事项')).toBeVisible()
  await expect(page.locator('.result-body').last()).not.toContainText('更新后的文稿')
  await page.goto('/files')
  await expect(page.getByText('会议副本.md')).toBeVisible()
})

test('本地演示对话、重新生成与历史', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('对话内容').fill('这是一个对话测试')
  await button(page, '发送消息').click()
  await expect(button(page, '重新生成')).toBeVisible()
  await button(page, '重新生成').click()
  await expect(page.getByText('2 / 2', { exact: false })).toBeVisible()
  await button(page, '上一版本').click()
  await expect(page.getByText('1 / 2', { exact: false })).toBeVisible()
  await button(page, '对话选项').click()
  await menu(page, '重命名').click()
  await page.getByLabel('对话名称').fill('测试对话改名')
  await button(page, '保存').click()
  await expect(page.locator('.thread-head')).toContainText('测试对话改名')
  await page.goto('/history')
  await page.getByPlaceholder('搜索历史记录').fill('测试对话改名')
  await expect(page.locator('.history-row')).toHaveCount(2)
  await page.locator('.history-row').first().getByRole('link').click()
  await expect(page.getByText('本地演示仅展示交互流程')).toHaveCount(0)
  await page.getByRole('link', { name: '打开对话' }).click()
  await expect(button(page, '重新生成')).toBeVisible()
})

test('提示词变量、转成工具、收藏与移除', async ({ page }) => {
  await page.goto('/prompts')
  await button(page, '新建提示词').click()
  await page.getByLabel('名称', { exact: true }).fill('表格说明')
  await page.getByLabel('提示词内容').fill('请用{{语言}}概括：{{内容}}')
  await button(page, '保存').click()
  const card = page.locator('.prompt-card').filter({ hasText: '表格说明' })
  await card.getByText('使用', { exact: true }).click()
  await page.getByPlaceholder('请输入语言').fill('中文')
  await page.getByPlaceholder('请输入内容').fill('原始材料')
  await button(page, '使用提示词').click()
  await expect(page.getByLabel('对话内容')).toHaveValue('请用中文概括：原始材料')
  await page.goto('/prompts')
  await button(page, '管理表格说明').click()
  await menu(page, '转为工具').click()
  await button(page, '创建并打开').click()
  await expect(heading(page, '表格说明')).toBeVisible()
  await button(page, '收藏表格说明').click()
  await expect(button(page, '取消收藏表格说明')).toBeVisible()
  await page.getByLabel('输入内容').fill('原始材料')
  await page.getByPlaceholder('填写语言').fill('中文')
  await button(page, '运行演示').click()
  await expect(page.locator('.result-body')).toContainText('请用中文概括：原始材料')
  await page.goto('/')
  await expect(page.locator('.quick-card').first()).toContainText('表格说明')
  await page.goto('/tools')
  await button(page, '已收藏').click()
  await button(page, '管理表格说明').click()
  await menu(page, '删除工具').click()
  await button(page, '删除').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.tool-card').filter({ hasText: '表格说明' })).toHaveCount(0)
})

test('回环接口测试、拉取列表、多轮上下文、停止与用量', async ({ page }) => {
  await page.goto('/models')
  await button(page, '添加模型').click()
  await button(page, '获取列表').click()
  await button(page, '从列表中选择模型').click()
  await menu(page, 'fixture-v1').click()
  await page.getByPlaceholder('例如：日常写作模型').fill('回环模型')
  await page.getByText('用量与计价设置（可选）').click()
  await page.getByLabel('输入单价').fill('50')
  await page.getByLabel('输出单价').fill('100')
  await button(page, '测试连接').click()
  await expect(page.getByRole('status')).toContainText('模型已响应')
  await button(page, '保存模型').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.model-card').filter({ hasText: '回环模型' })).toContainText('默认')
  await page.goto('/chat')
  await page.getByLabel('对话内容').fill('第一条')
  await button(page, '发送消息').click()
  await expect(page.locator('.answer')).toContainText('消息数 2：第一条')
  await page.getByLabel('对话内容').fill('第二条')
  await page.getByLabel('对话内容').press('Enter')
  await expect(page.locator('.answer').last()).toContainText('消息数 4：第二条')
  await page.getByLabel('对话内容').fill('slow')
  await button(page, '发送消息').click()
  await expect(page.locator('.answer').last()).toContainText('已收到')
  await button(page, '停止生成').click()
  await expect(page.locator('.answer').last()).toContainText('已停止生成')
  await page.reload()
  await expect(page.locator('.answer').last()).toContainText('已停止生成')
  await page.getByLabel('对话内容').fill('HTTP429')
  await button(page, '发送消息').click()
  await expect(page.getByRole('alert')).toContainText('429')
  await page.goto('/usage')
  await expect(page.locator('.stat').nth(2)).toContainText('136')
  await expect(page.locator('.stat').last()).toContainText('$0.0085')
  const download = page.waitForEvent('download')
  await page.goto('/settings')
  await page.getByText('导出 ZIP').click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)
  await page.goto('/models')
  await button(page, '管理回环模型').click()
  await menu(page, '删除模型').click()
  await button(page, '删除').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.model-card').first()).toContainText('默认')
})

test('沿用服务地址和密钥添加另一模型，删除来源后仍可测试', async ({ page, request }) => {
  const headers = { 'X-Yunyu': '1' }
  const { providers, profile } = await (await request.get('/api/workspace')).json()
  const secret = 'fixture-browser-only'
  const first = await request.post('/api/models', {
    headers,
    data: {
      name: '我的连接',
      model: 'fixture-v1',
      api_base: providers[0],
      api_key: secret,
      price_input: 25,
    },
  })
  expect(first.ok()).toBeTruthy()
  const source = (await first.json()).id
  const copyName = '我的第二个模型'
  try {
    await page.goto('/models')
    await button(page, '管理我的连接').click()
    await menu(page, '添加同服务模型').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel('服务商与接口地址')).not.toBeEditable()
    await expect(dialog.locator('input[type=password]')).toHaveCount(0)
    await expect(dialog.getByLabel('模型 ID')).toHaveValue('')
    await expect(dialog.getByLabel('输入单价')).toHaveValue('')
    await expect(dialog.getByLabel('保存后设为默认模型')).not.toBeChecked()
    await button(page, '获取列表').click()
    await expect(dialog.getByRole('status')).toContainText('已获取')
    await dialog.getByLabel('模型 ID').fill('fixture-v2')
    await dialog.getByLabel('显示名称').fill(copyName)
    const submit = page.waitForRequest((r) => r.url().endsWith('/api/models') && r.method() === 'POST')
    await button(page, '保存模型').click()
    const body = (await submit).postDataJSON()
    expect(body.copy_from).toBe(source)
    expect(JSON.stringify(body)).not.toContain(secret)
    await expect(dialog).toHaveCount(0)
    const card = page.locator('.model-card').filter({ hasText: copyName })
    await expect(card).toContainText('密钥已加密')
    await button(page, '管理我的连接').click()
    await menu(page, '删除模型').click()
    await button(page, '删除').click()
    await expect(dialog).toHaveCount(0)
    await card.getByRole('button', { name: '测试连接' }).click()
    await expect(card).toContainText('测试成功')
    const snapshot = await request.get('/api/workspace')
    expect(await snapshot.text()).not.toContain(secret)
    expect((await snapshot.json()).profile.default_model).toBe(profile.default_model)
  } finally {
    const { models } = await (await request.get('/api/workspace')).json()
    for (const m of models)
      if (m.id === source || m.name === copyName) await request.delete('/api/models/' + m.id, { headers })
  }
})

test('手机版菜单、翻译示例和设置', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.locator('.quick-card').filter({ hasText: '智能翻译' }).click()
  await button(page, '填入示例').click()
  await button(page, '运行演示').click()
  await expect(page.locator('.result-body')).toContainText('欢迎来到这座小岛')
  await button(page, '打开导航').click()
  await page.getByRole('dialog').getByText('偏好设置').click()
  await page.getByLabel('工作区名称').fill('个人测试')
  await button(page, '保存设置').click()
  await expect(page.getByText('偏好设置已保存')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('工作区名称')).toHaveValue('个人测试')
})

test('正文搜索、命中跳转、仅发送选段与全局搜索', async ({ page }) => {
  await page.goto('/files')
  await button(page, '上传文件').click()
  const content =
    '这是本地记录。\n本月安排在海棠街开展读书会。\n' +
    '未选中的个人资料。\n'.repeat(120) +
    '再次前往海棠街。'
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: '外出安排.txt', mimeType: 'text/plain', buffer: Buffer.from(content) })
  await expect(heading(page, '外出安排.txt')).toBeVisible()
  await page.goto('/files')
  await page.getByPlaceholder('搜索文件名或正文').fill('海棠街')
  await expect(page.locator('.file-excerpt mark')).toHaveText('海棠街')
  await page.locator('.file-row a').first().click()
  await expect(page.locator('.doc-find')).toContainText('1 / 2')
  await button(page, '下一处').click()
  await expect(page.locator('.doc-find')).toContainText('2 / 2')
  await expect(page.locator('.doc-text mark')).toBeInViewport()
  await page.locator('.doc-text mark').evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
  })
  await button(page, '仅发送选段').click()
  await page.getByRole('dialog').getByText('智能翻译').click()
  await expect(page.getByLabel('输入内容')).toHaveValue('海棠街')
  await expect(page.locator('.attachments')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain('海棠街')
  await page.locator('aside').getByText('工具箱', { exact: true }).click()
  await page.goBack()
  await expect(page.getByLabel('输入内容')).toHaveValue('海棠街')
  await button(page, '清空输入').click()
  await page.locator('aside').getByText('工具箱', { exact: true }).click()
  await page.goBack()
  await expect(page.getByLabel('输入内容')).toHaveValue('')
  await page.reload()
  await expect(page.getByLabel('输入内容')).toHaveValue('')
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: '全局搜索' }).fill('海棠街')
  const item = page.getByRole('button').filter({ hasText: '外出安排.txt' })
  await expect(item).toContainText('文件正文')
  await item.click()
  await expect(page.locator('.doc-text mark')).toHaveText('海棠街')
})

test('同一问题双模型并发、单独停止、继续追问和重开对比', async ({ page, request }) => {
  const { providers } = await (await request.get('/api/workspace')).json()
  const headers = { 'X-Yunyu': '1' }
  const created: string[] = []
  for (const id of [1, 2]) {
    const saved = await request.post('/api/models', {
      headers,
      data: { api_base: providers[0], model: 'fixture-v' + id, name: '对比接口 ' + id },
    })
    expect(saved.ok()).toBeTruthy()
    created.push((await saved.json()).id)
  }
  try {
    await page.goto('/compare')
    await page.getByLabel('模型 A').selectOption(created[0])
    await page.getByLabel('模型 B').selectOption(created[0])
    await expect(button(page, '开始对比')).toBeDisabled()
    await page.getByLabel('模型 B').selectOption(created[1])
    await page.getByLabel('共同问题').fill('slow 独立取消')
    await button(page, '开始对比').click()
    const lhs = page.getByRole('article', { name: '回答 A' })
    const rhs = page.getByRole('article', { name: '回答 B' })
    await expect(lhs).toContainText('已收到')
    await lhs.getByRole('button', { name: '停止' }).click()
    await expect(rhs).toContainText('fixture-v2')
    await expect(lhs).toContainText('已停止生成')
    await expect(rhs).toContainText('17 Token')
    await page.reload()
    await expect(lhs).toContainText('已停止生成')
    await expect(rhs).toContainText('fixture-v2')
    await rhs.getByRole('link', { name: '继续对话' }).click()
    await page.getByLabel('对话内容').fill('追问')
    await button(page, '发送消息').click()
    await expect(page.locator('.answer').last()).toContainText('消息数 4：追问 · fixture-v2')
    await page.locator('.thread-head').getByText('查看对比').click()
    await expect(lhs).toContainText('已停止生成')
    await page.getByText('调整问题或模型').click()
    await expect(page.getByLabel('共同问题')).toHaveValue('slow 独立取消')
    await page.getByLabel('共同问题').fill('第二轮')
    await button(page, '交换模型').click()
    await button(page, '开始对比').click()
    await expect(lhs).toContainText('第二轮 · fixture-v2')
    await expect(rhs).toContainText('第二轮 · fixture-v1')
    await page.setViewportSize({ width: 320, height: 710 })
    await expect(rhs.getByText('继续对话')).toBeVisible()
    expect(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('main,.page,.panel'))
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => x.className),
      ),
    ).toEqual([])
  } finally {
    for (const id of created) await request.delete('/api/models/' + id, { headers })
  }
})

test('切换页面保留草稿，提交与刷新后不会带到其他输入', async ({ page }) => {
  await page.goto('/')
  async function visit(label: string) {
    await page
      .getByRole('navigation', { name: /功能|管理/ })
      .getByText(label, { exact: true })
      .click()
  }
  await page.getByLabel('对话内容').fill('尚未发送的私人问题')
  await visit('模型管理')
  await visit('工作台')
  await expect(page.getByLabel('对话内容')).toHaveValue('尚未发送的私人问题')
  await expect
    .poll(() => page.evaluate(() => JSON.stringify([localStorage, sessionStorage])))
    .not.toContain('尚未发送')
  await page.locator('.quick-card').filter({ hasText: '文本润色' }).click()
  await page.getByLabel('输入内容').fill('我觉得我们可以开会。')
  await visit('我的文件')
  await page.goBack()
  await expect(page.getByLabel('输入内容')).toHaveValue('我觉得我们可以开会。')
  await button(page, '运行演示').click()
  await button(page, '编辑副本').click()
  await page.getByLabel('编辑结果').fill('云屿的草稿副本')
  await visit('提示词库')
  await page.goBack()
  await expect(page.getByLabel('编辑结果')).toHaveValue('云屿的草稿副本')
  await button(page, '完成编辑').click()
  await visit('工作台')
  await expect(page.getByLabel('对话内容')).toHaveValue('尚未发送的私人问题')
  await page.goBack()
  await expect(page.locator('.result-body')).toContainText('云屿的草稿副本')
  await page.reload()
  await expect(page.locator('.result-body')).not.toContainText('云屿的草稿副本')
  await visit('工作台')
  await expect(page.getByLabel('对话内容')).toHaveValue('')
})

test('长文档检索、确认片段与原文定位', async ({ page, request }) => {
  const plan = '刘承周五负责提交南山计划的排期表与评审资料。'
  const ignore = '刘承正在审阅另一份合同。'
  const content = '🛶这段私人文字不应发送。\n'.repeat(8000) + plan + '\n' + ignore
  const upload = await request.post('/api/documents', {
    headers: { 'X-Yunyu': '1' },
    multipart: {
      file: { name: '本地长文档.txt', mimeType: 'text/plain', buffer: Buffer.from(content) },
    },
  })
  expect(upload.ok()).toBeTruthy()
  await page.goto('/tools/qa')
  await button(page, '添加文件').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /本地长文档.txt/ })
    .click()
  await page.getByPlaceholder('填写问题', { exact: true }).fill('刘承何时提交南山计划？')
  await button(page, '查找相关片段').click()
  const picker = page.getByRole('dialog')
  await expect(picker.locator('.passage')).toHaveCount(2)
  await expect(button(page, '查看选段')).toBeDisabled()
  await picker.getByRole('checkbox', { name: new RegExp(plan) }).click()
  await button(page, '查看选段').click()
  await expect(page.locator('.result-body')).toContainText(plan)
  await expect(page.locator('.result-body')).not.toContainText(ignore)
  await expect(page.locator('.result-body')).not.toContainText('私人文字')
  await page.reload()
  await page.locator('.sources a').click()
  await expect(page.locator('.doc-text mark')).toHaveText(plan)
  await expect(page.locator('.doc-text mark')).toBeInViewport()
  await page.setViewportSize({ width: 320, height: 710 })
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('main,.page,.panel'))
        .filter((x) => x.scrollWidth > x.clientWidth + 2)
        .map((x) => x.className),
    ),
  ).toEqual([])
})

test('受保护的工作区需先登录，退出后阻止读取', async ({ page }) => {
  const url = 'http://127.0.0.1:3988'
  await page.goto(url + '/files')
  await expect(heading(page, '登录云屿 AI')).toBeVisible()
  expect((await page.request.get(url + '/api/workspace')).status()).toBe(401)
  await page.getByLabel('工作区密码').fill('bad-password')
  await button(page, '进入工作台').click()
  await expect(page.getByText('密码错误，请重试。')).toBeVisible()
  await page.getByLabel('工作区密码').fill('private-fixture')
  await button(page, '进入工作台').click()
  await expect(heading(page, '我的文件')).toBeVisible()
  expect((await page.request.get(url + '/api/workspace')).status()).toBe(200)
  const second = await page.context().newPage()
  await second.goto(url + '/chat')
  await second.getByLabel('对话内容').fill('仅属于这个标签页的临时草稿')
  await page.reload()
  await button(page, '退出登录').click()
  await expect(heading(page, '登录云屿 AI')).toBeVisible()
  await expect(heading(second, '登录云屿 AI')).toBeVisible()
  await expect(second.getByLabel('对话内容')).toHaveCount(0)
  expect((await page.request.get(url + '/api/export')).status()).toBe(401)
  await second.close()
})

test('切换模型可显式隔离上下文，后台任务可随时停止', async ({ page, request }) => {
  const { providers } = await (await request.get('/api/workspace')).json()
  const headers = { 'X-Yunyu': '1' }
  const created: string[] = []
  for (const id of [1, 2]) {
    const saved = await request.post('/api/models', {
      headers,
      data: { api_base: providers[0], model: 'fixture-v' + id, name: '接收方 ' + id },
    })
    created.push((await saved.json()).id)
  }
  await request.patch('/api/settings', { headers, data: { default_model: created[0] } })
  try {
    await page.goto('/chat')
    await page.getByLabel('对话内容').fill('第一份文档')
    await button(page, '发送消息').click()
    await expect(page.locator('.answer')).toContainText('消息数 2：第一份文档 · fixture-v1')
    await page.getByLabel('对话内容').fill('只发此条')
    await page.locator('.model-picker').click()
    await page.getByRole('menuitem').filter({ hasText: '接收方 2' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('不会立即发出请求')
    await dialog.getByRole('button', { name: '新建对话' }).click()
    await expect(page.getByLabel('对话内容')).toHaveValue('只发此条')
    expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain('只发此条')
    await button(page, '发送消息').click()
    await expect(page.locator('.answer')).toContainText('消息数 2：只发此条 · fixture-v2')
    await page.locator('.model-picker').click()
    await page.getByRole('menuitem').filter({ hasText: '接收方 1' }).click()
    await button(page, '继续当前对话').click()
    await page.getByLabel('对话内容').fill('确认继续')
    await button(page, '发送消息').click()
    await expect(page.locator('.answer').last()).toContainText('消息数 4：确认继续 · fixture-v1')
    await page.reload()
    await expect(page.locator('.model-picker')).toContainText('接收方 1')
    await page.getByLabel('对话内容').fill('slow 处理长文档')
    await button(page, '发送消息').click()
    await expect(page.locator('.answer').last()).toContainText('已收到')
    await page.locator('aside').getByText('工具箱', { exact: true }).click()
    await button(page, '停止后台任务').click()
    await page.goBack()
    await expect(page.locator('.answer').last()).toContainText('已停止生成')
  } finally {
    for (const id of created) await request.delete('/api/models/' + id, { headers })
  }
})

test('Markdown 结果不执行原始 HTML 或请求外部图片', async ({ page, request }) => {
  const headers = { 'X-Yunyu': '1' }
  const text = [
    '测试邮件',
    '',
    '<script>window.externalScriptRan=true</script>',
    '',
    '![外部图片](https://untrusted.invalid/pixel.png)',
    '',
    '[不要执行](javascript:alert(1))',
    '',
    '[网页](https://example.org/)',
  ].join('\n')
  const id = 'ui-markdown-000001'
  const created = await request.post('/api/runs', {
    headers,
    data: { id, tool_id: 'email', text, params: { 语气: '礼貌专业' } },
  })
  expect(created.ok()).toBeTruthy()
  const remote: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('untrusted.invalid')) remote.push(r.url())
  })
  try {
    await page.goto('/history/' + id)
    const body = page.locator('.result-body .rich-text')
    await expect(body).toContainText('外部图片')
    expect(await page.evaluate(() => Object.hasOwn(window, 'externalScriptRan'))).toBe(false)
    await expect(body.locator('script,img,iframe,object')).toHaveCount(0)
    await expect(body.getByRole('link')).toHaveCount(1)
    await expect(body.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer')
    expect(remote).toEqual([])
  } finally {
    await request.delete('/api/runs/' + id, { headers })
  }
})

const fileFixture = (name: string, text = '批量导入内容') => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
})

test('批量导入保留成功文件，可跨搜索多选文件并提交', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 785 })
  await page.goto('/files')
  await button(page, '上传文件').click()
  const picker = page.locator('input[type=file]')
  const dialog = page.getByRole('dialog')
  const alpha = '批量资料甲.txt',
    beta = '批量资料乙.md'
  await picker.setInputFiles([
    fileFixture(alpha),
    fileFixture('空文件.txt', ''),
    fileFixture('格式不支持.exe'),
    fileFixture(beta),
  ])
  await expect(dialog.getByRole('alert')).toContainText('格式不支持.exe')
  await expect(dialog.getByRole('alert')).toContainText('空文件.txt')
  await expect(dialog.getByRole('alert')).toContainText('成功上传的 2 个文件已保存')
  await button(page, '查看已上传文件').click()
  await expect(page.locator('.file-row').filter({ hasText: '批量资料' })).toHaveCount(2)
  await page.goto('/tools/count')
  await button(page, '添加文件').click()
  await dialog.getByRole('button', { name: '多选', exact: true }).click()
  const search = dialog.getByPlaceholder('搜索文件')
  await search.fill('资料甲')
  await dialog.locator('.pick-list').getByText(alpha).click()
  await search.fill('资料乙')
  await dialog.locator('.pick-list').getByText(beta).click()
  await expect(dialog.locator('.file-pill')).toHaveCount(2)
  await button(page, '添加 2 个文件').click()
  await expect(page.locator('.file-pill')).toHaveCount(2)
  await button(page, '开始处理').click()
  await expect(page.locator('.result-body')).toContainText('汉字')
  const id = new URL(page.url()).searchParams.get('run')
  const record = await (await request.get('/api/runs/' + id)).json()
  expect(record.attachments.map((d: { name: string }) => d.name)).toEqual([alpha, beta])
})

test('对话附件整批超限不上传，拖放多文件时逐个保留', async ({ page }) => {
  await page.goto('/chat')
  await button(page, '添加文件').click()
  let uploads = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/documents')) uploads++
  })
  await page
    .locator('input[type=file]')
    .setInputFiles([1, 2, 3, 4].map((i) => fileFixture('超限' + i + '.txt')))
  await expect(page.getByRole('alert')).toContainText('尚未上传')
  expect(uploads).toBe(0)
  await page.locator('.dropzone').evaluate((drop) => {
    const dataTransfer = new DataTransfer()
    for (const name of ['插入甲.txt', '插入乙.txt', '插入丙.txt']) {
      dataTransfer.items.add(new File(['内容'], name, { type: 'text/plain' }))
    }
    drop.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(uploads).toBe(3)
  await expect(page.locator('.file-pill')).toHaveCount(3)
  await button(page, '添加文件').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, '移除插入乙.txt').click()
  await expect(page.locator('.file-pill')).toHaveCount(2)
  await expect(page.locator('.file-pill').last()).toContainText('插入丙')
})
