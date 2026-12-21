/**
 * Điểm vào ứng dụng — kiến trúc 3 tầng Web → ABP Backend → DB:
 * - Đăng nhập/đồng bộ: ABP API khi cấu hình VITE_API_BASE_URL, không thì NoOp (chạy cục bộ).
 * - Gemini AI (nếu có Firebase) khởi động bất đồng bộ, chỉ dùng cho AI — KHÔNG dùng cho DB.
 * Không cấu hình → tự rơi về AI mẫu cục bộ (createLocalAgent).
 */
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { configureGemini, createGeminiAgent } from './agent/geminiRepository';
import { createLocalAgent } from './agent/localAgent';
import { AppProvider } from './app/context';
import { attachAgent, createController } from './app/controller';
import { createCloudSync } from './data/cloudSync';
import { createAbpAuth } from './data/abpAuth';
import { backendConfig, isAbpApiConfigured } from './data/backendConfig';
import { createNoOpAuth } from './data/firebaseAuth';
import { getFirebaseApp } from './data/firebaseApp';
import { createLocalRepository } from './data/localRepository';
import App from './App';

// Khi đã cấu hình backend ABP → không nạp gia phả mẫu và tự dọn cache mẫu cũ trong localStorage.
const repo = createLocalRepository(undefined, { seedSampleData: !isAbpApiConfigured });
// Backend ABP (OpenIddict Bearer token cross-origin hoặc cookie same-origin) khi cấu hình; không thì NoOp.
const authRepo = isAbpApiConfigured ? createAbpAuth(backendConfig.apiBaseUrl) : createNoOpAuth();
const cloud = createCloudSync(repo, { getUid: () => authRepo.auth.get().uid });
const controller = createController({ repo, auth: authRepo, cloud });

void (async () => {
  try {
    const app = await getFirebaseApp();
    if (app) configureGemini(app);
    attachAgent(controller, app ? createGeminiAgent(repo) : createLocalAgent(repo));
  } catch {
    attachAgent(controller, createLocalAgent(repo));
  }
})();

createRoot(document.getElementById('root')!).render(
  <AppProvider controller={controller}>
    <App />
  </AppProvider>,
);
