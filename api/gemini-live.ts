import type { IncomingMessage } from 'http';
import type { Server as HttpServer } from 'http';
import { GoogleGenAI, type LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildTradingSystemInstruction,
  TRADING_TOOL_DECLARATIONS,
  type TradingCurrentStateContext,
  type TradingTalkTradeContext
} from './trading-talk.ts';

interface ToolResponseItem {
  id?: string;
  name: string;
  response: Record<string, unknown>;
}

interface LiveClientPayload {
  type?: string;
  apiKey?: string;
  lang?: 'bn' | 'en';
  lastTrade?: TradingTalkTradeContext | null;
  currentState?: TradingCurrentStateContext | null;
  audio?: string;
  text?: string;
  responses?: ToolResponseItem[];
}

type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;

export function setupGeminiLiveWs(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    const rawUrl = req.url || '';
    const pathname = rawUrl.split('?')[0];
    if (pathname !== '/ws/gemini-live') {
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: LiveSessionHandle | null = null;
    let isClosed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
      try {
        clientWs.send(JSON.stringify(payload));
      } catch {
        // Ignore socket write errors on disconnect
      }
    };

    const closeAll = () => {
      if (isClosed) return;
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore Live close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);

    clientWs.on('message', async (rawData) => {
      if (isClosed) return;

      let msg: LiveClientPayload = {};
      try {
        msg = JSON.parse(rawData.toString()) as LiveClientPayload;
      } catch {
        sendJson({ type: 'error', error: 'Invalid WebSocket message format.' });
        return;
      }

      if (msg.type === 'start') {
        if (liveSession) {
          try {
            liveSession.close();
          } catch {
            // Ignore previous session close error
          }
          liveSession = null;
        }

        const lang: 'bn' | 'en' = msg.lang === 'en' ? 'en' : 'bn';
        const rawKeyInput = typeof msg.apiKey === 'string' ? msg.apiKey : '';
        const userKey = rawKeyInput
          .replace(/[\u200B-\u200D\uFEFF]/g, '')
          .trim()
          .replace(/^['"`]+|['"`]+$/g, '')
          .trim();
        if (!userKey || userKey === 'MY_GEMINI_API_KEY' || userKey.length < 16 || /\s/.test(userKey)) {
          sendJson({
            type: 'error',
            error:
              lang === 'en'
                ? 'Please enter and confirm your own Gemini API Key in the bot panel.'
                : 'বটের প্যানেলে আপনার নিজের সঠিক Gemini API Key দিয়ে Confirm করুন।'
          });
          return;
        }

        try {
          const ai = new GoogleGenAI({
            apiKey: userKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build'
              }
            }
          });

          const session = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } }
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: TRADING_TOOL_DECLARATIONS }],
              systemInstruction: buildTradingSystemInstruction(
                lang,
                msg.lastTrade,
                msg.currentState
              )
            },
            callbacks: {
              onopen: () => {
                sendJson({ type: 'ready' });
              },
              onmessage: (message: LiveServerMessage) => {
                const toolCalls = message.toolCall?.functionCalls;
                if (toolCalls && toolCalls.length > 0) {
                  sendJson({
                    type: 'toolCall',
                    calls: toolCalls
                      .filter((c) => c && typeof c.name === 'string')
                      .map((c) => ({
                        id: c.id,
                        name: c.name as string,
                        args: (c.args && typeof c.args === 'object' ? c.args : {}) as Record<
                          string,
                          unknown
                        >
                      }))
                  });
                }

                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({
                    type: 'inputTranscript',
                    text: content.inputTranscription.text
                  });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({
                    type: 'outputTranscript',
                    text: content.outputTranscription.text
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({
                      type: 'audio',
                      data: part.inlineData.data
                    });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  sendJson({ type: 'turnComplete' });
                }
              },
              onerror: (err: unknown) => {
                const errMsg =
                  err instanceof Error
                    ? err.message
                    : typeof err === 'object' && err && 'message' in err
                    ? String((err as { message?: unknown }).message)
                    : 'Gemini Live সংযোগে সমস্যা হয়েছে।';
                sendJson({ type: 'error', error: errMsg });
              },
              onclose: () => {
                sendJson({ type: 'closed' });
              }
            }
          });

          if (isClosed) {
            try {
              session.close();
            } catch {
              // Ignore
            }
            return;
          }

          liveSession = session;
          sendJson({ type: 'ready' });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          sendJson({
            type: 'error',
            error: errMsg || 'Gemini Live চালু করা যায়নি।'
          });
        }
        return;
      }

      if (msg.type === 'toolResponse' && Array.isArray(msg.responses) && liveSession) {
        try {
          liveSession.sendToolResponse({
            functionResponses: msg.responses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response || {}
            }))
          });
        } catch {
          // Ignore transient sendToolResponse errors
        }
        return;
      }

      if (msg.type === 'audio' && typeof msg.audio === 'string' && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' }
          });
        } catch {
          // Ignore transient send error
        }
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim() && liveSession) {
        try {
          liveSession.sendRealtimeInput({ text: msg.text.trim() });
        } catch {
          // Ignore transient text send error
        }
        return;
      }

      if (msg.type === 'stop') {
        closeAll();
      }
    });
  });
}
