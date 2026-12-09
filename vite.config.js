import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
export default defineConfig({ define: { __VERSION__: JSON.stringify(pkg.version) }, base: './', plugins: [viteSingleFile()], build: { chunkSizeWarningLimit: 2000 } });
