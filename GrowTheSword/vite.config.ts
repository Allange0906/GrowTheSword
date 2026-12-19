import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' : 빌드 결과(dist/)를 GitHub Pages 같은 하위 경로에 그대로 올려도 동작하도록 상대 경로로 만든다
// 진입점 2개: 게임(index.html)과 관리자(admin/index.html). 번들이 따로라 학생에게 관리자 코드가 내려가지 않는다.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 800, // three.js 청크(약 670kB)는 3D 장면을 쓸 때만 따로 불러온다
    rollupOptions: {
      input: {
        main: 'index.html',
        admin: 'admin/index.html',
      },
    },
  },
});
