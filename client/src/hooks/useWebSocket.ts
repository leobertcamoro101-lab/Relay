// ============================================
// LESSON 1: WebSocket in React — custom hook
//
// The browser has a built-in WebSocket API:
//   const ws = new WebSocket('ws://localhost:8080');
//   ws.onopen    → connection established
//   ws.onmessage → received data from server
//   ws.onclose   → connection closed
//   ws.onerror   → connection error
//   ws.send()    → send data to server
//
// We wrap this in a custom hook to make it
// reusable and React-friendly.
// ============================================
import { parseReaders, type Reader } from "../utils/receipts";
import { useState, useEffect, useRef, useCallback } from "react";
import { clearLastRoom } from "../utils/lastRoom";
import type { ChatMessage, ConnectionStatus, MessageAttachment, TypingUser, User } from "../types";

// const WS_URL = "ws://localhost:8080"; // commented because of deploy (change)
const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:8080";

interface ServerMessage {
  type:
    | "WELCOME"
    | "MESSAGE"
    | "USER_JOINED"
    | "USER_LEFT"
    | "TYPING"
    | "ROOM_SWITCHED"
    | "MESSAGE_EDITED"   // NEW
    | "REACTIONS_UPDATED"
    | "MESSAGE_DELETED"   // NEW
    | "UNREAD"
    | "READ_RECEIPTS";
  userId?: string;
  username?: string;
  room?: string;
  users?: User[];
  messages?: ChatMessage[];   // NEW
  onlineCount?: number;
  isTyping?: boolean;
  timestamp?: number;
  [key: string]: unknown;
}

export const useWebSocket = () => {
  const wsRef = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentRoom, setCurrentRoom] = useState("general");
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  // room -> number of messages received while you were elsewhere (drives the
  // sidebar dot), and room -> time of its latest message (drives sidebar order).
  // Session-only: not persisted, so a page refresh starts clean.
  const [unreadRooms, setUnreadRooms] = useState<Record<string, number>>({});
  const [roomActivity, setRoomActivity] = useState<Record<string, number>>({});
  // Who has seen this room's messages (read receipts). Empty until the server says.
  const [readers, setReaders] = useState<Reader[]>([]);
  // Rooms with an unread message that @mentions you (a muted room still shows a dot for these).
  const [mentionRooms, setMentionRooms] = useState<Record<string, true>>({});
  const roomRef = useRef("general"); // current room, readable inside the socket handler
  const typingTimeouts = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {},
  );

  // ============================================
  // CONNECT: Open WebSocket connection
  // ============================================
  const [authError, setAuthError] = useState(false);
  const connect = useCallback((token: string, room: string) => {
  // Close existing connection if any
  if (wsRef.current) wsRef.current.close();

  setStatus("connecting");
  setMessages([]);

  // Create WebSocket connection
  const ws = new WebSocket(WS_URL);
  wsRef.current = ws;

  ws.onopen = () => {
    if (wsRef.current !== ws) return; // a newer connection already replaced this one
    setStatus("connected");
    ws.send(JSON.stringify({ type: "JOIN", token, room, hidden: document.hidden, receipts: true }));
  };

  ws.onmessage = (event: MessageEvent) => {
    if (wsRef.current !== ws) return;
    const data = JSON.parse(event.data) as ServerMessage;

    switch (data.type) {
      case "WELCOME":
        setCurrentUser({ id: data.userId!, username: data.username! });
        setCurrentRoom(data.room!);
        roomRef.current = data.room!;
        setUsers(data.users || []);
        setOnlineCount(data.onlineCount || 0);
        setMessages(data.messages || []);
        // A fresh connection starts as "visible" on the server; say so if it isn't.
        if (document.hidden) ws.send(JSON.stringify({ type: "VISIBILITY", visible: false }));
        // Saved unread state (from the server's read markers): replaces the
        // dots and merges room activity (newest wins) so the sidebar is sorted
        // from the first render, even after a refresh or on another device.
        setUnreadRooms({ ...((data.unread as Record<string, number> | undefined) ?? {}) });
        setMentionRooms(
          Object.fromEntries(((data.mentions as string[] | undefined) ?? []).map((r) => [r, true] as const)),
        );
        setRoomActivity((prev) => {
          const next = { ...prev };
          for (const [room, at] of Object.entries((data.activity as Record<string, number> | undefined) ?? {})) {
            next[room] = Math.max(next[room] ?? 0, at);
          }
          return next;
        });
        break;

      case "MESSAGE": {
        setMessages((prev) => [...prev, data as unknown as ChatMessage]);
        // Keep the room you're talking in at the top of the sidebar too.
        const room = roomRef.current;
        const at = typeof data.timestamp === "number" ? data.timestamp : Date.now();
        setRoomActivity((prev) => ({ ...prev, [room]: at }));
        break;
      }

      case "UNREAD": {
        const room = data.room as string | undefined;
        // The open room only counts as unread while the tab is hidden.
        if (!room || (room === roomRef.current && !document.hidden)) break;
        const at = typeof data.timestamp === "number" ? data.timestamp : Date.now();
        setUnreadRooms((prev) => ({ ...prev, [room]: (prev[room] ?? 0) + 1 }));
        setRoomActivity((prev) => ({ ...prev, [room]: at }));
        if (data.mention === true) setMentionRooms((prev) => ({ ...prev, [room]: true }));
        break;
      }

      case "READ_RECEIPTS":
        // A receipt for a room you've since left can arrive late: ignore it.
        if (data.room === roomRef.current) setReaders(parseReaders(data.readers));
        break;

      case "USER_JOINED":
        setUsers(data.users || []);
        setOnlineCount(data.onlineCount || 0);
        setMessages((prev) => [
          ...prev,
          { type: "SYSTEM", text: `${data.username} joined the room`, timestamp: data.timestamp },
        ]);
        break;

      case "USER_LEFT":
        setUsers(data.users || []);
        setOnlineCount(data.onlineCount || 0);
        setTypingUsers((prev) => prev.filter((u) => u.userId !== data.userId));
        setMessages((prev) => [
          ...prev,
          { type: "SYSTEM", text: `${data.username} left the room`, timestamp: data.timestamp },
        ]);
        break;

      case "TYPING":
        if (data.isTyping) {
          setTypingUsers((prev) => {
            if (prev.find((u) => u.userId === data.userId)) return prev;
            return [...prev, { userId: data.userId!, username: data.username! }];
          });
          clearTimeout(typingTimeouts.current[data.userId!]);
          typingTimeouts.current[data.userId!] = setTimeout(() => {
            setTypingUsers((prev) => prev.filter((u) => u.userId !== data.userId));
          }, 3000);
        } else {
          setTypingUsers((prev) => prev.filter((u) => u.userId !== data.userId));
        }
        break;

      case "ROOM_SWITCHED":
        setCurrentRoom(data.room!);
        roomRef.current = data.room!;
        // opening a room reads it
        setUnreadRooms((prev) => {
          if (!(data.room! in prev)) return prev;
          const rest = { ...prev };
          delete rest[data.room!];
          return rest;
        });
        setMentionRooms((prev) => {
          if (!(data.room! in prev)) return prev;
          const rest = { ...prev };
          delete rest[data.room!];
          return rest;
        });
        setUsers(data.users || []);
        setOnlineCount(data.onlineCount || 0);
        setMessages(data.messages || []);
        setTypingUsers([]);
        setReaders([]);
        break;

      case "MESSAGE_EDITED":
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== data.id) return m;
            const next = { ...m, text: data.text as string, edited: true };
            // Server always sends the post-edit attachment (null = removed).
            if ("attachment" in data) {
              next.attachment = (data.attachment as MessageAttachment | null) ?? undefined;
            }
            return next;
          })
        );
        break;

      case "REACTIONS_UPDATED":
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.id
              ? { ...m, reactions: (data.reactions as Record<string, string[]>) ?? {} }
              : m
          )
        );
        break;

      case "MESSAGE_DELETED":
        setMessages((prev) => prev.filter((m) => m.id !== data.id));
        break;
    }
  };

  ws.onclose = (event) => {
    if (wsRef.current !== ws) return; // stale socket — a newer one is already active, ignore
    setStatus("disconnected");
    setCurrentUser(null);
    if (event.code === 4001) {
      setAuthError(true);
    }
    // 4001 = bad login, 4003 = not allowed in that room. Either way a remembered
    // room can't be trusted, so forget it and the next connect uses the default.
    if (event.code === 4001 || event.code === 4003) {
      clearLastRoom();
    }
  };

  ws.onerror = () => {
    if (wsRef.current !== ws) return;
    setStatus("disconnected");
  };
}, []);

  // ============================================
  // SEND MESSAGE
  // ============================================
  // attachment is optional — a plain text message omits it entirely, so the
  // wire payload shape for existing text-only messages doesn't change.
  // replyTo is the id of the message being replied to; the server validates it
  // and attaches the quoted snapshot.
  const sendMessage = useCallback((text: string, attachment?: MessageAttachment, replyTo?: string, mentions?: string[]) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "MESSAGE", text, attachment, replyTo, mentions }));
    }
  }, []);

  // ============================================
  // SEND TYPING INDICATOR
  // ============================================
  const sendTyping = useCallback((isTyping: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "TYPING", isTyping }));
    }
  }, []);

  // ============================================
  // SWITCH ROOM
  // ============================================
  const switchRoom = useCallback((room: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "SWITCH_ROOM", room }));
    }
  }, []);

  // ============================================
  // EDIT / DELETE MESSAGE
  // ============================================
  // attachment: undefined = leave as is, null = remove, object = replace.
  const editMessage = useCallback(
    (id: string, text: string, attachment?: MessageAttachment | null) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "EDIT_MESSAGE",
          id,
          text,
          ...(attachment !== undefined ? { attachment } : {}),
        })
      );
    }
  }, []);

  const toggleReaction = useCallback((id: string, emoji: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "TOGGLE_REACTION", id, emoji }));
    }
  }, []);

  const deleteMessage = useCallback((id: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "DELETE_MESSAGE", id }));
    }
  }, []);

  // Tell the server when the tab is hidden/shown, and clear the open room's dot
  // as soon as you come back to it.
  useEffect(() => {
    const onVisibility = () => {
      const visible = !document.hidden;
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "VISIBILITY", visible }));
      }
      if (visible) {
        const room = roomRef.current;
        setUnreadRooms((prev) => {
          if (!prev[room]) return prev;
          const next = { ...prev };
          delete next[room];
          return next;
        });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return {
    status,
    messages,
    users,
    onlineCount,
    currentUser,
    currentRoom,
    typingUsers,
    connect,
    sendMessage,
    sendTyping,
    switchRoom,
    authError,
    editMessage,     // NEW
    deleteMessage,   // NEW
    toggleReaction,
    unreadRooms,
    roomActivity,
    readers,
    mentionRooms,
  };
};
