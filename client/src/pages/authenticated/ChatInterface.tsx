import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
 } from "react";
import { Bell, BellOff, Search } from "lucide-react";
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/auth-context";
import { useWebSocket } from "../../hooks/useWebSocket";
import { useConversations } from "../../hooks/useConversations";
import { useRooms } from "../../hooks/useRooms";
import { useUnreadTitle } from "../../hooks/useUnreadTitle";
import { useMutedRooms } from "../../hooks/useMutedRooms";
import type { MentionPerson } from "../../utils/mentions";
import { fetchMentionPeople } from "../../utils/mentionSearch";
import { useMessageSearch } from "../../hooks/useMessageSearch";
import { useMessageNotifications } from "../../hooks/useMessageNotifications";
import { usePushSync } from "../../hooks/usePushSync";
import { unsubscribePush } from "../../utils/push";
import MessageInput from "../authenticated/MessageInput";
import MessageList from "../authenticated/MessageList";
import SearchPanel from "./SearchPanel";
import Sidebar from "./Sidebar";
import LoadingSpinner from "../../components/LoadingSpinner";
import { getLastRoom, saveLastRoom, clearLastRoom } from "../../utils/lastRoom";
import type { ChatMessage, ReplyPreview } from "../../types";

const DEFAULT_ROOM = "general";
const BUILT_IN_ROOMS = ["general", "tech", "random"];
const ROOM_ID = /^[A-Za-z0-9_-]{1,100}$/;

// A tapped push notification opens /relay?room=<id> when Relay wasn't open.
// Take the room out of the URL (so a refresh doesn't keep forcing it) and
// remember it, which makes the connect below start there.
function consumeRoomParam(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("room");
    if (room === null) return;
    if (ROOM_ID.test(room)) saveLastRoom(room);
    params.delete("room");
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
  } catch {
    // ignore: opening the right room is a convenience
  }
}

const NO_ROOM_STATE: Record<string, number> = {}; // stable default so effects don't re-run every render

function ChatInterface() {
  const navigate = useNavigate();
  const { logout, token } = useContext(AuthContext);
  useState(consumeRoomParam); // runs once, before the connect effect
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const [replyingTo, setReplyingTo] = useState<ReplyPreview | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [jumpRequest, setJumpRequest] = useState<{ id: string; nonce: number } | null>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  const handleLogout = () => {
    void unsubscribePush(token); // before logout: it still needs the token
    logout();
    navigate("/");
  };

  const {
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
    unreadRooms = NO_ROOM_STATE,
    readers,
    mentionRooms,
    roomActivity = NO_ROOM_STATE,
  } = useWebSocket();

  const {
    conversations,
    startConversation: handleStartConversation,
    deleteConversation: handleDeleteConversation,
    refreshConversations,
  } = useConversations(token, currentRoom, switchRoom, DEFAULT_ROOM);

  const {
    rooms: customRooms,
    loaded: roomsLoaded,
    createRoom,
    deleteRoom: handleDeleteRoom,
    refreshRooms,
  } = useRooms(token, currentRoom, switchRoom, DEFAULT_ROOM);

  // Someone made a room and wrote in it: the ping arrives before the room is in
  // our list, so fetch the list once for each such room (same idea as DMs below).
  const refreshedCustom = useRef(new Set<string>());
  useEffect(() => {
    for (const room of Object.keys(unreadRooms)) {
      if (room.startsWith("dm_") || BUILT_IN_ROOMS.includes(room)) continue;
      if (customRooms.some((r) => r.id === room) || refreshedCustom.current.has(room)) continue;
      refreshedCustom.current.add(room);
      void refreshRooms();
    }
  }, [unreadRooms, customRooms, refreshRooms]);

  // The room you're in was deleted (by its creator, from another window): go back to the default.
  useEffect(() => {
    if (!roomsLoaded || currentRoom.startsWith("dm_") || BUILT_IN_ROOMS.includes(currentRoom)) return;
    if (!customRooms.some((r) => r.id === currentRoom)) switchRoom(DEFAULT_ROOM);
  }, [roomsLoaded, customRooms, currentRoom, switchRoom]);

  // Remember the room once the server has confirmed we're in it.
  useEffect(() => {
    if (status !== "connected" || !currentUser) return;
    if (currentRoom === DEFAULT_ROOM) clearLastRoom();
    else saveLastRoom(currentRoom);
  }, [status, currentUser, currentRoom]);

  // Someone started a DM with you: the room pings us before it's in the DM
  // list, so fetch the list once for each such room.
  const refreshedRooms = useRef(new Set<string>());
  useEffect(() => {
    for (const room of Object.keys(unreadRooms)) {
      if (!room.startsWith("dm_")) continue;
      if (conversations.some((c) => c.roomId === room)) continue;
      if (refreshedRooms.current.has(room)) continue;
      refreshedRooms.current.add(room);
      refreshConversations?.();
    }
  }, [unreadRooms, conversations, refreshConversations]);

  const search = useMessageSearch(token, currentRoom);
  const loadedIds = useMemo(
    () => new Set(messages.flatMap((m) => (m.id ? [m.id] : []))),
    [messages]
  );
  const closeSearch = (refocus = true) => {
    setSearchOpen(false);
    if (refocus) searchButtonRef.current?.focus();
  };
  const pickSearchResult = (m: ChatMessage) => {
    if (!m.id || !loadedIds.has(m.id)) return; // older than the loaded history: nothing to scroll to
    setJumpRequest({ id: m.id, nonce: Date.now() });
    closeSearch(false);
  };

  const { muted: mutedRooms, isMuted, toggle: toggleMute } = useMutedRooms(token);
  // Muted chats don't show dots, count in the tab title or raise notifications.
  // The raw unreadRooms still feeds the room/DM discovery effects above.
  const visibleUnread = useMemo(() => {
    if (mutedRooms.size === 0) return unreadRooms;
    // A muted room stays quiet, except when someone @mentioned you in it.
    return Object.fromEntries(
      Object.entries(unreadRooms).filter(([room]) => !mutedRooms.has(room) || mentionRooms?.[room]),
    );
  }, [unreadRooms, mutedRooms, mentionRooms]);
  const hasUnread = Object.keys(visibleUnread).length > 0;
  useUnreadTitle(visibleUnread); // "(3) Relay" in the browser tab
  usePushSync(token);

  // A notification tapped while Relay is open in another tab/window.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; room?: unknown } | null;
      if (d?.type === "relay:open-room" && typeof d.room === "string" && ROOM_ID.test(d.room)) switchRoom(d.room);
    };
    const container = navigator.serviceWorker;
    container.addEventListener("message", onMessage);
    return () => container.removeEventListener("message", onMessage);
  }, [switchRoom]);

  useMessageNotifications({
    ready: status === "connected" && !!currentUser,
    unreadRooms: visibleUnread,
    messages,
    currentRoom,
    currentUserId: currentUser?.id,
    conversations,
    onOpenRoom: switchRoom,
  });

  // A reply target belongs to one room — drop it when the room changes.
  useEffect(() => {
    setReplyingTo(null);
  }, [currentRoom]);

  const handleReply = (msg: ChatMessage) => {
    if (!msg.id || !msg.username) return;
    setReplyingTo({
      id: msg.id,
      username: msg.username,
      text: msg.text,
      attachmentName: msg.attachment?.name,
    });
  };

  const isDM = currentRoom.startsWith("dm_");
  const dmPartner = isDM ? users.find((u) => u.id !== currentUser?.id) : null;
  // People you can @mention in a room: who is online now plus your DM contacts.
  // Not offered in a DM, where the other person is notified anyway.
  const mentionCandidates = useMemo<MentionPerson[] | undefined>(() => {
    if (isDM) return undefined;
    const byId = new Map<string, MentionPerson>();
    for (const c of conversations) {
      const o = c.otherUser;
      if (!o) continue;
      const name = `${o.firstName} ${o.lastName}`.trim().slice(0, 20);
      if (name) byId.set(o.id, { id: o.id, username: name });
    }
    for (const u of users) {
      if (u.id !== currentUser?.id && u.username) byId.set(u.id, { id: u.id, username: u.username });
    }
    return [...byId.values()];
  }, [isDM, conversations, users, currentUser?.id]);
  // Looks people up by name when you type @ (also finds people who are offline).
  const searchPeople = useCallback(
    (query: string, signal?: AbortSignal) => fetchMentionPeople(token, query, signal),
    [token],
  );
  const roomLabel = isDM ? (dmPartner?.username ?? "Direct Message") : `# ${currentRoom}`;

  // Auto-join using the logged-in user's name — no manual username entry
  useEffect(() => {
    if (status === "disconnected" && token) {
      // Back to the room you were in (refresh / reconnect), else the default.
      connect(token, getLastRoom() ?? DEFAULT_ROOM);
    }
  }, [status, token, connect, currentRoom, currentUser, users]);


  useEffect(() => {
  if (authError) {
    void unsubscribePush(token);
    logout();
    navigate("/");
  }
}, [authError, logout, navigate, token]);

  // Waiting on the auto-connect
  if (status !== "connected" || !currentUser) {
    return (
      <div className="h-dvh flex items-center justify-center bg-relay-bg">
        <LoadingSpinner />
      </div>
    );
  }
  // h-dvh, not h-screen: on phones 100vh is the height with the browser's
  // address bar hidden, so the page ends up taller than what's visible and
  // the header (with the logout button) can scroll out of view.
  return (
    <div className="h-dvh flex bg-relay-bg overflow-hidden">
      {/* Sidebar */}
      <Sidebar
        currentRoom={currentRoom}
        onlineCount={onlineCount}
        users={users}
        onSwitchRoom={(room) => {
          switchRoom(room);
          setSidebarOpen(false); // on phones the drawer gets out of the way once you've picked a chat
        }}
        currentUser={currentUser}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        onStartConversation={(userId) => {
          handleStartConversation(userId);
          setSidebarOpen(false);
        }}
        onDeleteConversation={handleDeleteConversation}
        unread={visibleUnread}
        muted={mutedRooms}
        activity={roomActivity}
        customRooms={customRooms}
        onCreateRoom={async (name) => {
          const problem = await createRoom(name);
          if (!problem) setSidebarOpen(false); // on phones the drawer gets out of the way
          return problem;
        }}
        onDeleteRoom={handleDeleteRoom}
      />

      {/* Chat area */}
      {/* inert while the mobile drawer is open: keeps Tab and screen readers inside it */}
      <main className="flex-1 flex flex-col min-w-0" inert={sidebarOpen && !isDesktop}>
        {/* Header */}
        <div className="bg-relay-surface border-b border-relay-border px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="relative md:hidden -m-2 p-2 rounded-lg text-relay-ink-subtle hover:text-relay-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-relay-ring"
            aria-label="Open menu"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
            {/* unread elsewhere: hint on the closed drawer button */}
            {hasUnread && (
              <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-relay-accent ring-2 ring-relay-bg" />
            )}
          </button>
          <div>
            <h2 className="text-relay-ink font-bold">{roomLabel}</h2>
            <p className="text-relay-ink-subtle text-xs">{onlineCount} online</p>
          </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleMute(currentRoom)}
              aria-label={isMuted(currentRoom) ? `Unmute ${roomLabel}` : `Mute ${roomLabel}`}
              aria-pressed={isMuted(currentRoom)}
              title={isMuted(currentRoom) ? "Unmute notifications" : "Mute notifications"}
              className="-m-2 p-2.5 rounded-lg text-relay-ink-subtle hover:text-relay-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-relay-ring"
            >
              {isMuted(currentRoom) ? <BellOff size={20} aria-hidden="true" /> : <Bell size={20} aria-hidden="true" />}
            </button>
            <button
              ref={searchButtonRef}
              type="button"
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
              aria-label="Search messages"
              aria-expanded={searchOpen}
              title="Search messages"
              className="-m-2 p-2.5 rounded-lg text-relay-ink-subtle hover:text-relay-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-relay-ring"
            >
              <Search size={20} aria-hidden="true" />
            </button>
            <span aria-hidden="true" className="w-2 h-2 bg-relay-online rounded-full animate-pulse motion-reduce:animate-none" />
            <span className="text-relay-online text-xs font-mono">
              WebSocket connected
            </span>
            <button
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="ml-2 text-relay-ink-subtle hover:text-relay-ink transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
            </button>
          </div>
        </div>

        {searchOpen && (
          <SearchPanel
            query={search.query}
            onQueryChange={search.setQuery}
            results={search.results}
            status={search.status}
            loadedIds={loadedIds}
            onPick={pickSearchResult}
            onClose={() => closeSearch()}
          />
        )}

        {/* Messages */}
        <MessageList
          messages={messages}
          currentUser={currentUser}
          typingUsers={typingUsers}
          onEditMessage={editMessage}     // NEW
          onDeleteMessage={deleteMessage} // NEW
          onToggleReaction={toggleReaction}
          onReply={handleReply}
          jumpRequest={jumpRequest}
          readers={readers}
        />

        {/* Input */}
        <MessageInput
          onSend={sendMessage}
          onTyping={sendTyping}
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
          mentionCandidates={mentionCandidates}
          searchPeople={isDM ? undefined : searchPeople}
        />
      </main>
    </div>
  );
}

export default ChatInterface;
