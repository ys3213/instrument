import { defineConfig } from 'vite'

export default defineConfig({
  // 相對路徑可直接用於 GitHub Pages 的 /repo/ 子目錄。
  base: './',
  // 保留 Vite 8 的預設拒絕清單，另阻擋本機筆記被開發伺服器讀取。
  server: {
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        'STAGE_GUIDE.md', 'QA_AND_ARCHITECTURE.md',
      ],
    },
  },
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      input: ['index.html', 'heart.html', 'admin.html'],
    },
  },
})
