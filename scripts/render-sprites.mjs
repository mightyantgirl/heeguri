// 안무를 스프라이트 시트로 렌더링한다. 개발 서버(npm run dev)를 켠 상태에서:
//   node scripts/render-sprites.mjs [motion=celebrate] [fit=celebrate]
// fit: 카메라 범위를 정하는 안무. 모든 스프라이트가 같은 값을 써야 캐릭터의 크기와 위치가 같다.
// 가장 크게 움직이는 celebrate가 기본값이다.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'

const MOTION = process.argv[2] ?? 'celebrate'
const FIT = process.argv[3] ?? 'celebrate'
const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const FRAME = 320
const SUPERSAMPLE = 3 // 3배로 그린 뒤 줄여서 가장자리를 부드럽게 한다.
const MAX_SHEET = 4096
const FRAMES_DIR = `assets/frames/${MOTION}`
const OUT_DIR = 'dist-mascot'
// smartSubsample을 켜면 이 이미지에서는 가장자리에 붉고 노란 점이 생겨 끈다.
const WEBP = { quality: 85, alphaQuality: 100, smartSubsample: false, effort: 6 }

/** 시트가 최대 크기를 넘지 않는 격자 중 빈칸이 가장 적고, 그다음 정사각형에 가까운 것 */
function gridFor(frames) {
  const limit = Math.floor(MAX_SHEET / FRAME)
  let best = null
  for (let columns = 1; columns <= limit; columns++) {
    const rows = Math.ceil(frames / columns)
    if (rows > limit) continue
    const score = [columns * rows - frames, Math.abs(columns - rows), -columns]
    if (!best || score.some((v, i) => v < best.score[i] && score.slice(0, i).every((w, j) => w === best.score[j]))) {
      best = { columns, rows, score }
    }
  }
  if (!best) throw new Error(`${frames}프레임은 ${MAX_SHEET}px 시트 한 장에 들어가지 않습니다. (최대 ${limit * limit})`)
  return best
}

const raw = (input) => sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

/** 불투명 픽셀의 범위와 가장자리까지의 최소 여백(px) */
function margins({ data, info }) {
  let [left, top, right, bottom] = [info.width, info.height, -1, -1]
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] === 0) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  return { left, top, right: info.width - 1 - right, bottom: info.height - 1 - bottom, empty: right < 0 }
}

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: FRAME, height: FRAME }, deviceScaleFactor: SUPERSAMPLE })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto(new globalThis.URL(`/render?motion=${MOTION}&ui=0&size=${FRAME}&fit=${FIT}`, URL).href)
await page.waitForFunction(() => window.__render, null, { timeout: 120000 })
await page.waitForTimeout(1500)

const info = await page.evaluate((name) => ({ ...window.__render.load(name), fps: window.__render.fps, framing: window.__render.framing }), MOTION)
const grid = gridFor(info.frameCount)
console.log(`${MOTION}: ${info.duration}초, ${info.frameCount}프레임, ${info.fps}fps`)
console.log(`카메라 고정 범위(${FIT} 기준, 원래 화면 대비):`, JSON.stringify(info.framing, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)))

mkdirSync(FRAMES_DIR, { recursive: true })
mkdirSync(OUT_DIR, { recursive: true })
for (const file of readdirSync(FRAMES_DIR)) if (/^\d{4}\.png$/.test(file)) rmSync(`${FRAMES_DIR}/${file}`)

const frames = []
const worst = { left: Infinity, top: Infinity, right: Infinity, bottom: Infinity }
for (let i = 0; i < info.frameCount; i++) {
  await page.evaluate((f) => window.__render.setFrame(f), i) // 시간을 직접 지정해 한 프레임씩 그린다.
  const shot = await page.screenshot({ omitBackground: true })
  // sharp는 크기를 줄일 때 알파를 곱한 상태로 계산하므로 가장자리에 배경색이 섞이지 않는다.
  const png = await sharp(shot).resize(FRAME, FRAME, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer()
  writeFileSync(`${FRAMES_DIR}/${String(i + 1).padStart(4, '0')}.png`, png)
  const pixels = await raw(png)
  const m = margins(pixels)
  if (m.empty) throw new Error(`${i + 1}번 프레임이 비어 있습니다.`)
  for (const side of Object.keys(worst)) worst[side] = Math.min(worst[side], m[side])
  frames.push({ png, pixels })
}
await browser.close()

/** 두 프레임에서 눈에 띄게(8단계 초과) 다른 픽셀 수 */
const differing = (a, b) => {
  let n = 0
  for (let p = 0; p < a.length; p += 4) if ([0, 1, 2, 3].some((k) => Math.abs(a[p + k] - b[p + k]) > 8)) n++
  return n
}
console.log('모든 프레임의 최소 여백(px):', JSON.stringify(worst), Object.values(worst).every((v) => v > 0) ? '→ 잘림 없음' : '→ 잘림!')
console.log('첫 프레임과 마지막 프레임의 다른 픽셀:', differing(frames[0].pixels.data, frames.at(-1).pixels.data))

// 시트
const width = grid.columns * FRAME
const height = grid.rows * FRAME
await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }, limitInputPixels: false })
  .composite(frames.map((f, i) => ({ input: f.png, left: (i % grid.columns) * FRAME, top: Math.floor(i / grid.columns) * FRAME })))
  .webp(WEBP)
  .toFile(`${OUT_DIR}/${MOTION}.webp`)
writeFileSync(
  `${OUT_DIR}/${MOTION}.json`,
  JSON.stringify({ frameWidth: FRAME, frameHeight: FRAME, frames: info.frameCount, columns: grid.columns, fps: info.fps, loop: false }, null, 2) + '\n',
)

// 정지 이미지: 웃는 표정 텍스처가 아직 없어 기본 포즈(첫 프레임)를 쓴다.
await sharp(frames[0].png).webp(WEBP).toFile(`${OUT_DIR}/${MOTION}-still.webp`)

// 압축 확인: 시트를 다시 잘라 원본 PNG와 비교한다.
const sheet = await raw(`${OUT_DIR}/${MOTION}.webp`)
let alphaMax = 0
let colorSum = 0
let colorCount = 0
frames.forEach((f, i) => {
  const ox = (i % grid.columns) * FRAME
  const oy = Math.floor(i / grid.columns) * FRAME
  for (let y = 0; y < FRAME; y++) {
    for (let x = 0; x < FRAME; x++) {
      const a = (y * FRAME + x) * 4
      const b = ((oy + y) * width + ox + x) * 4
      alphaMax = Math.max(alphaMax, Math.abs(f.pixels.data[a + 3] - sheet.data[b + 3]))
      if (f.pixels.data[a + 3] === 255) {
        for (let k = 0; k < 3; k++) colorSum += Math.abs(f.pixels.data[a + k] - sheet.data[b + k])
        colorCount += 3
      }
    }
  }
})
console.log(`압축 후 알파 최대 오차 ${alphaMax}/255, 불투명 픽셀 색 평균 오차 ${(colorSum / colorCount).toFixed(2)}/255`)

const kb = (file) => `${(statSync(file).size / 1024).toFixed(1)}KB`
console.log(`시트 ${width}×${height} (${grid.columns}열 × ${grid.rows}행, 빈칸 ${grid.columns * grid.rows - info.frameCount}) ${kb(`${OUT_DIR}/${MOTION}.webp`)}`)
console.log(`정지 이미지 ${FRAME}×${FRAME} ${kb(`${OUT_DIR}/${MOTION}-still.webp`)} | 펼쳤을 때 메모리 약 ${((width * height * 4) / 1024 / 1024).toFixed(1)}MB`)
console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
// Windows에서 간헐적으로 종료 중에 libuv 'UV_HANDLE_CLOSING' 오류(코드 127)가 났다.
// 브라우저 연결이 닫힐 시간을 둔다.
await new Promise((resolve) => setTimeout(resolve, 1000))
