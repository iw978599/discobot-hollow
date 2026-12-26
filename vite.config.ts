import { defineConfig } from 'vite';

export default defineConfig({ base: '/discobot-hollow/', build: { target: 'es2022' }, worker: { format: 'es' }, server: { port: 3500 } });
