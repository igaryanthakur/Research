import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { defineConfig } from 'vite';

const API = process.env.SENTINELIQ_API ?? 'http://127.0.0.1:8000';

export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
        host: '127.0.0.1',
        port: 5000,
        strictPort: true,
        proxy: { '/api': API, '/health': API }
    },
    preview: {
        host: '127.0.0.1',
        port: 5000,
        proxy: { '/api': API, '/health': API }
    },
    resolve: {
        alias: { '@': path.resolve(__dirname, './src') }
    }
});
