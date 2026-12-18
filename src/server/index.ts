import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api.js';

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

const currentDir = dirname(fileURLToPath(import.meta.url));
const clientDir = resolve(currentDir, '../../client');

const server = createServer(async (req, res) => {
  try {
    const rawUrl = req.url ?? '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      await handleApiRequest(req, res);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }

    // Never serve dotfiles or parent paths.
    const segments = pathname.split('/').filter((segment) => segment.length > 0);
    if (segments.some((segment) => segment.startsWith('.'))) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    const relativePath = pathname === '/' ? 'index.html' : normalize(pathname).replace(/^[/\\]+/, '');
    const candidatePath = resolve(clientDir, relativePath);

    if (candidatePath !== clientDir && !candidatePath.startsWith(`${clientDir}${sep}`)) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    let targetPath = candidatePath;
    if (!existsSync(targetPath) || !statSync(targetPath).isFile()) {
      // Only fall back to SPA index.html for extensionless routes, never for missing files (.json, .ts, .map).
      if (extname(pathname) !== '') {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
      targetPath = resolve(clientDir, 'index.html');
      if (!existsSync(targetPath)) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
    }

    const contentType = MIME_TYPES[extname(targetPath)] ?? 'application/octet-stream';
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(targetPath).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Internal server error.', details: null },
        }),
      );
    }
  }
});

const port = Number(process.env.PORT ?? '3000');
server.listen(port, '127.0.0.1', () => {
  console.log(`Replay server listening on http://127.0.0.1:${port}`);
});
