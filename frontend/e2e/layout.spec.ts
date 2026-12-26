import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const paths = [
  '/',
  '/tools',
  '/tools/translate',
  '/tools/meeting',
  '/chat',
  '/compare',
  '/history',
  '/files',
  '/prompts',
  '/models',
  '/usage',
  '/settings',
]

test('桌面与手机上主内容不横向溢出', async ({ page }) => {
  test.setTimeout(90_000)
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    for (const path of paths) {
      await page.goto(path)
      await page.locator('main h1').first().waitFor()
      const overflows = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            'main,.page,.panel,.hero,.quick-card,.panel-footer,.input-panel,.field,.model-card,.tool-card,.composer,.library-bar,.prompt-card',
          ),
        )
          .filter((e) => e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.className),
      )
      expect.soft(overflows, width + ' ' + path).toEqual([])
    }
  }
})

test('主要页面通过 axe 基本可访问性检查', async ({ page }) => {
  test.setTimeout(100_000)
  for (const path of paths) {
    await page.goto(path)
    await page.locator('main h1').first().waitFor()
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const issues = r.violations.map((v) => [
      v.id,
      v.nodes.slice(0, 3).map((n) => n.target + ' ' + n.failureSummary?.slice(0, 110)),
    ])
    expect.soft(issues, path).toEqual([])
  }
})

for (const theme of ['light', 'dark'] as const)
  test(
    (theme === 'dark' ? '深' : '浅') + '色模式下带数据的页面、弹窗与超长内容',
    async ({ page, request }) => {
      test.setTimeout(125_000)
      const headers = { 'X-Yunyu': '1' }
      const text = '测试文字与英文 ' + 'X'.repeat(320) + ' ✨'
      await page.setContent('<p>Mobile PDF fixture with a searchable text layer.</p>')
      const documents: string[] = []
      for (const file of [
        { name: '移动端'.repeat(21) + '.txt', mimeType: 'text/plain', buffer: Buffer.from(text) },
        {
          name: '本周更新.md',
          mimeType: 'text/markdown',
          buffer: Buffer.from('# 更新\n\n移动端阅读体验'),
        },
        { name: '参考文献.pdf', mimeType: 'application/pdf', buffer: await page.pdf() },
      ]) {
        const response = await request.post('/api/documents', { headers, multipart: { file } })
        expect(response.ok(), file.name).toBeTruthy()
        documents.push((await response.json()).id)
      }
      const id = 'layout-run-00000001-' + theme
      const created = await request.post('/api/runs', {
        headers,
        data: { id, text, file_ids: [documents[0]] },
      })
      expect(created.ok()).toBeTruthy()
      const row = await (await request.get('/api/runs/' + id)).json()
      await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
      await page.setViewportSize({ width: 350, height: 765 })
      async function audit(location: string) {
        const violations = (
          await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        ).violations
        expect
          .soft(
            violations.map((v) => [
              v.id,
              v.nodes.slice(0, 4).map((n) => n.target + ' ' + n.failureSummary?.slice(0, 140)),
            ]),
            location,
          )
          .toEqual([])
        const overflow = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              'main,.page,.panel,.modal,.modal-body,.thread,.thread-head,.thread-body,.composer,.file-row,.history-row,.labeled,.model-card',
            ),
          )
            .filter((e) => e.scrollWidth > e.clientWidth + 2)
            .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
        )
        expect.soft(overflow, location).toEqual([])
      }
      try {
        for (const path of [
          '/',
          '/history',
          '/history/' + id,
          '/chat/' + row.conversation_id,
          '/files',
          '/files/' + documents[0],
          '/tools',
          '/tools/translate',
          '/usage',
          '/models',
        ]) {
          await page.goto(path)
          await page.locator('main h1,main .exchange').first().waitFor()
          await audit(path)
        }
        await page.getByRole('button', { name: '添加模型' }).click()
        await page.getByRole('dialog').waitFor()
        await audit('model-dialog')
        await page.keyboard.press('Escape')
        await page.getByRole('dialog').waitFor({ state: 'hidden' })
        await page.keyboard.press('Control+k')
        await page.getByRole('dialog').waitFor()
        await audit('search-dialog')
      } finally {
        await request.delete('/api/conversations/' + row.conversation_id, { headers })
        for (const doc of documents) await request.delete('/api/documents/' + doc, { headers })
      }
    },
  )
