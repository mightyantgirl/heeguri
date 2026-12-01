// 스프라이트 검수. 개발 서버(npm run dev)를 켠 상태에서: node scripts/check-sprites.mjs [motion=celebrate]
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'

const MOTION = process.argv[2] ?? 'celebrate'
const URL = process.env.APP_URL ?? 'http://localhost:5173/'
// celebrate의 결과는 기존 위치에, 다른 안무는 하위 폴더에 둔다.
const OUT = MOTION === 'celebrate' ? 'screenshots/sprites' : `screenshots/sprites/${MOTION}`
mkdirSync(OUT, { recursive: true })
const meta = JSON.parse(readFileSync(`dist-mascot/${MOTION}.json`))
const { frameWidth: W, frameHeight: H, frames, columns } = meta
const sheet = await sharp(`dist-mascot/${MOTION}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

/** 시트에서 프레임 하나의 RGBA */
function frameData(index) {
  const out = Buffer.alloc(W * H * 4)
  const ox = (index % columns) * W
  const oy = Math.floor(index / columns) * H
  for (let y = 0; y < H; y++) {
    const from = ((oy + y) * sheet.info.width + ox) * 4
    sheet.data.copy(out, y * W * 4, from, from + W * 4)
  }
  return out
}

// ---- 흰 테두리 수치 검사 --------------------------------------------------
// 알파가 섞이면서 흰색이 묻었다면, 반투명한 가장자리의 색이 바로 안쪽의 불투명한 색보다 밝아진다.
const lum = (d, p) => 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]
let edges = 0
let brighter = 0
let veryBright = 0
let sum = 0
for (let f = 0; f < frames; f++) {
  const d = frameData(f)
  for (let y = 3; y < H - 3; y++) {
    for (let x = 3; x < W - 3; x++) {
      const p = (y * W + x) * 4
      const a = d[p + 3]
      if (a < 24 || a > 231) continue // 거의 투명하거나 거의 불투명한 픽셀은 제외
      let inner = 0
      let n = 0
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const q = ((y + dy) * W + x + dx) * 4
          if (d[q + 3] === 255) {
            inner += lum(d, q)
            n++
          }
        }
      }
      if (!n) continue
      const diff = lum(d, p) - inner / n
      edges++
      sum += diff
      if (diff > 25) brighter++
      // 흰 테두리로 보일 만한 것: 안쪽보다 크게 밝고, 그 자체도 흰색에 가깝다.
      if (diff > 40 && lum(d, p) > 235) veryBright++
    }
  }
}
console.log(`반투명 가장자리 픽셀 ${edges}개 | 안쪽 대비 평균 밝기 차이 ${(sum / edges).toFixed(1)}/255`)
console.log(`안쪽보다 25 넘게 밝음 ${((brighter / edges) * 100).toFixed(2)}% | 흰색에 가깝고 40 넘게 밝음 ${((veryBright / edges) * 100).toFixed(2)}%`)

// ---- 확대 스크린샷 ---------------------------------------------------------
/** 조건에 맞는 불투명 픽셀 중 가장 바깥의 것 */
function extreme(index, region, score) {
  const d = frameData(index)
  let best = null
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] < 128 || !region(x, y)) continue
      if (!best || score(x, y) > best.s) best = { x, y, s: score(x, y) }
    }
  }
  return best
}
function bounds(index) {
  const left = extreme(index, () => true, (x) => -x).x
  const right = extreme(index, () => true, (x) => x).x
  const top = extreme(index, () => true, (_, y) => -y).y
  const bottom = extreme(index, () => true, (_, y) => y).y
  return { left, right, top, bottom, at: (r) => top + (bottom - top) * r }
}
const at = (seconds) => Math.min(frames - 1, Math.round(seconds * meta.fps))
const topEar = (f) => extreme(f, (x) => x < W / 2, (_, y) => -y)
const hand = (f) => { const b = bounds(f); return extreme(f, (_, y) => y > b.at(0.5) && y < b.at(0.75), (x) => -x) }
const leftFoot = (f) => extreme(f, (x) => x < W / 2, (x, y) => y * 1000 - x)
// greet는 머리가 팔 쪽으로 기울어, 볼보다 아래에서 찾아야 손이 잡힌다.
const greetHand = (f) => { const b = bounds(f); return extreme(f, (x, y) => y > b.at(0.66) && y < b.at(0.8), (x) => -x) }
const rightFoot = (f) => { const b = bounds(f); return extreme(f, (x, y) => x > W / 2 && y > b.at(0.86), (x) => x) }
const greetTargets = [
  ['ear', '기본 포즈 · 귀(갈색 가장자리)', 0, topEar],
  ['wave-up', '손 흔들기 위 끝 · 손', at(0.7125), greetHand],
  ['wave-down', '손 흔들기 아래 끝 · 손', at(0.8375), greetHand],
  ['tilt-foot', '기울어진 상태 · 오른쪽 발', at(0.4), rightFoot],
]
const targets = MOTION === 'greet' ? greetTargets : [
  // [이름, 설명, 프레임, 찾을 지점]
  ['ear', '기본 포즈 · 귀(갈색 가장자리)', 0, (f) => extreme(f, (x) => x < W / 2, (_, y) => -y)],
  ['jump-arm', '점프 1 최고점 · 팔', at(0.44), (f) => { const b = bounds(f); return extreme(f, (_, y) => y > b.at(0.55) && y < b.at(0.8), (x) => x) }],
  ['wave-hand', '만세 · 손(밝은 털)', at(2.56), (f) => { const b = bounds(f); return extreme(f, (_, y) => y > b.at(0.5) && y < b.at(0.75), (x) => -x) }],
  ['foot', '착지 · 발', at(0.875), leftFoot],
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 860, height: 920 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto(new globalThis.URL(`/tools/sprite-review.html?motion=${MOTION}`, URL).href)
await page.waitForFunction(() => window.__review, null, { timeout: 60000 })

// 재생 확인: 시간이 지나면 프레임이 넘어간다.
const a = await page.evaluate(() => window.__review.frame)
await page.waitForTimeout(700)
const b = await page.evaluate(() => window.__review.frame)
console.log(`검수 페이지 재생: 0.7초 동안 ${a + 1} → ${b + 1}번 프레임`)

for (const [name, label, frame, find] of targets) {
  const point = find(frame)
  await page.evaluate(([f, x, y]) => window.__review.show(f, x, y), [frame, point.x, point.y])
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${OUT}/zoom-${name}.png` })
  console.log(`확대 ${OUT}/zoom-${name}.png — ${label} (${frame + 1}번 프레임, ${point.x},${point.y})`)
}

// 네 곳의 확대 부분만 한 장으로 모은다.
const crops = []
for (const [name, label] of targets) {
  const png = await sharp(`${OUT}/zoom-${name}.png`).extract({ left: 16, top: 440, width: 828, height: 430 }).png().toBuffer()
  crops.push([label, png.toString('base64')])
}
const board = await browser.newPage({ viewport: { width: 1656, height: 920 } })
await board.setContent(
  '<body style="margin:0;background:#888;font:bold 18px sans-serif;display:grid;grid-template-columns:828px 828px">' +
    crops.map(([l, i]) => `<div style="height:460px"><div style="height:30px;line-height:30px;background:#fff;padding-left:8px">${l}</div><img src="data:image/png;base64,${i}" style="display:block"></div>`).join('') +
    '</body>',
)
await board.screenshot({ path: `${OUT}/zoom-summary.png` })
console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
