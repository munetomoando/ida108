import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages では https://<user>.github.io/ids108/ に置く。開発時は / で動かす
export default defineConfig(({ command, isPreview }) => ({
  base: process.env.IDS108_BASE ?? (command === 'build' || isPreview ? '/ids108/' : '/'),
  plugins: [react()],
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
}));
