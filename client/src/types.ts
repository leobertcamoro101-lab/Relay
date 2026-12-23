export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface User {
  id: string;
  username: string;
}

export interface MessageAttachment {
  url: string;
  name: string;
  type: string; // MIME type, e.g. "image/png", "video/mp4", "application/pdf"
  size: number; // bytes
  // Pixel size of an image/video, supplied by the server at upload time. Used to
  // reserve the right space before the file loads. Absent for documents and for
  // messages sent before this existed — callers must handle both.
  width?: number;
  height?: number;
}

// Snapshot of the message a reply quotes (stored by the server with the reply).
export interface ReplyPreview {
  id: string;
  username: string;
  text: string;
  attachmentName?: string;
}

export interface ChatMessage {
  type?: 'MESSAGE' | 'SYSTEM';
  id?: string;
  userId?: string;
  username?: string;
  text: string;
  timestamp?: number;
  isMine?: boolean;
  edited?: boolean;
  attachment?: MessageAttachment;
  reactions?: Record<string, string[]>; // emoji -> ids of users who reacted
  replyTo?: ReplyPreview;
  mentions?: { userId: string; username: string }[]; // people @mentioned in the text
}

export interface TypingUser {
  userId: string;
  username: string;
}

export interface ConversationOtherUser {
  id: string;
  firstName: string;
  lastName: string;
  image?: string;
}

// A direct-message thread as returned by GET /api/conversations.
// otherUser is null when that participant's account no longer exists —
// the sidebar shows those as "Unknown user".
export interface ConversationSummary {
  roomId: string;
  otherUser: ConversationOtherUser | null;
}

// A user-created room as returned by GET /api/rooms. `mine` is true for the
// ones you created: only you can delete those.
export interface CustomRoom {
  id: string;
  mine: boolean;
}
