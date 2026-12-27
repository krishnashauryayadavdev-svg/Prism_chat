export type ModelId = 'gemini-2.5-flash' | 'gemini-helium' | 'gemini-3.5-flash-lite';

export type AttachmentMode = 'text' | 'inline' | 'fileApi';

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  mode: AttachmentMode;
  previewUrl?: string;
  textContent?: string;
  fileUri?: string;
  fileName?: string;
}

export interface InlineAttachmentPayload {
  name: string;
  mimeType: string;
  mode: AttachmentMode;
  data?: string;
  textContent?: string;
  fileUri?: string;
}

export interface GroundingSource {
  url: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachments?: AttachmentMeta[];
  sources?: GroundingSource[];
  searchQueries?: string[];
  retrievedUrls?: string[];
  error?: string;
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  model: ModelId;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface AppSettings {
  model: ModelId;
  systemInstruction: string;
  webGroundingDefault: boolean;
}

export interface ServerMessagePayload {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachments?: InlineAttachmentPayload[];
}
