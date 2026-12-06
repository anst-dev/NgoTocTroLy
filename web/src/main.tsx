import { createRoot } from 'react-dom/client';
import './styles/tokens.css';

// Khung tạm trong lúc các phần chưa ghép — sẽ được thay bằng <App /> ở bước tích hợp shell.
createRoot(document.getElementById('root')!).render(<div style={{ padding: 24 }}>Đang dựng khung…</div>);
