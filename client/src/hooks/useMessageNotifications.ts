import { useEffect, useRef } from "react";
import { isEnabled, showNotification } from "../utils/notifications";
import type { ChatMessage, ConversationSummary } from "../types";

interface Args {
  ready: boolean; // connected and signed in
  unreadRooms: Record<string, number>;
  messages: ChatMessage[]; // the open room's messages
  currentRoom: string;
  currentUserId?: string;
  conversations: ConversationSummary[];
  onOpenRoom: (room: string) => void;
}

const clip = (text: string, max = 100) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

// Shows a browser notification when someone writes to you while this tab is
// hidden. The server sends every such message as an "unread" ping, so a rise in
// a room's unread count is the signal. Only the open room's text is on hand, so
// other rooms get a generic "New message".
export function useMessageNotifications({
  ready,
  unreadRooms,
  messages,
  currentRoom,
  currentUserId,
  conversations,
  onOpenRoom,
}: Args): void {
  // Counts as of the last look. null until the first look after connecting, so
  // the unread state loaded on join (old messages) never triggers anything.
  const previous = useRef<Record<string, number> | null>(null);
  // Always the latest values, without re-running the effect for them.
  const latest = useRef({ messages, currentRoom, currentUserId, conversations, onOpenRoom });
  latest.current = { messages, currentRoom, currentUserId, conversations, onOpenRoom };

  useEffect(() => {
    if (!ready) {
      previous.current = null;
      return;
    }
    const before = previous.current;
    previous.current = unreadRooms;
    if (!before || !document.hidden || !isEnabled()) return;

    const { messages, currentRoom, currentUserId, conversations, onOpenRoom } = latest.current;
    for (const [room, count] of Object.entries(unreadRooms)) {
      if (count <= (before[room] ?? 0)) continue;

      const partner = conversations.find((c) => c.roomId === room)?.otherUser;
      const partnerName = partner ? `${partner.firstName} ${partner.lastName}`.trim() : "Direct message";
      const isDM = room.startsWith("dm_");
      let title = isDM ? partnerName : `# ${room}`;
      let body = "New message";

      if (room === currentRoom) {
        const last = [...messages].reverse().find((m) => m.type !== "SYSTEM" && m.userId !== currentUserId);
        if (last) {
          const what = last.text || (last.attachment ? `📎 ${last.attachment.name}` : "");
          if (isDM) title = last.username ?? title;
          body = clip(isDM ? what : `${last.username ?? "Someone"}: ${what}`);
        }
      }
      showNotification(title, { body, tag: room, onClick: () => onOpenRoom(room) });
    }
  }, [ready, unreadRooms]);
}
