import React, { useState } from 'react';
import {
  Cable,
  ChevronRight,
  Cpu,
  Gauge,
  Globe,
  RefreshCw,
  Shield,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { Badge, Button, Card, Toggle } from '../components/ui';
import { NetworkTopology } from '../components/NetworkTopology';
import { ThroughputChart } from '../components/ThroughputChart';
import { routerApi } from '../lib/ubus';
import { fmtBytes, fmtHandshake, fmtSpeedCompact, fmtUptime, shortIsp } from '../lib/format';
import type {
  DnsStatus,
  ElasticStatus,
  LanClient,
  LineRate,
  SpeedPoint,
  SqmStatus,
  SysOverview,
  ViewId,
  WanStatus,
  WgStatus,
  WifiStatus,
} from '../types';

export function OverviewView({
  wan,
  elastic,
  wg,
  wifi,
  clients,
  sys,
  dns,
  sqm,
  lineRates,
  totalRx,
  totalTx,
  history,
  dark,
  onNavigate,
  onRefresh,
  onToast,
}: {
  wan: WanStatus | null;
  elastic: ElasticStatus | null;
  wg: WgStatus | null;
  wifi: WifiStatus | null;
  clients: LanClient[];
  sys: SysOverview | null;
  dns: DnsStatus | null;
  sqm: SqmStatus | null;
  lineRates: Record<string, LineRate>;
  totalRx: number;
  totalTx: number;
  history: SpeedPoint[];
  dark: boolean;
  onNavigate: (v: ViewId) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [busyKey, setBusyKey] = useState<string>('');

  const runAction = async (key: string, fn: () => Promise<{ ok?: boolean; message?: string }>) => {
    setBusyKey(key);
    try {
      const r = await fn();
      onToast(r.message || '操作已完成', r.ok === false ? 'err' : 'ok');
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const lines = wan?.lines || [];
  const onlineClients = clients.filter((c) => c.online);
  const wgHealthy = !!(wg && wg.enabled && wg.up && wg.handshake_age >= 0 && wg.handshake_age < 240);

  const memTot = (wan?.mem_total_kb || 247768) / 1024;
  const memAvl = (wan?.mem_avail_kb || 0) / 1024;
  const memUsed = Math.max(0, memTot - memAvl);
  const memPct = Math.min(100, Math.round((memUsed / memTot) * 100));

  const ct = wan?.conntrack_count || 0;
  const ctMax = wan?.conntrack_max || 32768;
  const ctPct = Math.min(100, Math.max(2, Math.round((ct / ctMax) * 100)));

  const ovTot = (sys?.overlay_total_kb || 99660) / 1024;
  const ovUse = (sys?.overlay_used_kb || 0) / 1024;
  const ovAvl = (sys?.overlay_avail_kb || 0) / 1024;
  const ovPct = Math.min(100, Math.max(1, Math.round((ovUse / ovTot) * 100)));

  return (
    <div className="space-y-4">
      {/* 1. Live Hardware Topology Map */}
      <NetworkTopology
        wan={wan}
        elastic={elastic}
        wg={wg}
        wifi={wifi}
        clients={clients}
        lineRates={lineRates}
        totalRx={totalRx}
        totalTx={totalTx}
        onNavigate={onNavigate}
      />

      {/* 2. Interactive Multi-Series Recharts Throughput Graph */}
      <ThroughputChart
        history={history}
        lines={lines}
        totalRx={totalRx}
        totalTx={totalTx}
        dark={dark}
      />

      {/* 2.5 Quick Acceleration & QoS Status Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('optimize')}
          className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-slate-900/[0.06] shadow-xs transition hover:ring-[#006fff]/35 dark:bg-[#151922] dark:ring-white/[0.07] cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#006fff]/10 text-[#006fff] dark:bg-blue-500/15 dark:text-blue-400">
              <Shield className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">SmartDNS &amp; 全局去广告</span>
                <Badge tone={dns?.running ? 'ok' : 'neutral'} dot>
                  {dns?.running ? '加速中' : '未启用'}
                </Badge>
              </div>
              <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                {dns?.adblock && dns?.adblock_rules
                  ? `Anti-AD ${dns.adblock_rules.toLocaleString()} 条拦截规则 · 0ms 乐观缓存`
                  : '多路 DoH/DoT 优选最快 IP'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('optimize')}
          className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-slate-900/[0.06] shadow-xs transition hover:ring-emerald-500/35 dark:bg-[#151922] dark:ring-white/[0.07] cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
              <Gauge className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">SQM 智能流控</span>
                <Badge tone={sqm?.active ? 'ok' : 'neutral'} dot>
                  {sqm?.active ? sqm.preset === 'upload_only' ? '仅控上行' : sqm.preset === 'cake' ? 'CAKE' : '游戏双控' : '关闭 · 满血'}
                </Badge>
              </div>
              <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                {sqm?.active
                  ? `队列 ${sqm.tc_qdisc || sqm.qdisc} · 上行 ${Math.round((sqm.upload || 0) / 1000)}M${sqm.download ? ` / 下行 ${Math.round(sqm.download / 1000)}M` : ' (下行满速)'}`
                  : '点击一键切换「仅控上行」或「游戏防卡模式」'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      </div>

      {/* 3. Quick Control 2x2 Bento Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Multi-WAN Quick Card */}
        <Card className="flex flex-col">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#006fff]" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">校园网多拨快控</h3>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="ghost"
                loading={busyKey === 'keepalive'}
                onClick={() => runAction('keepalive', () => routerApi.action('keepalive'))}
              >
                <RefreshCw className="h-3 w-3" />
                巡检
              </Button>
              <button
                type="button"
                onClick={() => onNavigate('multiwan')}
                className="inline-flex items-center text-xs font-medium text-[#006fff] hover:underline cursor-pointer"
              >
                全部管理 <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2.5">
            {lines.map((l) => {
              const isOn = l.enabled && l.up && l.auth_status === 'online';
              const rate = lineRates[l.id] || { rx: 0, tx: 0 };
              return (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          !l.enabled
                            ? 'bg-slate-400'
                            : isOn
                            ? 'bg-emerald-500'
                            : l.up
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                      />
                      <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                        {l.remark || l.id}
                      </span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 dark:bg-white/8 dark:text-slate-300">
                        {l.id}
                      </span>
                      {l.online_devices_count >= 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('multiwan')}
                          className="rounded-full bg-[#006fff]/10 px-2 py-0.5 text-[11px] font-medium text-[#006fff] hover:bg-[#006fff]/18 dark:bg-blue-500/18 dark:text-blue-300 cursor-pointer"
                        >
                          {l.online_devices_count} 台在线
                        </button>
                      )}
                      {l.has_mab === 1 && <Badge tone="ok">无感开</Badge>}
                    </div>
                    <div className="mt-1 truncate font-mono text-[11.5px] text-slate-500 dark:text-slate-400 tabular">
                      {l.exit_ip || l.ip || '未获取 IP'}
                      {l.isp ? ` · ${shortIsp(l.isp)}` : ''}
                      {isOn ? ` · ↓ ${fmtSpeedCompact(rate.rx)}` : ` · ${l.auth_msg || '待登录'}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isOn && l.enabled && (
                      <Button
                        size="xs"
                        variant="secondary"
                        loading={busyKey === `login_${l.id}`}
                        onClick={() => runAction(`login_${l.id}`, () => routerApi.action('login', l.id))}
                      >
                        登录
                      </Button>
                    )}
                    <Toggle
                      checked={l.enabled}
                      disabled={busyKey === `toggle_${l.id}`}
                      label={`切换 ${l.id}`}
                      onChange={(next) =>
                        runAction(`toggle_${l.id}`, () => routerApi.toggleLine(l.id, next))
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* WireGuard Quick Card */}
        <Card className="flex flex-col">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">WireGuard 隧道</h3>
            </div>
            <Toggle
              checked={!!wg?.enabled}
              disabled={busyKey === 'wg_toggle'}
              label="开关 WireGuard"
              onChange={(next) => runAction('wg_toggle', () => routerApi.wgToggle(next))}
            />
          </div>

          <div className="grid flex-1 grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0f1219]">
              <div className="text-[11px] text-slate-400">隧道状态</div>
              <div className="mt-1">
                <Badge tone={wgHealthy ? 'ok' : wg?.enabled ? 'warn' : 'neutral'} dot>
                  {wgHealthy ? '已连通' : wg?.enabled ? '等待握手' : '已停用'}
                </Badge>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0f1219]">
              <div className="text-[11px] text-slate-400">最近握手</div>
              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {wg?.enabled ? fmtHandshake(wg.handshake_age) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0f1219]">
              <div className="text-[11px] text-slate-400">中继服务器</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {wg?.endpoint_host ? `${wg.endpoint_host}:${wg.endpoint_port}` : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0f1219]">
              <div className="text-[11px] text-slate-400">累计隧道流量</div>
              <div className="mt-1 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular">
                ↓ {fmtBytes(wg?.rx_bytes || 0)} / ↑ {fmtBytes(wg?.tx_bytes || 0)}
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-white/7">
            <div className="flex items-center gap-1.5">
              {wg?.allow_lan && <Badge tone="neutral">LAN 穿透</Badge>}
              {wg?.allow_campus && <Badge tone="neutral">校园网 10.x 穿透</Badge>}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('wireguard')}
              className="inline-flex items-center font-medium text-[#006fff] hover:underline cursor-pointer"
            >
              详细配置 <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>

        {/* Wi-Fi Quick Control Card */}
        <Card className="flex flex-col">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-[#006fff]" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">双频无线网络</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('wifi')}
              className="inline-flex items-center text-xs font-medium text-[#006fff] hover:underline cursor-pointer"
            >
              名称与密码 <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5">
            {(wifi?.radios || []).map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-[#0f1219]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${r.up ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{r.ssid || r.id}</span>
                    <Badge tone={r.band === '5G' ? 'blue' : 'neutral'}>{r.band}</Badge>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    信道 {r.up && r.live_channel ? r.live_channel : r.channel} · {r.htmode} · {r.txpower || '--'} dBm ·{' '}
                    {r.clients} 台无线终端
                  </div>
                </div>
                <Toggle
                  checked={r.enabled}
                  disabled={busyKey === `wf_${r.id}`}
                  label={`开关 ${r.band} 无线`}
                  onChange={(next) =>
                    runAction(`wf_${r.id}`, () =>
                      routerApi.wifiSave({
                        radio: r.id,
                        enabled: next,
                        ssid: '',
                        key: '',
                        channel: '',
                        htmode: '',
                      })
                    )
                  }
                />
              </div>
            ))}
          </div>
        </Card>

        {/* Hardware & Clients Health Card */}
        <Card className="flex flex-col">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-slate-600 dark:text-slate-300" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">硬件资源与终端</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="inline-flex items-center text-xs font-medium text-[#006fff] hover:underline cursor-pointer"
            >
              系统日志 <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">内存占用</span>
                <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular">
                  {Math.round(memUsed)} / {Math.round(memTot)} MB ({memPct}%)
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-[#006fff] transition-all duration-500"
                  style={{ width: `${memPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Conntrack 连接数</span>
                <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular">
                  {ct} / {ctMax}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-cyan-500 transition-all duration-500"
                  style={{ width: `${ctPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Overlay 闪存</span>
                <span className="font-mono font-medium text-slate-700 dark:text-slate-200 tabular">
                  剩余 {ovAvl.toFixed(1)} MB / {ovTot.toFixed(0)} MB
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${ovPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/7">
            <div className="flex flex-wrap gap-1.5">
              {onlineClients.slice(0, 4).map((c) => (
                <span
                  key={c.mac}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 dark:bg-white/8 dark:text-slate-200"
                >
                  {c.conn === 'wired' ? (
                    <Cable className="h-3 w-3 text-slate-400" />
                  ) : (
                    <Wifi className="h-3 w-3 text-[#006fff]" />
                  )}
                  {c.name || c.ip}
                </span>
              ))}
              {onlineClients.length === 0 && (
                <span className="text-xs text-slate-400">暂无活跃终端</span>
              )}
            </div>
            <span className="font-mono text-[11.5px] text-slate-400 tabular">
              已运行 {fmtUptime(wan?.uptime || 0)}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
