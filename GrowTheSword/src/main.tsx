import './server/booth';   // 부스 모드면 저장소를 가장 먼저 바꾼다 (다른 모듈보다 앞)
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';

// HashRouter: 서버 설정 없이 정적 호스팅(GitHub Pages)에서도 새로고침·직접 접속이 된다 (#/trade 형태)
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
);
