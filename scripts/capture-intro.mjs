// 인트로 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-intro.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { nearlySame } from './compare.mjs'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/intro'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const clip = { x: 150, y: 0, width: 600, height: 900 }
const report = (label, ok, extra = '') => console.log(ok ? '통과' : '실패', '-', label, extra)

async function open({ clock = false, init, ...options } = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options })
  const logs = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.text().startsWith('[motion]')) logs.push(m.text().replace('[motion] ', ''))
  })
  page.logs = () => logs.join(' | ') || '(전환 없음)'
  page.takeLogs = () => logs.splice(0).join(' | ') || '(전환 없음)'
  if (init) await page.addInitScript(init)
  if (clock) await page.clock.install()
  await page.goto(URL)
  await page.locator('canvas').waitFor({ state: 'attached', timeout: 60000 })
  await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  return page
}
const hideLeva = (page) => page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
const press = (page) => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '다시 실행').click())
/** 캔버스에서 캐릭터·그림자가 차지하는 불투명 픽셀 수 */
const painted = async (page) => {
  const png = (await page.screenshot({ clip, omitBackground: true })).toString('base64')
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: 150, height: 225 })
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, 150, 225)
    const d = ctx.getImageData(0, 0, 150, 225).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++
    return n
  }, png)
}

// 1) 첫 접속: 숨은 상태에서 시작하고, 한 번만 실행해 idle로 넘어간다.
// 스크린샷은 늦으므로 페이지 안에서 매 프레임의 캐릭터 픽셀을 센다. 읽기용 설정은 이 시험에만 적용한다.
const first = await open({
  init: () => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return getContext.call(this, type, type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options)
    }
    window.__samples = []
    const probe = document.createElement('canvas')
    probe.width = probe.height = 90
    const ctx = probe.getContext('2d', { willReadFrequently: true })
    const tick = () => {
      const canvas = document.querySelector('canvas')
      if (canvas && !document.querySelector('img.fallback') && window.__samples.length < 400) {
        ctx.clearRect(0, 0, 90, 90)
        ctx.drawImage(canvas, 0, 0, 90, 90)
        const d = ctx.getImageData(0, 0, 90, 90).data
        let n = 0
        for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++
        window.__samples.push(n)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  },
})
await first.waitForTimeout(5000)
const samples = await first.evaluate(() => window.__samples)
const finalPixels = samples.at(-1)
report('첫 접속: 처음 프레임에는 캐릭터가 없고 이후 전체가 보임', samples[0] === 0 && finalPixels > 500, `(처음 ${samples.slice(0, 6).join(',')} … 마지막 ${finalPixels})`)
report('첫 접속: 인트로가 한 번 실행되고 idle', first.logs() === 'intro -> idle', `[${first.logs()}]`)

// 2) 0.1초 간격 16장. 가상 시계를 멈추고 한 단계씩 진행한다.
const page = await open({ clock: true })
await page.waitForTimeout(4000)
await page.getByText('intro', { exact: true }).evaluate((el) => el.click())
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/leva-intro.png` })
await hideLeva(page)
await page.clock.pauseAt(new Date(Date.now() + 60_000))
await page.clock.runFor(512)
await press(page)
await page.clock.runFor(16)
const frames = []
for (let i = 0; i <= 15; i++) {
  if (i) await page.clock.runFor(100)
  const name = `frame-${String(i).padStart(2, '0')}`
  frames.push([`${(i / 10).toFixed(1)}s`, await page.screenshot({ clip, path: `${OUT}/${name}.png` })])
}
const sheet = await browser.newPage({ viewport: { width: 2000, height: 750 } })
await sheet.setContent(
  '<body style="margin:0;background:#fff;font:20px sans-serif;display:grid;grid-template-columns:repeat(8,250px)">' +
    frames.map(([label, b]) => `<div style="position:relative;height:375px;border:solid #ddd;border-width:0 1px 1px 0;box-sizing:border-box"><img src="data:image/png;base64,${b.toString('base64')}" style="width:249px;display:block"><b style="position:absolute;left:8px;top:4px">${label}</b></div>`).join('') +
    '</body>',
)
await sheet.screenshot({ path: `${OUT}/sheet.png` })

// 3) 인트로 중에는 클릭, hover, 포인터에 반응하지 않는다.
/** 인트로를 다시 실행하고 608ms 시점의 화면을 얻는다. interact가 있으면 중간에 마우스를 쓴다. */
async function at608(interact) {
  await page.clock.runFor(5008)
  page.takeLogs()
  await press(page)
  await page.clock.runFor(304)
  if (interact) await interact()
  await page.clock.runFor(304)
  return page.screenshot({ clip })
}
await page.mouse.move(2, 2)
const quiet = await at608()
let cursor = ''
const busy = await at608(async () => {
  await page.mouse.move(850, 100)
  await page.mouse.move(450, 640)
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(0)
  cursor = await page.evaluate(() => document.querySelector('canvas').style.cursor)
})
report('인트로 중 마우스를 써도 화면이 같음', await nearlySame(page, quiet, busy))
report('인트로 중 hover 커서 없음', cursor === '', JSON.stringify(cursor))
await page.clock.runFor(3008)
const log = page.takeLogs()
report('인트로 중 클릭은 무시', !log.includes('click') && log.includes('intro -> idle'), `[${log}]`)

// 4) 화면에 보이지 않으면 기다렸다가, 보이면 시작한다. (캔버스를 화면 왼쪽 밖으로 밀어 둔다)
const hidden = await open({
  init: () => {
    const style = document.createElement('style')
    style.id = 'offscreen'
    // 왼쪽 바깥은 스크롤로 볼 수 없다.
    style.textContent = '#root { position: relative; left: -5000px }'
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style))
  },
})
await hidden.waitForTimeout(4000)
report('화면 밖: 4초 동안 시작하지 않음', hidden.logs() === '(전환 없음)', `[${hidden.logs()}]`)
await hidden.evaluate(() => document.getElementById('offscreen').remove())
await hidden.waitForTimeout(800)
const early = hidden.logs()
await hidden.waitForTimeout(2500)
report('화면에 들어오면 처음부터 시작', early === '(전환 없음)' && hidden.logs() === 'intro -> idle', `[${hidden.logs()}]`)

// 5) 동작 줄이기: 등장 없이 바로 제자리
const reduced = await open({ reducedMotion: 'reduce' })
await hideLeva(reduced)
await reduced.waitForTimeout(150)
const reducedEarly = await reduced.screenshot({ clip })
const reducedPixels = await painted(reduced)
const settledPage = await open()
await hideLeva(settledPage)
await settledPage.waitForTimeout(3500)
const settledPixels = await painted(settledPage)
await reduced.waitForTimeout(2500)
report('동작 줄이기: 바로 제자리이고 그대로 있음', (await nearlySame(reduced, reducedEarly, await reduced.screenshot({ clip }))) && reducedPixels > settledPixels * 0.9, `(바로 ${reducedPixels} / 보통 설정의 인트로 뒤 ${settledPixels})`)

// 6) 실시간 녹화: 다시 실행부터 idle까지
const rec = await open()
await hideLeva(rec)
await rec.waitForTimeout(3500)
await rec.evaluate(() => {
  const source = document.querySelector('canvas')
  const output = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height })
  const context = output.getContext('2d')
  const draw = () => {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, output.width, output.height)
    context.drawImage(source, 0, 0)
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
  const recorder = new MediaRecorder(output.captureStream(60), { mimeType: 'video/webm', videoBitsPerSecond: 6_000_000 })
  const chunks = []
  recorder.ondataavailable = (e) => chunks.push(e.data)
  window.__start = () => recorder.start()
  window.__stop = () =>
    new Promise((resolve) => {
      recorder.onstop = () => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }))
      }
      recorder.stop()
    })
})
await press(rec)
await rec.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => (window.__start(), r())))))
await rec.waitForTimeout(3000)
const video = Buffer.from(await rec.evaluate(() => window.__stop()), 'base64')
writeFileSync(`${OUT}/intro.webm`, video)
console.log('녹화 저장:', `${OUT}/intro.webm`, Math.round(video.length / 1024), 'KB')

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
