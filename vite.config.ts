import { defineConfig } from 'vite';
import type { Connect, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// webR の vfs の *.data.gz は、webR が自分で展開する。Vite の開発・プレビューのサーバー（sirv）は .gz に
// Content-Encoding: gzip を付けるため、ブラウザが先に展開してしまい、webR の図の出力などが壊れる。
// GitHub Pages と同じく、圧縮されたままのファイルとして返す。
// プレビューのサーバーは応答をその場で gzip で圧縮するので、ここでは圧縮もさせない（ヘッダーだけ消すと、二重に圧縮された中身が届く）
const keepGzip: Connect.NextHandleFunction = (req, res, next) => {
  if (/\/webr(-repo)?\/.*\.gz(\?|$)/.test(req.url ?? '')) {
    req.headers['accept-encoding'] = 'identity';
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
  // GitHub Pages と同じく、ないファイルには 404 を返す（SPA の index.html を返さない）。ハッシュ方式のルーティングなので困らない。
  // webR は索引を PACKAGES.rds → PACKAGES.gz の順に探すため、ないはずの PACKAGES.rds に index.html が返ると、パッケージを読み込めない
  appType: 'mpa',
  plugins: [react(), webrGzip],
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
}));
