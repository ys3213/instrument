import { defineConfig } from 'vite'

export default defineConfig({
  // 相對路徑可直接用於 GitHub Pages 的 /repo/ 子目錄。
  base: './',
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      input: ['index.html', 'heart.html', 'admin.html'],
    },
  },
})
