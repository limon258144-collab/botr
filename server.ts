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
  app.use(express.json({ limit: '1mb' }));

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
    handleServeProtectedBotScript(req, res);
  });

  app.all('/api/bot-script', async (req, res) => {
    await botScriptHandler(req, res);
  });

  app.post('/api/trading-talk', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as TradingTalkRequestBody;
    const result = await processTradingTalk(body);
    res.status(result.status).json(result.body);
  });

  app.post('/api/trade-analyze', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as TradeAnalyzeRequestBody;
    const result = await processTradeAnalyze(body);
    res.status(result.status).json(result.body);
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
