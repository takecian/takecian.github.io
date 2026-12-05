import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://takecian.github.io',
  output: 'static',
  trailingSlash: 'always',
  publicDir: './.astro-assets',
  outDir: './dist',
  build: { format: 'directory' },
  server: { host: 'localhost' },
  devToolbar: { enabled: false },
  telemetry: false,
});
