import React, { useState, useEffect } from 'react';
import {
  X,
  Cpu,
  Database,
  CreditCard,
  Mail,
  MessageSquare,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Zap,
  Check,
  Eye,
  EyeOff,
  Server,
  Sparkles,
  Send,
  Copy,
} from 'lucide-react';
import { API_BASE } from '../config/api';
import { useAuth } from '../context/AuthContext';
import { ModalPortal } from './common/ModalPortal';
import { useScrollLock } from '../hooks/useScrollLock';

export interface IntegrationStatus {
  service: string;
  category: 'DATABASE' | 'AI' | 'PAYMENTS' | 'EMAIL' | 'SMS' | 'MAPS';
  status: 'CONNECTED' | 'CONFIGURED' | 'UNCONFIGURED' | 'ERROR';
  provider: string;
  details: string;
  isLive: boolean;
  maskedKey?: string;
}

interface IntegrationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  token?: string | null;
}

const GAS_RELAY_SNIPPET = `function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  MailApp.sendEmail({
    to: body.to,
    subject: body.subject,
    htmlBody: body.html,
    name: body.senderName || "CartPilot",
    replyTo: body.replyTo || undefined
  });
  return ContentService.createTextOutput(JSON.stringify({ success: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ isOpen, onClose }) => {
  const { authFetch } = useAuth();
  useScrollLock(isOpen, { onEscape: onClose });
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'ai' | 'email'>('email');

  // AI Key configuration form state
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'openai'>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  // Email carrier configuration form state
  const [emailCarrier, setEmailCarrier] = useState<'brevo' | 'webhook' | 'resend'>('brevo');
  const [emailApiKey, setEmailApiKey] = useState('');
  const [emailFrom, setEmailFrom] = useState('');
  const [supportToEmail, setSupportToEmail] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [showEmailKey, setShowEmailKey] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [testEmailTarget, setTestEmailTarget] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);
  const [emailTestResult, setEmailTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const fetchIntegrations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations`);
      const data = await res.json();
      if (data.success && data.data?.integrations) {
        setIntegrations(data.data.integrations);
      } else {
        setError(data.error || 'Failed to fetch platform status');
      }
    } catch (err: any) {
      setError(err.message || 'Unable to connect to CartPilot server');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchIntegrations();
      setTestResult(null);
      setEmailTestResult(null);
      setSaveSuccess(null);
    }
  }, [isOpen]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      setError('Please provide an API key');
      return;
    }

    setSavingKey(true);
    setError(null);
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
      if (data.success) {
        setSaveSuccess('Provider key activated dynamically! Live AI reasoning is now enabled.');
        setApiKeyInput('');
        fetchIntegrations();
        setTimeout(() => setSaveSuccess(null), 4000);
      } else {
        setError(data.error || 'Failed to update key configuration');
      }
    } catch (err: any) {
      setError(err.message || 'Network error saving configuration');
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestConnection = async () => {
    if (!apiKeyInput.trim()) {
      setError('Enter an API key in the field below to test connection');
      return;
    }

    setTestingKey(true);
    setTestResult(null);
    setError(null);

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
      if (data.success && data.data) {
        setTestResult(data.data);
      } else {
        setTestResult({
          success: false,
          message: data.error || data.data?.message || 'Connection test failed',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Failed to connect to test endpoint',
      });
    } finally {
      setTestingKey(false);
    }
  };

  const handleSaveEmailConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmail(true);
    setError(null);
    setSaveSuccess(null);

    try {
      const payload: Record<string, string> = {
        provider: emailCarrier,
        supportToEmail: supportToEmail.trim(),
      };
      if (emailCarrier === 'webhook') {
        payload.webhookUrl = webhookUrl.trim();
      } else {
        if (emailApiKey.trim()) payload.apiKey = emailApiKey.trim();
        if (emailFrom.trim()) payload.fromEmail = emailFrom.trim();
      }

      const res = await authFetch(`${API_BASE}/system/integrations/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setSaveSuccess(
          `Saved ${emailCarrier.toUpperCase()} email carrier configuration to server & database.`
        );
        setEmailApiKey('');
        fetchIntegrations();
      } else {
        setError(data.error || 'Failed to save email carrier configuration');
      }
    } catch (err: any) {
      setError(err.message || 'Network error saving email configuration');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    setEmailTestResult(null);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE}/system/integrations/test-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testEmailTarget.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) {
        setEmailTestResult({
          success: true,
          message: `Delivered directly to ${body.data?.recipient} via ${String(body.data?.provider).toUpperCase()}!`,
        });
      } else {
        setEmailTestResult({
          success: false,
          message: body?.data?.error || body?.error || 'Email delivery test failed',
        });
      }
    } catch (err: any) {
      setEmailTestResult({
        success: false,
        message: err?.message || 'Could not reach email diagnostics endpoint',
      });
    } finally {
      setTestingEmail(false);
    }
  };

  if (!isOpen) return null;

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'DATABASE':
        return <Database className="w-5 h-5 text-indigo-500" />;
      case 'AI':
        return <Cpu className="w-5 h-5 text-emerald-500" />;
      case 'PAYMENTS':
        return <CreditCard className="w-5 h-5 text-blue-500" />;
      case 'EMAIL':
        return <Mail className="w-5 h-5 text-amber-500" />;
      case 'SMS':
        return <MessageSquare className="w-5 h-5 text-teal-500" />;
      case 'MAPS':
        return <MapPin className="w-5 h-5 text-rose-500" />;
      default:
        return <Server className="w-5 h-5 text-gray-500" />;
    }
  };

  const getStatusBadge = (status: IntegrationStatus['status']) => {
    switch (status) {
      case 'CONNECTED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Live &amp; Connected
          </span>
        );
      case 'CONFIGURED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5" />
            Sandbox / Partial
          </span>
        );
      case 'UNCONFIGURED':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5" />
            Setup Required
          </span>
        );
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[90dvh] flex flex-col animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                  External Integrations &amp; Carrier Control
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage live email carriers, customer/support routing, and AI providers
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchIntegrations}
                disabled={loading}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Refresh status"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {saveSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2.5 animate-in slide-in-from-top-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{saveSuccess}</span>
              </div>
            )}

            {/* Grid of integrations */}
            <div>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                Live Ecosystem Services
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {integrations.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 shadow-2xs">
                            {getCategoryIcon(item.category)}
                          </div>
                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-white">
                              {item.service}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                              {item.provider}
                            </div>
                          </div>
                        </div>
                        {getStatusBadge(item.status)}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed mt-2.5">
                        {item.details}
                      </p>
                    </div>

                    {item.maskedKey && (
                      <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px] text-slate-400 font-mono flex items-center gap-1.5">
                        <span>Key: {item.maskedKey}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Configuration Tabs */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-fit">
                <button
                  type="button"
                  onClick={() => setActiveTab('email')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'email'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email &amp; Support Delivery</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ai')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'ai'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generative AI Engine</span>
                </button>
              </div>

              {activeTab === 'email' ? (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    <strong>Why did emails go to one inbox earlier?</strong> Resend&apos;s sandbox
                    sender (<code>onboarding@resend.dev</code>) rejects every recipient except the
                    Resend account owner. Choose <strong>Brevo</strong> (free, works with Gmail
                    sender verification), a <strong>Gmail Apps Script Relay</strong>, or a{' '}
                    <strong>Verified Resend Domain</strong> below to deliver bills &amp; support
                    mail directly to each real recipient.
                  </div>

                  <form onSubmit={handleSaveEmailConfig} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        { id: 'brevo', label: 'Brevo HTTPS', sub: 'Free • Works with Gmail' },
                        {
                          id: 'webhook',
                          label: 'Gmail Relay URL',
                          sub: 'Apps Script • Zero domain',
                        },
                        { id: 'resend', label: 'Resend Domain', sub: 'Custom verified domain' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEmailCarrier(opt.id as any)}
                          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                            emailCarrier === opt.id
                              ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[10px] opacity-75">{opt.sub}</div>
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {emailCarrier === 'webhook' ? (
                        <div className="sm:col-span-2 space-y-2">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Google Apps Script Web App URL
                          </label>
                          <input
                            type="url"
                            value={webhookUrl}
                            onChange={(e) => setWebhookUrl(e.target.value)}
                            placeholder="https://script.google.com/macros/s/.../exec"
                            className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                          />
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                              <span>
                                10-line Google Apps Script Relay (Deploy as Web App -&gt; Execute as
                                Me -&gt; Anyone)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(GAS_RELAY_SNIPPET);
                                  setCopiedSnippet(true);
                                  setTimeout(() => setCopiedSnippet(false), 2000);
                                }}
                                className="inline-flex items-center gap-1 text-emerald-600 hover:underline cursor-pointer"
                              >
                                {copiedSnippet ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedSnippet ? 'Copied' : 'Copy Code'}</span>
                              </button>
                            </div>
                            <pre className="text-[10px] font-mono text-slate-600 dark:text-slate-300 overflow-x-auto">
                              {GAS_RELAY_SNIPPET}
                            </pre>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              {emailCarrier === 'brevo'
                                ? 'Brevo API Key (xkeysib-...)'
                                : 'Resend API Key (re_...)'}
                            </label>
                            <div className="relative">
                              <input
                                type={showEmailKey ? 'text' : 'password'}
                                value={emailApiKey}
                                onChange={(e) => setEmailApiKey(e.target.value)}
                                placeholder={
                                  emailCarrier === 'brevo'
                                    ? 'Paste xkeysib-... key'
                                    : 'Paste re_... key'
                                }
                                className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() => setShowEmailKey(!showEmailKey)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                              >
                                {showEmailKey ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Verified Sender Email
                            </label>
                            <input
                              type="text"
                              value={emailFrom}
                              onChange={(e) => setEmailFrom(e.target.value)}
                              placeholder={
                                emailCarrier === 'brevo'
                                  ? 'e.g. sender@yourdomain.com'
                                  : 'e.g. CartPilot <billing@yourdomain.com>'
                              }
                              className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                            />
                          </div>
                        </>
                      )}

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Support Desk Inbox (`SUPPORT_TO_EMAIL`)
                        </label>
                        <input
                          type="email"
                          value={supportToEmail}
                          onChange={(e) => setSupportToEmail(e.target.value)}
                          placeholder="support@cartpilot.in"
                          className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingEmail}
                      className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      {savingEmail ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>{savingEmail ? 'Saving...' : 'Save & Activate Email Carrier'}</span>
                    </button>
                  </form>

                  {/* Live Email Verification Tester */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Test Exact Recipient Delivery
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={testEmailTarget}
                        onChange={(e) => setTestEmailTarget(e.target.value)}
                        placeholder="Recipient email (e.g. support@yourdomain.com)"
                        className="flex-1 px-3.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={handleTestEmail}
                        disabled={testingEmail || !testEmailTarget.trim()}
                        className="px-4 py-2 text-xs font-semibold rounded-xl border border-emerald-500/40 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {testingEmail ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{testingEmail ? 'Sending...' : 'Send Test Email'}</span>
                      </button>
                    </div>
                    {emailTestResult && (
                      <div
                        className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                          emailTestResult.success
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {emailTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>{emailTestResult.message}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveConfig} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedProvider('gemini')}
                      className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        selectedProvider === 'gemini'
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          selectedProvider === 'gemini'
                            ? 'border-emerald-600 dark:border-emerald-400'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {selectedProvider === 'gemini' && (
                          <div className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold">Google Gemini</div>
                        <div className="text-[10px] text-slate-400">
                          gemini-3.5-flash-lite / native tools
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedProvider('openai')}
                      className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        selectedProvider === 'openai'
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          selectedProvider === 'openai'
                            ? 'border-emerald-600 dark:border-emerald-400'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {selectedProvider === 'openai' && (
                          <div className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold">OpenAI</div>
                        <div className="text-[10px] text-slate-400">
                          gpt-4o-mini / function calling
                        </div>
                      </div>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {selectedProvider === 'gemini'
                        ? 'Google AI Studio API Key'
                        : 'OpenAI API Key'}
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder={
                          selectedProvider === 'gemini'
                            ? 'Paste AIzaSy... key from Google AI Studio'
                            : 'Paste sk-proj-... key from OpenAI Platform'
                        }
                        className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {testResult && (
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                        testResult.success
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {testResult.success ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1">
                        <div className="font-semibold">
                          {testResult.success
                            ? `Live Ping Succeeded (${testResult.latencyMs}ms)`
                            : 'Ping Failed'}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-90">{testResult.message}</div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={testingKey || !apiKeyInput.trim()}
                      className="px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-40 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      {testingKey ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Testing...
                        </>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5" /> Test Live Ping
                        </>
                      )}
                    </button>

                    <button
                      type="submit"
                      disabled={savingKey || !apiKeyInput.trim()}
                      className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 transition-colors flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 cursor-pointer"
                    >
                      {savingKey ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Applying...
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" /> Apply Key to Platform
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <div>CartPilot Pure Vegetarian Production Architecture</div>
            <button
              onClick={onClose}
              className="px-4 py-1.5 font-semibold rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
