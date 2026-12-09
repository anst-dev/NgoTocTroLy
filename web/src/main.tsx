/**
 * Điểm vào ứng dụng — dựng controller hoàn chỉnh (repo cục bộ + Firebase fail-safe)
 * rồi render App. Firebase/Gemini khởi động bất đồng bộ, không chặn lần render đầu;
 * không cấu hình → tự rơi về AI mẫu cục bộ (createLocalAgent).
 */
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { configureGemini, createGeminiAgent } from './agent/geminiRepository';
import { createLocalAgent } from './agent/localAgent';
import { AppProvider } from './app/context';
import { attachAgent, createController } from './app/controller';
import { createCloudSync } from './data/cloudSync';
import { createFirebaseAuth } from './data/firebaseAuth';
import { getFirebaseApp } from './data/firebaseApp';
import { createLocalRepository } from './data/localRepository';
import App from './App';

const repo = createLocalRepository();
const authRepo = createFirebaseAuth(); // chưa cấu hình → tự hành xử như NoOp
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
