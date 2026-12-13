import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Cpu,
  ExternalLink,
  Globe,
  LayoutGrid,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Router,
  ShieldCheck,
  Sun,
  Wifi,
  Zap,
} from 'lucide-react';
import { Button, ToastStack } from './components/ui';
import { LoginScreen } from './components/LoginScreen';
import { OverviewView } from './views/OverviewView';
import { MultiWanView } from './views/MultiWanView';
import { OptimizeView } from './views/OptimizeView';
import { WireGuardView } from './views/WireGuardView';
import { WifiClientsView } from './views/WifiClientsView';
import { SystemView } from './views/SystemView';
import { useRouterStore } from './hooks/useRouterStore';
import {
  getSavedSid,
  logoutSession,
  routerApi,
  saveSid,
  setSessionExpiredHandler,
} from './lib/ubus';
import { fmtUptime } from './lib/format';
import type { ToastItem, ViewId } from './types';

const NAV_ITEMS: Array<{ id: ViewId; label: string; short: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: '总控台', short: '总控', icon: LayoutGrid },
  { id: 'multiwan', label: '校园网多拨', short: '多拨', icon: Globe },
  { id: 'optimize', label: '加速与流控', short: '加速', icon: Zap },
  { id: 'wireguard', label: 'WireGuard', short: '隧道', icon: ShieldCheck },
  { id: 'wifi', label: '无线与终端', short: '无线', icon: Wifi },
  { id: 'system', label: '系统与日志', short: '系统', icon: Cpu },
];

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [authed, setAuthed] = useState(false);
  const [booting, setBooting] = useState(true);
  const [expiredMsg, setExpiredMsg] = useState('');

  const [view, setView] = useState<ViewId>(() => {
    const h = (window.location.hash || '').replace('#', '') as ViewId;
    return NAV_ITEMS.some((n) => n.id === h) ? h : 'overview';
  });

  const [openAddSignal, setOpenAddSignal] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const pushToast = useCallback((message: string, tone: 'ok' | 'err' | 'info' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('b70_theme', next ? 'dark' : 'light');
      return next;
    });
  };

  const navigate = (next: ViewId) => {
    setView(next);
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
  };

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAuthed(false);
      setExpiredMsg('登录会话已过期，请重新输入管理密码');
    });

    const sid = getSavedSid();
    if (!sid) {
      setBooting(false);
      return;
    }
    routerApi
      .sysOverview()
      .then(() => setAuthed(true))
      .catch(() => saveSid(''))
      .finally(() => setBooting(false));
  }, []);

  const store = useRouterStore(authed, view);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await store.refresh(true);
      pushToast('实时状态已同步', 'info');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await logoutSession();
    setAuthed(false);
    setExpiredMsg('');
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f5f7] dark:bg-[#0b0d11]">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#006fff] border-t-transparent" />
          正在连接 HiWiFi B70…
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <LoginScreen
        dark={dark}
        onToggleTheme={toggleTheme}
        expiredMsg={expiredMsg}
        onSuccess={() => {
          setExpiredMsg('');
          setAuthed(true);
        }}
      />
    );
  }

  const lines = store.wan?.lines || [];
  const enabledLines = lines.filter((l) => l.enabled);
  const onlineLines = enabledLines.filter((l) => l.up && l.auth_status === 'online');
  const wgHealthy = !!(
    store.wg &&
    store.wg.enabled &&
    store.wg.up &&
    store.wg.handshake_age >= 0 &&
    store.wg.handshake_age < 240
  );
  const onlineClients = store.clients.filter((c) => c.online).length;

  const currentNav = NAV_ITEMS.find((n) => n.id === view) || NAV_ITEMS[0];
  const memTot = Math.round((store.wan?.mem_total_kb || 0) / 1024);
  const memUsed = Math.round(((store.wan?.mem_total_kb || 0) - (store.wan?.mem_avail_kb || 0)) / 1024);

  return (
    <div className="flex min-h-screen bg-[#f4f5f7] text-slate-900 dark:bg-[#0b0d11] dark:text-slate-100">
      {/* Desktop Left Hardware Rail */}
      <aside className="sticky top-0 hidden h-screen w-[238px] shrink-0 flex-col border-r border-slate-200/80 bg-white px-3 py-4 dark:border-white/7 dark:bg-[#10131a] md:flex">
        {/* Hardware Identity */}
        <div className="mb-5 flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs dark:bg-[#006fff]">
            <Router className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              {store.sys?.hostname || 'HiWiFi B70'}
            </div>
            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  onlineLines.length > 0 ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {onlineLines.length > 0 ? `${onlineLines.length} 线聚合在线` : '待认证'}
            </div>
          </div>
        </div>

        {/* Navigation Links with Shared-Element Pill */}
        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-[#006fff] dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebarActivePill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-xl bg-[#006fff]/[0.09] ring-1 ring-[#006fff]/15 dark:bg-white/10 dark:ring-white/10"
                  />
                )}
                <Icon className="relative z-10 h-[18px] w-[18px] shrink-0" />
                <span className="relative z-10">{item.label}</span>

                {item.id === 'multiwan' && (
                  <span className="relative z-10 ml-auto rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {onlineLines.length}/{enabledLines.length}
                  </span>
                )}
                {item.id === 'optimize' && (
                  <span
                    className={`relative z-10 ml-auto h-2 w-2 rounded-full ${
                      store.dns?.running ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                )}
                {item.id === 'wireguard' && (
                  <span
                    className={`relative z-10 ml-auto h-2 w-2 rounded-full ${
                      wgHealthy ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                )}
                {item.id === 'wifi' && (
                  <span className="relative z-10 ml-auto rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {onlineClients}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Rail Footer */}
        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-white/7">
          <a
            href="/cgi-bin/luci/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>OpenWrt 原生后台</span>
          </a>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100/80 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-200/70 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/12 cursor-pointer"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? '浅色' : '深色'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100/80 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-200/70 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/12 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200/75 bg-[#f4f5f7]/92 px-4 py-3.5 backdrop-blur-md dark:border-white/7 dark:bg-[#0b0d11]/92 md:px-7">
          <div className="min-w-0">
            <div className="flex items-baseline gap-3">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {currentNav.label}
              </h1>
              {store.wan && (
                <span className="hidden truncate text-xs text-slate-500 dark:text-slate-400 tabular lg:inline">
                  运行 {fmtUptime(store.wan.uptime)} · 内存 {memUsed}/{memTot} MB · 负载 {store.wan.load_1m}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="ghost" loading={refreshing} onClick={handleManualRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">刷新</span>
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                navigate('multiwan');
                setOpenAddSignal((n) => n + 1);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加账号</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1220px] flex-1 px-4 pt-5 pb-24 md:px-7 md:pb-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {view === 'overview' && (
                <OverviewView
                  wan={store.wan}
                  elastic={store.elastic}
                  wg={store.wg}
                  wifi={store.wifi}
                  clients={store.clients}
                  sys={store.sys}
                  dns={store.dns}
                  sqm={store.sqm}
                  lineRates={store.lineRates}
                  totalRx={store.totalRx}
                  totalTx={store.totalTx}
                  history={store.history}
                  dark={dark}
                  onNavigate={navigate}
                  onRefresh={() => store.refresh(true)}
                  onToast={pushToast}
                />
              )}

              {view === 'multiwan' && (
                <MultiWanView
                  wan={store.wan}
                  elastic={store.elastic}
                  lineRates={store.lineRates}
                  accounts={store.accounts}
                  acctLoading={store.acctLoading}
                  onRefresh={() => store.refresh(true)}
                  onFetchAccount={store.fetchAccountDetail}
                  onToast={pushToast}
                  openAddSignal={openAddSignal}
                />
              )}

              {view === 'optimize' && (
                <OptimizeView
                  dns={store.dns}
                  sqm={store.sqm}
                  onRefresh={() => store.refresh(true)}
                  onToast={pushToast}
                />
              )}

              {view === 'wireguard' && (
                <WireGuardView
                  wg={store.wg}
                  onRefresh={() => store.refresh(true)}
                  onToast={pushToast}
                />
              )}

              {view === 'wifi' && (
                <WifiClientsView
                  wifi={store.wifi}
                  clients={store.clients}
                  wolDevices={store.wolDevices}
                  onRefresh={() => store.refresh(true)}
                  onToast={pushToast}
                />
              )}

              {view === 'system' && (
                <SystemView
                  sys={store.sys}
                  logs={store.logs}
                  onFetchLogs={store.fetchLogs}
                  onToast={pushToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md dark:border-white/8 dark:bg-[#10131a]/95 md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = view === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium ${
                active ? 'text-[#006fff] dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>

      <ToastStack toasts={toasts} />
    </div>
  );
}
