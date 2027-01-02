import React, { useState, useEffect, useCallback } from 'react';
import {
  Headphones,
  RefreshCw,
  Search,
  Plus,
  Trash2,
  Send,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Phone,
  User,
  Store,
  Clock,
  X,
  Download,
  MessageSquare,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { formatLocaleDate, formatLocaleDateTime } from '../../utils/shopperDisplay';

export interface SupportTicketItem {
  _id: string;
  ticketId: string;
  userId?: string;
  senderRole: 'CUSTOMER' | 'MERCHANT' | 'ADMIN' | 'GUEST';
  name: string;
  email: string;
  phone?: string;
  topic: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'EMAIL_SENT' | 'EMAIL_FAILED';
  adminReply?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  emailDelivered: boolean;
  emailProvider?: string;
  emailMessageId?: string;
  emailError?: string;
  createdAt: string;
  updatedAt: string;
}

interface TicketStats {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  closed: number;
  merchantCount: number;
  customerCount: number;
  byTopic: Record<string, number>;
}

interface AdminSupportTicketsViewProps {
  token: string | null;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  showBanner: (type: 'success' | 'error', message: string) => void;
  onTicketsCountChange?: (openCount: number) => void;
}

const TOPICS = [
  'Order & Delivery',
  'Payment & Wallet',
  'Item Quality',
  'General Question',
  'Rating & Feedback',
] as const;

const STATUS_BADGE: Record<string, string> = {
  OPEN: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  EMAIL_SENT: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
  EMAIL_FAILED: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
  IN_PROGRESS: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  CLOSED: 'bg-surface-2 text-mut border-line',
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: 'bg-surface-2 text-mut border-line',
  MEDIUM: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  HIGH: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  URGENT: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
};

export const AdminSupportTicketsView: React.FC<AdminSupportTicketsViewProps> = ({
  token,
  authFetch,
  showBanner,
  onTicketsCountChange,
}) => {
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [stats, setStats] = useState<TicketStats>({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
    merchantCount: 0,
    customerCount: 0,
    byTopic: {},
  });
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected Ticket Detail / Edit Modal
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>('IN_PROGRESS');
  const [editPriority, setEditPriority] = useState<string>('MEDIUM');
  const [editTopic, setEditTopic] = useState<string>('General Question');
  const [editReply, setEditReply] = useState<string>('');
  const [sendReplyEmail, setSendReplyEmail] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState(false);

  // Create Ticket Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'MERCHANT' | 'CUSTOMER'>('MERCHANT');
  const [newTopic, setNewTopic] = useState<string>('General Question');
  const [newPriority, setNewPriority] = useState<string>('MEDIUM');
  const [newMessage, setNewMessage] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  useScrollLock(Boolean(selectedTicket || isCreateOpen), {
    onEscape: () => {
      setSelectedTicket(null);
      setIsCreateOpen(false);
    },
  });

  const fetchTickets = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (topicFilter !== 'ALL') params.set('topic', topicFilter);
      if (roleFilter !== 'ALL') params.set('senderRole', roleFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await authFetch(`${API_BASE}/support/admin/tickets?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setTickets(d.data?.tickets || []);
        if (d.data?.stats) {
          setStats(d.data.stats);
          onTicketsCountChange?.(d.data.stats.open + d.data.stats.inProgress);
        }
      } else {
        showBanner('error', 'Failed to load support tickets');
      }
    } catch {
      showBanner('error', 'Network error loading support tickets');
    } finally {
      setIsLoading(false);
    }
  }, [
    token,
    authFetch,
    statusFilter,
    topicFilter,
    roleFilter,
    searchQuery,
    showBanner,
    onTicketsCountChange,
  ]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const openTicketModal = (ticket: SupportTicketItem) => {
    setSelectedTicket(ticket);
    setEditStatus(ticket.status);
    setEditPriority(ticket.priority || 'MEDIUM');
    setEditTopic(ticket.topic);
    setEditReply(ticket.adminReply || '');
    setSendReplyEmail(true);
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !token) return;
    setIsSaving(true);
    try {
      const res = await authFetch(`${API_BASE}/support/admin/tickets/${selectedTicket._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: editStatus,
          priority: editPriority,
          topic: editTopic,
          adminReply: editReply,
          sendEmail: sendReplyEmail && editReply.trim().length > 0,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const emailNote = data.data?.replyEmailSent
          ? ' & reply email sent via Resend!'
          : sendReplyEmail && editReply.trim().length > 0 && data.data?.replyEmailError
            ? ` (Email notice: ${data.data.replyEmailError})`
            : '';
        showBanner('success', `Ticket #${selectedTicket.ticketId} updated${emailNote}`);
        setSelectedTicket(null);
        fetchTickets();
      } else {
        showBanner('error', data.error?.message || 'Failed to update ticket');
      }
    } catch {
      showBanner('error', 'Network error updating ticket');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTicket = async (ticket: SupportTicketItem) => {
    if (!token) return;
    setConfirmDeleteId(null);
    try {
      const res = await authFetch(`${API_BASE}/support/admin/tickets/${ticket._id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showBanner('success', `Ticket #${ticket.ticketId} deleted`);
        if (selectedTicket?._id === ticket._id) setSelectedTicket(null);
        fetchTickets();
      } else {
        showBanner('error', 'Failed to delete ticket');
      }
    } catch {
      showBanner('error', 'Network error deleting ticket');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsCreating(true);
    try {
      const res = await authFetch(`${API_BASE}/support/admin/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          phone: newPhone,
          senderRole: newRole,
          topic: newTopic,
          priority: newPriority,
          message: newMessage,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showBanner('success', `Support ticket #${data.data?.ticketId} created`);
        setIsCreateOpen(false);
        setNewName('');
        setNewEmail('');
        setNewPhone('');
        setNewMessage('');
        fetchTickets();
      } else {
        showBanner('error', data.error?.message || 'Failed to create ticket');
      }
    } catch {
      showBanner('error', 'Network error creating ticket');
    } finally {
      setIsCreating(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Ticket ID',
      'Role',
      'Name',
      'Email',
      'Phone',
      'Topic',
      'Priority',
      'Status',
      'Message',
      'Admin Reply',
      'Created At',
    ];
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const rows = tickets.map((t) => [
      t.ticketId,
      t.senderRole,
      t.name,
      t.email,
      t.phone || '',
      t.topic,
      t.priority,
      t.status,
      t.message,
      t.adminReply || '',
      t.createdAt,
    ]);
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartcart-support-tickets-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    showBanner('success', `Exported ${tickets.length} support tickets (CSV)`);
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-xl bg-surface border border-line">
          <div className="text-[11px] font-mono uppercase text-mut">Total Tickets</div>
          <div className="text-2xl font-heading font-bold text-ink mt-1">{stats.total}</div>
          <div className="text-[11px] text-mut mt-0.5">All channels</div>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-line">
          <div className="text-[11px] font-mono uppercase text-amber-500">Open / Unresolved</div>
          <div className="text-2xl font-heading font-bold text-ink mt-1">{stats.open}</div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">Needs action</div>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-line">
          <div className="text-[11px] font-mono uppercase text-purple-500">In Progress</div>
          <div className="text-2xl font-heading font-bold text-ink mt-1">{stats.inProgress}</div>
          <div className="text-[11px] text-mut mt-0.5">Under review</div>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-line">
          <div className="text-[11px] font-mono uppercase text-emerald-500">Resolved</div>
          <div className="text-2xl font-heading font-bold text-ink mt-1">
            {stats.resolved + stats.closed}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">Completed</div>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-line col-span-2 md:col-span-1">
          <div className="text-[11px] font-mono uppercase text-mut">By Source</div>
          <div className="text-sm font-heading font-bold text-ink mt-2">
            {stats.merchantCount} Merchant • {stats.customerCount} Shopper
          </div>
          <div className="text-[11px] text-mut mt-1">Unified help desk</div>
        </div>
      </div>

      {/* Main Ticket Management Container */}
      <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-xs">
        {/* Toolbar */}
        <div className="p-5 border-b border-line space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-heading font-bold text-sm text-ink">
                  Help &amp; Support Ticket Command Desk
                </h3>
                <p className="text-xs text-mut">
                  Manage, categorize, reply via Resend email, and resolve Shopper &amp; Merchant
                  inquiries
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-mut absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, name, email..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-lg border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Ticket</span>
              </button>

              <button
                type="button"
                onClick={fetchTickets}
                disabled={isLoading}
                className="p-1.5 rounded-lg border border-line bg-surface-2 hover:bg-surface text-ink cursor-pointer"
                title="Refresh tickets"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Topic Categories + Role & Status Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTopicFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  topicFilter === 'ALL'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-surface-2 text-mut hover:text-ink'
                }`}
              >
                All Categories ({stats.total})
              </button>
              {TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopicFilter(t)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    topicFilter === t
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                      : 'bg-surface-2 text-mut hover:text-ink'
                  }`}
                >
                  {t} ({stats.byTopic[t] || 0})
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-line bg-surface-2 text-xs text-ink font-medium focus:outline-none"
              >
                <option value="ALL">All Roles</option>
                <option value="MERCHANT">Merchants Only</option>
                <option value="CUSTOMER">Shoppers Only</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-line bg-surface-2 text-xs text-ink font-medium focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN_ANY">Open / Needs Action</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tickets Table */}
        {isLoading && tickets.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-mut text-xs">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-500" />
            <span>Loading support tickets...</span>
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <MessageSquare className="w-9 h-9 text-mut mx-auto opacity-40" />
            <div className="text-sm font-bold text-ink">No Support Tickets Found</div>
            <p className="text-xs text-mut max-w-sm mx-auto">
              Inquiries submitted by Shoppers and Merchants via Help &amp; Support will appear here
              in real time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-mut uppercase font-mono text-[10px]">
                  <th className="py-3 px-4">Ticket ID</th>
                  <th className="py-3 px-4">Sender</th>
                  <th className="py-3 px-4">Category &amp; Message</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Email Dispatch</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tickets.map((t) => (
                  <tr key={t._id} className="hover:bg-surface-2/40 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 block">
                        #{t.ticketId}
                      </span>
                      <span className="text-[10px] text-mut flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        {formatLocaleDate(t.createdAt)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-ink">{t.name}</span>
                        <span
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                            t.senderRole === 'MERCHANT'
                              ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20'
                              : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                          }`}
                        >
                          {t.senderRole || 'CUSTOMER'}
                        </span>
                      </div>
                      <div className="text-[11px] text-mut mt-0.5">{t.email}</div>
                      {t.phone && <div className="text-[10px] text-mut font-mono">{t.phone}</div>}
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-xs">
                      <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-surface-2 border border-line text-ink mb-1">
                        {t.topic}
                      </span>
                      <p className="text-xs text-ink line-clamp-2">{t.message}</p>
                      {t.adminReply && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 line-clamp-1">
                          ↳ Reply: {t.adminReply}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                          PRIORITY_BADGE[t.priority || 'MEDIUM']
                        }`}
                      >
                        {t.priority || 'MEDIUM'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      {t.emailDelivered ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.emailProvider || 'resend'}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
                          title={t.emailError || 'Pending / Console'}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t.emailProvider || 'unconfigured'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                          STATUS_BADGE[t.status] || STATUS_BADGE.OPEN
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTicketModal(t)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 text-[11px] font-bold cursor-pointer"
                        >
                          Manage
                        </button>
                        {confirmDeleteId === t._id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteTicket(t)}
                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg border border-line text-mut hover:text-ink text-[10px] font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(t._id)}
                            className="p-1.5 rounded-lg text-mut hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete ticket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ticket Detail & Resolution Modal */}
      {selectedTicket && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedTicket(null);
            }}
          >
            <div
              className="bg-surface border border-line rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 border-b border-line flex items-center justify-between sticky top-0 bg-surface/95 backdrop-blur-md z-10">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                      #{selectedTicket.ticketId}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                        STATUS_BADGE[selectedTicket.status] || STATUS_BADGE.OPEN
                      }`}
                    >
                      {selectedTicket.status}
                    </span>
                  </div>
                  <p className="text-xs text-mut mt-0.5">
                    Submitted {formatLocaleDateTime(selectedTicket.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  className="p-1.5 rounded-xl text-mut hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
                  title="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleUpdateTicket} className="p-5 space-y-5">
                {/* Sender Metadata */}
                <div className="p-4 rounded-xl bg-surface-2 border border-line grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    {selectedTicket.senderRole === 'MERCHANT' ? (
                      <Store className="w-4 h-4 text-purple-500 shrink-0" />
                    ) : (
                      <User className="w-4 h-4 text-blue-500 shrink-0" />
                    )}
                    <div>
                      <div className="text-[10px] text-mut uppercase">
                        Sender ({selectedTicket.senderRole})
                      </div>
                      <div className="font-bold text-ink">{selectedTicket.name}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] text-mut uppercase">Email</div>
                      <div className="font-mono text-ink truncate">{selectedTicket.email}</div>
                    </div>
                  </div>
                  {selectedTicket.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-teal-500 shrink-0" />
                      <div>
                        <div className="text-[10px] text-mut uppercase">Phone</div>
                        <div className="font-mono text-ink">{selectedTicket.phone}</div>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-[10px] text-mut uppercase">User / Message ID</div>
                    <div className="font-mono text-[11px] text-mut truncate">
                      {selectedTicket.userId || 'Guest'} •{' '}
                      {selectedTicket.emailMessageId || 'No Resend ID'}
                    </div>
                  </div>
                </div>

                {/* Original Inquiry */}
                <div>
                  <div className="text-[11px] font-mono uppercase text-mut mb-1.5">
                    Original Inquiry
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-2 border border-line text-xs text-ink whitespace-pre-wrap leading-relaxed">
                    {selectedTicket.message}
                  </div>
                </div>

                {selectedTicket.emailError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Carrier Delivery Diagnostic ({selectedTicket.emailProvider || 'email'}):
                      </div>
                      <div className="text-[11px] mt-0.5 leading-relaxed">
                        {selectedTicket.emailError}
                      </div>
                    </div>
                  </div>
                )}

                {/* CRUD Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Priority</label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Category</label>
                    <select
                      value={editTopic}
                      onChange={(e) => setEditTopic(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      {TOPICS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Official Admin Reply / Resolution Note
                  </label>
                  <textarea
                    rows={4}
                    value={editReply}
                    onChange={(e) => setEditReply(e.target.value)}
                    placeholder="Write your official resolution or reply to the merchant/shopper..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500 resize-none"
                  />
                  <label className="mt-2 inline-flex items-center gap-2 text-xs text-mut cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendReplyEmail}
                      onChange={(e) => setSendReplyEmail(e.target.checked)}
                      className="accent-emerald-600 rounded"
                    />
                    <span>
                      Dispatch this reply to <strong>{selectedTicket.email}</strong> via Email
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-line">
                  <button
                    type="button"
                    onClick={() => handleDeleteTicket(selectedTicket)}
                    className="px-3.5 py-2 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Ticket</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(null)}
                      className="px-4 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-surface-2 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Save & Update Ticket'}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Create Ticket Modal */}
      {isCreateOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsCreateOpen(false);
            }}
          >
            <div
              className="bg-surface border border-line rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden p-6 space-y-4 animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h3 className="font-heading font-bold text-sm text-ink">Create Support Ticket</h3>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="p-1.5 rounded-xl text-mut hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
                  title="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleCreateTicket} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Sender Name</label>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ramesh Patel"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Sender Email
                    </label>
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="merchant@example.com"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Role</label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as 'MERCHANT' | 'CUSTOMER')}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      <option value="MERCHANT">MERCHANT</option>
                      <option value="CUSTOMER">CUSTOMER</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Category</label>
                    <select
                      value={newTopic}
                      onChange={(e) => setNewTopic(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      {TOPICS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Priority</label>
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Phone (optional)
                  </label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+91..."
                    className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Inquiry / Description
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-line text-xs font-semibold text-ink cursor-pointer hover:bg-surface-2 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreating}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 hover:bg-emerald-700 transition-colors"
                  >
                    {isCreating ? 'Creating...' : 'Create Ticket'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
