import { chromium, type Browser, type Page } from 'playwright-core'
import { createServer, preview } from 'vite'

/** Serves the game and opens a browser on it. `built` serves `dist`. */
export const openGame = async (from: 'source' | 'built' = 'source'): Promise<{ browser: Browser; url: string; close(): Promise<void> }> => {
  const server = from === 'built' ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await (await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' })).listen()
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
  return { browser, url: server.resolvedUrls!.local[0]!, close: async () => { await browser.close(); await server.close() } }
}

/** Collects a page's errors and failed requests. The list fills as the page runs. */
export const watch = (page: Page): string[] => {
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`) })
  return problems
}

/** Prints the problems and exits. The exit code is 1 if there were any. */
export const finish = (problems: readonly string[]): never => {
  for (const problem of new Set(problems)) console.error(problem.slice(0, 600))
  process.exit(problems.length > 0 ? 1 : 0)
}

/** Waits for a scene to be on screen. */
export const isPlaying = (page: Page, timeout = 100_000) => page.waitForSelector('html[data-scene]:not([data-scene=loading])', { state: 'attached', timeout })
