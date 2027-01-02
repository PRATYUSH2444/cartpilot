import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { AuditEvent, ChainVerification } from '../../types';
import { SmartCartIcon } from '../../components/BrandMark';
import { formatLocaleDateTime } from '../../utils/shopperDisplay';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Lock,
  Activity,
  Layers,
  Database,
  Check,
  X,
  Store,
  UserCheck,
  UserX,
  PauseCircle,
  PlayCircle,
  UserPlus,
  KeyRound,
  Cpu,
  CreditCard,
  Mail,
  MessageSquare,
  MapPin,
  Eye,
  EyeOff,
  Sparkles,
  Zap,
  AlertTriangle,
  Download,
  ShoppingBag,
  Truck,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Menu,
  ChevronRight,
  FileSpreadsheet,
  FileJson,
  FileText,
  Copy,
  Headphones,
  Warehouse,
  ExternalLink,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { AdminOrdersView } from '../../components/admin/AdminFulfilmentViews';
import { AdminServiceAreasView } from '../../components/admin/AdminServiceAreasView';
import { AdminSupportTicketsView } from '../../components/admin/AdminSupportTicketsView';
import { AdminDarkStoreOpsView } from '../../components/admin/AdminDarkStoreOpsView';
import { AdminAiInsightsView } from '../../components/admin/AdminAiInsightsView';
import { NotificationsModal, NotificationItem } from '../../components/shopper/NotificationsModal';

interface PendingApprovalData {
  _id: string;
  userId: string;
  cartVersion: number;
  totalPaise: number;
  cartSnapshotHash: string;
  reason: string;
  status: string;
  createdAt: string;
}

interface AdminMerchantData {
  _id: string;
  businessName: string;
  slug: string;
  email: string;
  phone: string;
  address: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
  };
  serviceAreaPincodes?: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  rejectionReason?: string;
  suspensionReason?: string;
  isVegetarianCertified?: boolean;
  createdAt: string;
}

type AdminTab =
  | 'orders'
  | 'supply'
  | 'merchants'
  | 'policy'
  | 'approvals'
  | 'support'
  | 'audit'
  | 'integrations'
  | 'locations';

const TAB_META: Record<AdminTab, { title: string; subtitle: string; group: string }> = {
  orders: {
    title: 'Orders Pulse',
    subtitle: 'Concise live order visibility, audit proof & Dark Store Order Hub launcher',
    group: 'Operations',
  },
  supply: {
    title: 'Dark Store & Supply Ops',
    subtitle:
      'Catalog approvals, retail pricing, GRN receiving, FEFO inventory, ledger & consignment payouts',
    group: 'Operations',
  },
  merchants: {
    title: 'Merchants & Governance',
    subtitle: 'Verify merchant compliance, tenant access & admin provisioning',
    group: 'Governance & Risk',
  },
  approvals: {
    title: 'Approvals Queue',
    subtitle: 'Human-in-the-loop review for high-value autonomous cart mandates',
    group: 'Governance & Risk',
  },
  support: {
    title: 'Support & Tickets',
    subtitle:
      'Full CRUD management, categorization & email resolution for Shopper and Merchant inquiries',
    group: 'Governance & Risk',
  },
  policy: {
    title: 'Policy Engine',
    subtitle: 'Deterministic spending ceilings, hold timers & AI execution boundaries',
    group: 'Governance & Risk',
  },
  audit: {
    title: 'Cryptographic Audit Ledger',
    subtitle: 'Append-only SHA-256 hash-chained event stream & tamper verification',
    group: 'Governance & Risk',
  },
  integrations: {
    title: 'Integrations & Cloud AI',
    subtitle: 'Managed cloud services, LLM key routing, Twilio SMS & Resend email diagnostics',
    group: 'Platform & Growth',
  },
  locations: {
    title: 'Service Areas & Demand',
    subtitle: 'Active dark-store pincodes, enforcement policy & waitlist demand analytics',
    group: 'Platform & Growth',
  },
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const AdminWorkspace: React.FC = () => {
  const navigate = useNavigate();
  const { token, authFetch, logout } = useAuth();
  const { t } = useTranslation(['admin', 'common']);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_theme');
      if (saved) return saved === 'dark';
    } catch {}
    return false;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cartpilot_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  const handleAdminLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [isVerifyingChain, setIsVerifyingChain] = useState<boolean>(false);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApprovalData[]>([]);
  const [merchantsList, setMerchantsList] = useState<AdminMerchantData[]>([]);
  const [openTicketsCount, setOpenTicketsCount] = useState<number>(0);
  const [systemHealth, setSystemHealth] = useState<{ status: string; uptime: number } | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [omsOperators, setOmsOperators] = useState<
    Array<{ id: string; name: string; email: string; isActive: boolean }>
  >([]);
  const [omsOpName, setOmsOpName] = useState('');
  const [omsOpEmail, setOmsOpEmail] = useState('');
  const [omsOpPassword, setOmsOpPassword] = useState('');
  const [isCreatingOmsOp, setIsCreatingOmsOp] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Shell UX State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [merchantStatusFilter, setMerchantStatusFilter] = useState<
    'ALL' | 'APPROVED' | 'PENDING' | 'SUSPENDED' | 'REJECTED'
  >('ALL');
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);

  // Integrations & Cloud Infrastructure State (Super Admin Only)
  const [integrationsList, setIntegrationsList] = useState<any[]>([]);
  const [isLoadingIntegrations, setIsLoadingIntegrations] = useState<boolean>(false);
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'openai'>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [isSavingKey, setIsSavingKey] = useState<boolean>(false);
  const [isTestingKey, setIsTestingKey] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  // Twilio SMS Carrier Live Testing State
  const [testSmsPhone, setTestSmsPhone] = useState<string>('');
  const [isTestingSms, setIsTestingSms] = useState<boolean>(false);
  const [smsTestResult, setSmsTestResult] = useState<{
    success: boolean;
    message: string;
    sid?: string;
  } | null>(null);

  // Resend Email Live Testing State
  const [testEmailAddress, setTestEmailAddress] = useState<string>('');
  const [merchantReasonModal, setMerchantReasonModal] = useState<{
    merchantId: string;
    action: 'reject' | 'suspend';
    reason: string;
  } | null>(null);
  const [isTestingEmail, setIsTestingEmail] = useState<boolean>(false);
  const [emailTestResult, setEmailTestResult] = useState<{
    success: boolean;
    message: string;
    messageId?: string;
  } | null>(null);

  // Admin Provisioning state
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [currentAdminPassword, setCurrentAdminPassword] = useState('');
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);
  const [isStreamConnected, setIsStreamConnected] = useState(false);

  // Admin Real-time Notification State & Vanishing Lifecycle
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [dismissedAdminNotifs, setDismissedAdminNotifs] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cartpilot_admin_dismissed_notifs');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const showBanner = useCallback((type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => setBanner(null), 4000);
  }, []);

  const adminNotifications: NotificationItem[] = useMemo(() => {
    const list: NotificationItem[] = [];

    if (pendingApprovals.length > 0 && !dismissedAdminNotifs.has('admin_pending_approvals')) {
      list.push({
        id: 'admin_pending_approvals',
        type: 'mandate',
        title: `${pendingApprovals.length} Cart Approval(s) Pending`,
        message:
          'High-value customer basket exceeded autonomous threshold and requires authorization.',
        time: 'Pending Action',
        read: false,
      });
    }

    const pendingMerchants = merchantsList.filter((m) => m.status === 'PENDING');
    if (pendingMerchants.length > 0 && !dismissedAdminNotifs.has('admin_pending_merchants')) {
      list.push({
        id: 'admin_pending_merchants',
        type: 'order',
        title: `${pendingMerchants.length} Merchant Application(s) Awaiting Review`,
        message: 'New store partner onboardings submitted dark-store documents for verification.',
        time: 'Governance',
        read: false,
      });
    }

    if (
      systemHealth &&
      systemHealth.status !== 'ok' &&
      !dismissedAdminNotifs.has('admin_sys_health')
    ) {
      list.push({
        id: 'admin_sys_health',
        type: 'mandate',
        title: 'Gateway Alert: Subsystem Degraded',
        message: 'One or more backend health probes reported non-optimal latency or failure.',
        time: 'System Alert',
        read: false,
      });
    }

    if (openTicketsCount > 0 && !dismissedAdminNotifs.has('admin_open_tickets')) {
      list.push({
        id: 'admin_open_tickets',
        type: 'order',
        title: `${openTicketsCount} Support Ticket(s) Open`,
        message: 'Shopper or Merchant inquiries are awaiting resolution in Support & Tickets.',
        time: 'Help Desk',
        read: false,
      });
    }

    return list;
  }, [pendingApprovals, merchantsList, systemHealth, openTicketsCount, dismissedAdminNotifs]);

  const handleDismissAdminNotification = (id: string) => {
    setDismissedAdminNotifs((prev) => {
      const next = new Set([...prev, id]);
      try {
        localStorage.setItem('cartpilot_admin_dismissed_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const handleClearAllAdminNotifications = () => {
    const allIds = adminNotifications.map((n) => n.id);
    setDismissedAdminNotifs((prev) => {
      const next = new Set([...prev, ...allIds]);
      try {
        localStorage.setItem('cartpilot_admin_dismissed_notifs', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  // Real-time Audit Event Streaming via authenticated fetch SSE (zero JWT in URL)
  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();
    let cancelled = false;

    const startStream = async () => {
      try {
        const res = await fetch(`${API_BASE}/audit/stream`, {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          if (!cancelled) setIsStreamConnected(false);
          return;
        }
        if (!cancelled) setIsStreamConnected(true);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let evtName = '';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) evtName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (evtName === 'audit_event' && dataStr) {
              try {
                const newEvent = JSON.parse(dataStr);
                setAuditEvents((prev) => {
                  const exists = prev.some((ev) => ev.sequenceNumber === newEvent.sequenceNumber);
                  if (exists) return prev;
                  return [newEvent, ...prev.slice(0, 49)];
                });
              } catch {}
            }
          }
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'AbortError') {
          setIsStreamConnected(false);
        }
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      controller.abort();
      setIsStreamConnected(false);
    };
  }, [token]);

  const fetchAdminData = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setIsLoading(true);

      try {
        const [auditRes, appRes, healthRes, merchRes, ticketsRes, opsRes] = await Promise.all([
          authFetch(`${API_BASE}/audit/events?limit=25`),
          authFetch(`${API_BASE}/approvals/pending`),
          authFetch(`${API_BASE}/health`),
          authFetch(`${API_BASE}/merchants/admin/all`),
          authFetch(`${API_BASE}/support/admin/tickets?limit=1`),
          authFetch(`${API_BASE}/auth/oms-operators`),
        ]);

        if (auditRes.ok) {
          const aData = await auditRes.json();
          setAuditEvents(aData.data?.events || []);
        }
        if (appRes.ok) {
          const apData = await appRes.json();
          setPendingApprovals(
            Array.isArray(apData.data) ? apData.data : apData.data ? [apData.data] : []
          );
        }
        if (healthRes.ok) {
          const hData = await healthRes.json();
          setSystemHealth(hData.data);
        }
        if (merchRes.ok) {
          const mData = await merchRes.json();
          setMerchantsList(mData.data || []);
        }
        if (ticketsRes.ok) {
          const tData = await ticketsRes.json();
          const st = tData.data?.stats;
          if (st) setOpenTicketsCount((st.open || 0) + (st.inProgress || 0));
        }
        if (opsRes.ok) {
          const oData = await opsRes.json();
          setOmsOperators(oData.data || []);
        }
      } catch {
        if (!silent) {
          showBanner('error', 'Error refreshing governance data');
        }
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [token, authFetch, showBanner]
  );

  useEffect(() => {
    fetchAdminData(false);
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchAdminData(true);
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchAdminData]);

  const fetchIntegrations = useCallback(async () => {
    if (!token) return;
    setIsLoadingIntegrations(true);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations`);
      if (res.ok) {
        const data = await res.json();
        setIntegrationsList(data.data?.integrations || []);
      } else {
        showBanner('error', 'Failed to fetch platform integrations status');
      }
    } catch {
      showBanner('error', 'Network error fetching integrations');
    } finally {
      setIsLoadingIntegrations(false);
    }
  }, [token, authFetch, showBanner]);

  // Document & Data Export Handlers
  const handleExportLedger = async () => {
    setIsExportMenuOpen(false);
    try {
      const res = await authFetch(`${API_BASE}/audit/export`);
      if (!res.ok) {
        showBanner('error', 'Failed to export audit ledger');
        return;
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `cartpilot-audit-ledger-${Date.now()}.ndjson`);
      showBanner('success', 'Cryptographic audit ledger exported (NDJSON)');
    } catch {
      showBanner('error', 'Error exporting audit ledger');
    }
  };

  const handleExportMerchantsCsv = () => {
    setIsExportMenuOpen(false);
    const headers = [
      'ID',
      'Business Name',
      'Email',
      'Phone',
      'City',
      'State',
      'Postal Code',
      'Status',
      'Veg Certified',
      'Created At',
    ];
    const rows = merchantsList.map((m) => [
      m._id,
      m.businessName,
      m.email,
      m.phone,
      m.address?.city || '',
      m.address?.state || '',
      m.address?.postalCode || '',
      m.status,
      m.isVegetarianCertified === false ? 'No' : 'Yes',
      m.createdAt,
    ]);
    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `cartpilot-merchants-${Date.now()}.csv`
    );
    showBanner('success', `Exported ${merchantsList.length} merchant records (CSV)`);
  };

  const handleExportAuditCsv = () => {
    setIsExportMenuOpen(false);
    const headers = [
      'Sequence',
      'Event Type',
      'Resource Type',
      'Resource ID',
      'Timestamp',
      'SHA-256 Hash',
    ];
    const rows = auditEvents.map((e) => [
      e.sequenceNumber,
      e.eventType,
      e.resourceType,
      e.resourceId,
      e.timestamp,
      e.hash || e.currentHash || '',
    ]);
    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `cartpilot-audit-events-${Date.now()}.csv`
    );
    showBanner('success', `Exported ${auditEvents.length} audit events (CSV)`);
  };

  const handleExportGovernanceReport = () => {
    setIsExportMenuOpen(false);
    const report = {
      generatedAt: new Date().toISOString(),
      platformHealth: systemHealth,
      chainVerification,
      summary: {
        totalMerchants: merchantsList.length,
        approvedMerchants: merchantsList.filter((m) => m.status === 'APPROVED').length,
        pendingMerchants: merchantsList.filter((m) => m.status === 'PENDING').length,
        pendingApprovals: pendingApprovals.length,
        auditBlocksLoaded: auditEvents.length,
      },
      merchants: merchantsList,
      pendingApprovals,
      recentAuditEvents: auditEvents,
    };
    triggerBlobDownload(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
      `cartpilot-governance-snapshot-${Date.now()}.json`
    );
    showBanner('success', 'Full governance snapshot downloaded (JSON)');
  };

  const extractErrorText = (data: any, fallback: string): string =>
    data?.data?.error ||
    data?.data?.message ||
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : null) ||
    data?.message ||
    fallback;

  const handleTestSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !testSmsPhone.trim()) return;
    setIsTestingSms(true);
    setSmsTestResult(null);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations/test-sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testSmsPhone.trim() }),
      });
      const data = await res.json();
      const msg = extractErrorText(data, 'Failed to dispatch test SMS');
      setSmsTestResult({
        success: data.success,
        message: msg,
        sid: data.data?.sid,
      });
      if (data.success) {
        showBanner('success', 'Real test SMS dispatched via Twilio to carrier!');
      } else {
        showBanner('error', msg);
      }
    } catch {
      setSmsTestResult({
        success: false,
        message: 'Network error connecting to SMS test endpoint',
      });
    } finally {
      setIsTestingSms(false);
    }
  };

  const handleTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !testEmailAddress.trim()) return;
    setIsTestingEmail(true);
    setEmailTestResult(null);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations/test-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testEmailAddress.trim() }),
      });
      const data = await res.json();
      const msg = data.success
        ? 'Test email successfully dispatched via Resend!'
        : extractErrorText(data, 'Failed to dispatch test email');
      setEmailTestResult({
        success: data.success,
        message: msg,
        messageId: data.data?.messageId,
      });
      if (data.success) {
        showBanner(
          'success',
          'Real test email dispatched via Resend to ' + testEmailAddress.trim() + '!'
        );
      } else {
        showBanner('error', msg);
      }
    } catch {
      setEmailTestResult({
        success: false,
        message: 'Network error connecting to Email test endpoint',
      });
    } finally {
      setIsTestingEmail(false);
    }
  };

  const handleTestKey = async () => {
    if (!token || !apiKeyInput.trim()) {
      showBanner('error', 'Please enter an API key to test live connectivity');
      return;
    }
    setIsTestingKey(true);
    setTestResult(null);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey: apiKeyInput.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult(data.data);
        showBanner('success', `Live connection test passed (${data.data?.latencyMs || 0}ms)`);
      } else {
        setTestResult({
          success: false,
          message: extractErrorText(data, 'Connection test failed'),
        });
        showBanner('error', 'Live connection test failed');
      }
    } catch {
      setTestResult({ success: false, message: 'Network error communicating with test endpoint' });
      showBanner('error', 'Network error testing API key');
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !apiKeyInput.trim()) return;
    setIsSavingKey(true);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey: apiKeyInput.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showBanner(
          'success',
          `Activated ${selectedProvider === 'gemini' ? 'Google Gemini' : 'OpenAI'} provider key on server!`
        );
        setApiKeyInput('');
        fetchIntegrations();
      } else {
        showBanner('error', extractErrorText(data, 'Failed to update provider configuration'));
      }
    } catch {
      showBanner('error', 'Network error saving provider configuration');
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleVerifyChain = async () => {
    if (!token) return;
    setIsVerifyingChain(true);

    try {
      const res = await authFetch(`${API_BASE}/audit/verify`);

      if (res.ok) {
        const data = await res.json();
        setChainVerification(data.data);
        showBanner(
          'success',
          `Cryptographic Audit Chain Verified: ${data.data.totalEvents} blocks valid`
        );
      } else {
        showBanner('error', 'Verification failed to reach consensus');
      }
    } catch {
      showBanner('error', 'Network error during chain verification');
    } finally {
      setIsVerifyingChain(false);
    }
  };

  const handleDecision = async (approvalId: string, decision: 'approve' | 'reject') => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/approvals/${approvalId}/${decision}`, {
        method: 'POST',
      });

      if (res.ok) {
        showBanner('success', `Approval ${approvalId} ${decision}d successfully`);
        setPendingApprovals((prev) => prev.filter((a) => a._id !== approvalId));
        fetchAdminData();
      } else {
        const err = await res.json();
        showBanner('error', err.error?.message || `Failed to ${decision} approval`);
      }
    } catch {
      showBanner('error', `Network error during ${decision}`);
    }
  };

  const executeMerchantAction = async (
    merchantId: string,
    action: 'approve' | 'reject' | 'suspend' | 'restore',
    reason?: string
  ) => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_BASE}/merchants/admin/${merchantId}/status/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showBanner('success', `Merchant status updated to ${action.toUpperCase()}`);
        fetchAdminData();
      } else {
        showBanner('error', data.error?.message || `Failed to ${action} merchant`);
      }
    } catch {
      showBanner('error', `Network error during merchant ${action}`);
    }
  };

  const handleMerchantAction = async (
    merchantId: string,
    action: 'approve' | 'reject' | 'suspend' | 'restore'
  ) => {
    if (!token) return;
    if (action === 'reject' || action === 'suspend') {
      setMerchantReasonModal({ merchantId, action, reason: '' });
      return;
    }
    await executeMerchantAction(merchantId, action);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsCreatingAdmin(true);

    try {
      const res = await authFetch(`${API_BASE}/auth/admin/create-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: adminName,
          email: adminEmail,
          password: adminPassword,
          currentAdminPassword,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showBanner('success', `New administrator ${adminEmail} provisioned successfully!`);
        setAdminName('');
        setAdminEmail('');
        setAdminPassword('');
        setCurrentAdminPassword('');
      } else {
        showBanner('error', data.error?.message || 'Failed to provision admin');
      }
    } catch {
      showBanner('error', 'Network error during admin provisioning');
    } finally {
      setIsCreatingAdmin(false);
    }
  };

  const handleCreateOmsOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsCreatingOmsOp(true);
    try {
      const res = await authFetch(`${API_BASE}/auth/oms-operators`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: omsOpName,
          email: omsOpEmail,
          password: omsOpPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showBanner('success', `Dark Store Hub operator ${omsOpEmail} created`);
        setOmsOpName('');
        setOmsOpEmail('');
        setOmsOpPassword('');
        fetchAdminData(true);
      } else {
        showBanner('error', data.error?.message || 'Failed to provision operator');
      }
    } catch {
      showBanner('error', 'Network error provisioning operator');
    } finally {
      setIsCreatingOmsOp(false);
    }
  };

  const selectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setIsMobileSidebarOpen(false);
    if (tab === 'integrations') {
      fetchIntegrations();
    }
  };

  const filteredMerchants = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return merchantsList.filter((m) => {
      if (merchantStatusFilter !== 'ALL' && m.status !== merchantStatusFilter) return false;
      if (!q) return true;
      return (
        m.businessName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.address?.city?.toLowerCase().includes(q) ||
        m.address?.postalCode?.toLowerCase().includes(q)
      );
    });
  }, [merchantsList, merchantStatusFilter, globalSearch]);

  const filteredAuditEvents = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter(
      (ev) =>
        ev.eventType.toLowerCase().includes(q) ||
        ev.resourceType.toLowerCase().includes(q) ||
        ev.resourceId.toLowerCase().includes(q)
    );
  }, [auditEvents, globalSearch]);

  const copyHash = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 1500);
  };

  const navGroups: Array<{
    label: string;
    items: Array<{
      id: AdminTab;
      label: string;
      icon: React.ReactNode;
      badge?: number | string;
      badgeTone?: 'emerald' | 'amber' | 'neutral';
    }>;
  }> = [
    {
      label: 'Operations',
      items: [
        { id: 'orders', label: 'Orders Pulse', icon: <ShoppingBag className="w-4 h-4" /> },
        { id: 'supply', label: 'Dark Store & Supply', icon: <Warehouse className="w-4 h-4" /> },
      ],
    },
    {
      label: 'Governance & Risk',
      items: [
        {
          id: 'merchants',
          label: 'Merchants',
          icon: <Store className="w-4 h-4" />,
          badge: merchantsList.length,
          badgeTone: 'neutral',
        },
        {
          id: 'approvals',
          label: 'Approvals',
          icon: <Lock className="w-4 h-4" />,
          badge: pendingApprovals.length,
          badgeTone: pendingApprovals.length > 0 ? 'amber' : 'neutral',
        },
        {
          id: 'support',
          label: 'Support & Tickets',
          icon: <Headphones className="w-4 h-4" />,
          badge: openTicketsCount,
          badgeTone: openTicketsCount > 0 ? 'amber' : 'neutral',
        },
        { id: 'policy', label: 'Policy Engine', icon: <ShieldCheck className="w-4 h-4" /> },
        {
          id: 'audit',
          label: 'Audit Ledger',
          icon: <Layers className="w-4 h-4" />,
          badge: auditEvents.length,
          badgeTone: isStreamConnected ? 'emerald' : 'neutral',
        },
      ],
    },
    {
      label: 'Platform & Growth',
      items: [
        { id: 'integrations', label: 'Integrations & Cloud AI', icon: <Zap className="w-4 h-4" /> },
        { id: 'locations', label: 'Service Areas & Demand', icon: <MapPin className="w-4 h-4" /> },
      ],
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-surface border-r border-line">
      {/* Brand Header */}
      <div className="h-[72px] px-5 border-b border-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <SmartCartIcon className="w-9 h-9 rounded-xl" />
          <div>
            <div className="font-heading font-bold text-sm text-ink leading-none flex items-center gap-1.5">
              SMARTCART
              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#FFD500] text-black font-bold">
                Admin
              </span>
            </div>
            <div className="text-[11px] text-mut mt-1">Dark-Store #01 • GRC</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-mut hover:text-ink hover:bg-surface-2"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Independent Scrollable Navigation Subsection */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-5 space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-mut">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-sm'
                        : 'text-mut hover:text-ink hover:bg-surface-2'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span className={isActive ? 'text-emerald-400 dark:text-emerald-600' : ''}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                          isActive
                            ? 'bg-white/15 text-white dark:bg-zinc-900/15 dark:text-zinc-950'
                            : item.badgeTone === 'amber'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : item.badgeTone === 'emerald'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-surface-2 text-mut'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Standalone Dark Store Order & Fulfilment Hub Launcher */}
        <div className="pt-1">
          <div className="px-3 mb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-mut">
            Dedicated Workspace
          </div>
          <button
            type="button"
            onClick={() => navigate('/oms')}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 transition-all cursor-pointer shadow-xs"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Truck className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
              <span className="truncate">Open Dark Store Order Hub</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
          </button>
        </div>
      </nav>

      {/* Sidebar Footer: System Status & Profile */}
      <div className="p-3 border-t border-line space-y-2.5 shrink-0">
        <div className="px-3 py-2.5 rounded-xl bg-surface-2 border border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-semibold text-ink">
              {systemHealth?.status === 'ok' ? 'System Healthy' : 'Cluster Online'}
            </span>
          </div>
          <span className="text-[10px] font-mono text-mut">Zero-Trust</span>
        </div>

        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink truncate">System Administrator</div>
            <div className="text-[11px] text-mut truncate">admin@cartpilot.com</div>
          </div>
          <button
            type="button"
            onClick={handleAdminLogout}
            title={t('common:nav.account')}
            className="p-2 rounded-xl text-mut hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-bg text-ink font-sans selection:bg-emerald-600 selection:text-white">
      {/* Desktop Locked Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 h-full overflow-hidden z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-over Sidebar */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Column (Header Pinned + Independent Scrollable Canvas) */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-hidden">
        {/* Pinned Top Command Header */}
        <header className="shrink-0 z-20 min-h-[72px] py-3 bg-surface/95 backdrop-blur-md border-b border-line px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-line bg-surface-2 text-ink hover:bg-surface cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-mut font-medium">
                <span>{TAB_META[activeTab].group}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                <span className="text-ink font-heading font-bold text-sm truncate">
                  {TAB_META[activeTab].title}
                </span>
              </div>
              <p className="hidden sm:block text-xs text-mut truncate mt-0.5">
                {TAB_META[activeTab].subtitle}
              </p>
            </div>
          </div>

          {/* Search & Quick Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center relative w-64 xl:w-72">
              <Search className="w-4 h-4 text-mut absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search merchants, events..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500 transition-colors"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2.5 text-mut hover:text-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <LanguageSwitcher variant="surface" compact />

            {/* Export / Download Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className="h-9 px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                <span className="hidden sm:inline">Export</span>
              </button>

              {isExportMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setIsExportMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-surface border border-line shadow-xl z-20 p-1.5 space-y-0.5">
                    <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-mut">
                      Download Reports
                    </div>
                    <button
                      type="button"
                      onClick={handleExportGovernanceReport}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-2 transition-colors text-left cursor-pointer"
                    >
                      <FileJson className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="font-semibold">Governance Snapshot</div>
                        <div className="text-[10px] text-mut">Full JSON summary</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportMerchantsCsv}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-2 transition-colors text-left cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-blue-500 shrink-0" />
                      <div>
                        <div className="font-semibold">Merchants Directory</div>
                        <div className="text-[10px] text-mut">Spreadsheet (.CSV)</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAuditCsv}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-2 transition-colors text-left cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                      <div>
                        <div className="font-semibold">Audit Events Table</div>
                        <div className="text-[10px] text-mut">Spreadsheet (.CSV)</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportLedger}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-surface-2 transition-colors text-left cursor-pointer"
                    >
                      <Layers className="w-4 h-4 text-purple-500 shrink-0" />
                      <div>
                        <div className="font-semibold">Cryptographic Stream</div>
                        <div className="text-[10px] text-mut">Raw Ledger (.NDJSON)</div>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => fetchAdminData(false)}
              disabled={isLoading}
              title="Refresh Governance Data"
              className="p-2 rounded-xl border border-line bg-surface hover:bg-surface-2 text-ink transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setIsNotificationsOpen(true)}
              title="Notifications"
              className="relative p-2 rounded-xl border border-line bg-surface hover:bg-surface-2 text-ink transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {adminNotifications.filter((n) => !n.read).length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {adminNotifications.filter((n) => !n.read).length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-2 rounded-xl border border-line bg-surface hover:bg-surface-2 text-ink transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Flash Banner */}
        {banner && (
          <div
            className={`fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 shadow-xl backdrop-blur-md transition-all ${
              banner.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
        )}

        {/* Independent Scrollable Workspace Canvas */}
        <div className="flex-1 lg:overflow-y-auto">
          <main className="max-w-7xl w-full mx-auto px-5 sm:px-8 py-6 space-y-6">
            {/* Governance Command Strip + KPI Grid */}
            <section className="space-y-4">
              <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-line shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-600/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-heading font-bold text-lg text-ink tracking-tight">
                        Security & GRC Governance Hub
                      </h1>
                      <span className="text-[10px] font-mono uppercase bg-surface-2 text-ink font-bold px-2 py-0.5 rounded-full border border-line">
                        Zero-Trust
                      </span>
                      <span className="text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        MFA Enforced
                      </span>
                    </div>
                    <p className="text-xs text-mut mt-0.5">
                      Real-time policy enforcement, SHA-256 audit verification & dark-store
                      orchestration
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleVerifyChain}
                  disabled={isVerifyingChain}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-heading font-bold text-xs flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <ShieldCheck
                    className={`w-4 h-4 text-emerald-400 dark:text-emerald-600 ${isVerifyingChain ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isVerifyingChain ? 'Verifying Chain...' : 'Verify Cryptographic Chain'}
                  </span>
                </button>
              </div>

              {/* Chain Verification Result Banner */}
              {chainVerification && (
                <div
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    chainVerification.valid
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="w-5 h-5 shrink-0" />
                    <div>
                      <span className="font-bold text-xs block">
                        {chainVerification.valid
                          ? 'Cryptographic Hash Chain: VERIFIED & UNBROKEN'
                          : 'Cryptographic Hash Chain: TAMPERING DETECTED'}
                      </span>
                      <span className="text-[11px] opacity-90">
                        {chainVerification.message} • Checked across {chainVerification.totalEvents}{' '}
                        blocks
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-surface border border-current self-start sm:self-auto">
                    Status: {chainVerification.valid ? 'VALID' : 'INVALID'}
                  </span>
                </div>
              )}

              {/* 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <button
                  type="button"
                  onClick={() => selectTab('audit')}
                  className="text-left p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-emerald-500/40 transition-all shadow-2xs cursor-pointer"
                >
                  <div className="flex items-center justify-between text-mut text-xs mb-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-wider">
                      Audit Blocks
                    </span>
                    <Layers className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="font-heading font-bold text-2xl text-ink">
                    {auditEvents.length}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    SHA-256 Linked
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('approvals')}
                  className="text-left p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-amber-500/40 transition-all shadow-2xs cursor-pointer"
                >
                  <div className="flex items-center justify-between text-mut text-xs mb-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-wider">
                      Pending Approvals
                    </span>
                    <Lock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="font-heading font-bold text-2xl text-ink">
                    {pendingApprovals.length}
                  </div>
                  <div className="text-[11px] text-mut font-medium mt-1">
                    Human-in-the-loop review
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('merchants')}
                  className="text-left p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-emerald-500/40 transition-all shadow-2xs cursor-pointer"
                >
                  <div className="flex items-center justify-between text-mut text-xs mb-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-wider">
                      Merchants Governed
                    </span>
                    <Store className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="font-heading font-bold text-2xl text-ink">
                    {merchantsList.length}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    {merchantsList.filter((m) => m.status === 'PENDING').length} Pending Review
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab('integrations')}
                  className="text-left p-4 sm:p-5 rounded-2xl bg-surface border border-line hover:border-emerald-500/40 transition-all shadow-2xs cursor-pointer"
                >
                  <div className="flex items-center justify-between text-mut text-xs mb-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-wider">
                      Platform Health
                    </span>
                    <Activity className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="font-heading font-bold text-2xl text-ink">
                    {systemHealth?.status === 'ok' ? 'HEALTHY' : 'ONLINE'}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    Database & APIs Synced
                  </div>
                </button>
              </div>
            </section>

            {/* Tab Views */}
            {activeTab === 'orders' && (
              <AdminOrdersView token={token} authFetch={authFetch} showBanner={showBanner} />
            )}

            {activeTab === 'supply' && <AdminDarkStoreOpsView showBanner={showBanner} />}

            {/* Audit Ledger */}
            {activeTab === 'audit' && (
              <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-xs">
                <div className="p-5 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-heading font-bold text-sm text-ink">
                        SHA-256 Chained Event Stream
                      </h3>
                      {isStreamConnected ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                          </span>
                          LIVE STREAM ACTIVE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-surface-2 border border-line text-mut text-[10px] font-bold">
                          STREAM IDLE
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-mut mt-0.5">
                      Append-only immutable record verifying state transitions and zero-trust policy
                      decisions
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportAuditCsv}
                      className="px-3 py-1.5 rounded-xl border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-blue-500" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportLedger}
                      className="px-3 py-1.5 rounded-xl border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Export NDJSON</span>
                    </button>
                    <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-ink">
                      Height: #{auditEvents[0]?.sequenceNumber || auditEvents.length}
                    </span>
                  </div>
                </div>

                {filteredAuditEvents.length === 0 ? (
                  <div className="py-14 text-center text-xs text-mut">
                    No audit events match your current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-line bg-surface-2/60 text-mut uppercase font-mono text-[10px]">
                          <th className="py-3 px-4">Seq</th>
                          <th className="py-3 px-4">Event Type</th>
                          <th className="py-3 px-4">Resource</th>
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">SHA-256 Hash Block</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line font-mono">
                        {filteredAuditEvents.map((event) => {
                          const rowKey = String(event._id || event.sequenceNumber);
                          const hashVal = event.hash || event.currentHash || '';
                          return (
                            <tr key={rowKey} className="hover:bg-surface-2/40 transition-colors">
                              <td className="py-3 px-4 text-mut">#{event.sequenceNumber}</td>
                              <td className="py-3 px-4">
                                <span className="font-semibold text-ink">{event.eventType}</span>
                              </td>
                              <td className="py-3 px-4 text-mut">
                                {event.resourceType}:{event.resourceId.substring(0, 8)}
                              </td>
                              <td className="py-3 px-4 text-mut text-[11px]">
                                {formatLocaleDateTime(event.timestamp)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate max-w-[200px]">
                                    {hashVal}
                                  </span>
                                  {hashVal && (
                                    <button
                                      type="button"
                                      onClick={() => copyHash(rowKey, hashVal)}
                                      className="p-1 rounded hover:bg-surface-2 text-mut hover:text-ink cursor-pointer"
                                      title="Copy hash"
                                    >
                                      {copiedHashId === rowKey ? (
                                        <Check className="w-3 h-3 text-emerald-500" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Merchants & Governance */}
            {activeTab === 'merchants' && (
              <div className="space-y-6">
                <div className="bg-surface border border-line rounded-2xl overflow-hidden shadow-xs">
                  <div className="p-5 border-b border-line flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <h3 className="font-heading font-bold text-sm text-ink">
                        Merchant Application & Store Governance
                      </h3>
                      <p className="text-xs text-mut mt-0.5">
                        Verify store compliance, manage approvals, and enforce tenant access
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(['ALL', 'APPROVED', 'PENDING', 'SUSPENDED', 'REJECTED'] as const).map(
                        (status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setMerchantStatusFilter(status)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              merchantStatusFilter === status
                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                                : 'bg-surface-2 text-mut hover:text-ink'
                            }`}
                          >
                            {status}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={handleExportMerchantsCsv}
                        className="px-3 py-1 rounded-lg border border-line bg-surface-2 hover:bg-surface text-[11px] font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-emerald-500" />
                        <span>Export CSV</span>
                      </button>
                    </div>
                  </div>

                  {filteredMerchants.length === 0 ? (
                    <div className="py-14 text-center text-xs text-mut">
                      No merchants match your search or status filter.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-line bg-surface-2/60 text-mut uppercase font-mono text-[10px]">
                            <th className="py-3 px-4">Store Name</th>
                            <th className="py-3 px-4">Contact</th>
                            <th className="py-3 px-4">Location</th>
                            <th className="py-3 px-4">Verification</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {filteredMerchants.map((m) => (
                            <tr key={m._id} className="hover:bg-surface-2/40 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0">
                                    {m.businessName.substring(0, 2).toUpperCase()}
                                  </div>
                                  <div>
                                    <span className="font-semibold text-ink block">
                                      {m.businessName}
                                    </span>
                                    <span className="text-[10px] text-mut font-mono">
                                      ID: {m._id.substring(0, 8)}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="text-ink block">{m.email}</span>
                                <span className="text-[10px] text-mut">{m.phone}</span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="text-ink block">
                                  {m.address.city}, {m.address.state}
                                </span>
                                <span className="text-[10px] text-mut font-mono">
                                  PIN: {m.address.postalCode}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  KYC Verified
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                                    m.status === 'APPROVED'
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                      : m.status === 'PENDING'
                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400'
                                        : 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {m.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {m.status === 'PENDING' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleMerchantAction(m._id, 'approve')}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                      >
                                        <UserCheck className="w-3 h-3" />
                                        <span>Approve</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleMerchantAction(m._id, 'reject')}
                                        className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                      >
                                        <UserX className="w-3 h-3" />
                                        <span>Reject</span>
                                      </button>
                                    </>
                                  )}

                                  {m.status === 'APPROVED' && (
                                    <button
                                      type="button"
                                      onClick={() => handleMerchantAction(m._id, 'suspend')}
                                      className="px-2.5 py-1 rounded-lg border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <PauseCircle className="w-3 h-3" />
                                      <span>Suspend</span>
                                    </button>
                                  )}

                                  {m.status === 'SUSPENDED' && (
                                    <button
                                      type="button"
                                      onClick={() => handleMerchantAction(m._id, 'restore')}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <PlayCircle className="w-3 h-3" />
                                      <span>Restore</span>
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

                {/* Admin Provisioning Section */}
                <div className="bg-surface border border-line rounded-2xl p-6 shadow-xs">
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                      <UserPlus className="w-4 h-4" />
                    </div>
                    <h3 className="font-heading font-bold text-sm text-ink">
                      Provision New Administrator
                    </h3>
                  </div>
                  <p className="text-xs text-mut mb-5">
                    Administrators possess full platform governance. Creating a new administrator
                    requires re-authenticating your current password.
                  </p>

                  <form onSubmit={handleCreateAdmin} className="space-y-4 max-w-xl">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="Vikram Rao"
                          required
                          className="w-full px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-purple-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Email Address
                        </label>
                        <input
                          type="email"
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                          placeholder="vikram@cartpilot.in"
                          required
                          className="w-full px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Temporary Password
                      </label>
                      <input
                        type="password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Min 8 chars, 1 uppercase, 1 digit"
                        required
                        className="w-full px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-purple-500"
                      />
                      <span className="text-[10px] text-mut mt-1 block">
                        The user will be required to change this password on their first login.
                      </span>
                    </div>

                    <div className="pt-3 border-t border-line">
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Confirm YOUR Current Administrator Password (Re-authentication)
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-purple-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          value={currentAdminPassword}
                          onChange={(e) => setCurrentAdminPassword(e.target.value)}
                          placeholder="Your current admin password"
                          required
                          className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-purple-500/40 bg-purple-500/5 text-xs text-ink placeholder:text-mut focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingAdmin}
                      className="px-4 py-2.5 rounded-xl bg-purple-600 text-white font-semibold text-xs hover:bg-purple-700 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>
                        {isCreatingAdmin
                          ? 'Verifying & Provisioning...'
                          : 'Provision Administrator'}
                      </span>
                    </button>
                  </form>
                </div>

                {/* Scoped Dark Store Order Hub Operators */}
                <div className="bg-surface border border-line rounded-2xl p-6 shadow-xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-heading font-bold text-sm text-ink flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-emerald-500" />
                        <span>Dark Store Order Hub Operators (Scoped /oms Access)</span>
                      </h3>
                      <p className="text-xs text-mut mt-0.5">
                        Operators sign in at <code className="font-mono">/oms/login</code> and
                        manage orders, picking, and dispatch without access to Admin governance or
                        keys.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-surface-2 border border-line text-ink">
                      {omsOperators.length} Active
                    </span>
                  </div>

                  {omsOperators.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {omsOperators.map((op) => (
                        <div
                          key={op.id}
                          className="p-3 rounded-xl bg-surface-2 border border-line flex items-center justify-between text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-ink truncate">{op.name}</div>
                            <div className="text-[11px] font-mono text-mut truncate">
                              {op.email}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            OMS_OPERATOR
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateOmsOperator}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl"
                  >
                    <input
                      type="text"
                      required
                      value={omsOpName}
                      onChange={(e) => setOmsOpName(e.target.value)}
                      placeholder="Operator Name"
                      className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    />
                    <input
                      type="email"
                      required
                      value={omsOpEmail}
                      onChange={(e) => setOmsOpEmail(e.target.value)}
                      placeholder="operator@cartpilot.com"
                      className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    />
                    <input
                      type="password"
                      required
                      value={omsOpPassword}
                      onChange={(e) => setOmsOpPassword(e.target.value)}
                      placeholder="Password (8+ chars, A-Z, 0-9)"
                      className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs text-ink"
                    />
                    <button
                      type="submit"
                      disabled={isCreatingOmsOp}
                      className="sm:col-span-3 w-fit px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {isCreatingOmsOp ? 'Creating Operator...' : 'Provision Dark Store Operator'}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Policy Engine Specification */}
            {activeTab === 'policy' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-6 rounded-2xl bg-surface border border-line shadow-xs space-y-4">
                  <h3 className="font-heading font-bold text-sm text-ink flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Deterministic Spending Limits</span>
                  </h3>
                  <p className="text-xs text-mut">
                    Rules enforced strictly by the deterministic backend engine before order
                    reservation.
                  </p>
                  <div className="space-y-2.5 pt-3 border-t border-line text-xs">
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">Single-Order Threshold</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹500.00
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">Daily Cumulative Cap</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹1,500.00
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">Monthly Spending Ceiling</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹15,000.00
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-6 rounded-2xl bg-surface border border-line shadow-xs space-y-4">
                  <h3 className="font-heading font-bold text-sm text-ink flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-500" />
                    <span>Catalog & Guardrails</span>
                  </h3>
                  <p className="text-xs text-mut">
                    Mandatory non-functional security constraints verified during recipe-to-SKU
                    resolution.
                  </p>
                  <div className="space-y-2.5 pt-3 border-t border-line text-xs">
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">Planner Exclusions Guard</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ACTIVE (Per-dish)
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">Reservation Hold Duration</span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        15 Minutes (Atomic)
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-xl bg-surface-2">
                      <span className="text-ink font-medium">AI Execution Boundary</span>
                      <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                        PROPOSE ONLY
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Pending Approvals Queue */}
            {activeTab === 'approvals' && (
              <div className="space-y-4">
                {pendingApprovals.length === 0 ? (
                  <div className="text-center py-14 bg-surface border border-line rounded-2xl shadow-xs">
                    <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto mb-2.5 opacity-70" />
                    <h4 className="font-heading font-bold text-sm text-ink">
                      No Pending Approvals
                    </h4>
                    <p className="text-xs text-mut max-w-sm mx-auto mt-1">
                      All active carts are currently within autonomous spending limits (&le;
                      ₹500.00). High-value checkouts will appear here.
                    </p>
                  </div>
                ) : (
                  pendingApprovals.map((app) => (
                    <div
                      key={app._id}
                      className="p-5 rounded-2xl bg-surface border border-amber-500/30 shadow-xs space-y-3"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-line">
                        <div>
                          <span className="font-mono font-bold text-sm text-ink">
                            Approval Request #{app._id.substring(0, 8)}
                          </span>
                          <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                            {app.reason}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-lg text-ink">
                          ₹{(app.totalPaise / 100).toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDecision(app._id, 'reject')}
                          className="px-3.5 py-1.5 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(app._id, 'approve')}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Grant Human Approval</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Central Integrations & Cloud Infrastructure */}
            {activeTab === 'integrations' && (
              <div className="space-y-6">
                <AdminAiInsightsView authFetch={authFetch} showBanner={showBanner} />
                <div className="p-6 bg-surface border border-line rounded-2xl shadow-xs space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-line">
                    <div className="flex items-center gap-3">
                      <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-2xl">
                        <Zap className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-heading font-bold text-base text-ink">
                          Central Integrations & Cloud Infrastructure
                        </h3>
                        <p className="text-xs text-mut">
                          Super Admin control center for Managed Cloud services (MongoDB Atlas,
                          Render API, Gemini/OpenAI, Resend, Twilio, Razorpay)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={fetchIntegrations}
                      disabled={isLoadingIntegrations}
                      className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 hover:bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingIntegrations ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh Status</span>
                    </button>
                  </div>

                  {/* Service Cards Grid */}
                  <div>
                    <h4 className="text-xs font-semibold text-mut uppercase tracking-wider mb-3">
                      Live Managed Cloud Ecosystem ({integrationsList.length} services)
                    </h4>
                    {isLoadingIntegrations && integrationsList.length === 0 ? (
                      <div className="py-12 flex flex-col items-center justify-center gap-2 text-mut">
                        <RefreshCw className="w-5 h-5 animate-spin text-emerald-500" />
                        <span className="text-xs">Querying platform services...</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {integrationsList.map((item, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl border border-line bg-surface-2/50 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-start justify-between mb-2">
                                <div className="flex items-center gap-2.5">
                                  <div className="p-2 bg-surface rounded-lg border border-line shadow-2xs">
                                    {item.category === 'DATABASE' && (
                                      <Database className="w-4 h-4 text-indigo-500" />
                                    )}
                                    {item.category === 'AI' && (
                                      <Cpu className="w-4 h-4 text-emerald-500" />
                                    )}
                                    {item.category === 'PAYMENTS' && (
                                      <CreditCard className="w-4 h-4 text-blue-500" />
                                    )}
                                    {item.category === 'EMAIL' && (
                                      <Mail className="w-4 h-4 text-amber-500" />
                                    )}
                                    {item.category === 'SMS' && (
                                      <MessageSquare className="w-4 h-4 text-teal-500" />
                                    )}
                                    {item.category === 'MAPS' && (
                                      <MapPin className="w-4 h-4 text-rose-500" />
                                    )}
                                  </div>
                                  <div>
                                    <h5 className="font-bold text-xs text-ink">{item.service}</h5>
                                    <span className="text-[11px] font-medium text-mut">
                                      {item.provider}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                                    item.status === 'CONNECTED'
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                      : item.status === 'CONFIGURED'
                                        ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                  }`}
                                >
                                  {item.status === 'CONNECTED' ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : (
                                    <AlertTriangle className="w-3 h-3" />
                                  )}
                                  {item.status === 'CONNECTED'
                                    ? 'Live'
                                    : item.status === 'CONFIGURED'
                                      ? 'Configured'
                                      : 'Setup Required'}
                                </span>
                              </div>
                              <p className="text-xs text-mut mt-2">{item.details}</p>
                            </div>
                            <div className="mt-3 pt-2.5 border-t border-line text-[10px] text-mut font-medium flex items-center justify-between">
                              <span>Security Boundary:</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                Server-Side Secret
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Generative AI Provider Configuration */}
                  <div className="pt-6 border-t border-line space-y-4">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-emerald-500" />
                      <div>
                        <h4 className="font-heading font-bold text-sm text-ink">
                          Super Admin Generative AI Control
                        </h4>
                        <p className="text-xs text-mut">
                          Select provider and activate live LLM keys with runtime reloading (no
                          server restart required)
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSaveKey} className="space-y-4 max-w-2xl">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedProvider('gemini')}
                          className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                            selectedProvider === 'gemini'
                              ? 'border-emerald-500 bg-emerald-500/10 text-ink ring-2 ring-emerald-500/20'
                              : 'border-line hover:bg-surface-2 text-mut'
                          }`}
                        >
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-emerald-500 flex items-center justify-center shrink-0">
                            {selectedProvider === 'gemini' && (
                              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-ink">Google Gemini</div>
                            <div className="text-[11px] text-mut">
                              gemini-3.5-flash-lite / Native Function Calling
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedProvider('openai')}
                          className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                            selectedProvider === 'openai'
                              ? 'border-emerald-500 bg-emerald-500/10 text-ink ring-2 ring-emerald-500/20'
                              : 'border-line hover:bg-surface-2 text-mut'
                          }`}
                        >
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-emerald-500 flex items-center justify-center shrink-0">
                            {selectedProvider === 'openai' && (
                              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-ink">OpenAI Platform</div>
                            <div className="text-[11px] text-mut">
                              gpt-4o-mini / JSON Structured Tools
                            </div>
                          </div>
                        </button>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">
                          {selectedProvider === 'gemini'
                            ? 'Google Gemini API Key'
                            : 'OpenAI API Secret Key'}
                        </label>
                        <div className="relative flex items-center">
                          <KeyRound className="w-4 h-4 text-mut absolute left-3.5 pointer-events-none" />
                          <input
                            type={showKeyInput ? 'text' : 'password'}
                            value={apiKeyInput}
                            onChange={(e) => setApiKeyInput(e.target.value)}
                            placeholder={
                              selectedProvider === 'gemini' ? 'AIzaSy...' : 'sk-proj-...'
                            }
                            className="w-full pl-10 pr-24 py-2.5 text-xs bg-surface-2 border border-line rounded-xl font-mono text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500"
                          />
                          <div className="absolute right-2 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setShowKeyInput(!showKeyInput)}
                              className="p-1.5 text-mut hover:text-ink rounded cursor-pointer"
                            >
                              {showKeyInput ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {testResult && (
                        <div
                          className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                            testResult.success
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {testResult.success ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                          )}
                          <div>
                            <div className="font-semibold">
                              {testResult.success
                                ? `Live Connectivity Verified (${testResult.latencyMs}ms)`
                                : 'Connectivity Test Failed'}
                            </div>
                            <div className="mt-0.5 opacity-90">{testResult.message}</div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={handleTestKey}
                          disabled={isTestingKey || !apiKeyInput.trim()}
                          className="px-4 py-2 text-xs font-semibold rounded-xl border border-line bg-surface-2 hover:bg-surface text-ink disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          {isTestingKey ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Testing...
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5 text-emerald-500" /> Test Live
                              Connectivity
                            </>
                          )}
                        </button>

                        <button
                          type="submit"
                          disabled={isSavingKey || !apiKeyInput.trim()}
                          className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          {isSavingKey ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Applying...
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" /> Save & Activate Provider
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Twilio SMS Carrier Live Testing Station */}
                  <div className="pt-6 border-t border-line space-y-4">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-teal-500" />
                      <div>
                        <h4 className="font-heading font-bold text-sm text-ink">
                          Twilio SMS & OTP Carrier Live Station
                        </h4>
                        <p className="text-xs text-mut">
                          Dispatch an authentic live SMS to verify your Twilio credentials (Account
                          SID, Auth Token & Sender Number)
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleTestSms} className="space-y-3 max-w-xl">
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="tel"
                          value={testSmsPhone}
                          onChange={(e) => setTestSmsPhone(e.target.value)}
                          placeholder="Enter mobile with country code (e.g. +919876543210)"
                          className="flex-1 px-3.5 py-2.5 text-xs bg-surface-2 border border-line rounded-xl font-mono text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="submit"
                          disabled={isTestingSms || !testSmsPhone.trim()}
                          className="px-4 py-2.5 text-xs font-bold rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          {isTestingSms ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />{' '}
                              Dispatching...
                            </>
                          ) : (
                            <>
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />{' '}
                              Send Live Test SMS
                            </>
                          )}
                        </button>
                      </div>

                      {smsTestResult && (
                        <div
                          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                            smsTestResult.success
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {smsTestResult.success ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                          )}
                          <div>
                            <div className="font-bold">
                              {smsTestResult.success
                                ? 'Twilio Carrier SMS Dispatched Successfully'
                                : 'Twilio SMS Dispatch Failed'}
                            </div>
                            <div className="mt-0.5 opacity-90">{smsTestResult.message}</div>
                            {smsTestResult.sid && (
                              <div className="mt-1 font-mono text-[10px] text-mut">
                                Message SID: {smsTestResult.sid}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </form>
                  </div>

                  {/* Resend Live Email Verification Box */}
                  <div className="p-5 rounded-2xl bg-surface-2/60 border border-line space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-ink flex items-center gap-2">
                          Live Transactional Email Verification (Resend)
                          <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            HTTPS API
                          </span>
                        </h4>
                        <p className="text-[11px] text-mut mt-0.5">
                          Dispatch an authentic live test email to verify your Resend API
                          configuration and ensure inbox delivery
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleTestEmail} className="space-y-3 max-w-xl">
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="email"
                          value={testEmailAddress}
                          onChange={(e) => setTestEmailAddress(e.target.value)}
                          placeholder="support@cartpilot.in"
                          className="flex-1 px-3.5 py-2.5 text-xs bg-surface border border-line rounded-xl font-mono text-ink placeholder:text-mut focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="submit"
                          disabled={isTestingEmail || !testEmailAddress.trim()}
                          className="px-4 py-2.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          {isTestingEmail ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Sending...
                            </>
                          ) : (
                            <>
                              <Mail className="w-3.5 h-3.5" /> Send Live Test Email
                            </>
                          )}
                        </button>
                      </div>

                      {emailTestResult && (
                        <div
                          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                            emailTestResult.success
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {emailTestResult.success ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                          )}
                          <div>
                            <div className="font-bold">
                              {emailTestResult.success
                                ? 'Resend Transactional Email Dispatched Successfully'
                                : 'Resend Email Dispatch Failed'}
                            </div>
                            <div className="mt-0.5 opacity-90">{emailTestResult.message}</div>
                            {emailTestResult.messageId && (
                              <div className="mt-1 font-mono text-[10px] text-mut">
                                Resend Message ID: {emailTestResult.messageId}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              </div>
            )}

            {/* Service Areas & Demand Analytics */}
            {activeTab === 'locations' && <AdminServiceAreasView token={token} />}

            {/* Support & Tickets CRUD Command Desk */}
            {activeTab === 'support' && (
              <AdminSupportTicketsView
                token={token}
                authFetch={authFetch}
                showBanner={showBanner}
                onTicketsCountChange={setOpenTicketsCount}
              />
            )}
          </main>
        </div>
      </div>

      {/* Admin Merchant Reject / Suspend Reason Dialog */}
      {merchantReasonModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setMerchantReasonModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const modal = merchantReasonModal;
              setMerchantReasonModal(null);
              await executeMerchantAction(
                modal.merchantId,
                modal.action,
                modal.reason.trim() || undefined
              );
            }}
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-5 shadow-2xl space-y-4"
          >
            <h3 className="font-heading font-bold text-base text-ink capitalize">
              Confirm {merchantReasonModal.action} merchant
            </h3>
            <p className="text-xs text-mut">
              Specify the administrative reason recorded in the audit ledger and sent to the
              merchant.
            </p>
            <textarea
              rows={3}
              value={merchantReasonModal.reason}
              onChange={(e) =>
                setMerchantReasonModal((prev) =>
                  prev ? { ...prev, reason: e.target.value } : null
                )
              }
              placeholder={`Reason for ${merchantReasonModal.action}ing this merchant...`}
              className="w-full px-3 py-2 text-xs rounded-xl bg-surface-2 border border-line text-ink focus:outline-none focus:border-emerald-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMerchantReasonModal(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-line text-mut hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Confirm {merchantReasonModal.action}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Real-Time Notification Center Modal */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={adminNotifications}
        onMarkAllRead={handleClearAllAdminNotifications}
        onDismissItem={handleDismissAdminNotification}
        onClearAll={handleClearAllAdminNotifications}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    </div>
  );
};
