import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { defineConfig } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';

const LEVELS_FILE = resolve(process.cwd(), 'saved-levels.json');

function levelDataPlugin() {
  return {
    name: 'shared-level-data',
    configureServer(server: {
      middlewares: {
        use: (
          route: string,
          handler: (
            request: import('node:http').IncomingMessage,
            response: import('node:http').ServerResponse,
            next: (error?: unknown) => void,
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use('/api/levels', async (request, response) => {
        response.setHeader('Content-Type', 'application/json');

        if (request.method === 'GET') {
          try {
            const data = await readFile(LEVELS_FILE, 'utf8');
            response.statusCode = 200;
            response.end(data);
          } catch {
            response.statusCode = 404;
            response.end(JSON.stringify({ message: 'No shared levels' }));
          }
          return;
        }

        if (request.method === 'PUT') {
          const chunks: Buffer[] = [];
          for await (const chunk of request) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }

          try {
            JSON.parse(Buffer.concat(chunks).toString('utf8'));
            await writeFile(LEVELS_FILE, Buffer.concat(chunks), 'utf8');
            response.statusCode = 200;
            response.end(JSON.stringify({ ok: true }));
          } catch {
            response.statusCode = 400;
            response.end(JSON.stringify({ message: 'Invalid level data' }));
          }
          return;
        }

        response.statusCode = 405;
        response.end(JSON.stringify({ message: 'Method not allowed' }));
      });
    },
  };
}

export default defineConfig({
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'phaser',
              test: /node_modules\/(phaser|phaser-jsx)\//,
            },
          ],
        },
      },
    },
  },
  plugins: [createHtmlPlugin(), levelDataPlugin()],
});
