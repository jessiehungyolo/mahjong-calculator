/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // 相對路徑，build 出來的檔案放到 itch.io 或 portfolio 的任何子路徑都能跑
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
  },
});
