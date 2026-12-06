// Cấu hình kiểm thử MyFin. Chạy: cd tests && npm install && npx playwright install chromium && npm test
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:8765',
    ...devices['iPhone 13'],
    browserName: 'chromium',
    serviceWorkers: 'block',
    timezoneId: 'Asia/Ho_Chi_Minh',
    locale: 'vi-VN'
  },
  webServer: {
    // Phục vụ thư mục gốc repo (chứa index.html)
    command: 'python3 -m http.server 8765 --directory ..',
    url: 'http://localhost:8765/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 20000,
    stdout: 'ignore',
    stderr: 'ignore'
  }
});
