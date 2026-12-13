import React from 'react';
import { motion } from 'framer-motion';
import {
  Globe,
  Router,
  ShieldCheck,
  Wifi,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Zap,
  Laptop,
} from 'lucide-react';
import { Badge, Card } from './ui';
import { fmtHandshake, fmtMbps, fmtSpeedCompact, shortIsp } from '../lib/format';
import type { ElasticStatus, LanClient, LineRate, ViewId, WanStatus, WgStatus, WifiStatus } from '../types';

export function NetworkTopology({
  wan,
  elastic,
  wg,
  wifi,
  clients,
  lineRates,
  totalRx,
  totalTx,
  onNavigate,
}: {
  wan: WanStatus | null;
  elastic?: ElasticStatus | null;
  wg: WgStatus | null;
  wifi: WifiStatus | null;
  clients: LanClient[];
  lineRates: Record<string, LineRate>;
  totalRx: number;
  totalTx: number;
  onNavigate: (v: ViewId) => void;
}) {
  const activeElastic = (elastic?.slots || []).filter((s) => s.desired === 'ACTIVE');
  const lines = [
    ...(wan?.lines || []),
    ...activeElastic.map((s) => ({
      id: s.id,
      enabled: true,
      is_primary: false,
      remark: `${s.parent_remark} · 弹性`,
      weight: s.weight,
      up: s.up,
      ip: s.ip,
      auth_status: s.auth_status as 'online' | 'portal' | 'error' | 'down' | 'unknown',
      auth_msg: s.auth_msg,
      exit_ip: s.exit_ip,
      isp: s.isp,
    })),
  ];
  const enabledLines = lines.filter((l) => l.enabled);
  const onlineLines = enabledLines.filter((l) => l.up && l.auth_status === 'online');
  const totalWeight = enabledLines.reduce((s, l) => s + (Number(l.weight) || 1), 0) || 1;

  const wgHealthy = !!(wg && wg.enabled && wg.up && wg.handshake_age >= 0 && wg.handshake_age < 240);
  const onlineClients = clients.filter((c) => c.online);
  const activeRadios = (wifi?.radios || []).filter((r) => r.up);

  const memTot = (wan?.mem_total_kb || 247768) / 1024;
  const memUsed = Math.max(0, memTot - (wan?.mem_avail_kb || 0) / 1024);
  const memPct = Math.round((memUsed / memTot) * 100);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-white/7">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#006fff]/10 text-[#006fff] dark:bg-blue-500/15 dark:text-blue-400">
            <Router className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">实时网络拓扑</h3>
          </div>
          <Badge tone={onlineLines.length > 0 ? 'ok' : 'warn'} dot>
            {onlineLines.length}/{enabledLines.length} 出口在线
          </Badge>
          {wan?.instant_reauth && (
            <Badge tone="blue" className="hidden sm:inline-flex">
              <Zap className="h-3 w-3" />
              秒级断线自愈
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular">
          <span className="inline-flex items-center gap-1 font-medium text-[#006fff] dark:text-blue-400">
            <ArrowDown className="h-3.5 w-3.5" />
            {fmtMbps(totalRx)} Mbps
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
            <ArrowUp className="h-3.5 w-3.5" />
            {fmtMbps(totalTx)} Mbps
          </span>
        </div>
      </div>

      {/* Recessed Topology Canvas */}
      <div className="relative bg-slate-50/80 p-5 dark:bg-[#0f1219]">
        {/* Subtle technical dot grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.14]"
          style={{
            backgroundImage: 'radial-gradient(circle, rgba(100,116,139,0.35) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        <div className="relative grid grid-cols-1 items-center gap-4 lg:grid-cols-[minmax(0,1fr)_56px_248px_56px_minmax(0,1fr)] lg:gap-0">
          {/* LEFT: Campus Multi-WAN Uplinks */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                校园网多拨出口
              </span>
              <button
                type="button"
                onClick={() => onNavigate('multiwan')}
                className="inline-flex items-center text-xs font-medium text-[#006fff] hover:underline cursor-pointer"
              >
                管理 <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {lines.length === 0 ? (
              <div className="rounded-xl bg-white p-3.5 text-center text-xs text-slate-400 ring-1 ring-slate-200/80 dark:bg-[#151922] dark:ring-white/8">
                正在读取线路…
              </div>
            ) : (
              lines.map((l, idx) => {
                const isOn = l.enabled && l.up && l.auth_status === 'online';
                const rate = lineRates[l.id] || { rx: 0, tx: 0 };
                const pct = l.enabled ? Math.round(((Number(l.weight) || 1) / totalWeight) * 100) : 0;
                const accent = idx === 0 ? 'bg-[#006fff]' : 'bg-cyan-500';
                return (
                  <motion.button
                    key={l.id}
                    type="button"
                    whileHover={{ y: -1 }}
                    onClick={() => onNavigate('multiwan')}
                    className="group relative flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-900/[0.07] shadow-xs transition hover:ring-[#006fff]/40 dark:bg-[#151922] dark:ring-white/8 dark:hover:ring-blue-400/40 cursor-pointer"
                  >
                    <span className={`h-9 w-1 rounded-full ${isOn ? accent : 'bg-slate-300 dark:bg-slate-700'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Globe className={`h-3.5 w-3.5 shrink-0 ${isOn ? 'text-[#006fff] dark:text-blue-400' : 'text-slate-400'}`} />
                        <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                          {l.remark || l.id}
                        </span>
                        <span className="ml-auto font-mono text-[11px] font-medium text-slate-400">
                          {l.enabled ? `${pct}%` : '停用'}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-slate-400 tabular">
                        <span className="truncate font-mono">
                          {l.exit_ip || l.ip || '未分配'}{l.isp ? ` · ${shortIsp(l.isp)}` : ''}
                        </span>
                        <span className="shrink-0 font-mono font-medium text-slate-700 dark:text-slate-200">
                          {isOn ? `↓ ${fmtSpeedCompact(rate.rx)}` : (l.auth_msg || '离线')}
                        </span>
                      </div>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>

          {/* SVG Connector Left -> Center */}
          <div className="hidden h-36 w-14 lg:block">
            <svg viewBox="0 0 56 144" className="h-full w-full overflow-visible">
              {lines.slice(0, 4).map((l, idx, arr) => {
                const isOn = l.enabled && l.up && l.auth_status === 'online';
                const rate = lineRates[l.id]?.rx || 0;
                const y1 = arr.length === 1 ? 72 : 28 + (idx * 88) / Math.max(1, arr.length - 1);
                const color = idx === 0 ? '#006fff' : '#06b6d4';
                return (
                  <g key={l.id}>
                    <path
                      d={`M 0 ${y1} C 28 ${y1}, 28 72, 56 72`}
                      fill="none"
                      stroke={isOn ? color : 'rgba(148,163,184,0.35)'}
                      strokeOpacity={isOn ? 0.28 : 0.6}
                      strokeWidth="2.5"
                    />
                    {isOn && (
                      <path
                        d={`M 0 ${y1} C 28 ${y1}, 28 72, 56 72`}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.5"
                        strokeDasharray="5 19"
                        strokeLinecap="round"
                        className={rate > 125000 ? 'animate-flow-fast' : 'animate-flow'}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* CENTER: HiWiFi B70 Hardware Core */}
          <div className="relative mx-auto w-full max-w-[260px] rounded-2xl bg-gradient-to-b from-white to-slate-50/90 p-4 ring-1 ring-slate-900/10 shadow-md dark:from-[#1b202d] dark:to-[#141822] dark:ring-white/12">
            {/* Subtle hardware status LED bar */}
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${onlineLines.length > 0 ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]' : 'bg-amber-500'}`} />
                <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">GATEWAY CORE</span>
              </div>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-slate-600 dark:bg-white/8 dark:text-slate-300">
                192.168.1.1
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm dark:bg-[#006fff]">
                <Router className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                  HiWiFi B70
                </div>
                <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                  MT7621 · ImmortalWrt 25.12
                </div>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100/80 p-2.5 text-center dark:bg-black/25">
              <div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400">分流模式</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {wan?.mode === 'sticky' ? '粘性防掉线' : '极速叠加'}
                </div>
              </div>
              <div className="border-l border-slate-200/80 dark:border-white/8">
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400">内存 / 负载</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular">
                  {memPct}% · {wan?.load_1m || '0.00'}
                </div>
              </div>
            </div>
          </div>

          {/* SVG Connector Center -> Right */}
          <div className="hidden h-36 w-14 lg:block">
            <svg viewBox="0 0 56 144" className="h-full w-full overflow-visible">
              {/* Top branch: WireGuard */}
              <path
                d="M 0 72 C 28 72, 28 36, 56 36"
                fill="none"
                stroke={wgHealthy ? '#10b981' : 'rgba(148,163,184,0.35)'}
                strokeOpacity={wgHealthy ? 0.3 : 0.6}
                strokeWidth="2.5"
              />
              {wgHealthy && (
                <path
                  d="M 0 72 C 28 72, 28 36, 56 36"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeDasharray="5 19"
                  strokeLinecap="round"
                  className="animate-flow"
                />
              )}
              {/* Bottom branch: LAN / Wi-Fi */}
              <path
                d="M 0 72 C 28 72, 28 108, 56 108"
                fill="none"
                stroke="#006fff"
                strokeOpacity={0.28}
                strokeWidth="2.5"
              />
              <path
                d="M 0 72 C 28 72, 28 108, 56 108"
                fill="none"
                stroke="#006fff"
                strokeWidth="2.5"
                strokeDasharray="5 19"
                strokeLinecap="round"
                className={totalRx > 125000 ? 'animate-flow-fast' : 'animate-flow'}
              />
            </svg>
          </div>

          {/* RIGHT: WireGuard & LAN/Wi-Fi Branches */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                穿透隧道与局域网
              </span>
            </div>

            {/* WireGuard Node */}
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              onClick={() => onNavigate('wireguard')}
              className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-900/[0.07] shadow-xs transition hover:ring-emerald-500/40 dark:bg-[#151922] dark:ring-white/8 cursor-pointer"
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                wgHealthy
                  ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                  : 'bg-slate-100 text-slate-400 dark:bg-white/6'
              }`}>
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-slate-900 dark:text-white">WireGuard 隧道</span>
                  <Badge tone={wgHealthy ? 'ok' : wg?.enabled ? 'warn' : 'neutral'}>
                    {wgHealthy ? '已连通' : wg?.enabled ? '握手中' : '已关'}
                  </Badge>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">{wg?.endpoint_host ? `${wg.endpoint_host}:${wg.endpoint_port}` : '未配置'}</span>
                  <span className="shrink-0">{wg?.enabled ? fmtHandshake(wg.handshake_age) : '--'}</span>
                </div>
              </div>
            </motion.button>

            {/* Wi-Fi & LAN Clients Node */}
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              onClick={() => onNavigate('wifi')}
              className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-900/[0.07] shadow-xs transition hover:ring-[#006fff]/40 dark:bg-[#151922] dark:ring-white/8 cursor-pointer"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#006fff]/10 text-[#006fff] dark:bg-blue-500/15 dark:text-blue-400">
                <Wifi className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-slate-900 dark:text-white">无线与局域网终端</span>
                  <Badge tone="blue">
                    <Laptop className="h-3 w-3" />
                    {onlineClients.length} 台在线
                  </Badge>
                </div>
                <div className="mt-1 truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                  {activeRadios.length
                    ? activeRadios.map((r) => `${r.ssid} (${r.band})`).join(' · ')
                    : '无线未开启'}
                </div>
              </div>
            </motion.button>
          </div>
        </div>
      </div>
    </Card>
  );
}
