import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  renderer: {
    plugins: [
      react(),
      {
        name: 'renderer-content-security-policy',
        apply: 'build',
        transformIndexHtml() {
          return [{
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: "default-src 'self'; style-src 'self' 'unsafe-inline'",
            },
            injectTo: 'head-prepend',
          }];
        },
      },
    ],
  },
});
