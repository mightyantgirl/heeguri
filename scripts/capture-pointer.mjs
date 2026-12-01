// pointer 모션 확인. 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-pointer.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { nearlySame } from './compare.mjs'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const OUT = 'screenshots/pointer'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const clip = { x: 150, y: 90, width: 600, height: 740 }

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(URL)
  await page.locator('canvas').waitFor({ timeout: 60000 })
  await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  await page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
  await page.waitForTimeout(2500)
  return page
}
const shot = (page, name) => page.screenshot({ clip, ...(name && { path: `${OUT}/${name}.png` }) })
const report = (label, ok) => console.log(ok ? '통과' : '실패', '-', label)

// idle이 섞이지 않게 동작 줄이기 설정으로 연다. pointer는 그대로 동작한다.
const page = await open({ reducedMotion: 'reduce' })
const neutral = await shot(page, '0-front')
const shots = []
for (const [name, x, y] of [['1-upper-left', 60, 60], ['2-right', 860, 450], ['3-bottom', 450, 860]]) {
  await page.mouse.move(x, y, { steps: 10 })
  await page.waitForTimeout(1300) // 복귀 대기(2초) 안에서 스프링이 멈춘 뒤
  shots.push([name, await shot(page, name)])
}
const all = [neutral, ...shots.map((s) => s[1])]
let distinct = true
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) distinct &&= !(await nearlySame(page, all[i], all[j]))
report('세 위치의 자세가 정면과 서로 다름', distinct)

// 바로 따라가지 않는지: 반대쪽으로 옮긴 직후와 1.3초 뒤가 다르다.
await page.mouse.move(40, 450)
await page.waitForTimeout(30)
const early = await shot(page)
await page.waitForTimeout(1300)
const settled = await shot(page)
report('스프링: 이동 직후는 아직 도착 전', !(await nearlySame(page, early, settled)))

// 마우스를 멈추면 2초 뒤 천천히 복귀
await page.waitForTimeout(1000) // 마지막 이동 후 약 2.5초: 돌아가는 중
const returning = await shot(page)
report('멈춘 뒤 약 2.5초: 복귀 중', !(await nearlySame(page, returning, settled)) && !(await nearlySame(page, returning, neutral)))
await page.waitForTimeout(4000)
report('복귀 완료: 정면과 같음', await nearlySame(page, await shot(page), neutral))

// 창 밖으로 나가면 기다리지 않고 복귀를 시작한다. (이탈 이벤트를 직접 보낸다)
await page.mouse.move(860, 300)
await page.waitForTimeout(900)
const looking = await shot(page)
await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', relatedTarget: null })))
await page.waitForTimeout(500) // 마지막 이동 후 2초가 되기 전
report('창 이탈: 2초를 기다리지 않고 복귀 시작', !(await nearlySame(page, await shot(page), looking)))
await page.waitForTimeout(4000)
report('창 이탈 뒤 정면 복귀', await nearlySame(page, await shot(page), neutral))

// 터치: 터치한 곳을 잠깐 보고 돌아온다.
const touch = await open({ reducedMotion: 'reduce', hasTouch: true, isMobile: true })
const touchNeutral = await shot(touch)
await touch.touchscreen.tap(860, 200)
await touch.waitForTimeout(900)
report('터치: 터치한 쪽을 바라봄', !(await nearlySame(touch, await shot(touch, '4-touch'), touchNeutral)))
await touch.waitForTimeout(4500)
report('터치 뒤 정면 복귀', await nearlySame(touch, await shot(touch), touchNeutral))

// idle과 함께 켠 상태에서도 오류가 없는지 본다.
const both = await open()
await both.mouse.move(60, 80, { steps: 10 })
await both.waitForTimeout(1200)
await shot(both, '5-with-idle')

// 한 장으로 모으기
const sheet = await browser.newPage({ viewport: { width: 1800, height: 740 } })
const labels = { '1-upper-left': '왼쪽 위', '2-right': '오른쪽', '3-bottom': '아래' }
await sheet.setContent(
  '<body style="margin:0;background:#fff;font:26px sans-serif;display:flex">' +
    shots.map(([name, b]) => `<div style="position:relative"><img src="data:image/png;base64,${b.toString('base64')}" style="width:600px;display:block"><b style="position:absolute;left:12px;top:8px">${labels[name]}</b></div>`).join('') +
    '</body>',
)
await sheet.screenshot({ path: `${OUT}/sheet.png` })

console.log(errors.length ? [...new Set(errors)].join('\n') : '콘솔 오류 없음')
await browser.close()
