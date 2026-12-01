// 클릭 반응 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-click.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/click'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
// 점프 최고점의 귀까지 보이도록 화면 위쪽 끝부터 담는다.
const clip = { x: 150, y: 0, width: 600, height: 840 }
const report = (label, ok, extra = '') => console.log(ok ? '통과' : '실패', '-', label, extra)

async function open({ clock = false, ...options } = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options })
  const logs = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.text().startsWith('[motion]')) logs.push(m.text().replace('[motion] ', ''))
  })
  if (clock) await page.clock.install()
  await page.goto(URL)
  await page.locator('canvas').waitFor({ timeout: 60000 })
  await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  await page.waitForTimeout(3000)
  page.takeLogs = () => logs.splice(0).join(' | ') || '(전환 없음)'
  return page
}
const hideLeva = (page) => page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
/** leva의 테스트 버튼. DOM click이라 포인터는 움직이지 않는다. */
const pressTest = (page) => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '테스트 실행').click())

// 1) 정해진 순간 4장 + 비교용 기본 자세. 동작 줄이기로 idle을 끄고, 가상 시계를 멈춰 한 단계씩 진행한다.
const still = await open({ clock: true, reducedMotion: 'reduce' })
// leva의 click 폴더 열기. 마우스를 움직이면 머리가 따라보므로 DOM click을 쓴다.
await still.getByText('click', { exact: true }).evaluate((el) => el.click())
await still.waitForTimeout(500)
await still.screenshot({ path: `${OUT}/leva-click.png` })
await hideLeva(still)
await still.clock.pauseAt(new Date(Date.now() + 60_000))
await still.clock.runFor(500)
const frames = [['0-base', '기본', await still.screenshot({ clip, path: `${OUT}/0-base.png` })]]
still.takeLogs()
await pressTest(still)
let now = 0
for (const [name, label, at] of [
  ['1-prep', '준비 0.12s', 120],
  ['2-apex', '점프 최고점 0.29s', 288],
  ['3-land', '착지 0.50s', 504],
  ['4-wave', '손 흔들기 0.74s', 736],
]) {
  await still.clock.runFor(at - now)
  now = at
  frames.push([name, `${label}`, await still.screenshot({ clip, path: `${OUT}/${name}.png` })])
}
await still.clock.runFor(1500)
const after = await still.screenshot({ clip })
report('버튼으로 실행, 끝나면 idle 상태', /idle -> click \| click -> idle/.test(still.takeLogs()))
// 렌더링 반올림으로 픽셀 한두 개가 1~2단계 달라질 수 있어 그만큼은 허용한다.
const diff = await still.evaluate(async (images) => {
  const [A, B] = await Promise.all(
    images.map(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const context = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
      context.drawImage(img, 0, 0)
      return context.getImageData(0, 0, img.width, img.height).data
    }),
  )
  let pixels = 0
  let max = 0
  for (let p = 0; p < A.length; p += 4) {
    const v = Math.max(...[0, 1, 2].map((k) => Math.abs(A[p + k] - B[p + k])))
    if (v) pixels++
    max = Math.max(max, v)
  }
  return { pixels, max }
}, [frames[0][2].toString('base64'), after.toString('base64')])
report('끝난 화면이 시작 화면과 같음', diff.pixels <= 5 && diff.max <= 2, JSON.stringify(diff))

// 꼬리 처짐은 옆에서 확인한다. 시점을 돌린 뒤 머리가 정면으로 돌아올 때까지 기다린다.
const side = await open({ clock: true, reducedMotion: 'reduce' })
await hideLeva(side)
await side.mouse.move(150, 450)
await side.mouse.down()
await side.mouse.move(375, 450, { steps: 20 })
await side.mouse.up()
await side.waitForTimeout(6000)
await side.clock.pauseAt(new Date(Date.now() + 60_000))
await side.clock.runFor(500)
const sideFrames = [['옆 기본', await side.screenshot({ clip })]]
await pressTest(side)
let sideNow = 0
for (const at of [200, 330, 420, 560]) {
  await side.clock.runFor(at - sideNow)
  sideNow = at
  sideFrames.push([`옆 ${(at / 1000).toFixed(2)}s`, await side.screenshot({ clip })])
}
const sideSheet = await browser.newPage({ viewport: { width: 2000, height: 560 } })
await sideSheet.setContent(
  '<body style="margin:0;background:#fff;font:20px sans-serif;display:flex">' +
    sideFrames.map(([label, b]) => `<div style="position:relative;border-right:1px solid #ddd"><img src="data:image/png;base64,${b.toString('base64')}" style="width:399px;display:block"><b style="position:absolute;left:10px;top:6px">${label}</b></div>`).join('') +
    '</body>',
)
await sideSheet.screenshot({ path: `${OUT}/side-sheet.png` })

const sheet = await browser.newPage({ viewport: { width: 2000, height: 560 } })
await sheet.setContent(
  '<body style="margin:0;background:#fff;font:20px sans-serif;display:flex">' +
    frames.map(([, label, b]) => `<div style="position:relative;border-right:1px solid #ddd"><img src="data:image/png;base64,${b.toString('base64')}" style="width:399px;display:block"><b style="position:absolute;left:10px;top:6px">${label}</b></div>`).join('') +
    '</body>',
)
await sheet.screenshot({ path: `${OUT}/sheet.png` })

// 2) 실제 마우스: hover 커서, 클릭, 다시 클릭
const live = await open()
const cursor = () => live.evaluate(() => document.querySelector('canvas').style.cursor)
const hoverAt = async (x, y) => {
  await live.mouse.move(x, y, { steps: 6 })
  await live.waitForTimeout(150)
  return cursor()
}
const over = [await hoverAt(450, 300), await hoverAt(450, 640), await hoverAt(450, 420)]
report('머리 → 몸통 → 턱 위에서 커서 pointer 유지', over.every((c) => c === 'pointer'), JSON.stringify(over))
report('캐릭터 밖에서 기본 커서', (await hoverAt(60, 800)) === '')

const click = async () => {
  await live.mouse.click(450, 640)
}
live.takeLogs()
await click()
await live.waitForTimeout(250) // 점프 중
await click()
await live.waitForTimeout(1500)
let log = live.takeLogs()
report('점프 중 다시 클릭은 무시', log === 'idle -> click | click -> idle', `[${log}]`)
await live.waitForTimeout(500)
await live.mouse.move(450, 640)
await click()
await live.waitForTimeout(850) // 손 흔들기 중
await live.mouse.move(450, 645)
await live.mouse.click(450, 645)
await live.waitForTimeout(100)
await live.mouse.click(450, 645) // 재점프 중의 클릭은 무시
await live.waitForTimeout(1500)
log = live.takeLogs()
report('손 흔들기 중 클릭은 점프만 다시', log === 'idle -> click | click -> click | click -> idle', `[${log}]`)

// 3) 녹화: 투명 캔버스를 흰 바탕에 겹쳐 저장한다. 클릭 반응 전체를 담는다.
const rec = await open()
await hideLeva(rec)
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
  window.__stop = () =>
    new Promise((resolve) => {
      recorder.onstop = () => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }))
      }
      recorder.stop()
    })
  recorder.start()
})
await rec.waitForTimeout(500)
await pressTest(rec)
await rec.waitForTimeout(2000)
const video = Buffer.from(await rec.evaluate(() => window.__stop()), 'base64')
writeFileSync(`${OUT}/click.webm`, video)
console.log('녹화 저장:', `${OUT}/click.webm`, Math.round(video.length / 1024), 'KB')

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
