import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const port = 3987
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  retries: 0,
  timeout: 25_000,
  expect: { timeout: 5500 },
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    viewport: { width: 1320, height: 850 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    },
  },
  webServer: [
    {
      command: 'cd ../backend && uv run --frozen python -m tests.browser_server ' + port,
      url: 'http://127.0.0.1:' + port + '/api/health',
      reuseExistingServer: false,
    },
    {
      command:
        'cd ../backend && uv run --frozen python -m tests.browser_server ' + (port + 1) + ' --auth',
      url: 'http://127.0.0.1:' + (port + 1) + '/api/health',
      reuseExistingServer: false,
    },
  ],
})
