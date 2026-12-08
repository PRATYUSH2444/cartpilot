import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  PackageCheck,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../config/api';
import {
  AdminTodayBoardView,
  AdminOrdersView,
  AdminFulfilmentHubView,
} from '../../components/admin/AdminFulfilmentViews';

type OmsTab = 'today' | 'orders' | 'fulfilment';

export const OmsWorkspace: React.FC = () => {
  const { token, authFetch, logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState<OmsTab>('today');
  const [refreshTick, setRefreshTick] = useState(0);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const showBanner = useCallback((type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => setBanner(null), 4000);
  }, []);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cartpilot_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes('/fulfilment') || p.includes('/picking')) {
      setActiveTab('fulfilment');
    } else if (p.includes('/orders') || p.includes('/queue')) {
      setActiveTab('orders');
    } else {
      setActiveTab('today');
    }
  }, [location.pathname]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cartpilot_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  const handleSelectTab = useCallback(
    (tab: OmsTab) => {
      setActiveTab(tab);
      const sub = tab === 'today' ? '' : `/${tab}`;
      const nextPath = `/oms${sub}`;
      if (location.pathname !== nextPath) {
        navigate(nextPath);
      }
    },
    [location.pathname, navigate]
  );

  // Real-time WebSocket listener for live OMS order updates
  useEffect(() => {
    if (!token) return;
    let ws: WebSocket | null = null;
    try {
      let wsHost = window.location.host;
      let wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const explicitWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
      if (explicitWsUrl && explicitWsUrl.trim()) {
        const url = new URL(explicitWsUrl.trim());
        wsHost = url.host;
        wsProtocol = url.protocol;
      } else if (API_BASE && API_BASE.startsWith('http')) {
        const url = new URL(API_BASE);
        wsHost = url.host;
        wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      }
      ws = new WebSocket(`${wsProtocol}//${wsHost}/ws?token=${encodeURIComponent(token)}`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === 'order:updated') {
            setRefreshTick((t) => t + 1);
          }
        } catch {}
      };
    } catch {}

    return () => {
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close();
        } catch {}
      }
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B0C0E] text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#111317]/95 backdrop-blur border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-black text-sm tracking-tight">CartPilot OMS</span>
              <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Dark Store Hub
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 hidden sm:block">
              Company Order Management, Picking, Packing &amp; Dispatch Operations ({user?.email})
            </p>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200/70 dark:border-zinc-800">
          {[
            { id: 'today' as OmsTab, label: 'Live Board', icon: LayoutDashboard },
            { id: 'orders' as OmsTab, label: 'Order Queue', icon: ShoppingBag },
            { id: 'fulfilment' as OmsTab, label: 'Picking & Packing', icon: PackageCheck },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setRefreshTick((t) => t + 1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer"
            title="Refresh queue"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={() => navigate('/admin')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Admin Centre</span>
          </button>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={async () => {
              await logout();
              navigate('/admin/login', { replace: true });
            }}
            className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="md:hidden flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-[#111317] border-b border-slate-200 dark:border-zinc-800 overflow-x-auto">
        {[
          { id: 'today' as OmsTab, label: 'Live Board' },
          { id: 'orders' as OmsTab, label: 'Order Queue' },
          { id: 'fulfilment' as OmsTab, label: 'Picking & Packing' },
          { id: 'admin' as any, label: 'Admin' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => (t.id === 'admin' ? navigate('/admin') : handleSelectTab(t.id))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <main className="flex-1 max-w-[1540px] w-full mx-auto p-4 sm:p-6">
        {banner && (
          <div
            className={`mb-4 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
              banner.type === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            <span>{banner.message}</span>
            <button onClick={() => setBanner(null)} className="ml-3 opacity-80 hover:opacity-100 cursor-pointer">
              ×
            </button>
          </div>
        )}
        {activeTab === 'today' && (
          <AdminTodayBoardView
            key={`today-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
            onNavigateTab={(tab: string) => {
              if (tab === 'orders' || tab === 'fulfilment') handleSelectTab(tab);
            }}
          />
        )}
        {activeTab === 'orders' && (
          <AdminOrdersView
            key={`orders-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
          />
        )}
        {activeTab === 'fulfilment' && (
          <AdminFulfilmentHubView
            key={`fulfil-${refreshTick}`}
            token={token}
            authFetch={authFetch}
            showBanner={showBanner}
          />
        )}
      </main>
    </div>
  );
};
