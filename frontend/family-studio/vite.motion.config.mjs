import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const motionDir = path.resolve(root, 'motion');
const release = path.resolve(root, '../src');

// 隔离原型入口：只在显式执行 build:motion 时构建，不进入主线默认构建。
export default defineConfig({
  root: motionDir,
  base: './',
  publicDir: path.resolve(motionDir, 'public'),
  plugins: [react()],
  resolve: {
    alias: {
      '@family': release,
      react: path.resolve(root, '../node_modules/react'),
      'react-dom': path.resolve(root, '../node_modules/react-dom'),
      'react-router-dom': path.resolve(root, '../node_modules/react-router-dom'),
      axios: path.resolve(root, '../node_modules/axios'),
    },
    dedupe: ['react', 'react-dom', 'react-router-dom'],
  },
  build: {
    outDir: path.resolve(root, '../../deliverables/family-studio/motion-prototype/site'),
    emptyOutDir: true,
    rollupOptions: { input: { prototype: path.resolve(motionDir, 'prototype.html'), studio: path.resolve(motionDir, 'studio-prototype.html') } },
  },
});
