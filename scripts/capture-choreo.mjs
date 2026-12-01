// 안무 타임라인과 /render 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-choreo.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/choreo'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const clip = { x: 150, y: 40, width: 600, height: 820 }
const report = (label, ok, extra = '') => console.log(ok ? '통과' : '실패', '-', label, extra)

function watch(page) {
  const logs = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.text().startsWith('[motion]')) logs.push(m.text().replace('[motion] ', ''))
  })
  page.takeLogs = () => logs.splice(0).join(' | ') || '(전환 없음)'
}

/** 다른 픽셀 수와 최대 차이. 렌더링 반올림 때문에 한두 픽셀이 1~2단계 다를 수 있다. */
const compare = (page, a, b) =>
  page.evaluate(async (images) => {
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
      const v = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(A[p + k] - B[p + k])))
      if (v) pixels++
      max = Math.max(max, v)
    }
    return { pixels, max }
  }, [a.toString('base64'), b.toString('base64')])
const same = async (page, a, b) => {
  const d = await compare(page, a, b)
  return d.pixels <= 5 && d.max <= 2
}

// ---- 본 화면 ----------------------------------------------------------------
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
watch(page)
await page.clock.install()
await page.goto(URL)
await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
await page.waitForTimeout(5000)

// 화면 기준 좌우: 각 파츠를 감싸는 상자의 중심을 카메라로 투영한다.
const sides = await page.evaluate(() => {
  const { scene, camera, size } = window.__three
  scene.updateMatrixWorld(true)
  return ['arm_L', 'arm_R', 'foot_L', 'foot_R'].map((name) => {
    const mesh = scene.getObjectByName(name)
    mesh.geometry.computeBoundingBox()
    const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld)
    const x = ((center.clone().project(camera).x + 1) / 2) * size.width
    return { name, screenX: Math.round(x), side: x > size.width / 2 ? '화면 오른쪽' : '화면 왼쪽' }
  })
})
console.log('화면 폭 900px, 가운데 450px:', sides.map((s) => `${s.name}=${s.side}(x ${s.screenX})`).join(', '))

await page.getByText('choreo', { exact: true }).evaluate((el) => el.click())
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/leva-choreo.png` })
const options = await page.evaluate(() => [...document.querySelectorAll('select option')].map((o) => o.textContent))
report('leva에 안무 드롭다운', options.includes('sample') && options.length >= 2, JSON.stringify(options))
// 이 확인은 길이가 고정된 sample 안무를 쓴다.
const selectSample = async (target) => {
  await target.locator('select').first().selectOption({ label: 'sample' })
  await target.waitForTimeout(300)
}
await selectSample(page)
const pressPlay = () => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '재생').click())
const weight = () => page.evaluate(() => ({ state: window.__motion.state, w: window.__motion.idleWeight }))

await page.clock.pauseAt(new Date(Date.now() + 60_000))
await page.clock.runFor(512)
page.takeLogs()
await pressPlay()
const trace = []
let elapsed = 0
for (const at of [496, 1008, 2000, 2352, 2448, 2560, 2704, 2800, 3200]) {
  await page.clock.runFor(at - elapsed)
  elapsed = at
  trace.push({ at, ...(await weight()) })
}
console.log('idle 강도:', trace.map((t) => `${(t.at / 1000).toFixed(2)}s ${t.state} ${t.w.toFixed(2)}`).join(' / '))
const during = trace.find((t) => t.at === 2000)
report('재생 중 idle 강도 0.2', during.state === 'choreo' && Math.abs(during.w - 0.2) < 0.02)
const ended = trace.find((t) => t.state === 'idle')
const full = trace.find((t) => t.state === 'idle' && t.w > 0.999)
report('끝난 뒤 약 0.3초에 걸쳐 1로 복귀', !!ended && ended.w < 0.9 && !!full && full.at <= 2400 + 300 + 112, `(idle 첫 관측 ${ended?.w.toFixed(2)}, 1 도달 ${full?.at}ms)`)
report('idle → choreo → idle', page.takeLogs() === 'idle -> choreo | choreo -> idle')

// 속도 배율 2배면 절반 시간에 끝난다.
const speed = page.locator('input[id="choreo.speed"]')
await speed.fill('2')
await speed.press('Enter')
await speed.blur()
await page.clock.runFor(512)
await pressPlay()
await page.clock.runFor(1104)
const fastMid = await weight()
await page.clock.runFor(208)
const fastEnd = await weight()
report('속도 2배: 약 1.2초에 끝남', fastMid.state === 'choreo' && fastEnd.state === 'idle', `(1.10s ${fastMid.state}, 1.31s ${fastEnd.state})`)
await speed.fill('1')
await speed.press('Enter')
await speed.blur()
await page.clock.runFor(1008)

// 재생 중 클릭과 hover는 무시한다.
page.takeLogs()
await pressPlay()
await page.clock.runFor(512)
await page.mouse.move(450, 640)
await page.mouse.down()
await page.mouse.up()
await page.clock.runFor(48)
const cursor = await page.evaluate(() => document.querySelector('canvas').style.cursor)
await page.mouse.move(2, 2)
await page.clock.runFor(3008)
const clickLog = page.takeLogs()
report('재생 중 클릭 무시, hover 커서 없음', clickLog === 'idle -> choreo | choreo -> idle' && cursor === '', `[${clickLog}] ${JSON.stringify(cursor)}`)
await page.clock.resume()

// 스크러버: 동작 줄이기(=idle 없음)로 새로 열어 비교한다.
const still = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' })
watch(still)
await still.goto(URL)
await still.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
await still.getByText('choreo', { exact: true }).evaluate((el) => el.click())
await still.addStyleTag({ content: '[class*="leva"] { opacity: 0 !important }' })
await selectSample(still)
await still.waitForTimeout(2500)
const base = await still.screenshot({ clip })
const scrub = still.locator('input[id="choreo.scrub"]')
const scrubTo = async (value) => {
  await scrub.fill(String(value))
  await scrub.press('Enter')
  await scrub.blur()
  await still.waitForTimeout(500)
  return still.screenshot({ clip })
}
const at12 = await scrubTo(0.5)
await still.waitForTimeout(700)
report('스크러버 1.2초: 자세가 바뀌고 멈춰 있음', !(await same(still, base, at12)) && (await same(still, at12, await still.screenshot({ clip }))))
report('스크러버 끝(2.4초) = 기본 포즈', await same(still, base, await scrubTo(1)))
await scrubTo(0.5)
report('스크러버 0 = 기본 포즈', await same(still, base, await scrubTo(0)))

// ---- /render ----------------------------------------------------------------
const render = await browser.newPage({ viewport: { width: 900, height: 900 } })
const canvasClip = { x: 0, y: 0, width: 600, height: 600 }
watch(render)
await render.goto(new globalThis.URL('/render?ui=0&size=600', URL).href)
await render.waitForFunction(() => window.__render, null, { timeout: 60000 })
const info = await render.evaluate(() => ({ fps: window.__render.fps, list: window.__render.choreographies, ...window.__render.load('sample') }))
report('/render: 24fps, 59프레임', info.fps === 24 && info.frameCount === 59, JSON.stringify(info))
await render.waitForTimeout(800)
const shot = async (frame) => {
  await render.evaluate((f) => window.__render.setFrame(f), frame) // 돌아온 직후 캡처한다.
  return render.screenshot({ clip: canvasClip, omitBackground: true })
}
const picks = [0, 6, 13, 19, 29, 38, 47, 58]
const forward = new Map()
for (const f of picks) forward.set(f, await shot(f))
let repeatable = true
for (const f of [...picks].reverse()) repeatable &&= await same(render, forward.get(f), await shot(f))
report('/render: 순서를 거꾸로 해도 같은 프레임은 같은 화면', repeatable)
const held = await shot(29)
await render.waitForTimeout(1000)
report('/render: 요청이 없으면 화면이 멈춰 있음', await same(render, held, await render.screenshot({ clip: canvasClip, omitBackground: true })))
report('/render: 첫 프레임과 마지막 프레임이 같음(기본 포즈)', await same(render, forward.get(0), forward.get(58)))
report('/render: 중간 프레임은 다름', !(await same(render, forward.get(0), forward.get(29))))
for (let f = 0; f < info.frameCount; f++) await render.evaluate((i) => window.__render.setFrame(i), f)
report('/render: 59프레임 순차 진행', (await same(render, forward.get(58), await render.screenshot({ clip: canvasClip, omitBackground: true }))))

const sheet = await browser.newPage({ viewport: { width: 2000, height: 700 } })
await sheet.setContent(
  '<body style="margin:0;background:#fff;font:20px sans-serif;display:grid;grid-template-columns:repeat(8,250px)">' +
    picks.map((f) => `<div style="position:relative"><img src="data:image/png;base64,${forward.get(f).toString('base64')}" style="width:250px;display:block"><b style="position:absolute;left:8px;top:4px">${f}f · ${(Math.min(f / 24, 2.4)).toFixed(2)}s</b></div>`).join('') +
    '</body>',
)
await sheet.screenshot({ path: `${OUT}/render-sheet.png`, clip: { x: 0, y: 0, width: 2000, height: 345 } })
await render.goto(new globalThis.URL('/render?choreo=sample&frame=29', URL).href)
await render.waitForFunction(() => window.__render, null, { timeout: 60000 })
await render.waitForTimeout(1000)
await render.screenshot({ path: `${OUT}/render-page.png` })

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
