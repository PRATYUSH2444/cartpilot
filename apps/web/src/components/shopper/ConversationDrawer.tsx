import React, { useState } from 'react';
import {
  X,
  Plus,
  Search,
  MessageSquare,
  Package,
  MapPin,
  Shield,
  User,
  Trash2,
  Edit2,
  Leaf,
  Check,
} from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { Button } from '../ui';

interface ChatSessionItem {
  _id: string;
  title: string;
  updatedAt?: string;
}

interface ConversationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSessionItem[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onRenameSession: (id: string, newTitle: string) => void;
  onDeleteSession: (id: string) => void;
  onOpenOrders: () => void;
  onOpenAddresses: () => void;
  onOpenRules: () => void;
  onOpenAccount: () => void;
  activeOrdersCount?: number;
}

export const ConversationDrawer: React.FC<ConversationDrawerProps> = ({
  isOpen,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onDeleteSession,
  onOpenOrders,
  onOpenAddresses,
  onOpenRules,
  onOpenAccount,
  activeOrdersCount = 0,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const [searchQuery, setSearchQuery] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!isOpen) return null;

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const now = new Date();
  const todayStr = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = yesterday.toDateString();

  const todaySessions: ChatSessionItem[] = [];
  const yesterdaySessions: ChatSessionItem[] = [];
  const olderSessions: ChatSessionItem[] = [];

  filteredSessions.forEach((s) => {
    if (!s.updatedAt) {
      todaySessions.push(s);
      return;
    }
    const d = new Date(s.updatedAt);
    if (d.toDateString() === todayStr) {
      todaySessions.push(s);
    } else if (d.toDateString() === yesterdayStr) {
      yesterdaySessions.push(s);
    } else {
      olderSessions.push(s);
    }
  });

  const renderGroup = (label: string, items: ChatSessionItem[], allowEdit: boolean) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <span className="text-xs font-semibold text-[--mut] px-2.5 block">{label}</span>
        {items.map((s) => (
          <div
            key={s._id}
            className={`w-full min-h-[44px] flex items-center justify-between gap-1 px-3 py-2 rounded-[--r-md] text-left text-xs transition-colors group cursor-pointer ${
              s._id === activeSessionId
                ? 'bg-[--brand-soft] text-[--brand] font-semibold'
                : 'text-[--ink] hover:bg-[--surface-2]'
            }`}
            onClick={() => {
              if (editingSessionId === s._id) return;
              onSelectSession(s._id);
              onClose();
            }}
          >
            {allowEdit && editingSessionId === s._id ? (
              <form
                className="flex items-center gap-1.5 w-full"
                onClick={(e) => e.stopPropagation()}
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = editingTitle.trim();
                  if (trimmed && trimmed !== s.title) {
                    onRenameSession(s._id, trimmed);
                  }
                  setEditingSessionId(null);
                }}
              >
                <input
                  type="text"
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  autoFocus
                  className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-[--r-sm] bg-[--bg] border border-[--line] text-xs text-[--ink] focus:outline-none focus:border-[--brand]"
                />
                <button
                  type="submit"
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[--brand] cursor-pointer"
                  aria-label="Save title"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSessionId(null)}
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                  aria-label="Cancel rename"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-2.5 truncate min-w-0 flex-1">
                  <MessageSquare className="w-4 h-4 shrink-0 text-[--mut]" />
                  <span className="truncate">{s.title}</span>
                </div>
                {allowEdit && (
                  <div
                    className={`flex items-center gap-1 transition-opacity ${
                      confirmDeleteId === s._id
                        ? 'opacity-100'
                        : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {confirmDeleteId === s._id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSession(s._id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded-[--r-sm] bg-[--danger] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-[--r-sm] text-[11px] font-semibold text-[--mut] hover:text-[--ink] cursor-pointer"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setEditingSessionId(s._id);
                            setEditingTitle(s.title);
                          }}
                          className="p-1.5 text-[--mut] hover:text-[--ink] cursor-pointer"
                          aria-label="Rename conversation"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s._id)}
                          className="p-1.5 text-[--mut] hover:text-[--danger] cursor-pointer"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex"
        role="dialog"
        aria-modal="true"
        aria-label="Chat history"
      >
        <div className="fixed inset-0 bg-black/65" onClick={onClose} />

        <div className="relative w-[85%] max-w-[340px] h-full bg-[--surface] border-r border-[--line] flex flex-col z-10 shadow-[--shadow-lg]">
          {/* Header */}
          <div className="p-4 border-b border-[--line] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-[--r-md] bg-[--brand] flex items-center justify-center text-[--on-brand]">
                <Leaf className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-[--ink] leading-tight">CartPilot</h2>
                <p className="text-xs text-[--mut]">AI assistant</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] text-[--mut] hover:text-[--ink] rounded-full hover:bg-[--surface-2] flex items-center justify-center cursor-pointer"
              aria-label="Close drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-3 border-b border-[--line]">
            <Button
              fullWidth
              className="w-full"
              onClick={() => {
                onNewChat();
                onClose();
              }}
            >
              <Plus className="w-4 h-4" />
              <span>New chat</span>
            </Button>
          </div>

          <div className="px-3 py-2.5 border-b border-[--line]">
            <div className="relative">
              <Search className="w-4 h-4 text-[--mut] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search conversations"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[40px] pl-9 pr-3 rounded-[--r-sm] bg-[--bg] border border-[--line] text-xs text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
            {renderGroup('Today', todaySessions, true)}
            {renderGroup('Yesterday', yesterdaySessions, false)}
            {renderGroup('Earlier', olderSessions, false)}

            {filteredSessions.length === 0 && (
              <p className="text-center text-[--mut] text-xs py-6">No chats yet</p>
            )}
          </div>

          <div className="border-t border-[--line] p-3 space-y-1 bg-[--bg]">
            <button
              type="button"
              onClick={() => {
                onOpenOrders();
                onClose();
              }}
              className="w-full min-h-[44px] flex items-center justify-between px-3 rounded-[--r-sm] text-left text-xs font-medium text-[--ink] hover:bg-[--surface] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Package className="w-4 h-4 text-[--brand]" />
                <span>Your orders</span>
              </div>
              {activeOrdersCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[--brand-soft] text-[--brand] font-semibold text-xs tabular-nums">
                  {activeOrdersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenAddresses();
                onClose();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-[--r-sm] text-left text-xs font-medium text-[--ink] hover:bg-[--surface] transition-colors cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[--brand]" />
              <span>Saved addresses</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenRules();
                onClose();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-[--r-sm] text-left text-xs font-medium text-[--ink] hover:bg-[--surface] transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4 text-[--brand]" />
              <span>Spending limits</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenAccount();
                onClose();
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-[--r-sm] text-left text-xs font-medium text-[--ink] hover:bg-[--surface] transition-colors cursor-pointer"
            >
              <User className="w-4 h-4 text-[--mut]" />
              <span>Account</span>
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
