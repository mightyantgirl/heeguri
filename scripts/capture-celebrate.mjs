// celebrate 안무 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-celebrate.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { nearlySame } from './compare.mjs'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/celebrate'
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

const LENGTH = 3.75
const VARIANTS = [{ arm: 85, suffix: '' }]
// 2.2초 기준 시각을 전체 길이에 맞춰 늘린다.
const MOMENTS = [
  ['1-jump1-apex', '점프 1 최고점', 0.26],
  ['2-jump2-apex', '점프 2 최고점', 0.81],
  ['3-landing', '착지(최대 눌림)', 0.515],
  ['4-wave', '만세 흔들기 중간', 1.5],
].map(([name, label, base]) => {
  const time = (base * LENGTH) / 2.2
  return [name, `${label} ${time.toFixed(2)}s`, time]
})
const clip = { x: 0, y: 0, width: 600, height: 600 }

for (const { arm, suffix } of VARIANTS) {
  // ---- 정확한 순간의 스크린샷 (/render)
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
  watch(page)
  await page.goto(new globalThis.URL('/render?motion=celebrate&ui=0&size=600', URL).href)
  await page.waitForFunction(() => window.__render, null, { timeout: 60000 })
  await page.waitForTimeout(800)
  const info = await page.evaluate(() => window.__render.load('celebrate'))
  const shots = []
  let topMargin = Infinity
  for (const [name, label, time] of MOMENTS) {
    await page.evaluate((t) => window.__render.setTime(t), time)
    shots.push([label, await page.screenshot({ clip, path: `${OUT}/${name}${suffix}.png` })])
  }
  // 모든 프레임에서 캐릭터가 화면 위쪽에 잘리지 않는지: 맨 위 불투명 픽셀의 높이
  for (let f = 0; f < info.frameCount; f++) {
    const top = await page.evaluate((i) => {
      window.__render.setFrame(i)
      const source = document.querySelector('canvas')
      const probe = Object.assign(document.createElement('canvas'), { width: 450, height: 450 })
      const context = probe.getContext('2d')
      context.drawImage(source, 0, 0, 450, 450) // 같은 작업 안에서 읽어야 내용이 남아 있다.
      const data = context.getImageData(0, 0, 450, 450).data
      for (let p = 3; p < data.length; p += 4) if (data[p] > 128) return Math.floor(p / 4 / 450) * (600 / 450)
      return null
    }, f)
    if (top !== null) topMargin = Math.min(topMargin, top)
  }
  report('기본 길이가 3.75초', Math.abs(info.duration - LENGTH) < 1e-6)
  report(`팔 ${arm}°: ${info.duration.toFixed(2)}초 ${info.frameCount}프레임, 위쪽 여백`, Number.isFinite(topMargin) && topMargin > 0, `(최소 ${Math.round(topMargin)}px / 600px)`)
  await page.evaluate(() => window.__render.setFrame(0))
  const first = await page.screenshot({ clip, omitBackground: true })
  await page.evaluate((n) => window.__render.setFrame(n), info.frameCount - 1)
  report(`팔 ${arm}°: 첫 프레임 = 마지막 프레임`, await nearlySame(page, first, await page.screenshot({ clip, omitBackground: true })))

  const sheet = await browser.newPage({ viewport: { width: 1600, height: 560 } })
  await sheet.setContent(
    '<body style="margin:0;background:#fff;font:22px sans-serif;display:flex">' +
      shots.map(([label, b]) => `<div style="position:relative"><img src="data:image/png;base64,${b.toString('base64')}" style="width:400px;display:block"><b style="position:absolute;left:8px;top:6px">${label}</b></div>`).join('') +
      '</body>',
  )
  await sheet.screenshot({ path: `${OUT}/sheet${suffix}.png` })

  // ---- 실시간 전체 녹화 (본 화면의 재생 버튼, idle 포함)
  const live = await browser.newPage({ viewport: { width: 900, height: 900 } })
  watch(live)
  await live.goto(URL)
  await live.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  await live.waitForTimeout(4000)
  for (const folder of ['choreo', 'celebrate']) await live.getByText(folder, { exact: true }).last().evaluate((el) => el.click())
  await live.waitForTimeout(500)
  const defaults = await Promise.all(['armRaise', 'length'].map((k) => live.locator(`input[id="celebrate.${k}"]`).inputValue()))
  report('leva 기본값: 팔 85, 길이 3.75', Number(defaults[0]) === 85 && Number(defaults[1]) === LENGTH, JSON.stringify(defaults))
  if (!suffix) await live.screenshot({ path: `${OUT}/leva-celebrate.png` })
  await live.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
  await live.waitForTimeout(1500)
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
    // 재생 중 팔의 최대·최소 각도를 기록한다.
    window.__armZ = [Infinity, -Infinity]
    const track = () => {
      const z = (window.__three.scene.getObjectByName('arm_L').rotation.z * 180) / Math.PI
      window.__armZ = [Math.min(window.__armZ[0], z), Math.max(window.__armZ[1], z)]
      requestAnimationFrame(track)
    }
    requestAnimationFrame(track)
  })
  await live.waitForTimeout(400)
  live.takeLogs()
  await live.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '재생').click())
  await live.waitForTimeout(LENGTH * 1000 + 1000)
  const video = Buffer.from(await live.evaluate(() => window.__stop()), 'base64')
  writeFileSync(`${OUT}/celebrate${suffix}.webm`, video)
  const log = live.takeLogs()
  report(`팔 ${arm}°: 실시간 재생 idle → choreo → idle`, log === 'idle -> choreo | choreo -> idle', `[${log}]`)
  const [lo, hi] = await live.evaluate(() => window.__armZ)
  report(`팔 ${arm}°: arm_L이 평소 제한 밖까지 움직임`, hi > 30 && lo < -50, `(z ${lo.toFixed(0)} ~ ${hi.toFixed(0)}°)`)
  await live.waitForTimeout(800)
  const after = await live.evaluate(() => (window.__three.scene.getObjectByName('arm_L').rotation.z * 180) / Math.PI)
  report(`팔 ${arm}°: 끝난 뒤 평소 범위로 복귀`, after >= -50.01 && after <= -43, `(z ${after.toFixed(1)}°)`)

  // 재생해서 녹화 파일에 장면이 담겼는지 확인한다.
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
  console.log(`녹화 ${OUT}/celebrate${suffix}.webm ${Math.round(video.length / 1024)}KB`, JSON.stringify(played))
}

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
