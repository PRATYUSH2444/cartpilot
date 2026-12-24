import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  expect: {
    timeout: 15000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node apps/api/dist/server.js',
      cwd: rootDir,
      url: 'http://127.0.0.1:5000/api/v1/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        NODE_ENV: process.env.NODE_ENV || 'test',
        USE_IN_MEMORY_DB: process.env.USE_IN_MEMORY_DB || 'true',
        ALLOW_DEV_OTP: process.env.ALLOW_DEV_OTP || 'true',
        AI_PROVIDER: process.env.AI_PROVIDER || 'gemini',
        CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173',
        PORT: '5000',
      },
    },
    {
      command: 'npm run dev --workspace=@cartpilot/web -- --host 127.0.0.1 --port 5173',
      cwd: rootDir,
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
