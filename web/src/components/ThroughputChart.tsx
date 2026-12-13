import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, ArrowDown, ArrowUp, Gauge } from 'lucide-react';
import { Card } from './ui';
import { fmtBytes, fmtMbps } from '../lib/format';
import type { SpeedPoint, WanLine } from '../types';

const LINE_COLORS = ['#006fff', '#06b6d4', '#8b5cf6', '#f59e0b', '#ec4899'];

export function ThroughputChart({
  history,
  lines,
  totalRx,
  totalTx,
  dark,
}: {
  history: SpeedPoint[];
  lines: WanLine[];
  totalRx: number;
  totalTx: number;
  dark: boolean;
}) {
  const [mode, setMode] = useState<'total' | 'lines'>('total');

  const peakRx = useMemo(() => {
    return history.reduce((m, p) => Math.max(m, Number(p.totalRx) || 0), 0);
  }, [history]);

  const totalTransferred = useMemo(() => {
    const primary = lines.find((l) => l.is_primary || l.id === 'wan');
    if (primary) return Number(primary.rx_bytes || 0) + Number(primary.tx_bytes || 0);
    return lines.reduce((s, l) => s + Number(l.rx_bytes || 0) + Number(l.tx_bytes || 0), 0);
  }, [lines]);

  const gridStroke = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const axisTick = dark ? '#64748b' : '#94a3b8';

  return (
    <Card className="flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#006fff]" />
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">实时聚合吞吐曲线</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            2.5 秒实时采样 · 悬停可查看精确时刻与分线下载速率
          </p>
        </div>

        {/* Sliding Segmented Control */}
        <div className="relative inline-flex rounded-xl bg-slate-100 p-1 dark:bg-white/6">
          {(
            [
              { id: 'total', label: '总聚合上下行' },
              { id: 'lines', label: '分线路下载对比' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`relative z-10 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                mode === tab.id
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
              }`}
            >
              {mode === tab.id && (
                <motion.span
                  layoutId="chartModePill"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute inset-0 -z-10 rounded-lg bg-white shadow-xs ring-1 ring-slate-900/5 dark:bg-[#232938] dark:ring-white/10"
                />
              )}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Numeric KPI Row */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            <ArrowDown className="h-3.5 w-3.5 text-[#006fff]" />
            当前下载
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white tabular">
            {fmtMbps(totalRx)} <span className="text-xs font-normal text-slate-400">Mbps</span>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            <ArrowUp className="h-3.5 w-3.5 text-emerald-500" />
            当前上传
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white tabular">
            {fmtMbps(totalTx)} <span className="text-xs font-normal text-slate-400">Mbps</span>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            <Gauge className="h-3.5 w-3.5 text-cyan-500" />
            窗口峰值
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white tabular">
            {peakRx >= 10 ? peakRx.toFixed(1) : peakRx.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-400">Mbps</span>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
          <div className="text-[11.5px] text-slate-500 dark:text-slate-400">本次开机总流量</div>
          <div className="mt-0.5 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white tabular">
            {fmtBytes(totalTransferred)}
          </div>
        </div>
      </div>

      {/* Recharts Interactive Area Chart */}
      <div className="mt-4 h-[215px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="gradTotalRx" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#006fff" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#006fff" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="gradTotalTx" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
              </linearGradient>
              {lines.map((l, i) => (
                <linearGradient key={l.id} id={`gradLine_${l.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={LINE_COLORS[i % LINE_COLORS.length]} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={LINE_COLORS[i % LINE_COLORS.length]} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>

            <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 11, fill: axisTick }}
              tickLine={false}
              axisLine={false}
              minTickGap={32}
            />
            <YAxis
              tick={{ fontSize: 11, fill: axisTick }}
              tickLine={false}
              axisLine={false}
              domain={[0, (dataMax: number) => Math.max(5, Math.ceil(dataMax * 1.2))]}
              tickFormatter={(v) => `${v}`}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || !payload.length) return null;
                return (
                  <div className="rounded-xl bg-white/96 px-3 py-2.5 text-xs shadow-xl ring-1 ring-slate-900/10 dark:bg-[#1a1f2c]/96 dark:ring-white/12">
                    <div className="mb-1.5 font-mono text-[11px] text-slate-400">
                      {label || '采样点'}
                    </div>
                    <div className="flex flex-col gap-1">
                      {payload.map((entry) => (
                        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 tabular">
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: entry.color }}
                            />
                            {entry.name}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {Number(entry.value || 0).toFixed(2)} Mbps
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }}
            />

            {mode === 'total' ? (
              <>
                <Area
                  type="monotone"
                  dataKey="totalRx"
                  name="总下载"
                  stroke="#006fff"
                  strokeWidth={2.2}
                  fill="url(#gradTotalRx)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="totalTx"
                  name="总上传"
                  stroke="#10b981"
                  strokeWidth={1.8}
                  fill="url(#gradTotalTx)"
                  isAnimationActive={false}
                />
              </>
            ) : (
              lines.map((l, i) => (
                <Area
                  key={l.id}
                  type="monotone"
                  dataKey={`rx_${l.id}`}
                  name={`${l.remark || l.id} (${l.id})`}
                  stackId="1"
                  stroke={LINE_COLORS[i % LINE_COLORS.length]}
                  strokeWidth={2}
                  fill={`url(#gradLine_${l.id})`}
                  isAnimationActive={false}
                />
              ))
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
