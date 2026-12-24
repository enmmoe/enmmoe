import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const disableHmr =
    process.env.DISABLE_HMR === 'true' ||
    Boolean(process.env.NG_ALLOWED_HOSTS) ||
    Boolean(
      process.env.APP_URL &&
        process.env.APP_URL !== 'MY_APP_URL' &&
        !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(process.env.APP_URL)
    );
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            const normalized = id.replace(/\\/g, '/');
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (
              normalized.includes('/node_modules/motion/') ||
              normalized.includes('/node_modules/framer-motion/') ||
              normalized.includes('/node_modules/motion-dom/') ||
              normalized.includes('/node_modules/motion-utils/')
            ) {
              return 'motion-vendor';
            }
            if (normalized.includes('/node_modules/lucide-react/')) {
              return 'icons-vendor';
            }
          },
        },
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: !disableHmr,
      // Disable file watching when HMR is disabled to save CPU during agent edits.
      watch: disableHmr ? null : {},
    },
  };
});
