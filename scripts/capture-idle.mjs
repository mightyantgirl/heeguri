// idle 모션 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-idle.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { nearlySame } from './compare.mjs'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/idle'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(URL)
  await page.locator('canvas').waitFor({ timeout: 60000 })
  await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  await page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
  await page.waitForTimeout(3000) // intro가 끝나고 idle 강도가 올라올 때까지
  return page
}

const clip = { x: 150, y: 90, width: 600, height: 740 }

// 1) 0.5초 간격 6장
const page = await open()
const frames = []
const start = Date.now()
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(Math.max(0, start + i * 500 - Date.now()))
  const at = Date.now() - start
  const buffer = await page.screenshot({ path: `${OUT}/frame-${i + 1}.png`, clip })
  frames.push({ at, buffer })
}
console.log('캡처 시각(ms):', frames.map((f) => f.at).join(', '))

// 2) 3초 녹화: 투명 캔버스를 흰 바탕에 겹쳐 Chrome의 MediaRecorder로 저장한다.
const video = await page.evaluate(async () => {
  const source = document.querySelector('canvas')
  const output = document.createElement('canvas')
  output.width = source.width
  output.height = source.height
  const context = output.getContext('2d')
  let running = true
  const draw = () => {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, output.width, output.height)
    context.drawImage(source, 0, 0)
    if (running) requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
  await new Promise((r) => setTimeout(r, 300))
  const recorder = new MediaRecorder(output.captureStream(30), { mimeType: 'video/webm', videoBitsPerSecond: 4_000_000 })
  const chunks = []
  recorder.ondataavailable = (e) => chunks.push(e.data)
  const stopped = new Promise((r) => (recorder.onstop = r))
  recorder.start()
  await new Promise((r) => setTimeout(r, 3000))
  recorder.stop()
  await stopped
  running = false
  const blob = new Blob(chunks, { type: 'video/webm' })
  return await new Promise((r) => {
    const reader = new FileReader()
    reader.onload = () => r(reader.result.split(',')[1])
    reader.readAsDataURL(blob)
  })
})
writeFileSync(`${OUT}/idle-3s.webm`, Buffer.from(video, 'base64'))

// 3) 확인용: 6장을 한 장에 모으고, 녹화 파일을 다시 열어 장면이 담겼는지 본다.
const sheet = await browser.newPage({ viewport: { width: 1800, height: 1480 } })
const cells = frames
  .map((f, i) => `<div style="position:relative"><img src="data:image/png;base64,${f.buffer.toString('base64')}" style="width:600px;display:block"><b style="position:absolute;left:12px;top:8px">${i + 1} · ${(f.at / 1000).toFixed(2)}s</b></div>`)
  .join('')
await sheet.setContent(`<body style="margin:0;background:#fff;font:24px sans-serif;display:grid;grid-template-columns:repeat(3,600px)">${cells}</body>`)
await sheet.screenshot({ path: `${OUT}/sheet.png` })

const info = await sheet.evaluate(async (base64) => {
  const el = document.createElement('video')
  el.muted = true
  el.src = `data:video/webm;base64,${base64}`
  await new Promise((r, j) => ((el.onloadeddata = r), (el.onerror = j)))
  let count = 0
  const seen = new Set()
  const canvas = document.createElement('canvas')
  canvas.width = 90
  canvas.height = 90
  const ctx = canvas.getContext('2d')
  const tick = () => {
    count++
    ctx.drawImage(el, 0, 0, 90, 90)
    const d = ctx.getImageData(0, 0, 90, 90).data
    let dark = 0, hash = 0
    for (let i = 0; i < d.length; i += 4) { if (d[i] < 180) dark++; hash = (hash * 31 + d[i]) | 0 }
    if (dark > 200) seen.add(hash)
    if (!el.ended) el.requestVideoFrameCallback(tick)
  }
  el.requestVideoFrameCallback(tick)
  const t0 = performance.now()
  await el.play()
  await new Promise((r) => (el.onended = r))
  return { seconds: (performance.now() - t0) / 1000, frames: count, distinctWithCharacter: seen.size }
}, readFileSync(`${OUT}/idle-3s.webm`).toString('base64'))
console.log('녹화 재생 확인:', JSON.stringify(info))

// 4) 움직임 확인: 보통 설정은 화면이 변하고, prefers-reduced-motion에서는 멈춰 있어야 한다.
async function changes(target) {
  const shots = []
  for (let i = 0; i < 4; i++) {
    shots.push(await target.screenshot({ clip }))
    await target.waitForTimeout(370)
  }
  let changed = 0
  for (const s of shots.slice(1)) if (!(await nearlySame(target, shots[0], s))) changed++
  return changed
}
console.log('보통 설정: 첫 장과 달라진 화면', await changes(page), '/ 3')
const reduced = await open({ reducedMotion: 'reduce' })
console.log('동작 줄이기: 첫 장과 달라진 화면', await changes(reduced), '/ 3')
await reduced.screenshot({ path: `${OUT}/reduced-motion.png`, clip })
// 켜 둔 상태에서 설정을 바꿔도 바로 반영되는지 확인한다.
await reduced.emulateMedia({ reducedMotion: 'no-preference' })
await reduced.waitForTimeout(1000)
console.log('설정 해제 후: 달라진 화면', await changes(reduced), '/ 3')

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
