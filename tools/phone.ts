import { finish, openGame, watch } from './browser.ts'

// Each argument is one picture: taps such as `400,1810` and wheel turns such as `wheel1`, joined by `+`.
const wanted = process.argv.slice(2)
if (wanted.length === 0) {
  console.error('usage: npm run phone -- <"open"|taps joined by +>...')
  process.exit(1)
}
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 400 * wanted.length, height: 868 } })
const problems = watch(page)
await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;display:flex;background:#777">' }))
await page.goto(`${url}blank`)
await page.evaluate(async wanted => {
  const [phone, screen] = ['/src/dreams/there/phone.ts', '/src/dreams/there/screen.ts']
  const [{ loadPhone }, { buildScreen }] = await Promise.all([import(phone!), import(screen!)])
  // Loads the font.
  await loadPhone()
  for (const steps of wanted) {
    const screen = buildScreen()
    const wait = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) screen.update(0.05, 0) }
    wait(4)
    const list = steps.split('+').filter(step => step !== 'open')
    list.forEach((step, i) => {
      if (step.startsWith('wheel')) screen.turn({ x: 400, y: 1600 }, Number(step.slice(5)))
      else {
        const [x, y] = step.split(',').map(Number)
        screen.tap({ x, y })
      }
      wait(i === list.length - 1 ? 0.5 : 3)
    })
    screen.canvas.style.width = '400px'
    document.body.append(screen.canvas)
  }
}, wanted)
await page.screenshot({ path: 'shots/phone.png' })
console.log('shots/phone.png')
finish(problems)
