import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Cpu,
  ExternalLink,
  Power,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Card, Modal } from '../components/ui';
import { routerApi } from '../lib/ubus';
import { fmtUptime } from '../lib/format';
import type { SysOverview } from '../types';

export function SystemView({
  sys,
  logs,
  onFetchLogs,
  onToast,
}: {
  sys: SysOverview | null;
  logs: { campus: string; watchdog: string };
  onFetchLogs: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [logTab, setLogTab] = useState<'campus' | 'watchdog'>('campus');
  const [busy, setBusy] = useState('');
  const [rebootModal, setRebootModal] = useState(false);

  const memTot = Math.round((sys?.mem_total_kb || 0) / 1024);
  const memAvl = Math.round((sys?.mem_avail_kb || 0) / 1024);
  const diskTot = ((sys?.overlay_total_kb || 0) / 1024).toFixed(1);
  const diskAvl = ((sys?.overlay_avail_kb || 0) / 1024).toFixed(1);

  const runSys = async (op: string) => {
    setBusy(op);
    try {
      const r = await routerApi.sysAction(op);
      onToast(r.message || '操作已完成', r.ok ? 'ok' : 'err');
      if (op === 'clear_logs') await onFetchLogs();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const activeLog = logTab === 'watchdog' ? logs.watchdog : logs.campus;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Hardware Spec Card */}
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#006fff]" />
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">硬件规格与运行状态</h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { k: '设备型号', v: sys?.model || 'HiWiFi B70 (HC5962)' },
              { k: '处理器架构', v: sys?.arch || 'MT7621 Dual-Core' },
              { k: '系统版本', v: sys?.os || 'ImmortalWrt 25.12.2' },
              { k: 'Linux 内核', v: sys?.kernel || '--', mono: true },
              { k: '持续运行时间', v: fmtUptime(sys?.uptime || 0), mono: true },
              { k: '平均负载 (1/5/15m)', v: sys?.load || '--', mono: true },
              { k: '剩余可用内存', v: `${memAvl} MB / ${memTot} MB`, mono: true },
              { k: '可用 Overlay 闪存', v: `${diskAvl} MB / ${diskTot} MB`, mono: true },
            ].map((item) => (
              <div key={item.k} className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
                <div className="text-[11px] text-slate-400">{item.k}</div>
                <div
                  className={`mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white ${
                    item.mono ? 'font-mono tabular' : ''
                  }`}
                >
                  {item.v}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Guards & Actions Card */}
        <Card className="flex flex-col">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">三层自愈保活与维护</h3>
          </div>

          <div className="flex-1 space-y-2.5">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">校园网秒级掉线重连</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  mwan3.user 监听链路状态，断网 5–8 秒内自动触发重登。
                </div>
              </div>
              <Badge tone={sys?.instant_reauth ? 'ok' : 'warn'} dot>
                {sys?.instant_reauth ? '运行中' : '未启用'}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">校园网定时兜底巡检</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  每 {sys?.cron_interval || 2} 分钟自动核验所有启用线路连通性。
                </div>
              </div>
              <Badge tone="ok" dot>
                运行中
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">5GHz 无线驱动看门狗</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  每分钟监控 MT76x2E 收包活性，异常时自动重载驱动自愈。
                </div>
              </div>
              <Badge tone={sys?.watchdog_enabled ? 'ok' : 'warn'} dot>
                {sys?.watchdog_enabled ? '运行中' : '未启用'}
              </Badge>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-white/7">
            <Button size="sm" variant="secondary" loading={busy === 'reload_wifi'} onClick={() => runSys('reload_wifi')}>
              <Radio className="h-3.5 w-3.5" />
              重载无线网络
            </Button>
            <Button size="sm" variant="dangerSoft" onClick={() => setRebootModal(true)}>
              <Power className="h-3.5 w-3.5" />
              重启路由器
            </Button>
            <a
              href="/cgi-bin/luci/"
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
            >
              OpenWrt 原生后台 (LuCI)
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </Card>
      </div>

      {/* Live Log Viewer */}
      <Card className="p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-white/7">
          <div className="flex items-center gap-3">
            <Terminal className="h-4 w-4 text-slate-500" />
            <div className="relative inline-flex rounded-xl bg-slate-100 p-1 dark:bg-white/6">
              {(
                [
                  { id: 'campus', label: '校园网认证与保活日志' },
                  { id: 'watchdog', label: '5G 看门狗日志' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLogTab(t.id)}
                  className={`relative z-10 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    logTab === t.id
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                  }`}
                >
                  {logTab === t.id && (
                    <motion.span
                      layoutId="logTabPill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-xs ring-1 ring-slate-900/5 dark:bg-[#232938] dark:ring-white/10"
                    />
                  )}
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="ghost"
              loading={busy === 'refresh_logs'}
              onClick={async () => {
                setBusy('refresh_logs');
                try {
                  await onFetchLogs();
                } finally {
                  setBusy('');
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            <Button size="xs" variant="ghost" loading={busy === 'clear_logs'} onClick={() => runSys('clear_logs')}>
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </Button>
          </div>
        </div>

        <pre className="max-h-[360px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-300">
          {activeLog && activeLog.trim() ? activeLog.trim() : '暂无日志记录（系统运行平稳）'}
        </pre>
      </Card>

      <Modal
        open={rebootModal}
        onClose={() => setRebootModal(false)}
        title="确认重启 HiWiFi B70"
        widthClass="max-w-sm"
      >
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          重启期间局域网与外网将中断约 45 秒，启动完成后校园网多拨账号与 WireGuard 隧道会自动重连。
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRebootModal(false)}>
            取消
          </Button>
          <Button
            variant="danger"
            loading={busy === 'reboot'}
            onClick={async () => {
              await runSys('reboot');
              setRebootModal(false);
            }}
          >
            立即重启
          </Button>
        </div>
      </Modal>
    </div>
  );
}
