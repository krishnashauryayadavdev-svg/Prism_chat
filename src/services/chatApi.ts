import type {
  AttachmentMeta,
  GroundingSource,
  InlineAttachmentPayload,
  ModelId,
  ServerMessagePayload,
} from '../types';

const INLINE_MAX_BYTES = 4 * 1024 * 1024; // 4 MB threshold

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'jsx',
  'mjs',
  'ts',
  'tsx',
  'py',
  'java',
  'c',
  'cpp',
  'h',
  'hpp',
  'go',
  'rs',
  'rb',
  'php',
  'sh',
  'sql',
  'log',
  'ini',
  'toml',
  'env',
]);

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function isTextLikeFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript'
  ) {
    return true;
  }
  return TEXT_EXTENSIONS.has(getExtension(file.name));
}

function inferMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const ext = getExtension(file.name);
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
    mp3: 'audio/mp3',
    wav: 'audio/wav',
  };
  return map[ext] || file.type || 'application/octet-stream';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface PreparedAttachment {
  meta: AttachmentMeta;
  payload: InlineAttachmentPayload;
}

export async function prepareAttachment(
  file: File,
  onStatus?: (status: string) => void
): Promise<PreparedAttachment> {
  // 1. Text / Code files -> inline text payload
  if (isTextLikeFile(file)) {
    onStatus?.(`Reading ${file.name}...`);
    const textContent = await file.text();
    const id = crypto.randomUUID();
    return {
      meta: {
        id,
        name: file.name,
        mimeType: 'text/plain',
        size: file.size,
        mode: 'text',
        textContent,
      },
      payload: {
        name: file.name,
        mimeType: 'text/plain',
        mode: 'text',
        textContent,
      },
    };
  }

  const mimeType = inferMimeType(file);
  const isVideoOrAudio = mimeType.startsWith('video/') || mimeType.startsWith('audio/');
  const shouldUseFileApi = isVideoOrAudio || file.size > INLINE_MAX_BYTES;

  // 2. Small images & small PDFs -> inline base64
  if (!shouldUseFileApi) {
    onStatus?.(`Preparing ${file.name}...`);
    const base64 = await readFileAsBase64(file);
    const id = crypto.randomUUID();
    return {
      meta: {
        id,
        name: file.name,
        mimeType,
        size: file.size,
        mode: 'inline',
        previewUrl: mimeType.startsWith('image/')
          ? `data:${mimeType};base64,${base64}`
          : undefined,
      },
      payload: {
        name: file.name,
        mimeType,
        mode: 'inline',
        data: base64,
      },
    };
  }

  // 3. Videos, audio & large files -> server-side Gemini File API
  onStatus?.(`Uploading ${file.name} to File API...`);
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  const data = (await response.json().catch(() => ({}))) as {
    name?: string;
    mimeType?: string;
    size?: number;
    fileUri?: string;
    fileName?: string;
    error?: string;
  };

  if (!response.ok || !data.fileUri) {
    throw new Error(data.error || `Failed to upload ${file.name}.`);
  }

  return {
    meta: {
      id: crypto.randomUUID(),
      name: data.name || file.name,
      mimeType: data.mimeType || mimeType,
      size: data.size ?? file.size,
      mode: 'fileApi',
      fileUri: data.fileUri,
      fileName: data.fileName,
    },
    payload: {
      name: data.name || file.name,
      mimeType: data.mimeType || mimeType,
      mode: 'fileApi',
      fileUri: data.fileUri,
    },
  };
}

export interface StreamChatParams {
  messages: ServerMessagePayload[];
  model: ModelId;
  systemInstruction: string;
  enableSearchGrounding: boolean;
  abortSignal: AbortSignal;
  onDelta: (chunk: string) => void;
  onMeta: (meta: {
    sources: GroundingSource[];
    searchQueries: string[];
    retrievedUrls: string[];
  }) => void;
}

export async function streamChat(params: StreamChatParams): Promise<void> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: params.messages,
      model: params.model,
      systemInstruction: params.systemInstruction,
      enableSearchGrounding: params.enableSearchGrounding,
    }),
    signal: params.abortSignal,
  });

  if (!response.ok) {
    const errData = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Request failed with status ${response.status}.`);
  }

  if (!response.body) {
    throw new Error('Server returned an empty response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const dataLine = frame
        .split('\n')
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;

      const jsonStr = dataLine.slice(6).trim();
      if (!jsonStr) continue;

      let event: Record<string, unknown>;
      try {
        event = JSON.parse(jsonStr) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (event.type === 'delta' && typeof event.text === 'string') {
        params.onDelta(event.text);
      } else if (event.type === 'meta') {
        params.onMeta({
          sources: Array.isArray(event.sources)
            ? (event.sources as GroundingSource[])
            : [],
          searchQueries: Array.isArray(event.searchQueries)
            ? (event.searchQueries as string[])
            : [],
          retrievedUrls: Array.isArray(event.retrievedUrls)
            ? (event.retrievedUrls as string[])
            : [],
        });
      } else if (event.type === 'error') {
        throw new Error(
          typeof event.message === 'string'
            ? event.message
            : 'Gemini returned an unexpected error.'
        );
      }
    }
  }
}

export async function checkServerHealth(): Promise<{ ok: boolean; hasApiKey: boolean }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false, hasApiKey: false };
    return (await res.json()) as { ok: boolean; hasApiKey: boolean };
  } catch {
    return { ok: false, hasApiKey: false };
  }
}
