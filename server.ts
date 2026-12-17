import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { setupGeminiLiveWs } from './api/gemini-live.ts';
import botScriptHandler, { handleServeProtectedBotScript } from './api/bot-script.ts';
import { processTradingTalk, type TradingTalkRequestBody } from './api/trading-talk.ts';
import { processTradeAnalyze, type TradeAnalyzeRequestBody } from './api/trade-analyze.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/trade-lens-bot.js', (req, res) => {
    try {
      handleServeProtectedBotScript(req, res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to serve bot script.';
      res.status(500).json({ error: msg });
    }
  });

  app.all('/api/bot-script', async (req, res) => {
    try {
      await botScriptHandler(req, res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bot script endpoint error.';
      if (!res.headersSent) {
        res.status(500).json({ error: msg });
      }
    }
  });

  app.post('/api/trading-talk', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as TradingTalkRequestBody;
      const result = await processTradingTalk(body);
      res.status(result.status).json(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Trading talk server error.';
      if (!res.headersSent) {
        res.status(500).json({ error: `[HTTP 500] ${msg}` });
      }
    }
  });

  app.post('/api/trade-analyze', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as TradeAnalyzeRequestBody;
      const result = await processTradeAnalyze(body);
      res.status(result.status).json(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Trade analyze server error.';
      if (!res.headersSent) {
        res.status(500).json({ error: `[HTTP 500] ${msg}` });
      }
    }
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status =
      errObj.type === 'entity.too.large' || errObj.status === 413 || errObj.statusCode === 413
        ? 413
        : errObj.status && errObj.status >= 400 && errObj.status < 600
        ? errObj.status
        : 500;
    const message =
      status === 413
        ? '[HTTP 413] Payload size too large. Reduce image or audio length.'
        : status === 400
        ? '[HTTP 400] Invalid JSON request body.'
        : `[HTTP ${status}] ${errObj.message || 'Internal server error'}`;
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  setupGeminiLiveWs(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TRADE LENS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TRADE LENS server:', err);
  process.exit(1);
});
