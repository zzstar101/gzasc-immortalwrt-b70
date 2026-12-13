import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Edit3,
  Globe,
  KeyRound,
  MonitorSmartphone,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  Zap,
} from 'lucide-react';
import { Badge, Button, Card, Modal, PasswordInput, Toggle, inputCls } from '../components/ui';
import { ElasticPanel } from '../components/ElasticPanel';
import { routerApi } from '../lib/ubus';
import { fmtBytes, fmtSpeedCompact, shortIsp } from '../lib/format';
import type { AccountDetail, ElasticStatus, LineRate, WanLine, WanStatus } from '../types';

export function MultiWanView({
  wan,
  elastic,
  lineRates,
  accounts,
  acctLoading,
  onRefresh,
  onFetchAccount,
  onToast,
  openAddSignal,
}: {
  wan: WanStatus | null;
  elastic: ElasticStatus | null;
  lineRates: Record<string, LineRate>;
  accounts: Record<string, AccountDetail>;
  acctLoading: Record<string, boolean>;
  onRefresh: () => Promise<void>;
  onFetchAccount: (iface: string, force?: boolean) => Promise<AccountDetail>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
  openAddSignal: number;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState('');

  // Strategy form state
  const [hydrated, setHydrated] = useState(false);
  const [globalEn, setGlobalEn] = useState(true);
  const [mode, setMode] = useState<'aggregate' | 'sticky'>('aggregate');
  const [stickySec, setStickySec] = useState(600);
  const [autoOffload, setAutoOffload] = useState(true);
  const [checkInt, setCheckInt] = useState(2);

  // Add account modal
  const [addOpen, setAddOpen] = useState(false);
  const [addUser, setAddUser] = useState('');
  const [addPass, setAddPass] = useState('');
  const [addRemark, setAddRemark] = useState('');
  const [addWeight, setAddWeight] = useState(0);

  // Edit line modal
  const [editLine, setEditLine] = useState<WanLine | null>(null);
  const [editEn, setEditEn] = useState(true);
  const [editRemark, setEditRemark] = useState('');
  const [editWeight, setEditWeight] = useState(1);
  const [editUser, setEditUser] = useState('');
  const [editPass, setEditPass] = useState('');

  // Confirm dialog
  const [confirm, setConfirm] = useState<{
    title: string;
    desc: string;
    okText: string;
    run: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (openAddSignal > 0) setAddOpen(true);
  }, [openAddSignal]);

  useEffect(() => {
    if (wan && !hydrated) {
      setGlobalEn(wan.enabled);
      setMode(wan.mode === 'sticky' ? 'sticky' : 'aggregate');
      setStickySec(wan.sticky_timeout || 600);
      setAutoOffload(wan.auto_offload);
      setCheckInt(wan.check_interval || 2);
      setHydrated(true);
    }
  }, [wan, hydrated]);

  const lines = wan?.lines || [];
  const totalWeight = lines.filter((l) => l.enabled).reduce((s, l) => s + (Number(l.weight) || 1), 0) || 1;

  const toggleExpand = (iface: string) => {
    const nextOpen = !expanded[iface];
    setExpanded((prev) => ({ ...prev, [iface]: nextOpen }));
    if (nextOpen && !accounts[iface]) {
      onFetchAccount(iface, false).catch(() => {});
    }
  };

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

  const openEdit = (l: WanLine) => {
    setEditLine(l);
    setEditEn(l.enabled);
    setEditRemark(l.remark || '');
    setEditWeight(l.weight || 1);
    setEditUser(l.username || '');
    setEditPass('');
  };

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('add_line');
    try {
      const r = await routerApi.quickAdd({
        username: addUser.trim(),
        password: addPass,
        remark: addRemark.trim(),
        weight: addWeight,
      });
      onToast(r.message || '线路已创建', r.ok ? 'ok' : 'err');
      if (r.ok) {
        setAddUser('');
        setAddPass('');
        setAddRemark('');
        setAddWeight(0);
        setAddOpen(false);
        await onRefresh();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '添加失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLine) return;
    setBusyKey('edit_line');
    try {
      const r = await routerApi.quickEdit({
        iface: editLine.id,
        enabled: editEn,
        remark: editRemark.trim(),
        weight: editWeight,
        username: editUser.trim(),
        password: editPass,
      });
      onToast(r.message || '已保存', r.ok ? 'ok' : 'err');
      if (r.ok) {
        setEditLine(null);
        await onRefresh();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const handleMabToggle = async (iface: string, enable: boolean) => {
    setBusyKey(`mab_${iface}`);
    try {
      const r = await routerApi.mabToggle(iface, enable);
      onToast(r.message || (enable ? '无感认证已开启' : '无感认证已关闭'), r.ok ? 'ok' : 'err');
      await onFetchAccount(iface, true);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '切换失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const handleMabUnbind = async (iface: string, mac: string) => {
    setBusyKey(`unbind_${iface}_${mac}`);
    try {
      const r = await routerApi.mabUnbind(iface, mac);
      onToast(r.message || '已解绑', r.ok ? 'ok' : 'err');
      await onFetchAccount(iface, true);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '解绑失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">校园网多拨与账号管理</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            每条账号自动绑定独立 macvlan 接口与 MAC，可直接在卡片内展开查看实时在线终端与无感认证开关。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={busyKey === 'keepalive'}
            onClick={() => runAction('keepalive', () => routerApi.action('keepalive'))}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            全线路巡检
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={busyKey === 'sync'}
            onClick={() => runAction('sync', () => routerApi.action('sync'))}
          >
            重新同步规则
          </Button>
          <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            添加校园网账号
          </Button>
        </div>
      </div>

      {/* Line Cards Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {lines.map((l) => {
          const isOn = l.enabled && l.up && l.auth_status === 'online';
          const rate = lineRates[l.id] || { rx: 0, tx: 0 };
          const pct = l.enabled ? Math.round(((Number(l.weight) || 1) / totalWeight) * 100) : 0;
          const isOpen = !!expanded[l.id];
          const detail = accounts[l.id];
          const loadingAcct = !!acctLoading[l.id];

          const onlineBadgeCnt =
            detail?.has_session && detail.online_count != null
              ? detail.online_count
              : l.online_devices_count;
          const hasMabFlag =
            detail?.has_session && detail.has_mab != null
              ? detail.has_mab
                ? 1
                : 0
              : l.has_mab;
          const mabCnt = detail?.has_session ? detail.mab_count ?? 0 : l.mab_count;
          const mabMax = detail?.has_session ? detail.mab_max ?? 3 : l.mab_max;

          return (
            <Card key={l.id} className={`flex flex-col gap-4 ${!l.enabled ? 'opacity-75' : ''}`}>
              {/* Card Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Globe className={`h-4 w-4 ${isOn ? 'text-[#006fff]' : 'text-slate-400'}`} />
                    <span className="text-[15.5px] font-semibold text-slate-900 dark:text-white">
                      {l.remark || l.id}
                    </span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-white/8 dark:text-slate-300">
                      {l.id}
                    </span>
                    <Badge tone={!l.enabled ? 'neutral' : isOn ? 'ok' : l.up ? 'warn' : 'err'} dot>
                      {!l.enabled ? '已停用' : isOn ? '已联网' : l.up ? '待认证' : '接口离线'}
                    </Badge>
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                    学号 {l.username || '未填写'}
                    {l.acct_name ? ` (${l.acct_name})` : ''} · MAC {l.mac || '--'}
                  </div>
                </div>
                <Toggle
                  checked={l.enabled}
                  disabled={busyKey === `toggle_${l.id}`}
                  label={`启用或停用 ${l.id}`}
                  onChange={(next) =>
                    runAction(`toggle_${l.id}`, () => routerApi.toggleLine(l.id, next))
                  }
                />
              </div>

              {/* 4-Metric Telemetry Strip */}
              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-[#0f1219] sm:grid-cols-4">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">出口 IP / 运营商</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {l.exit_ip || '等待探测'}
                  </div>
                  {l.isp && <div className="truncate text-[11px] text-slate-500">{shortIsp(l.isp)}</div>}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">校园内网 IP</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {l.ip || '--'}
                  </div>
                  <div className="truncate font-mono text-[11px] text-slate-400">GW {l.gw || '--'}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">实时速率</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-[#006fff] dark:text-blue-400 tabular">
                    ↓ {fmtSpeedCompact(rate.rx)}
                  </div>
                  <div className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 tabular">
                    ↑ {fmtSpeedCompact(rate.tx)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">分流权重 / 累计</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular">
                    权重 {l.weight} ({pct}%)
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 tabular">
                    共 {fmtBytes(l.rx_bytes)}
                  </div>
                </div>
              </div>

              {/* Inline Expandable Online Devices & Seamless Auth (MAB) Bar */}
              <div className="overflow-hidden rounded-xl ring-1 ring-slate-200/80 dark:ring-white/8">
                <button
                  type="button"
                  onClick={() => toggleExpand(l.id)}
                  className="flex w-full items-center justify-between gap-2 bg-slate-50/60 px-3.5 py-2.5 text-left transition hover:bg-slate-100/70 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <MonitorSmartphone className="h-4 w-4 text-[#006fff]" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      账号在线终端 &amp; 无感认证
                    </span>
                    {l.has_session ? (
                      <>
                        <Badge tone="blue">
                          {onlineBadgeCnt >= 0 ? `${onlineBadgeCnt} 台在线` : '点击查询'}
                        </Badge>
                        {hasMabFlag === 1 ? (
                          <Badge tone="ok">无感已开启</Badge>
                        ) : hasMabFlag === 0 ? (
                          <Badge tone="neutral">
                            无感未开 ({mabCnt}/{mabMax})
                          </Badge>
                        ) : null}
                      </>
                    ) : (
                      <Badge tone="neutral">待下次登录同步会话</Badge>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    {isOpen ? '收起' : '展开管理'}
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: 'easeInOut' }}
                      className="overflow-hidden border-t border-slate-200/70 dark:border-white/8"
                    >
                      <div className="space-y-3.5 bg-white p-3.5 dark:bg-[#131720]">
                        {loadingAcct && !detail ? (
                          <div className="py-5 text-center text-xs text-slate-400">
                            正在向校园网认证系统查询实时在线设备与无感认证状态…
                          </div>
                        ) : !detail || !detail.has_session ? (
                          <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-500 dark:bg-[#0f1219] dark:text-slate-400">
                            <div className="font-semibold text-slate-700 dark:text-slate-200">
                              暂未获取到该线路的 ePortal 会话凭证
                            </div>
                            <p>
                              {detail?.message ||
                                '该线路在本次路由器启动前已在线（或经无感认证自动放行），尚未经由路由器密码登录接口获取会话 Token。'}
                            </p>
                            <p>下次该线路重新认证上线后，系统将自动持久化保存会话并实时展示在线设备与无感认证开关。</p>
                          </div>
                        ) : (
                          <>
                            {/* Account Metadata Row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#0f1219]">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
                                <span>
                                  持卡人：<strong className="text-slate-900 dark:text-white">{detail.user_name || '--'}</strong>
                                </span>
                                <span>
                                  套餐：<strong>{detail.package || '--'}</strong>
                                </span>
                                <span>
                                  余额：<strong className="font-mono">{detail.fee || '0.00'} 元</strong>
                                </span>
                              </div>
                              <Button
                                size="xs"
                                variant="ghost"
                                loading={loadingAcct}
                                onClick={() => onFetchAccount(l.id, true)}
                              >
                                <RefreshCw className="h-3 w-3" />
                                刷新
                              </Button>
                            </div>

                            {/* Online Devices List */}
                            <div>
                              <div className="mb-2 flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                  实时在线终端 ({detail.online_devices?.length || 0} 台)
                                </span>
                                <span className="text-[11px] text-slate-400">可远程将其他设备强制下线</span>
                              </div>
                              <div className="space-y-2">
                                {(detail.online_devices || []).map((dev) => (
                                  <div
                                    key={`${dev.ip}_${dev.raw_mac}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3 py-2 ring-1 ring-slate-900/5 dark:bg-[#0f1219] dark:ring-white/6"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                        <span>{dev.name || '终端设备'}</span>
                                        {dev.is_self ? (
                                          <Badge tone="ok">本路由器</Badge>
                                        ) : (
                                          <Badge tone="blue">其他设备</Badge>
                                        )}
                                        {dev.os && <Badge tone="neutral">{dev.os}</Badge>}
                                      </div>
                                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        <span>IP: {dev.ip}</span>
                                        <span>MAC: {dev.mac}</span>
                                        {dev.login_time && <span>上线: {dev.login_time}</span>}
                                      </div>
                                    </div>
                                    <Button
                                      size="xs"
                                      variant={dev.is_self ? 'ghost' : 'dangerSoft'}
                                      onClick={() =>
                                        setConfirm({
                                          title: '强制设备下线',
                                          desc: dev.is_self
                                            ? `IP ${dev.ip} 是当前路由器线路本身，强制下线会导致短暂断网（5–8 秒后保活自动重连）。确定继续吗？`
                                            : `确定要将 IP ${dev.ip} (${dev.mac}) 从账号 ${detail.user_id} 强制下线吗？`,
                                          okText: '确认下线',
                                          run: async () => {
                                            const r = await routerApi.kickDevice(l.id, dev.ip);
                                            onToast(r.message || '已下线', r.ok ? 'ok' : 'err');
                                            await onFetchAccount(l.id, true);
                                            await onRefresh();
                                          },
                                        })
                                      }
                                    >
                                      <Power className="h-3 w-3" />
                                      下线
                                    </Button>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Seamless Auth (MAB) Section */}
                            <div className="rounded-xl bg-slate-50/90 p-3 ring-1 ring-slate-900/5 dark:bg-[#0f1219] dark:ring-white/6">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                    <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                                    校园网自动无感认证 (MAC 免密放行)
                                  </div>
                                  <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                                    为本线路 MAC ({detail.user_mac}) 开启后，重启或重连校园网时由学校网关自动放行。
                                  </p>
                                  {!detail.has_mab && (detail.mab_count || 0) >= (detail.mab_max || 3) && (
                                    <p className="mt-1 text-[11.5px] font-medium text-amber-600 dark:text-amber-400">
                                      当前账号已绑满 {detail.mab_count}/{detail.mab_max} 台，请先解绑下方 1 台旧终端后再开启。
                                    </p>
                                  )}
                                </div>
                                <Toggle
                                  checked={!!detail.has_mab}
                                  disabled={!detail.allow_mab || busyKey === `mab_${l.id}`}
                                  label="校园网无感认证开关"
                                  onChange={(next) => handleMabToggle(l.id, next)}
                                />
                              </div>

                              {/* Bound MAB Devices List */}
                              <div className="mt-3 border-t border-slate-200/70 pt-2.5 dark:border-white/8">
                                <div className="mb-2 text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                                  已绑定无感认证设备 ({detail.mab_devices?.length || 0} / {detail.mab_max || 3})
                                </div>
                                {(detail.mab_devices || []).length === 0 ? (
                                  <div className="text-xs text-slate-400">暂无已绑定设备</div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {(detail.mab_devices || []).map((m) => (
                                      <div
                                        key={m.raw_mac}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-900/5 dark:bg-[#151922] dark:ring-white/6"
                                      >
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono font-medium text-slate-800 dark:text-slate-100">
                                            {m.mac}
                                          </span>
                                          {m.is_self && <Badge tone="ok">本路由器</Badge>}
                                          {m.os && <Badge tone="neutral">{m.os}</Badge>}
                                          {m.device_type && <span className="text-[11px] text-slate-400">{m.device_type}</span>}
                                          <span className="text-[11px] text-slate-400">绑于 {m.create_time}</span>
                                        </div>
                                        <Button
                                          size="xs"
                                          variant="ghost"
                                          loading={busyKey === `unbind_${l.id}_${m.raw_mac}`}
                                          onClick={() => handleMabUnbind(l.id, m.raw_mac)}
                                        >
                                          <Unlink className="h-3 w-3" />
                                          解绑
                                        </Button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Card Action Footer */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/7">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="secondary"
                    loading={busyKey === `login_${l.id}`}
                    onClick={() => runAction(`login_${l.id}`, () => routerApi.action('login', l.id))}
                  >
                    认证登录
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    loading={busyKey === `probe_${l.id}`}
                    onClick={() => runAction(`probe_${l.id}`, () => routerApi.action('probe', l.id))}
                  >
                    测出口
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => openEdit(l)}>
                    <Edit3 className="h-3 w-3" />
                    编辑
                  </Button>
                </div>

                {!l.is_primary && l.id !== 'wan' ? (
                  <Button
                    size="xs"
                    variant="dangerSoft"
                    onClick={() =>
                      setConfirm({
                        title: `删除线路 ${l.id}`,
                        desc: `确定要删除 ${l.id} 吗？系统将先下线该账号，随后移除对应的 macvlan 虚拟接口并自动更新负载均衡。`,
                        okText: '确认删除',
                        run: async () => {
                          const r = await routerApi.quickDel(l.id);
                          onToast(r.message || '已删除', r.ok ? 'ok' : 'err');
                          await onRefresh();
                        },
                      })
                    }
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </Button>
                ) : (
                  <span className="text-[11.5px] text-slate-400">主物理 WAN 口</span>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Elastic Auto-Scaling Panel */}
      <ElasticPanel
        elastic={elastic}
        lineRates={lineRates}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {/* Strategy & Keepalive Card */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#006fff]" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">分流策略与多级自动保活</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              mwan3track 掉线 5–8 秒内自动触发重连，搭配定时兜底巡检确保长久在线。
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>多拨总开关</span>
            <Toggle checked={globalEn} onChange={setGlobalEn} label="多拨总开关" />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
              负载均衡策略
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1.5 dark:bg-[#0f1219]">
              {(
                [
                  { id: 'aggregate', title: '极速叠加聚合', desc: '多线程下载/测速按权重叠加' },
                  { id: 'sticky', title: '粘性防掉线', desc: '同目标锁定单出口防串 IP' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`relative rounded-lg px-3 py-2.5 text-left transition cursor-pointer ${
                    mode === item.id
                      ? 'bg-white shadow-xs ring-1 ring-slate-900/6 dark:bg-[#1b202d] dark:ring-white/10'
                      : 'hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="text-[13px] font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
                粘性会话保持 (秒)
              </label>
              <input
                type="number"
                min={30}
                max={7200}
                disabled={mode !== 'sticky'}
                value={stickySec}
                onChange={(e) => setStickySec(Number(e.target.value) || 600)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
                定时兜底巡检周期
              </label>
              <select
                value={checkInt}
                onChange={(e) => setCheckInt(Number(e.target.value))}
                className={inputCls}
              >
                <option value={1}>每 1 分钟</option>
                <option value={2}>每 2 分钟 (推荐)</option>
                <option value={5}>每 5 分钟</option>
                <option value={10}>每 10 分钟</option>
              </select>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 dark:bg-[#0f1219]">
            <div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-white">智能硬件加速 (HWNAT)</div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                多线时自动关闭硬件加速保障 mwan3 分流；单线时自动开启降 CPU。
              </div>
            </div>
            <Toggle checked={autoOffload} onChange={setAutoOffload} label="智能硬件加速" />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 dark:bg-[#0f1219]">
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                mwan3 秒级断线自愈
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                链路探测异常 5–8 秒自动触发 ePortal 重登，含 30 秒防抖保护。
              </div>
            </div>
            <Badge tone={wan?.instant_reauth ? 'ok' : 'warn'} dot>
              {wan?.instant_reauth ? '已生效' : '未配置'}
            </Badge>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/7">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {wan?.hw_offload
              ? '当前状态：单线硬件加速 (HWNAT) 运行中'
              : '当前状态：mwan3 多线精准分流模式（硬件加速已自动让出）'}
          </span>
          <Button
            variant="primary"
            loading={busyKey === 'save_global'}
            onClick={() =>
              runAction('save_global', async () => {
                const r = await routerApi.setGlobal({
                  enabled: globalEn,
                  mode,
                  sticky_timeout: stickySec,
                  auto_offload: autoOffload,
                  check_interval: checkInt,
                });
                setHydrated(false);
                return r;
              })
            }
          >
            保存并应用策略
          </Button>
        </div>
      </Card>

      {/* Modal: Add Campus Account */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="添加校园网账号"
        subtitle="自动创建独立 macvlan 虚拟口、分配唯一 MAC、更新 mwan3 并自动登录"
      >
        <form onSubmit={submitAdd} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              校园网学号
            </label>
            <input
              type="text"
              required
              autoFocus
              value={addUser}
              onChange={(e) => setAddUser(e.target.value)}
              placeholder="请输入学号"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              认证密码
            </label>
            <PasswordInput value={addPass} onChange={setAddPass} placeholder="请输入校园网密码" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                线路备注 (可选)
              </label>
              <input
                type="text"
                value={addRemark}
                onChange={(e) => setAddRemark(e.target.value)}
                placeholder="留空自动识别运营商"
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                分流权重
              </label>
              <select
                value={addWeight}
                onChange={(e) => setAddWeight(Number(e.target.value))}
                className={inputCls}
              >
                <option value={0}>自动识别 (推荐)</option>
                <option value={1}>权重 1 (联通推荐)</option>
                <option value={2}>权重 2 (电信推荐)</option>
                <option value={3}>权重 3</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={busyKey === 'add_line'}>
              添加并自动拨号
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Line */}
      <Modal
        open={!!editLine}
        onClose={() => setEditLine(null)}
        title={`编辑线路 · ${editLine?.id || ''}`}
        subtitle="修改后自动同步网络与 mwan3 权重"
      >
        <form onSubmit={submitEdit} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">启用此线路</span>
            <Toggle checked={editEn} onChange={setEditEn} label="启用此线路" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                备注名称
              </label>
              <input
                type="text"
                value={editRemark}
                onChange={(e) => setEditRemark(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                分流权重 (1–10)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={editWeight}
                onChange={(e) => setEditWeight(Number(e.target.value) || 1)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              校园网学号
            </label>
            <input
              type="text"
              value={editUser}
              onChange={(e) => setEditUser(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              修改密码 (留空则保持原密码不变)
            </label>
            <PasswordInput value={editPass} onChange={setEditPass} placeholder="不修改请留空" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditLine(null)}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={busyKey === 'edit_line'}>
              保存更改
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm */}
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.title || '确认操作'}
        widthClass="max-w-sm"
      >
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{confirm?.desc}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            取消
          </Button>
          <Button
            variant="danger"
            loading={busyKey === 'confirm_run'}
            onClick={async () => {
              if (!confirm) return;
              setBusyKey('confirm_run');
              try {
                await confirm.run();
                setConfirm(null);
              } finally {
                setBusyKey('');
              }
            }}
          >
            {confirm?.okText || '确认'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
