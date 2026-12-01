import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// /render는 개발 모드 전용이다. 배포 빌드에서는 코드가 포함되지 않고 본 화면이 나온다.
const RenderPage = import.meta.env.DEV ? lazy(() => import('./RenderPage')) : null
const isRender = window.location.pathname.replace(/\/$/, '') === '/render'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isRender && RenderPage ? (
      <Suspense fallback={null}>
        <RenderPage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
