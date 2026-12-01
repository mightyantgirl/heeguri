// 색감 확인용 공통 함수. 개발 서버(npm run dev)가 필요하다.
import { chromium } from 'playwright'

export const URL = process.env.APP_URL ?? 'http://localhost:5173/'

/** idle과 인트로가 없는 화면. 레퍼런스와 같게 양팔을 수평(z=0)으로 둔다. */
export async function openStill(browser) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(URL)
  await page.locator('canvas').waitFor({ timeout: 60000 })
  await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
  // 마우스를 움직이면 머리가 따라보므로 DOM으로만 조작한다.
  for (const name of ['arm_L', 'arm_R']) {
    await page.getByText(name, { exact: true }).evaluate((el) => el.click())
    const input = page.locator(`input[id="pose.${name}.z"]`)
    await input.fill('0')
    await input.press('Enter')
    await input.blur()
  }
  await page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
  await page.waitForTimeout(2500)
  page.errors = errors
  return page
}

export const launch = () => chromium.launch({ channel: 'chrome' })
