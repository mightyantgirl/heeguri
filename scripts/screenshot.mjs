// 개발 서버(npm run dev)를 켠 상태에서: node scripts/screenshot.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
mkdirSync('screenshots', { recursive: true })

// PC에 설치된 Chrome을 사용한다.
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const logs = []
const motionLogs = []
page.on('console', (m) => {
  if (m.text().startsWith('[motion]')) motionLogs.push(m.text())
  if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`)
})
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
page.on('requestfailed', (r) => logs.push(`requestfailed: ${r.url()}`))
const takeMotionLogs = () => motionLogs.splice(0).join(' | ') || '(전환 없음)'

// 로딩 화면 확인: 모델 응답을 잠시 붙잡아 둔다.
let release
const gate = new Promise((resolve) => (release = resolve))
await page.route('**/models/raccoon.glb', async (route) => {
  await gate
  await route.continue()
})
await page.goto(URL)
const fallback = page.locator('img.fallback')
await fallback.waitFor({ state: 'attached', timeout: 60000 })
await fallback.evaluate((img) => img.decode())
await page.waitForTimeout(500)
await page.screenshot({ path: 'screenshots/0-loading.png' })

release()
await fallback.waitFor({ state: 'detached', timeout: 60000 })
await page.waitForTimeout(3000)
await page.screenshot({ path: 'screenshots/1-front.png' })
console.log('로딩 후:', takeMotionLogs())

// 상태 전환: 클릭 → click → idle. click 중의 두 번째 클릭은 무시한다.
await page.mouse.click(600, 640)
await page.waitForTimeout(150)
await page.mouse.click(600, 640)
await page.waitForTimeout(2000)
console.log('캐릭터 두 번 클릭:', takeMotionLogs())

// 캐릭터 위에서 끌기(시점 회전)는 클릭이 아니다.
await page.mouse.move(600, 640)
await page.mouse.down()
await page.mouse.move(680, 640, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(1500)
console.log('캐릭터 위에서 드래그:', takeMotionLogs())

console.log('leva 폴더:', (await page.evaluate(() => document.body.innerText)).split('\n').filter((t) => /^(light|pose|idle|pointer|click|intro)$/.test(t)).join(', '))

// 팔 포즈: 기본값을 읽고, 범위를 넘는 값이 제한되는지 확인한다.
await page.reload()
await fallback.waitFor({ state: 'detached', timeout: 60000 })
await page.waitForTimeout(2000)
for (const name of ['arm_L', 'arm_R']) {
  await page.getByText(name, { exact: true }).click()
  const input = page.locator(`input[id="pose.${name}.z"]`)
  const initial = await input.inputValue()
  console.log(name, '기본 z =', initial)
  for (const typed of ['90', '-90']) {
    await input.fill(typed)
    await input.press('Enter')
    // 제한값이 현재값과 같으면 입력칸에 글자가 남으므로, 포커스를 뺀 뒤 읽는다.
    await input.blur()
    await page.waitForTimeout(800)
    const applied = await input.inputValue()
    console.log(name, 'z 입력', typed, '-> 적용', applied)
    await page.screenshot({ path: `screenshots/2-${name}-z${applied}.png` })
  }
  await input.fill(initial)
  await input.press('Enter')
  await page.getByText(name, { exact: true }).click()
}

console.log(logs.length ? [...new Set(logs)].join('\n') : '콘솔 오류/경고 없음')
await browser.close()
