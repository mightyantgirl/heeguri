// greet 안무 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-greet.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { nearlySame } from './compare.mjs'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/greet'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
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

/** leva의 안무 선택을 greet로 바꾼다. */
async function selectGreet(page) {
  await page.getByText('choreo', { exact: true }).evaluate((el) => el.click())
  await page.locator('select').first().selectOption({ label: 'greet' })
  await page.waitForTimeout(300)
}
const pressPlay = (page) => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '재생').click())

// ---- 정확한 순간의 스크린샷 (/render: 안무만, idle 없음)
const render = await browser.newPage({ viewport: { width: 600, height: 600 } })
watch(render)
await render.goto(new globalThis.URL('/render?motion=greet&ui=0&size=600', URL).href)
await render.waitForFunction(() => window.__render, null, { timeout: 60000 })
await render.waitForTimeout(800)
const info = await render.evaluate(() => window.__render.load('greet'))
const moments = [
  ['1-tilt', '기울어진 상태 0.40s', 0.4],
  ['2-wave-up', '손 흔들기 위 끝 0.71s', 0.7125],
  ['3-wave-down', '손 흔들기 아래 끝 0.84s', 0.8375],
  ['4-after', '복귀 후 1.80s', 1.8],
]
const shots = []
for (const [name, label, time] of moments) {
  await render.evaluate((t) => window.__render.setTime(t), time)
  shots.push([label, await render.screenshot({ path: `${OUT}/${name}.png` })])
}
await render.evaluate(() => window.__render.setFrame(0))
const first = await render.screenshot({ omitBackground: true })
await render.evaluate((n) => window.__render.setFrame(n - 1), info.frameCount)
report(`/render: ${info.duration}초 ${info.frameCount}프레임, 첫 프레임 = 마지막 프레임`, await nearlySame(render, first, await render.screenshot({ omitBackground: true })))
const sheet = await browser.newPage({ viewport: { width: 1600, height: 410 } })
await sheet.setContent(
  '<body style="margin:0;background:#fff;font:bold 18px sans-serif;display:flex">' +
    shots.map(([label, b]) => `<div style="position:relative"><img src="data:image/png;base64,${b.toString('base64')}" style="width:400px;display:block"><b style="position:absolute;left:8px;top:6px">${label}</b></div>`).join('') +
    '</body>',
)
await sheet.screenshot({ path: `${OUT}/sheet.png` })

// ---- idle로 이어지는지: 가상 시계를 멈추고 16ms씩 진행하며 매번 값을 읽는다.
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
watch(page)
await page.clock.install()
await page.goto(URL)
await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
await page.waitForTimeout(5000)
await selectGreet(page)
await page.clock.pauseAt(new Date(Date.now() + 60_000))
await page.clock.runFor(512)
page.takeLogs()
await pressPlay(page)
const samples = []
for (let i = 0; i < 150; i++) {
  await page.clock.runFor(16)
  samples.push(
    await page.evaluate(() => {
      const values = []
      for (const name of ['head', 'body', 'arm_L', 'arm_R', 'tail', 'tie']) {
        const o = window.__three.scene.getObjectByName(name)
        values.push((o.rotation.x * 180) / Math.PI, (o.rotation.y * 180) / Math.PI, (o.rotation.z * 180) / Math.PI, o.position.y * 100, o.scale.y * 100)
      }
      return { state: window.__motion.state, weight: window.__motion.idleWeight, t: window.__motion.stateTime, values }
    }),
  )
}
const end = samples.findIndex((s, i) => i > 0 && s.state === 'idle' && samples[i - 1].state === 'choreo')
const during = samples.filter((s) => s.state === 'choreo')
const step = (i) => Math.max(...samples[i].values.map((v, k) => Math.abs(v - samples[i - 1].values[k])))
const around = Math.max(...[end - 2, end - 1, end, end + 1, end + 2].map(step))
const idleTypical = Math.max(...Array.from({ length: 30 }, (_, k) => step(samples.length - 1 - k)))
const weightAt = (t) => during.reduce((best, s) => (Math.abs(s.t - t) < Math.abs(best.t - t) ? s : best)).weight
console.log('idle 강도 흐름:', [0.4, 1.0, 1.45, 1.55, 1.65, 1.75].map((t) => `${t}s=${weightAt(t).toFixed(2)}`).join(' '), `| 마지막 안무 프레임 ${during.at(-1).weight.toFixed(3)} | 끝난 첫 프레임 ${samples[end].weight.toFixed(3)}`)
report('끝나는 순간 idle 강도 1.0이고 이후 유지', end > 0 && samples[end].weight > 0.999 && samples.slice(end).every((s) => s.weight > 0.999))
report('재생 중간에는 idle 0.2', Math.abs(weightAt(1.0) - 0.2) < 0.02, weightAt(1.0).toFixed(3))
report('끝 경계에서 자세가 튀지 않음', around <= idleTypical * 2 + 0.2, `(경계 전후 16ms 최대 변화 ${around.toFixed(3)}, 평소 idle ${idleTypical.toFixed(3)} · 단위: °, cm, %)`)
report('idle → choreo → idle', page.takeLogs() === 'idle -> choreo | choreo -> idle')

// ---- 실시간 전체 녹화 (idle → greet → idle)
const live = await browser.newPage({ viewport: { width: 900, height: 900 } })
watch(live)
await live.goto(URL)
await live.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
await live.waitForTimeout(4500)
await selectGreet(live)
await live.getByText('greet', { exact: true }).last().evaluate((el) => el.click())
await live.waitForTimeout(500)
await live.screenshot({ path: `${OUT}/leva-greet.png` })
await live.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
await live.waitForTimeout(500)
await live.evaluate(() => {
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
await live.waitForTimeout(700)
await pressPlay(live)
await live.waitForTimeout(3800)
const video = Buffer.from(await live.evaluate(() => window.__stop()), 'base64')
writeFileSync(`${OUT}/greet.webm`, video)
const played = await sheet.evaluate(async (data) => {
  const el = Object.assign(document.createElement('video'), { muted: true, src: `data:video/webm;base64,${data}` })
  await new Promise((resolve, reject) => ((el.onloadeddata = resolve), (el.onerror = reject)))
  let frames = 0
  const tick = () => (frames++, el.ended || el.requestVideoFrameCallback(tick))
  el.requestVideoFrameCallback(tick)
  const t0 = performance.now()
  await el.play()
  await new Promise((resolve) => (el.onended = resolve))
  return { seconds: +((performance.now() - t0) / 1000).toFixed(1), frames }
}, video.toString('base64'))
console.log(`녹화 ${OUT}/greet.webm ${Math.round(video.length / 1024)}KB`, JSON.stringify(played))

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
