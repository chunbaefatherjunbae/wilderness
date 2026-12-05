import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { outDir: 'dist', emptyOutDir: true, rollupOptions: { input: { phaser3: 'phaser3.html', phaser4: 'phaser4.html', canvas: 'canvas.html' } } } });
