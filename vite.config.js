import { defineConfig, loadEnv } from 'vite';
import geogpt from './api/geogpt.js';

// Adapt Vite's Node server to the same handler as the Vercel function.
// Only server-side environment variables are read. The client sees the status response.
function configure(server) {
  const env = loadEnv(server.config.mode, process.cwd(), ['GEOGPT_', 'OPENAI_API_KEY']);
  for (const name of ['OPENAI_API_KEY', 'GEOGPT_API_KEY', 'GEOGPT_ACCESS_CODE', 'GEOGPT_MODEL']) {
    if (env[name]) process.env[name] ??= env[name];
  }
  server.middlewares.use('/api/geogpt', async (req, res, next) => {
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'POST') {
        const body = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 8192) return res.status(413).json({ error: 'Request too large.' });
          body.push(chunk);
        }
        req.body = Buffer.concat(body).toString('utf8');
      }
      await geogpt(req, res);
    } catch (error) {
      next(error);
    }
  });
}
export default defineConfig({
  plugins: [{ name: 'geofold-api', configureServer: configure, configurePreviewServer: configure }],
});
