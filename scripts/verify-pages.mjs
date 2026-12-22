// 模擬 GitHub Pages 任意專案名稱。HTML 中的 URL 必須落在同一個子目錄。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'

const base = new URL('https://example.org/test-repo/')
const output = readdirSync('dist', { recursive: true })
for (const page of ['index.html', 'admin.html', 'heart.html']) {
  const html = readFileSync('dist/' + page, 'utf8')
  assert.match(html, /src="\.\/assets\//)
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (ref.startsWith('data:')) continue
    const url = new URL(ref, base)
    assert.ok(url.href.startsWith(base.href), page + ' → ' + ref)
    assert.ok(statSync('dist/' + url.pathname.slice(base.pathname.length)).isFile(), ref)
  }
}
for (const [dir, extension, count] of [['audio','.mp3',50], ['models','.task',3]]) {
  const files = readdirSync('public/' + dir).filter(name => name.endsWith(extension))
  assert.equal(files.length, count, dir)
  for (const name of files) {
    const path = dir + '/' + name
    const src = readFileSync('public/' + path)
    assert.ok(src.length > 1024 && src.equals(readFileSync('dist/' + path)), path)
  }
}
const assets = readdirSync('dist/assets')
for (const pattern of [/^vision\.worker-.*\.js$/, /^vision_wasm_module_internal-.*\.js$/, /\.wasm$/]) {
  assert.ok(assets.some(file => pattern.test(file)), String(pattern))
}
assert.ok(!output.some(name => /(?:STAGE_GUIDE|QA_AND_ARCHITECTURE)\.md/i.test(name)))
console.log('Pages OK · 3 entries · 50 MP3 · 3 models · worker + WASM · no private manuals')
