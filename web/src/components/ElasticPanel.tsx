import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownCircle,
  ArrowUpCircle,
  Clock,
  Layers,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { Badge, Button, Card, Toggle, inputCls } from './ui';
import { routerApi } from '../lib/ubus';
import { fmtBytes, fmtSpeedCompact } from '../lib/format';
import type { ElasticStatus, LineRate } from '../types';

function fmtCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function ElasticPanel({
  elastic,
  lineRates,
  onRefresh,
  onToast,
}: {
  elastic: ElasticStatus | null;
  lineRates: Record<string, LineRate>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [mode, setMode] = useState<'hybrid' | 'devices' | 'bandwidth'>('hybrid');
  const [extraSlots, setExtraSlots] = useState(1);
  const [reserveSlots, setReserveSlots] = useState(1);
  const [devStart, setDevStart] = useState(2);
  const [bwUp, setBwUp] = useState(85);
  const [bwDown, setBwDown] = useState(20);
  const [cooldownSec, setCooldownSec] = useState(300);

  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (elastic && !hydrated) {
      setEnabled(elastic.enabled);
      setMode(elastic.mode || 'hybrid');
      setExtraSlots(elastic.extra_slots || 1);
      setReserveSlots(elastic.reserve_slots ?? 1);
      setDevStart(elastic.dev_start || 2);
      setBwUp(elastic.bw_up_mbps || 85);
      setBwDown(elastic.bw_down_mbps || 20);
      setCooldownSec(elastic.cooldown_sec || 300);
      setHydrated(true);
    }
  }, [elastic, hydrated]);

  const handleSave = async () => {
    setBusy('save');
    try {
      const r = await routerApi.elasticSave({
        enabled,
        mode,
        extra_slots: extraSlots,
        reserve_slots: reserveSlots,
        dev_start: devStart,
        bw_up_mbps: bwUp,
        bw_down_mbps: bwDown,
        cooldown_sec: cooldownSec,
      });
      onToast(r.message || '弹性策略已应用', r.ok ? 'ok' : 'err');
      setHydrated(false);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const handleSlotAction = async (op: 'scale_up' | 'scale_down', iface: string) => {
    setBusy(`${op}_${iface}`);
    try {
      const r = await routerApi.elasticAction(op, iface);
      onToast(r.message || '操作已完成', r.ok ? 'ok' : 'err');
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '操作失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const slots = elastic?.slots || [];
  const activeSlots = slots.filter((s) => s.desired === 'ACTIVE').length;

  return (
    <Card>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:bg-violet-500/18 dark:text-violet-400">
            <Layers className="h-4.5 w-4.5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15.5px] font-semibold text-slate-900 dark:text-white">
                弹性按需多拨扩容 (零闪断待命池)
              </h3>
              <Badge tone={elastic?.running ? 'ok' : 'neutral'} dot>
                {elastic?.running
                  ? `调度中 · ${activeSlots}/${slots.length} 槽位活跃`
                  : '未运行'}
              </Badge>
              {(elastic?.cooldown_remaining || 0) > 0 && (
                <Badge tone="warn">
                  <Clock className="h-3 w-3" />
                  冷却 {fmtCountdown(elastic?.cooldown_remaining || 0)} 后释放
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              为每个已启用账号（含后续新增账号）自动预建待命虚拟槽位：按需认证并网零闪断，离寝闲置自动注销归还名额。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>启用弹性扩容</span>
          <Toggle checked={enabled} onChange={setEnabled} label="启用弹性扩容" />
        </div>
      </div>

      {/* Live Trigger Signals Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Users className="h-3.5 w-3.5 text-[#006fff]" />
            当前活跃终端
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular">
            {elastic?.active_lan_devs ?? 0} <span className="text-xs font-normal text-slate-400">台</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            15 秒平均下行
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular">
            {elastic?.rx_mbps ?? 0} <span className="text-xs font-normal text-slate-400">Mbps</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="text-[11px] text-slate-400">弹性活跃 / 槽位总数</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-violet-600 dark:text-violet-400 tabular">
            {activeSlots} <span className="text-xs font-normal text-slate-400">/ {slots.length} 槽</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="text-[11px] text-slate-400">每号预留防顶名额</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular">
            {elastic?.reserve_slots ?? 1} <span className="text-xs font-normal text-slate-400">台 (给校外手机)</span>
          </div>
        </div>
      </div>

      {/* Live Elastic Slots List */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            待命 / 活跃弹性槽位（自动继承所有已启用账号）
          </span>
          <span className="text-[11px] text-slate-400">优先级：高权重电信优先扩容，低权重优先释放</span>
        </div>

        {slots.length === 0 ? (
          <div className="rounded-xl bg-slate-50 py-5 text-center text-xs text-slate-400 dark:bg-[#0f1219]">
            启用并保存弹性策略后，系统将为每个账号自动创建待命虚拟槽位
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {slots.map((s) => {
              const isOnline = s.desired === 'ACTIVE' && s.auth_status === 'online';
              const isActivating = s.desired === 'ACTIVE' && !isOnline;
              const rate = lineRates[s.id] || { rx: 0, tx: 0 };
              return (
                <div
                  key={s.id}
                  className={`flex flex-col gap-2.5 rounded-xl p-3.5 ring-1 transition ${
                    isOnline
                      ? 'bg-emerald-500/[0.04] ring-emerald-500/25 dark:bg-emerald-500/[0.07]'
                      : 'bg-slate-50/90 ring-slate-900/6 dark:bg-[#0f1219] dark:ring-white/8'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {s.id}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          归属 {s.parent_remark} · 权重 {s.weight}
                        </span>
                        {isOnline ? (
                          <Badge tone="ok" dot>聚合并网中</Badge>
                        ) : isActivating ? (
                          <Badge tone="warn" dot>正在上线…</Badge>
                        ) : (
                          <Badge tone="neutral" dot>待命中 (0 名额)</Badge>
                        )}
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular">
                        MAC {s.mac} · 内网 {s.ip || '获取中'}
                        {isOnline ? ` · 出口 ${s.exit_ip || '--'} · ↓ ${fmtSpeedCompact(rate.rx)} (${fmtBytes(s.rx_bytes)})` : ''}
                      </div>
                      {s.block_reason && s.desired === 'STANDBY' && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          <ShieldAlert className="h-3 w-3" />
                          {s.block_reason}
                        </div>
                      )}
                    </div>

                    {s.desired === 'ACTIVE' ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        loading={busy === `scale_down_${s.id}`}
                        onClick={() => handleSlotAction('scale_down', s.id)}
                      >
                        <ArrowDownCircle className="h-3.5 w-3.5" />
                        释放
                      </Button>
                    ) : (
                      <Button
                        size="xs"
                        variant="secondary"
                        loading={busy === `scale_up_${s.id}`}
                        onClick={() => handleSlotAction('scale_up', s.id)}
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5 text-[#006fff]" />
                        扩容上线
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Strategy Controls */}
      <div className="mt-5 border-t border-slate-100 pt-4 dark:border-white/7">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
              弹性触发模式
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1.5 dark:bg-[#0f1219]">
              {(
                [
                  { id: 'hybrid', title: '混合模式', desc: '设备或高带宽' },
                  { id: 'devices', title: '按设备数', desc: '终端在线触发' },
                  { id: 'bandwidth', title: '按高带宽', desc: '满速下载触发' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
                    mode === m.id
                      ? 'bg-white shadow-xs ring-1 ring-slate-900/6 dark:bg-[#1b202d] dark:ring-white/10'
                      : 'hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{m.title}</div>
                  <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                每账号额外槽位
              </label>
              <select
                value={extraSlots}
                onChange={(e) => setExtraSlots(Number(e.target.value))}
                className={inputCls}
              >
                <option value={1}>1 个 (每号最高 2 线)</option>
                <option value={2}>2 个 (每号最高 3 线)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                校外预留名额
              </label>
              <select
                value={reserveSlots}
                onChange={(e) => setReserveSlots(Number(e.target.value))}
                className={inputCls}
              >
                <option value={1}>预留 1 台 (防顶号)</option>
                <option value={0}>不预留 (用满 3 台)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                缩容冷却时间
              </label>
              <select
                value={cooldownSec}
                onChange={(e) => setCooldownSec(Number(e.target.value))}
                className={inputCls}
              >
                <option value={180}>3 分钟</option>
                <option value={300}>5 分钟 (推荐)</option>
                <option value={600}>10 分钟</option>
                <option value={900}>15 分钟</option>
              </select>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              设备扩容起始数 (台)
            </label>
            <input
              type="number"
              min={1}
              max={10}
              disabled={mode === 'bandwidth'}
              value={devStart}
              onChange={(e) => setDevStart(Number(e.target.value) || 2)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              高带宽扩容阈值 (Mbps)
            </label>
            <input
              type="number"
              min={20}
              max={300}
              disabled={mode === 'devices'}
              value={bwUp}
              onChange={(e) => setBwUp(Number(e.target.value) || 85)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              闲置缩容阈值 (Mbps)
            </label>
            <input
              type="number"
              min={5}
              max={100}
              value={bwDown}
              onChange={(e) => setBwDown(Number(e.target.value) || 20)}
              className={inputCls}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-violet-500" />
            {elastic?.last_event || '新增任意校园网账号后将自动继承弹性槽位策略'}
          </span>
          <Button variant="primary" loading={busy === 'save'} onClick={handleSave}>
            保存并应用弹性策略
          </Button>
        </div>
      </div>
    </Card>
  );
}
