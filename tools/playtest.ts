import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { finish, isPlaying, openGame, watch } from './browser.ts'

// Builds the game with a second page, `dist/playtest.html`, which opens on one scene.
const [scene, title = `${scene}, playtest`] = process.argv.slice(2)
if (!scene) {
  console.error('usage: npm run playtest -- <scene> [<title>]')
  process.exit(1)
}
execFileSync('npm', ['run', 'build'], { stdio: 'ignore' })
const page = await readFile('dist/index.html', 'utf8')
await writeFile('dist/playtest.html', page.replace('<html lang="en">', `<html lang="en" data-start="${scene}">`).replace(/<title>.*<\/title>/, `<title>${title}</title>`))

const { browser, url } = await openGame('built')
const tab = await browser.newPage({ viewport: { width: 480, height: 270 } })
const problems = watch(tab)
await tab.goto(`${url}playtest.html`)
await isPlaying(tab)
const opened = await tab.evaluate(() => document.documentElement.dataset['scene'])
if (opened !== scene) problems.push(`opened in ${opened}`)
await tab.mouse.click(240, 135)
await tab.waitForTimeout(3000)
console.log(`dist/playtest.html opens in ${opened}`)
finish(problems)
