import { ReactNode } from 'react';

export enum MessageAuthor {
  USER = 'user',
  AI = 'ai',
  SYSTEM = 'system',
}

export interface GroundingSource {
  uri: string;
  title: string;
}

export enum ChatMessageType {
  TEXT = 'text',
  IMAGE = 'image',
  VIDEO = 'video',
}

export interface ChatMessage {
  author: MessageAuthor;
  type: ChatMessageType;
  content: string; // For text, the text itself. For image/video, the data URL or object URL.
  sources?: GroundingSource[];
}

export interface SavedChatSession {
    id: string;
    title: string;
    modeId: string;
    history: ChatMessage[];
    timestamp: number;
}

export interface Mode {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  modelInfo: string;
  placeholder: string;
  acceptsUpload?: boolean;
  isPremium?: boolean;
}

export interface User {
    username: string;
}