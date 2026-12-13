import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Laptop, Network, Router, Server, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, PasswordInput, Toggle, inputCls } from '../components/ui';
import { routerApi } from '../lib/ubus';
import { fmtBytes, fmtHandshake } from '../lib/format';
import type { WgStatus } from '../types';

export function WireGuardView({
  wg,
  onRefresh,
  onToast,
}: {
  wg: WgStatus | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [host, setHost] = useState('');
  const [port, setPort] = useState(51820);
  const [localIp, setLocalIp] = useState('10.66.0.2/24');
  const [keepalive, setKeepalive] = useState(25);
  const [allowedIps, setAllowedIps] = useState('10.66.0.0/24');
  const [pubKey, setPubKey] = useState('');
  const [peerPubKey, setPeerPubKey] = useState('');
  const [privKey, setPrivKey] = useState('');
  const [allowLan, setAllowLan] = useState(true);
  const [allowCampus, setAllowCampus] = useState(true);

  const [saving, setSaving] = useState(false);
  const [genBusy, setGenBusy] = useState(false);

  useEffect(() => {
    if (wg && !hydrated) {
      setEnabled(wg.enabled);
      setHost(wg.endpoint_host || '');
      setPort(wg.endpoint_port || 51820);
      setLocalIp(wg.local_ip || '10.66.0.2/24');
      setKeepalive(wg.keepalive || 25);
      setAllowedIps(wg.allowed_ips || '10.66.0.0/24');
      setPubKey(wg.public_key || '');
      setPeerPubKey(wg.peer_public_key || '');
      setAllowLan(wg.allow_lan);
      setAllowCampus(wg.allow_campus);
      setHydrated(true);
    }
  }, [wg, hydrated]);

  const healthy = !!(wg && wg.enabled && wg.up && wg.handshake_age >= 0 && wg.handshake_age < 240);

  const copyPub = async () => {
    if (!pubKey) return onToast('当前没有本机公钥可复制', 'err');
    try {
      await navigator.clipboard.writeText(pubKey);
      onToast('已复制本机公钥', 'ok');
    } catch {
      onToast('复制失败，请手动选中复制', 'err');
    }
  };

  const genKey = async () => {
    setGenBusy(true);
    try {
      const r = await routerApi.wgGenkey();
      if (r.private_key && r.public_key) {
        setPrivKey(r.private_key);
        setPubKey(r.public_key);
        onToast('已生成新密钥对，点击“保存并应用”后生效（请同步更新中继端公钥）', 'info');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '生成失败', 'err');
    } finally {
      setGenBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const r = await routerApi.wgSave({
        enabled,
        local_ip: localIp.trim(),
        private_key: privKey.trim(),
        peer_public_key: peerPubKey.trim(),
        endpoint_host: host.trim(),
        endpoint_port: Number(port) || 51820,
        allowed_ips: allowedIps.trim() || '10.66.0.0/24',
        keepalive: Number(keepalive) || 25,
        allow_lan: allowLan,
        allow_campus: allowCampus,
      });
      onToast(r.message || 'WireGuard 已应用', r.ok ? 'ok' : 'err');
      setPrivKey('');
      setHydrated(false);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Tunnel Visual Topology Card */}
      <Card>
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-4">
          {[
            {
              icon: Laptop,
              tag: '校外终端',
              title: '电脑 / 手机',
              sub: '10.66.0.x (零冲突)',
              active: healthy,
            },
            {
              icon: Server,
              tag: '阿里云中继 Hub',
              title: wg?.endpoint_host ? `${wg.endpoint_host}:${wg.endpoint_port}` : '未配置',
              sub: wg?.enabled ? `握手：${fmtHandshake(wg.handshake_age)}` : '未启用',
              active: healthy,
            },
            {
              icon: Router,
              tag: '本机内核节点',
              title: 'HiWiFi B70 (wg0)',
              sub: wg?.local_ip || '10.66.0.2/24',
              active: !!wg?.up,
              highlight: true,
            },
            {
              icon: Network,
              tag: '内网穿透网段',
              title: 'LAN & 校园网',
              sub: [wg?.allow_lan ? '192.168.1.0/24' : '', wg?.allow_campus ? '10.0.0.0/8' : '']
                .filter(Boolean)
                .join(' · ') || '仅隧道',
              active: healthy,
            },
          ].map((node) => (
            <div
              key={node.tag}
              className={`rounded-xl p-3.5 ring-1 ${
                node.highlight
                  ? 'bg-[#006fff]/[0.05] ring-[#006fff]/25 dark:bg-blue-500/10 dark:ring-blue-400/30'
                  : 'bg-slate-50 ring-slate-900/5 dark:bg-[#0f1219] dark:ring-white/6'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">{node.tag}</span>
                <node.icon className={`h-4 w-4 ${node.active ? 'text-emerald-500' : 'text-slate-400'}`} />
              </div>
              <div className="mt-1 truncate font-mono text-[13.5px] font-semibold text-slate-900 dark:text-white">
                {node.title}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                {node.sub}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-white/7 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-slate-400">隧道状态</div>
            <div className="mt-1">
              <Badge tone={healthy ? 'ok' : wg?.enabled ? 'warn' : 'neutral'} dot>
                {healthy ? '加密隧道已连通' : wg?.enabled ? '正在等待握手' : '已关闭'}
              </Badge>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">最近握手</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {wg?.enabled ? fmtHandshake(wg.handshake_age) : '--'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">累计接收 (RX)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-white tabular">
              {fmtBytes(wg?.rx_bytes || 0)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">累计发送 (TX)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-white tabular">
              {fmtBytes(wg?.tx_bytes || 0)}
            </div>
          </div>
        </div>
      </Card>

      {/* Configuration Card */}
      <Card>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">隧道连接与转发配置</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              基于内核态 kmod-wireguard，自动锁定 mwan3 端点防漂移，与本机 Clash/TUN 规则互不冲突。
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>启用隧道</span>
            <Toggle checked={enabled} onChange={setEnabled} label="启用 WireGuard" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              中继服务器地址
            </label>
            <input value={host} onChange={(e) => setHost(e.target.value)} className={inputCls} placeholder="your-vps-ip-or-domain" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              UDP 端口
            </label>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(Number(e.target.value) || 51820)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              本机隧道地址 (CIDR)
            </label>
            <input value={localIp} onChange={(e) => setLocalIp(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              持久心跳间隔 (秒)
            </label>
            <input
              type="number"
              value={keepalive}
              onChange={(e) => setKeepalive(Number(e.target.value) || 25)}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              AllowedIPs (允许经隧道通信的网段)
            </label>
            <input value={allowedIps} onChange={(e) => setAllowedIps(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              本机公钥 (填入中继服务器 Peer 配置)
            </label>
            <div className="flex flex-wrap gap-2">
              <input value={pubKey} readOnly className={`${inputCls} flex-1 font-mono bg-slate-50 dark:bg-[#0f1219]`} />
              <Button size="sm" variant="secondary" onClick={copyPub}>
                <Copy className="h-3.5 w-3.5" />
                复制公钥
              </Button>
              <Button size="sm" variant="ghost" loading={genBusy} onClick={genKey}>
                <KeyRound className="h-3.5 w-3.5" />
                重新生成
              </Button>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              对端中继服务器公钥
            </label>
            <input value={peerPubKey} onChange={(e) => setPeerPubKey(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              更新本机私钥 (留空则保持当前私钥不变)
            </label>
            <PasswordInput
              value={privKey}
              onChange={setPrivKey}
              placeholder="已安全保存在路由器中，无需重复填写"
              className="font-mono"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 dark:bg-[#0f1219]">
            <div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
                允许访问局域网 (192.168.1.0/24)
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                远程接入后可访问本控制台与宿舍局域网内设备。
              </div>
            </div>
            <Toggle checked={allowLan} onChange={setAllowLan} label="允许访问局域网" />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 dark:bg-[#0f1219]">
            <div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
                允许穿透访问校园网 (10.0.0.0/8)
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                在校外经由 B70 NAT 直接访问学校内网服务器与教务系统。
              </div>
            </div>
            <Toggle checked={allowCampus} onChange={setAllowCampus} label="允许访问校园网" />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/7">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            保存时将自动更新 nftables 转发规则与 mwan3 端点直连锁定。
          </span>
          <Button variant="primary" loading={saving} onClick={handleSave}>
            保存并应用隧道
          </Button>
        </div>
      </Card>
    </div>
  );
}
