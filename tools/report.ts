import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { finish, openGame, watch } from './browser.ts'

// Saves the report from the Tradition dream, blank and filled in with crayon.
// It also builds a page where someone can fill in the report themselves.
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 1240, height: 792 }, deviceScaleFactor: 2 })
const problems = watch(page)
await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;display:flex;gap:16px;background:#3a2a20">' }))
await page.goto(`${url}blank`)
await page.evaluate(async () => {
  const path = '/src/dreams/tradition/report.ts'
  const report = await (await import(path)).loadReport()
  for (const canvas of Object.values(report.canvases) as HTMLCanvasElement[]) { canvas.style.width = '612px'; document.body.append(canvas) }
  Object.assign(window, { report })
})
await mkdir('shots', { recursive: true })
await page.screenshot({ path: 'shots/report.png' })
console.log('shots/report.png')
await page.evaluate(async () => {
  const path = '/tools/report-sample.ts'
  const { report } = window as unknown as { report: unknown }
  ;(await import(path)).fillIn(report)
})
await page.screenshot({ path: 'shots/report-crayon.png' })
console.log('shots/report-crayon.png')

const out = '.cache/report'
await build({ root: 'tools', base: './', publicDir: false, logLevel: 'error', build: { outDir: `../${out}`, emptyOutDir: true, target: 'es2023', assetsInlineLimit: 1e6, minify: false, modulePreload: false, rolldownOptions: { input: 'tools/report.html' } } })
const [script] = (await readdir(`${out}/assets`)).filter(file => file.endsWith('.js'))
const code = await readFile(`${out}/assets/${script}`, 'utf8')
const html = (await readFile(`${out}/report.html`, 'utf8')).replace(/<script type="module".*?<\/script>/s, '').replace('</body>', () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>\n</body>`)
await writeFile('shots/report.html', html)
console.log('shots/report.html')
finish(problems)
