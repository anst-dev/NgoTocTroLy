import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// PWA: cài được trên iPhone (Thêm vào Màn hình chính) và Android (Chrome), chạy offline nhờ service worker.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/favicon.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Ngô Tộc AI — Trợ lý Gia phả & Lịch sử Họ Ngô',
        short_name: 'Ngô Tộc AI',
        description:
          'Trợ lý Gia phả & Lịch sử Họ Ngô: hỏi đáp bằng giọng nói, nhắc ngày giỗ Âm – Dương lịch, sơ đồ cây gia phả, lịch chúc Tết, Mentor và kho tri thức họ Ngô.',
        lang: 'vi',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#8C1D18',
        theme_color: '#8C1D18',
        categories: ['lifestyle', 'social', 'education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Trợ lý AI', url: '/#/chat', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Sơ đồ cây gia phả', url: '/#/tree', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Tiện ích Chi họ', url: '/#/clan', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest,txt}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { target: 'es2022' },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
  },
});
