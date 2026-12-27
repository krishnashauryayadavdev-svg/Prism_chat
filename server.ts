import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 120_000;

const ALLOWED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-helium',
  'gemini-3.5-flash-lite',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, os.tmpdir()),
    filename: (_req, file, cb) => {
      const safeBase = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `prism_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeBase}`);
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Check your key in Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function inferMimeType(filename: string, providedType?: string): string {
  if (providedType && providedType !== 'application/octet-stream') {
    return providedType;
  }
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    pdf: 'application/pdf',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
  };
  return map[ext] || providedType || 'application/octet-stream';
}

function containsUrl(text: string): boolean {
  return /https?:\/\/[^\s]+/i.test(text);
}

function formatApiError(err: unknown): { status: number; message: string } {
  const anyErr = err as {
    status?: number;
    code?: number;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };
  const status = anyErr?.status || anyErr?.code || anyErr?.error?.code || 500;
  const rawMessage = anyErr?.error?.message || anyErr?.message || 'Unexpected Gemini API error.';

  if (
    status === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: status === 403 ? 403 : 400,
      message:
        'Gemini rejected the API key. Please check your key in the Settings > Secrets panel.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for this Gemini API key. Wait a moment or check your billing quota in Settings > Secrets.',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `Model or resource not found: ${rawMessage}`,
    };
  }
  return { status: typeof status === 'number' ? status : 500, message: rawMessage };
}

interface IncomingAttachment {
  name: string;
  mimeType: string;
  mode: 'text' | 'inline' | 'fileApi';
  data?: string;
  textContent?: string;
  fileUri?: string;
}

interface IncomingMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachments?: IncomingAttachment[];
}

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data?: string; uri?: string }
  | { type: 'document'; mime_type: string; data?: string; uri?: string }
  | { type: 'video'; mime_type: string; data?: string; uri?: string }
  | { type: 'audio'; mime_type: string; data?: string; uri?: string };

function buildAttachmentBlock(att: IncomingAttachment): InteractionContentBlock | null {
  if (att.mode === 'text' && typeof att.textContent === 'string') {
    return {
      type: 'text',
      text: `[Attached file: ${att.name}]\n\`\`\`\n${att.textContent}\n\`\`\``,
    };
  }

  const mimeType = inferMimeType(att.name, att.mimeType);
  const blockType: 'image' | 'document' | 'video' | 'audio' = mimeType.startsWith('image/')
    ? 'image'
    : mimeType.startsWith('video/')
      ? 'video'
      : mimeType.startsWith('audio/')
        ? 'audio'
        : 'document';

  if (att.mode === 'fileApi' && att.fileUri) {
    return { type: blockType, mime_type: mimeType, uri: att.fileUri };
  }
  if (att.mode === 'inline' && att.data) {
    return { type: blockType, mime_type: mimeType, data: att.data };
  }
  return null;
}

function extractGroundingMetadata(steps: unknown[] | undefined): {
  sources: Array<{ url: string; title: string }>;
  searchQueries: string[];
  retrievedUrls: string[];
} {
  const sourceMap = new Map<string, string>();
  const querySet = new Set<string>();
  const urlSet = new Set<string>();

  if (!Array.isArray(steps)) {
    return { sources: [], searchQueries: [], retrievedUrls: [] };
  }

  for (const rawStep of steps) {
    const step = rawStep as Record<string, unknown>;
    if (!step || typeof step !== 'object') continue;

    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const rawBlock of step.content) {
        const block = rawBlock as Record<string, unknown>;
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const rawAnn of block.annotations) {
            const ann = rawAnn as Record<string, unknown>;
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
              const title =
                typeof ann.title === 'string' && ann.title.trim()
                  ? ann.title.trim()
                  : safeHostname(ann.url);
              sourceMap.set(ann.url, title);
            }
          }
        }
      }
    }

    if (step.type === 'google_search_call') {
      const args = step.arguments as Record<string, unknown> | undefined;
      if (Array.isArray(args?.queries)) {
        for (const q of args.queries) {
          if (typeof q === 'string' && q.trim()) querySet.add(q.trim());
        }
      } else if (typeof args?.query === 'string' && args.query.trim()) {
        querySet.add(args.query.trim());
      }
    }

    if (step.type === 'google_search_result' && Array.isArray(step.result)) {
      for (const rawItem of step.result) {
        const item = rawItem as Record<string, unknown>;
        if (typeof item?.url === 'string' && item.url) {
          const title =
            typeof item.title === 'string' && item.title.trim()
              ? item.title.trim()
              : safeHostname(item.url);
          if (!sourceMap.has(item.url)) {
            sourceMap.set(item.url, title);
          }
        }
      }
    }

    if (step.type === 'url_context_result' && Array.isArray(step.result)) {
      for (const rawItem of step.result) {
        const item = rawItem as Record<string, unknown>;
        if (typeof item?.url === 'string' && item.url) {
          urlSet.add(item.url);
          if (!sourceMap.has(item.url)) {
            sourceMap.set(item.url, safeHostname(item.url));
          }
        }
      }
    }

    if (step.type === 'url_context_call') {
      const args = step.arguments as Record<string, unknown> | undefined;
      if (Array.isArray(args?.urls)) {
        for (const u of args.urls) {
          if (typeof u === 'string' && u.trim()) urlSet.add(u.trim());
        }
      }
    }
  }

  return {
    sources: Array.from(sourceMap.entries()).map(([url, title]) => ({ url, title })),
    searchQueries: Array.from(querySet),
    retrievedUrls: Array.from(urlSet),
  };
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  app.post('/api/upload', upload.single('file'), async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const mimeType = inferMimeType(file.originalname, file.mimetype);

      const uploaded = await ai.files.upload({
        file: file.path,
        config: {
          mimeType,
          displayName: file.originalname,
        },
      });

      let current = uploaded;
      const deadline = Date.now() + POLL_TIMEOUT_MS;

      while (current.state === 'PROCESSING') {
        if (Date.now() > deadline) {
          throw new Error(`Timed out waiting for Gemini to process ${file.originalname}.`);
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        if (!current.name) {
          throw new Error('Uploaded file did not return a valid resource name.');
        }
        current = await ai.files.get({ name: current.name });
      }

      if (current.state === 'FAILED') {
        throw new Error(`Gemini failed to process ${file.originalname}.`);
      }

      if (!current.uri) {
        throw new Error(`Gemini did not return a file URI for ${file.originalname}.`);
      }

      res.json({
        name: file.originalname,
        mimeType: current.mimeType || mimeType,
        size: file.size,
        fileUri: current.uri,
        fileName: current.name,
        mode: 'fileApi',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      fs.promises.unlink(file.path).catch(() => {});
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: IncomingMessage[];
      model?: string;
      systemInstruction?: string;
      enableSearchGrounding?: boolean;
    };

    const messages = Array.isArray(body?.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'Conversation messages cannot be empty.' });
      return;
    }

    const requestedModel =
      typeof body.model === 'string' && ALLOWED_MODELS.has(body.model)
        ? body.model
        : 'gemini-2.5-flash';
    const enableSearchGrounding = body.enableSearchGrounding !== false;
    const systemInstruction =
      typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    let clientAborted = false;
    req.on('close', () => {
      clientAborted = true;
    });

    try {
      const ai = getGeminiClient();

      const inputSteps = messages.map((msg) => {
        const content: InteractionContentBlock[] = [];
        if (Array.isArray(msg.attachments)) {
          for (const att of msg.attachments) {
            const block = buildAttachmentBlock(att);
            if (block) content.push(block);
          }
        }
        if (msg.text?.trim()) {
          content.push({ type: 'text', text: msg.text });
        }
        if (content.length === 0) {
          content.push({ type: 'text', text: ' ' });
        }

        return {
          type: msg.role === 'model' ? 'model_output' : 'user_input',
          content,
        };
      });

      const lastUserText =
        [...messages].reverse().find((m) => m.role === 'user')?.text || '';
      const hasUrls = containsUrl(lastUserText);

      const tools: Array<{ type: 'google_search' | 'url_context' }> = [];
      if (enableSearchGrounding) {
        tools.push({ type: 'google_search' });
        if (hasUrls) {
          tools.push({ type: 'url_context' });
        }
      }

      const requestPayload: Record<string, unknown> = {
        model: requestedModel,
        input: inputSteps,
        stream: true,
        store: false,
      };
      if (systemInstruction) {
        requestPayload.system_instruction = systemInstruction;
      }
      if (tools.length > 0) {
        requestPayload.tools = tools;
      }

      const stream = (await ai.interactions.create(
        requestPayload as unknown as Parameters<typeof ai.interactions.create>[0]
      )) as unknown as AsyncIterable<Record<string, unknown>>;

      const collectedSources = new Map<string, string>();
      const collectedQueries = new Set<string>();
      const collectedUrls = new Set<string>();

      for await (const event of stream) {
        if (clientAborted) break;

        const eventType = event.event_type;
        if (eventType === 'step.delta') {
          const delta = event.delta as Record<string, unknown> | undefined;
          if (delta?.type === 'text' && typeof delta.text === 'string' && delta.text) {
            sendEvent({ type: 'delta', text: delta.text });
          }
          if (Array.isArray(delta?.annotations)) {
            for (const rawAnn of delta.annotations) {
              const ann = rawAnn as Record<string, unknown>;
              if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
                collectedSources.set(
                  ann.url,
                  typeof ann.title === 'string' && ann.title.trim()
                    ? ann.title.trim()
                    : safeHostname(ann.url)
                );
              }
            }
          }
        } else if (eventType === 'interaction.completed') {
          const interaction = event.interaction as { steps?: unknown[] } | undefined;
          const extracted = extractGroundingMetadata(interaction?.steps);
          for (const s of extracted.sources) collectedSources.set(s.url, s.title);
          for (const q of extracted.searchQueries) collectedQueries.add(q);
          for (const u of extracted.retrievedUrls) collectedUrls.add(u);
        }
      }

      if (!clientAborted) {
        if (
          collectedSources.size > 0 ||
          collectedQueries.size > 0 ||
          collectedUrls.size > 0
        ) {
          sendEvent({
            type: 'meta',
            sources: Array.from(collectedSources.entries()).map(([url, title]) => ({
              url,
              title,
            })),
            searchQueries: Array.from(collectedQueries),
            retrievedUrls: Array.from(collectedUrls),
          });
        }
        sendEvent({ type: 'done' });
      }
    } catch (err) {
      const formatted = formatApiError(err);
      sendEvent({ type: 'error', message: formatted.message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prism Chat server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
