import { useState, useCallback, useRef, useEffect } from 'react';
import { Trash2, X, MoreVertical } from 'lucide-react';
import type { User, ConversationSummary } from '../../types';
import AccountMenu from './AccountMenu';
import ConfirmDialog from '../../components/ConfirmDialog';
import UserSearch from './UserSearch';
import { useClickOutside } from '../../hooks/useClickOutside';
import { useMenuKeyboard } from '../../hooks/useMenuKeyboard';

const ROOMS = ['general', 'tech', 'random'];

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
  activity?: Record<string, number>; // room -> last message time (newest sorted first)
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
  activity = {},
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
  // The row's "⋮" button is display:none until the row is hovered or has focus
  // (see the `hidden group-hover:flex …` classes below), and a display:none
  // element can't take focus. After the dialog closes the pointer is no longer
  // over the row, so keep that row's button displayed until the dialog's
  // focus-return has run; once focused, :focus-within keeps it visible.
  const [revealRoomId, setRevealRoomId] = useState<string | null>(null);
  useEffect(() => {
    if (pendingDelete === null && revealRoomId !== null) setRevealRoomId(null);
  }, [pendingDelete, revealRoomId]);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={onClose}
        />
      )}

      <div
        className={`fixed md:static inset-y-0 left-0 z-40 w-56 bg-relay-surface border-r border-relay-border flex flex-col transform transition-transform md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* App name */}
        <div className="p-4 border-b border-relay-border flex items-center justify-between">
          <div>
            <h1 className="text-relay-ink font-bold"><span aria-hidden="true">💬</span> Relay</h1>
            <p className="text-relay-accent-ink font-mono text-xs">WebSocket</p>
          </div>
          <button
            onClick={onClose}
            className="md:hidden text-relay-ink-subtle hover:text-relay-ink transition-colors"
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Rooms */}
          <div className="p-3">
            <p className="text-relay-ink-subtle text-xs uppercase tracking-widest mb-2 px-2">Rooms</p>
            {byRecentActivity(ROOMS, (r) => r, activity).map((room) => (
              <button
                key={room}
                onClick={() => room !== currentRoom && onSwitchRoom(room)}
                className={`w-full flex items-center gap-2 text-left px-3 py-2 rounded-xl text-sm transition-colors mb-1 ${
                  room === currentRoom
                    ? 'bg-relay-accent/12 text-relay-accent-ink font-medium'
                    : 'text-relay-ink-muted hover:bg-relay-hover hover:text-relay-ink'
                } ${unread[room] ? 'font-semibold text-relay-ink' : ''}`}
              >
                <span className="flex-1 truncate"># {room}</span>
                {unread[room] > 0 && <UnreadDot />}
              </button>
            ))}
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
              return (
                <div
                  key={conversation.roomId}
                  className={`group w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-colors mb-1 cursor-pointer ${
                    isActive
                      ? 'bg-relay-accent/12 text-relay-accent-ink font-medium'
                      : 'text-relay-ink-muted hover:bg-relay-hover hover:text-relay-ink'
                  }`}
                  onClick={() => onSwitchRoom(conversation.roomId)}
                >
                  {/* Real button for keyboard/screen readers; its click bubbles to the row's onClick,
                      so mouse users can still click anywhere on the row. Not nested around the options button. */}
                  <button
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    className="flex flex-1 min-w-0 items-center gap-2 text-left rounded-lg"
                  >
                    <span className={`truncate flex-1 ${!conversation.otherUser ? 'italic text-relay-ink-subtle' : ''} ${unread[conversation.roomId] ? 'font-semibold text-relay-ink' : ''}`}>
                      {label}
                    </span>
                    {unread[conversation.roomId] > 0 && <UnreadDot />}
                  </button>
                  <div className={`${isMenuOpen || revealRoomId === conversation.roomId ? 'flex' : 'hidden'} group-hover:flex group-focus-within:flex [@media(hover:none)]:flex items-center gap-1`}>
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
                        className="p-1 rounded-full text-relay-ink-subtle hover:text-relay-ink hover:bg-relay-hover shrink-0"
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
                              setRevealRoomId(conversation.roomId);
                              setPendingDelete(conversation);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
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
                    isMe ? '' : 'cursor-pointer hover:bg-relay-hover'
                  }`}
                  title={isMe ? undefined : `Message ${user.username}`}
                >
                  <span aria-hidden="true" className="w-2 h-2 bg-relay-online rounded-full shrink-0" />
                  <span className={`text-sm truncate ${
                    isMe ? 'text-relay-accent-ink font-medium' : 'text-relay-ink-muted'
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
      </div>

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
    </>
  );
};

export default Sidebar;
