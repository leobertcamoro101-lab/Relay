import { useState, useCallback, useRef, useEffect } from 'react';
import { Trash2, X, MoreVertical, Plus, BellOff } from 'lucide-react';
import type { User, ConversationSummary, CustomRoom } from '../../types';
import AccountMenu from './AccountMenu';
import ConfirmDialog from '../../components/ConfirmDialog';
import CreateRoomDialog from '../../components/CreateRoomDialog';
import UserSearch from './UserSearch';
import { useClickOutside } from '../../hooks/useClickOutside';
import { useMenuKeyboard } from '../../hooks/useMenuKeyboard';
import { useIsDesktop } from '../../hooks/useIsDesktop';

// Visible keyboard focus for plain buttons (WCAG 2.4.7).
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-relay-ring';

const ROOMS = ['general', 'tech', 'random'];

// Touch screens have no hover. There, a conversation's "⋮" shows for the open
// conversation, or after pressing and holding a row (tapping a row opens it).
const canHover = () =>
  typeof window === 'undefined' || !window.matchMedia || !window.matchMedia('(hover: none)').matches;
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10; // finger drift that cancels a press (it's a scroll)

interface SidebarProps {
  currentRoom: string;
  onlineCount: number;
  users: User[];
  onSwitchRoom: (room: string) => void;
  currentUser: User | null;
  isOpen: boolean;
  onClose: () => void;
  conversations: ConversationSummary[];
  onStartConversation: (userId: string) => void;
  onDeleteConversation: (roomId: string) => void;
  unread?: Record<string, number>;   // room -> unread count (dot when > 0)
  muted?: ReadonlySet<string>;       // rooms / DMs the user muted: shown with a bell-off icon
  activity?: Record<string, number>; // room -> last message time (newest sorted first)
  customRooms?: CustomRoom[];        // rooms people created, listed after the built-in ones
  onCreateRoom?: (name: string) => Promise<string | null>; // omit to hide the "+" button
  onDeleteRoom?: (id: string) => void; // only offered for rooms you created
}

// Rooms / DMs with recent activity float to the top, newest first. Everything
// without activity keeps its original order below them (Array.sort is stable).
function byRecentActivity<T>(items: T[], getRoom: (item: T) => string, activity: Record<string, number>): T[] {
  return [...items].sort((a, b) => (activity[getRoom(b)] ?? 0) - (activity[getRoom(a)] ?? 0));
}

const UnreadDot = () => (
  <span
    role="img"
    aria-label="Unread messages"
    className="w-2 h-2 rounded-full bg-relay-accent shrink-0"
  />
);

const MutedIcon = () => (
  <BellOff size={14} role="img" aria-label="Muted" className="shrink-0 text-relay-ink-subtle" />
);

const conversationLabel = (conversation: ConversationSummary) =>
  conversation.otherUser
    ? `${conversation.otherUser.firstName} ${conversation.otherUser.lastName}`
    : 'Unknown user';

const Sidebar = ({
  currentRoom,
  onlineCount,
  users,
  onSwitchRoom,
  currentUser,
  isOpen,
  onClose,
  conversations,
  onStartConversation,
  onDeleteConversation,
  unread = {},
  muted,
  activity = {},
  customRooms = [],
  onCreateRoom,
  onDeleteRoom,
}: SidebarProps) => {
  // Which conversation's "⋮" menu is open, by roomId (or none). One shared
  // piece of state instead of a useState per row — see rules-of-hooks.
  const [openMenuRoomId, setOpenMenuRoomId] = useState<string | null>(null);
  const closeMenu = useCallback(() => setOpenMenuRoomId(null), []);
  const menuRef = useClickOutside(closeMenu);
  const {
    menuRef: menuKeysRef,
    triggerRef: menuTriggerRef,
    onKeyDown: onMenuKeyDown,
  } = useMenuKeyboard(openMenuRoomId !== null, closeMenu);

  // Deleting a conversation asks first, in an in-app dialog.
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary | null>(null);
  const deleteReturnFocusRef = useRef<HTMLElement | null>(null);

  // Creating and deleting rooms (the ones people made; the built-in three are fixed).
  const [createOpen, setCreateOpen] = useState(false);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingRoomDelete, setPendingRoomDelete] = useState<string | null>(null);
  const roomDeleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const customById = new Map(customRooms.map((r) => [r.id, r]));
  const allRooms = [...ROOMS, ...customRooms.map((r) => r.id)];

  // Touch: the row whose "⋮" is showing after a press-and-hold.
  const [heldRoomId, setHeldRoomId] = useState<string | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClick = useRef(false); // the click that ends a long press must not open the row
  const cancelPress = useCallback(() => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressStart.current = null;
  }, []);
  const startPress = (e: React.PointerEvent, roomId: string) => {
    suppressNextClick.current = false; // each new press starts clean
    // Real browsers always report pointerType; if one doesn't, fall back to
    // "is this a no-hover (touch) device" so long-press still works there.
    const isTouch = e.pointerType ? e.pointerType === 'touch' || e.pointerType === 'pen' : !canHover();
    if (!isTouch) return;
    cancelPress();
    pressStart.current = { x: e.clientX, y: e.clientY };
    pressTimer.current = setTimeout(() => {
      suppressNextClick.current = true;
      setHeldRoomId(roomId);
      pressTimer.current = null;
    }, LONG_PRESS_MS);
  };
  const movePress = (e: React.PointerEvent) => {
    const s = pressStart.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > LONG_PRESS_SLOP_PX) cancelPress();
  };
  useEffect(() => cancelPress, [cancelPress]);
  // Touching anywhere outside the held row hides its "⋮" again.
  useEffect(() => {
    if (heldRoomId === null) return;
    const onDown = (e: PointerEvent) => {
      const row = (e.target as HTMLElement).closest('[data-room-id]') as HTMLElement | null;
      if (row?.dataset.roomId !== heldRoomId) setHeldRoomId(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [heldRoomId]);

  // Below md the sidebar is a drawer. When closed it must be inert (it is only
  // slid off-screen, so its buttons would otherwise stay in the Tab order).
  // When open it behaves as a modal: Escape closes it, focus moves in, and
  // returns to whatever opened it.
  const isDesktop = useIsDesktop();
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerOpener = useRef<HTMLElement | null>(null);
  const modalOpen = isOpen && !isDesktop;
  useEffect(() => {
    if (!modalOpen) return;
    drawerOpener.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Escape closes the drawer, but not a menu or dialog open inside it.
      if (e.key === 'Escape' && !e.defaultPrevented && !drawerRef.current?.querySelector('[role="menu"], [role="alertdialog"]')) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const opener = drawerOpener.current;
      if (opener?.isConnected) opener.focus();
    };
  }, [modalOpen, onClose]);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        ref={drawerRef}
        inert={!isOpen && !isDesktop}
        role={isDesktop ? undefined : 'dialog'}
        aria-modal={modalOpen ? true : undefined}
        aria-label={isDesktop ? 'Rooms and conversations' : 'Menu'}
        className={`fixed md:static inset-y-0 left-0 z-40 w-56 bg-relay-surface border-r border-relay-border flex flex-col transform transition-transform md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* App name */}
        <div className="p-4 border-b border-relay-border flex items-center justify-between">
          <div>
            <h1 className="text-relay-ink font-bold"><span aria-hidden="true">💬</span> Relay</h1>
            <p className="text-relay-accent-text font-mono text-xs">WebSocket</p>
          </div>
          <button
            ref={closeButtonRef}
            onClick={onClose}
            className={`md:hidden -m-2 p-2.5 rounded-lg text-relay-ink-subtle hover:text-relay-ink transition-colors ${FOCUS_RING}`}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Rooms */}
          <div className="p-3">
            <div className="flex items-center justify-between mb-2 px-2">
              <p className="text-relay-ink-subtle text-xs uppercase tracking-widest">Rooms</p>
              {onCreateRoom && (
                <button
                  ref={createButtonRef}
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  aria-label="Create a room"
                  title="Create a room"
                  className={`-m-3 p-3.5 rounded-lg text-relay-ink-subtle hover:text-relay-ink hover:bg-relay-hover transition-colors ${FOCUS_RING}`}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            {byRecentActivity(allRooms, (r) => r, activity).map((room) => {
              const custom = customById.get(room);
              if (!custom) {
                return (
                  <button
                    key={room}
                    onClick={() => room !== currentRoom && onSwitchRoom(room)}
                    className={`w-full flex items-center gap-2 text-left px-3 py-2 rounded-xl text-sm transition-colors mb-1 ${
                      room === currentRoom
                        ? 'bg-relay-accent/12 text-relay-accent-text font-medium'
                        : 'text-relay-ink-muted hover:bg-relay-hover hover:text-relay-ink'
                    } ${unread[room] ? 'font-semibold text-relay-ink' : ''} ${FOCUS_RING}`}
                  >
                    <span className="flex-1 truncate"># {room}</span>
                    {unread[room] > 0 && <UnreadDot />}
                    {muted?.has(room) && <MutedIcon />}
                  </button>
                );
              }
              const isActive = room === currentRoom;
              return (
                <div
                  key={room}
                  className={`group flex items-center gap-1 rounded-xl mb-1 transition-colors ${
                    isActive ? 'bg-relay-accent/12' : 'hover:bg-relay-hover'
                  }`}
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => room !== currentRoom && onSwitchRoom(room)}
                    className={`flex-1 min-w-0 flex items-center gap-2 text-left px-3 py-2 rounded-xl text-sm ${
                      isActive ? 'text-relay-accent-text font-medium' : 'text-relay-ink-muted hover:text-relay-ink'
                    } ${unread[room] ? 'font-semibold text-relay-ink' : ''} ${FOCUS_RING}`}
                  >
                    <span className="flex-1 truncate"># {room}</span>
                    {unread[room] > 0 && <UnreadDot />}
                    {muted?.has(room) && <MutedIcon />}
                  </button>
                  {/* Only for rooms you made. sr-only (not display:none) when hidden: still reachable by keyboard and screen readers. */}
                  {custom.mine && onDeleteRoom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        roomDeleteReturnFocusRef.current = e.currentTarget;
                        setPendingRoomDelete(room);
                      }}
                      aria-label={`Delete room ${room}`}
                      title="Delete room"
                      className={`${!canHover() && isActive ? '' : 'sr-only'} group-hover:not-sr-only group-focus-within:not-sr-only mr-1 p-2.5 rounded-full text-relay-ink-subtle hover:text-relay-danger hover:bg-relay-danger-soft shrink-0 ${FOCUS_RING}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Direct messages */}
          <div className="p-3 border-t border-relay-border">
            <p className="text-relay-ink-subtle text-xs uppercase tracking-widest mb-2 px-2">
              Direct Messages
            </p>
            <UserSearch onSelectUser={onStartConversation} />
            {conversations.length === 0 && (
              <p className="text-relay-ink-subtle text-xs px-2">
                Search above, or click an online user below, to start a DM.
              </p>
            )}
            {byRecentActivity(conversations, (c) => c.roomId, activity).map((conversation) => {
              const label = conversationLabel(conversation);
              const isActive = conversation.roomId === currentRoom;
              const isMenuOpen = conversation.roomId === openMenuRoomId;
              // Visible: menu open, held (touch), or the open conversation on touch.
              const showOptions =
                isMenuOpen || heldRoomId === conversation.roomId || (!canHover() && isActive);
              return (
                <div
                  key={conversation.roomId}
                  data-room-id={conversation.roomId}
                  className={`group relative w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-colors mb-1 cursor-pointer ${
                    isActive
                      ? 'bg-relay-accent/12 text-relay-accent-text font-medium'
                      : 'text-relay-ink-muted hover:bg-relay-hover hover:text-relay-ink'
                  }`}
                  onClick={() => {
                    if (suppressNextClick.current) {
                      suppressNextClick.current = false; // end of a long press, not a tap
                      return;
                    }
                    onSwitchRoom(conversation.roomId);
                  }}
                  onPointerDown={(e) => startPress(e, conversation.roomId)}
                  onPointerMove={movePress}
                  onPointerUp={cancelPress}
                  onPointerCancel={cancelPress}
                  onPointerLeave={cancelPress}
                  onContextMenu={(e) => {
                    if (!canHover()) e.preventDefault(); // no browser long-press menu on touch
                  }}
                >
                  {/* Real button for keyboard/screen readers; its click bubbles to the row's onClick,
                      so mouse users can still click anywhere on the row. Not nested around the options button. */}
                  <button
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    className={`flex flex-1 min-w-0 items-center gap-2 text-left rounded-lg ${FOCUS_RING}`}
                  >
                    <span className={`truncate flex-1 ${!conversation.otherUser ? 'italic text-relay-ink-subtle' : ''} ${unread[conversation.roomId] ? 'font-semibold text-relay-ink' : ''}`}>
                      {label}
                    </span>
                    {unread[conversation.roomId] > 0 && <UnreadDot />}
                    {muted?.has(conversation.roomId) && <MutedIcon />}
                  </button>
                  {/* sr-only (not display:none) when hidden: stays reachable by keyboard and screen readers. */}
                  <div className={`flex items-center gap-1 ${showOptions ? '' : 'sr-only'} group-hover:not-sr-only group-focus-within:not-sr-only`}>
                    <div className="relative" ref={isMenuOpen ? menuRef : undefined}>
                      <button
                        ref={isMenuOpen ? menuTriggerRef : undefined}
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuRoomId(isMenuOpen ? null : conversation.roomId);
                        }}
                        title="Conversation options"
                        aria-label={`Options for ${label}`}
                        className={`p-2.5 -my-2 rounded-full text-relay-ink-subtle hover:text-relay-ink hover:bg-relay-hover shrink-0 ${FOCUS_RING}`}
                      >
                        <MoreVertical size={14} />
                      </button>
                      {isMenuOpen && (
                        <div
                          ref={menuKeysRef}
                          role="menu"
                          aria-label={`Actions for ${label}`}
                          onKeyDown={onMenuKeyDown}
                          className="absolute right-0 top-full mt-1 w-40 bg-relay-surface rounded-lg shadow-lg border border-relay-border py-1 z-10"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteReturnFocusRef.current = menuTriggerRef.current;
                              setOpenMenuRoomId(null);
                              setPendingDelete(conversation);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-relay-danger hover:bg-relay-danger-soft"
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Online users */}
          <div className="p-3 border-t border-relay-border">
            <p className="text-relay-ink-subtle text-xs uppercase tracking-widest mb-2 px-2">
              Online — {onlineCount}
            </p>
            {users.map((user) => {
              const isMe = user.id === currentUser?.id;
              const dm = conversations.find((c) => c.otherUser?.id === user.id);
              const hasUnread = !!dm && unread[dm.roomId] > 0;
              return (
                <div
                  key={user.id}
                  role={isMe ? undefined : 'button'}
                  tabIndex={isMe ? undefined : 0}
                  onClick={() => !isMe && onStartConversation(user.id)}
                  onKeyDown={(e) => {
                    if (isMe || e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onStartConversation(user.id);
                    }
                  }}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl ${
                    isMe ? '' : `cursor-pointer hover:bg-relay-hover ${FOCUS_RING}`
                  }`}
                  title={isMe ? undefined : `Message ${user.username}`}
                >
                  <span aria-hidden="true" className="w-2 h-2 bg-relay-online rounded-full shrink-0" />
                  <span className={`text-sm truncate ${
                    isMe ? 'text-relay-accent-text font-medium' : 'text-relay-ink-muted'
                  }`}>
                    {user.username}
                    {isMe && ' (you)'}
                  </span>
                  {hasUnread && <span className="ml-auto"><UnreadDot /></span>}
                </div>
              );
            })}
          </div>
        </div>

        {/* Current user */}
        <div className="p-4 border-t border-relay-border">
          <div className="flex items-center gap-2">
            <AccountMenu/>
            <span className="w-2 h-2 bg-relay-online rounded-full" />
            <span className="text-relay-ink text-sm font-medium truncate">
              {currentUser?.username}
            </span>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this conversation?"
        message={
          pendingDelete
            ? `Your conversation with ${conversationLabel(pendingDelete)} will be deleted. This can't be undone.`
            : undefined
        }
        confirmLabel="Delete"
        danger
        returnFocusRef={deleteReturnFocusRef}
        onConfirm={() => {
          if (pendingDelete) onDeleteConversation(pendingDelete.roomId);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />

      {onCreateRoom && (
        <CreateRoomDialog
          open={createOpen}
          onCreate={onCreateRoom}
          onCancel={() => setCreateOpen(false)}
          returnFocusRef={createButtonRef}
        />
      )}

      <ConfirmDialog
        open={pendingRoomDelete !== null}
        title={`Delete # ${pendingRoomDelete ?? ''}?`}
        message="The room, all its messages and their files will be deleted for everyone. This can't be undone."
        confirmLabel="Delete"
        danger
        returnFocusRef={roomDeleteReturnFocusRef}
        onConfirm={() => {
          if (pendingRoomDelete) onDeleteRoom?.(pendingRoomDelete);
          roomDeleteReturnFocusRef.current = createButtonRef.current; // the trash button is about to unmount
          setPendingRoomDelete(null);
        }}
        onCancel={() => setPendingRoomDelete(null)}
      />
    </>
  );
};

export default Sidebar;
