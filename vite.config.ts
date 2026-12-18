import { defineConfig } from 'vite';
import type { Connect, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// webR の vfs の *.data.gz は、webR が自分で展開する。Vite の開発・プレビューのサーバー（sirv）は .gz に
// Content-Encoding: gzip を付けるため、ブラウザが先に展開してしまい、webR の図の出力などが壊れる。
// GitHub Pages と同じく、圧縮されたままのファイルとして返す
const keepGzip: Connect.NextHandleFunction = (req, res, next) => {
  if (/\/webr(-repo)?\/.*\.gz(\?|$)/.test(req.url ?? '')) {
    const set = res.setHeader.bind(res);
    res.setHeader = (name, value) => (String(name).toLowerCase() === 'content-encoding' ? res : set(name, value));
  }
  next();
};
const webrGzip: Plugin = {
  name: 'ids108-webr-gzip',
  configureServer: (server) => { server.middlewares.use(keepGzip); },
  configurePreviewServer: (server) => { server.middlewares.use(keepGzip); },
};

// GitHub Pages では https://<user>.github.io/ids108/ に置く。開発時は / で動かす
export default defineConfig(({ command, isPreview }) => ({
  base: process.env.IDS108_BASE ?? (command === 'build' || isPreview ? '/ids108/' : '/'),
  plugins: [react(), webrGzip],
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
}));
