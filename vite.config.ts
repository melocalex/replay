import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'replay-local-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api')) {
            next();
            return;
          }
          const mod = await server.ssrLoadModule('/src/server/api.ts');
          await mod.handleApiRequest(req, res);
        });
      },
    },
  ],
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    sourcemap: false,
  },
});
