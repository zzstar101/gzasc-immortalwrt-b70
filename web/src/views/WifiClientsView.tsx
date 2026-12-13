import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BookmarkPlus, Cable, Laptop, Plus, Power, Radio, Signal, Smartphone, Trash2, Wifi } from 'lucide-react';
import { Badge, Button, Card, Modal, PasswordInput, Toggle, inputCls } from '../components/ui';
import { routerApi } from '../lib/ubus';
import type { LanClient, WifiRadio, WifiStatus, WolDevice } from '../types';

function RadioCard({
  radio,
  onSaved,
  onToast,
}: {
  radio: WifiRadio;
  onSaved: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [enabled, setEnabled] = useState(radio.enabled);
  const [ssid, setSsid] = useState(radio.ssid || '');
  const [key, setKey] = useState(radio.key || '');
  const [channel, setChannel] = useState(radio.channel || 'auto');
  const [htmode, setHtmode] = useState(radio.htmode || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!hydrated) {
      setEnabled(radio.enabled);
      setSsid(radio.ssid || '');
      setKey(radio.key || '');
      setChannel(radio.channel || 'auto');
      setHtmode(radio.htmode || '');
      setHydrated(true);
    }
  }, [radio, hydrated]);

  const is5g = radio.band === '5G';
  const chans = is5g
    ? ['auto', '36', '40', '44', '48', '149', '153', '157', '161']
    : ['auto', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
  const hts = is5g ? ['VHT80', 'VHT40', 'VHT20'] : ['HT20', 'HT40'];

  const handleSave = async () => {
    setSaving(true);
    try {
      const r = await routerApi.wifiSave({
        radio: radio.id,
        enabled,
        ssid: ssid.trim(),
        key,
        channel,
        htmode,
      });
      onToast(r.message || '无线配置已保存', r.ok ? 'ok' : 'err');
      if (r.ok) {
        setTimeout(() => {
          onSaved().catch(() => {});
        }, 2000);
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
              radio.up
                ? is5g
                  ? 'bg-[#006fff]/12 text-[#006fff] dark:bg-blue-500/18 dark:text-blue-400'
                  : 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                : 'bg-slate-100 text-slate-400 dark:bg-white/6'
            }`}
          >
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                {radio.band} 无线网络
              </h3>
              <Badge tone={radio.up ? 'ok' : 'neutral'} dot>
                {radio.up ? `信道 ${radio.live_channel || '--'}` : '已关闭'}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {radio.hw || radio.id} · 发射功率 {radio.txpower || '--'} dBm · {radio.clients} 台接入
            </p>
          </div>
        </div>
        <Toggle checked={enabled} onChange={setEnabled} label={`开关 ${radio.band}`} />
      </div>

      <div className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            无线名称 (SSID)
          </label>
          <input value={ssid} onChange={(e) => setSsid(e.target.value)} className={inputCls} />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Wi-Fi 密码 (至少 8 位)
          </label>
          <PasswordInput value={key} onChange={setKey} placeholder="至少 8 位字符" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              工作信道
            </label>
            <select value={channel} onChange={(e) => setChannel(e.target.value)} className={inputCls}>
              {chans.map((c) => (
                <option key={c} value={c}>
                  {c === 'auto' ? '自动选择' : `信道 ${c}`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              频宽模式
            </label>
            <select value={htmode} onChange={(e) => setHtmode(e.target.value)} className={inputCls}>
              {hts.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 dark:border-white/7">
        <span className="text-xs text-slate-400">
          {is5g ? '受 5G 驱动自愈看门狗保护' : '兼容智能家居与物联网设备'}
        </span>
        <Button size="sm" variant="primary" loading={saving} onClick={handleSave}>
          保存 {radio.band} 设置
        </Button>
      </div>
    </Card>
  );
}

function SignalBars({ dbm }: { dbm: number }) {
  const level = dbm >= -55 ? 4 : dbm >= -67 ? 3 : dbm >= -76 ? 2 : 1;
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 mr-1.5" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          style={{ height: `${n * 3 + 2}px` }}
          className={`w-[3px] rounded-xs ${
            n <= level ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
          }`}
        />
      ))}
    </span>
  );
}

export function WifiClientsView({
  wifi,
  clients,
  wolDevices,
  onRefresh,
  onToast,
}: {
  wifi: WifiStatus | null;
  clients: LanClient[];
  wolDevices: WolDevice[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [filter, setFilter] = useState<'all' | 'online' | 'wifi' | 'wired'>('all');
  const [busyKey, setBusyKey] = useState('');
  const [wolModal, setWolModal] = useState(false);
  const [wolName, setWolName] = useState('');
  const [wolMac, setWolMac] = useState('');

  const handleWake = async (mac: string, name?: string) => {
    const key = `wake_${mac}`;
    setBusyKey(key);
    try {
      const r = await routerApi.wolWake(mac, name || '');
      onToast(r.message || '已发送 WOL 唤醒包', r.ok ? 'ok' : 'err');
    } catch (e) {
      onToast(e instanceof Error ? e.message : '唤醒失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveWol = async (name: string, mac: string, closeModal = false) => {
    setBusyKey(`save_${mac}`);
    try {
      const r = await routerApi.wolSave(name.trim(), mac.trim());
      onToast(r.message || '已保存到常用唤醒', r.ok ? 'ok' : 'err');
      if (r.ok) {
        if (closeModal) {
          setWolName('');
          setWolMac('');
          setWolModal(false);
        }
        await onRefresh();
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const handleDelWol = async (id: string) => {
    setBusyKey(`del_${id}`);
    try {
      const r = await routerApi.wolDel(id);
      onToast(r.message || '已移除', r.ok ? 'ok' : 'err');
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '删除失败', 'err');
    } finally {
      setBusyKey('');
    }
  };

  const savedMacSet = new Set(wolDevices.map((d) => d.mac.toLowerCase()));

  const onlineCount = clients.filter((c) => c.online).length;
  const filtered = clients
    .filter((c) => {
      if (filter === 'online') return c.online;
      if (filter === 'wifi') return c.conn === '2.4G' || c.conn === '5G';
      if (filter === 'wired') return c.conn === 'wired';
      return true;
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || (a.ip || '').localeCompare(b.ip || ''));

  return (
    <div className="space-y-5">
      {/* Dual-Band Wi-Fi Radio Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(wifi?.radios || []).map((r) => (
          <RadioCard key={r.id} radio={r} onSaved={onRefresh} onToast={onToast} />
        ))}
      </div>

      {/* Wake-on-LAN (WOL) Quick-Wake Card */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/18 dark:text-amber-400">
              <Power className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">远程开机唤醒 (Wake-on-LAN)</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                配合 WireGuard 隧道，即使不在宿舍也能通过 br-lan 广播魔术帧一键远程开机。
              </p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setWolModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            添加唤醒主机
          </Button>
        </div>

        {wolDevices.length === 0 ? (
          <div className="rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-400 dark:bg-[#0f1219]">
            暂未收藏唤醒设备，可点击右上角添加或从下方局域网设备列表中一键收藏。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {wolDevices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-900/5 dark:bg-[#0f1219] dark:ring-white/8"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${d.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{d.name}</span>
                    <Badge tone={d.online ? 'ok' : 'neutral'}>{d.online ? '已开机' : '离线/休眠'}</Badge>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                    {d.mac.toUpperCase()}{d.ip ? ` · ${d.ip}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="xs"
                    variant="primary"
                    loading={busyKey === `wake_${d.mac}`}
                    onClick={() => handleWake(d.mac, d.name)}
                  >
                    <Power className="h-3 w-3" />
                    唤醒
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    loading={busyKey === `del_${d.id}`}
                    onClick={() => handleDelWol(d.id)}
                    aria-label="移除"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Connected Clients Table */}
      <Card className="p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/7">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">局域网接入终端</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              共记录 {clients.length} 台设备，当前在线 <strong className="text-slate-900 dark:text-white">{onlineCount}</strong> 台
            </p>
          </div>

          <div className="relative inline-flex rounded-xl bg-slate-100 p-1 dark:bg-white/6">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'online', label: '仅在线' },
                { id: 'wifi', label: '无线' },
                { id: 'wired', label: '有线' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`relative z-10 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  filter === f.id
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                {filter === f.id && (
                  <motion.span
                    layoutId="cliFilterPill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 -z-10 rounded-lg bg-white shadow-xs ring-1 ring-slate-900/5 dark:bg-[#232938] dark:ring-white/10"
                  />
                )}
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-400 dark:border-white/7 dark:bg-[#0f1219]">
                <th className="px-5 py-3">终端名称</th>
                <th className="px-4 py-3">IPv4 地址</th>
                <th className="px-4 py-3">MAC 地址</th>
                <th className="px-4 py-3">接入方式</th>
                <th className="px-4 py-3">信号 / 协商速率</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-5 py-3 text-right">WOL 操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/6">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-xs text-slate-400">
                    暂无符合条件的设备
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isPhone = /iphone|ipad|android|phone|redmi|xiaomi|huawei|vivo|oppo/i.test(c.name || '');
                  const Icon = isPhone ? Smartphone : c.conn === 'wired' ? Laptop : Wifi;
                  return (
                    <tr key={c.mac} className="transition hover:bg-slate-50/80 dark:hover:bg-white/[0.02]">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300">
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {c.name || '未知设备'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-700 dark:text-slate-200 tabular">
                        {c.ip || '--'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-400">
                        {c.mac.toUpperCase()}
                      </td>
                      <td className="px-4 py-3.5">
                        {c.conn === '5G' ? (
                          <Badge tone="blue">5G Wi-Fi</Badge>
                        ) : c.conn === '2.4G' ? (
                          <Badge tone="neutral">2.4G Wi-Fi</Badge>
                        ) : c.conn === 'wired' ? (
                          <Badge tone="neutral">
                            <Cable className="h-3 w-3" />
                            有线 LAN
                          </Badge>
                        ) : (
                          <Badge tone="neutral">历史租约</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {(c.conn === '2.4G' || c.conn === '5G') && c.signal ? (
                          <span className="inline-flex items-center">
                            <SignalBars dbm={c.signal} />
                            {c.signal} dBm{c.rx_rate ? ` · ${c.rx_rate}` : ''}
                          </span>
                        ) : c.conn === 'wired' ? (
                          <span className="inline-flex items-center gap-1">
                            <Signal className="h-3.5 w-3.5 text-emerald-500" />
                            千兆以太网
                          </span>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={c.online ? 'ok' : 'neutral'} dot>
                          {c.online ? '在线' : '离线'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="xs"
                            variant="secondary"
                            loading={busyKey === `wake_${c.mac}`}
                            onClick={() => handleWake(c.mac, c.name || c.ip)}
                          >
                            <Power className="h-3 w-3" />
                            唤醒
                          </Button>
                          {!savedMacSet.has(c.mac.toLowerCase()) && (
                            <Button
                              size="xs"
                              variant="ghost"
                              title="收藏到常用唤醒列表"
                              loading={busyKey === `save_${c.mac}`}
                              onClick={() => handleSaveWol(c.name || c.ip || c.mac, c.mac)}
                            >
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={wolModal}
        onClose={() => setWolModal(false)}
        title="添加远程唤醒主机 (WOL)"
        subtitle="请确保目标电脑主板 BIOS 与网卡已启用 Wake on LAN / PCIe 唤醒"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveWol(wolName, wolMac, true);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              主机名称
            </label>
            <input
              type="text"
              required
              autoFocus
              value={wolName}
              onChange={(e) => setWolName(e.target.value)}
              placeholder="例如 宿舍台式机 / NAS"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              有线网卡 MAC 地址
            </label>
            <input
              type="text"
              required
              value={wolMac}
              onChange={(e) => setWolMac(e.target.value)}
              placeholder="例如 aa:bb:cc:dd:ee:ff"
              className={`${inputCls} font-mono`}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setWolModal(false)}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={busyKey === `save_${wolMac}`}>
              保存主机
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
