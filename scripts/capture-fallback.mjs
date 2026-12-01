// 임시 로딩 이미지를 웹 화면에서 투명 배경으로 캡처한다. 원본 PNG를 받으면 더 이상 실행하지 않는다.
// 개발 서버(npm run dev)를 켠 상태에서: node scripts/capture-fallback.mjs
import { chromium } from 'playwright'

const URL = process.env.APP_URL ?? 'http://localhost:5173/'
const browser = await chromium.launch({ channel: 'chrome' })
// 동작 줄이기 설정으로 열어 idle이 없는 기본 포즈를 찍는다.
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(URL)
// 앱이 뜨지 않은 빈 화면으로 이미지를 덮어쓰지 않는다.
await page.locator('canvas').waitFor({ timeout: 60000 })
await page.locator('img.fallback').waitFor({ state: 'detached', timeout: 60000 })
await page.waitForTimeout(3000)
if (errors.length) throw new Error(`페이지 오류가 있어 캡처하지 않습니다: ${errors.join(' / ')}`)
await page.addStyleTag({ content: '[class*="leva"] { display: none !important }' })
await page.screenshot({ path: 'public/images/raccoon-fallback.png', omitBackground: true })
await browser.close()
