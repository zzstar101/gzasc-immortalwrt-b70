import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Gauge,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Badge, Button, Card, Toggle, inputCls } from '../components/ui';
import { routerApi } from '../lib/ubus';
import { fmtBytes } from '../lib/format';
import type { DnsStatus, DnsTestResult, SqmStatus } from '../types';

function fmtDateTime(ts: number): string {
  if (!ts) return '尚未更新';
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function OptimizeView({
  dns,
  sqm,
  onRefresh,
  onToast,
}: {
  dns: DnsStatus | null;
  sqm: SqmStatus | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  // DNS form state
  const [dnsHydrated, setDnsHydrated] = useState(false);
  const [dnsEn, setDnsEn] = useState(true);
  const [adblock, setAdblock] = useState(true);
  const [serveExpired, setServeExpired] = useState(true);
  const [prefetch, setPrefetch] = useState(true);
  const [forceIpv4, setForceIpv4] = useState(true);
  const [dnsHijack, setDnsHijack] = useState(false);
  const [cacheSize, setCacheSize] = useState(8192);
  const [speedMode, setSpeedMode] = useState('none');
  const [whitelist, setWhitelist] = useState('');
  const [blacklist, setBlacklist] = useState('');

  // SQM form state
  const [sqmHydrated, setSqmHydrated] = useState(false);
  const [preset, setPreset] = useState<'off' | 'upload_only' | 'gaming' | 'cake'>('off');
  const [dlMbps, setDlMbps] = useState(155);
  const [ulMbps, setUlMbps] = useState(38);

  const [busy, setBusy] = useState('');
  const [testRes, setTestRes] = useState<DnsTestResult | null>(null);

  useEffect(() => {
    if (dns && !dnsHydrated) {
      setDnsEn(dns.enabled);
      setAdblock(dns.adblock);
      setServeExpired(dns.serve_expired);
      setPrefetch(dns.prefetch);
      setForceIpv4(dns.force_ipv4);
      setDnsHijack(dns.dns_hijack);
      setCacheSize(dns.cache_size || 8192);
      setSpeedMode(dns.speed_mode || 'none');
      setWhitelist((dns.whitelist || []).join('\n'));
      setBlacklist((dns.blacklist || []).join('\n'));
      setDnsHydrated(true);
    }
  }, [dns, dnsHydrated]);

  useEffect(() => {
    if (sqm && !sqmHydrated) {
      setPreset(sqm.preset || 'off');
      setDlMbps(sqm.download > 0 ? Math.round(sqm.download / 1000) : 155);
      setUlMbps(sqm.upload > 0 ? Math.round(sqm.upload / 1000) : 38);
      setSqmHydrated(true);
    }
  }, [sqm, sqmHydrated]);

  const handleSaveDns = async () => {
    setBusy('dns_save');
    try {
      const r = await routerApi.dnsSave({
        enabled: dnsEn,
        adblock,
        speed_mode: speedMode,
        serve_expired: serveExpired,
        prefetch,
        cache_size: cacheSize,
        force_ipv4: forceIpv4,
        dns_hijack: dnsHijack,
        whitelist,
        blacklist,
      });
      onToast(r.message || 'DNS 配置已生效', r.ok ? 'ok' : 'err');
      setDnsHydrated(false);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const handleUpdateRules = async () => {
    setBusy('dns_update');
    try {
      const r = await routerApi.dnsUpdateRules();
      onToast(r.message || '规则已更新', r.ok ? 'ok' : 'err');
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '更新失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const handleDnsTest = async () => {
    setBusy('dns_test');
    try {
      const r = await routerApi.dnsTest();
      setTestRes(r);
      onToast('实时 DNS 延迟与去广告验证完成', 'info');
    } catch (e) {
      onToast(e instanceof Error ? e.message : '测试失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const selectPreset = (p: 'off' | 'upload_only' | 'gaming' | 'cake') => {
    setPreset(p);
    if (p === 'gaming' && dlMbps < 50) setDlMbps(155);
    if (p === 'cake' && dlMbps > 125) setDlMbps(105);
  };

  const handleSaveSqm = async () => {
    setBusy('sqm_save');
    try {
      const enabled = preset !== 'off';
      const qdisc = preset === 'cake' ? 'cake' : 'fq_codel';
      const download = preset === 'upload_only' || !enabled ? 0 : Math.max(10, dlMbps) * 1000;
      const upload = Math.max(5, ulMbps) * 1000;
      const r = await routerApi.sqmSave({ enabled, preset, download, upload, qdisc });
      onToast(r.message || 'SQM 流控已更新', r.ok ? 'ok' : 'err');
      setSqmHydrated(false);
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存失败', 'err');
    } finally {
      setBusy('');
    }
  };

  const memMb = dns?.mem_kb ? (dns.mem_kb / 1024).toFixed(1) : '--';

  return (
    <div className="space-y-5">
      {/* ==================== SECTION 1: SmartDNS + Anti-AD ==================== */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#006fff]/10 text-[#006fff] dark:bg-blue-500/18 dark:text-blue-400">
                <Shield className="h-4.5 w-4.5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[15.5px] font-semibold text-slate-900 dark:text-white">
                    SmartDNS 极速解析 &amp; 全局去广告
                  </h3>
                  <Badge tone={dns?.running ? 'ok' : 'neutral'} dot>
                    {dns?.running ? `运行中 · ${memMb} MB` : '已停用'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  阿里/腾讯 DoH+DoT 多路竞速优选最快 CDN IP，结合 Anti-AD 精准拦截网页与 App 广告（纯净真实 IP，与本机 Clash 零冲突）。
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>启用 SmartDNS</span>
            <Toggle checked={dnsEn} onChange={setDnsEn} label="启用 SmartDNS" />
          </div>
        </div>

        {/* Telemetry Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <div className="text-[11px] text-slate-400">Anti-AD 拦截规则</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular">
              {dns?.adblock_rules ? dns.adblock_rules.toLocaleString() : '0'}
              <span className="ml-1 text-xs font-normal text-slate-400">条</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <div className="text-[11px] text-slate-400">规则最近更新</div>
            <div className="mt-1 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
              {fmtDateTime(dns?.adblock_updated || 0)}
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">每周日 04:30 自动更新</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <div className="text-[11px] text-slate-400">纯加密上游竞速</div>
            <div className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">
              AliDNS + DNSPod
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">纯 DoH / DoT · 零明文 53 端口</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <div className="text-[11px] text-slate-400">内存开销</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular">
              {memMb} <span className="text-xs font-normal text-slate-400">MB</span>
            </div>
          </div>
        </div>

        {/* Live Benchmark Strip */}
        <div className="mt-4 rounded-xl bg-slate-50/90 p-3.5 ring-1 ring-slate-900/5 dark:bg-[#0f1219] dark:ring-white/6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-[#006fff]" />
              实时解析延迟与去广告效果验证
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs" variant="secondary" loading={busy === 'dns_test'} onClick={handleDnsTest}>
                <Activity className="h-3.5 w-3.5" />
                立即测速验证
              </Button>
              <Button size="xs" variant="secondary" loading={busy === 'dns_update'} onClick={handleUpdateRules}>
                <Download className="h-3.5 w-3.5" />
                立即更新去广告规则
              </Button>
            </div>
          </div>

          {testRes && (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-900/5 dark:bg-[#151922] dark:ring-white/8">
                <div>
                  <span className="text-slate-400">正常解析</span>
                  <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                    {testRes.normal_domain} → {testRes.normal_ip || '失败'}
                  </div>
                </div>
                <Badge tone={testRes.normal_ip ? 'ok' : 'err'}>{testRes.normal_ms} ms</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-900/5 dark:bg-[#151922] dark:ring-white/8">
                <div>
                  <span className="text-slate-400">广告域名拦截</span>
                  <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                    {testRes.ad_domain} → {testRes.ad_blocked ? '已拦截 (0ms)' : testRes.ad_ip}
                  </div>
                </div>
                <Badge tone={testRes.ad_blocked ? 'ok' : 'warn'}>
                  {testRes.ad_blocked ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> 拦截生效
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3" /> 未拦截
                    </>
                  )}
                </Badge>
              </div>
            </div>
          )}
        </div>

        {/* Toggle Controls Grid */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            {
              title: '开启 Anti-AD 全局去广告',
              desc: '精准屏蔽中文环境常见网页广告、App 开屏与隐私追踪域名（仅放内存，不损闪存）。',
              val: adblock,
              set: setAdblock,
            },
            {
              title: '乐观过期缓存 (Serve-Expired)',
              desc: '常用网站命中内存缓存直接 0–1 ms 返回，同时在后台静默刷新最新 IP。',
              val: serveExpired,
              set: setServeExpired,
            },
            {
              title: '热点域名自动预取',
              desc: '缓存到期前自动提前续期，减少日常浏览与视频加载等待感。',
              val: prefetch,
              set: setPrefetch,
            },
            {
              title: '屏蔽 IPv6 (AAAA) 提速',
              desc: '校园网纯 IPv4 环境下直接返回 SOA，彻底避免手机/电脑等待 IPv6 超时。',
              val: forceIpv4,
              set: setForceIpv4,
            },
            {
              title: '强制劫持局域网 53 端口 DNS',
              desc: '将手机/电视硬编码的 8.8.8.8 等明文 DNS 重定向回 B70（不影响加密 DoH 及本机 Clash）。',
              val: dnsHijack,
              set: setDnsHijack,
            },
          ].map((item) => (
            <div
              key={item.title}
              className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]"
            >
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">{item.title}</div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.desc}</div>
              </div>
              <Toggle checked={item.val} onChange={item.set} label={item.title} />
            </div>
          ))}

          <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-[#0f1219]">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-slate-500">测速模式</label>
              <select
                value={speedMode}
                onChange={(e) => setSpeedMode(e.target.value)}
                className="w-full rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200 dark:bg-[#151922] dark:ring-white/10"
              >
                <option value="none">极速直返 (推荐，最低延迟)</option>
                <option value="ping,tcp:80,tcp:443">Ping + TCP 选优</option>
                <option value="tcp:80,tcp:443">仅 TCP 80/443</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-slate-500">内存缓存条目</label>
              <select
                value={cacheSize}
                onChange={(e) => setCacheSize(Number(e.target.value))}
                className="w-full rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200 dark:bg-[#151922] dark:ring-white/10"
              >
                <option value={4096}>4096 条 (省内存)</option>
                <option value={8192}>8192 条 (推荐)</option>
                <option value={16384}>16384 条</option>
              </select>
            </div>
          </div>
        </div>

        {/* Custom Whitelist / Blacklist */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              自定义放行白名单（每行一个域名，防误杀，优先于去广告）
            </label>
            <textarea
              rows={3}
              value={whitelist}
              onChange={(e) => setWhitelist(e.target.value)}
              placeholder="例如：&#10;s.click.taobao.com&#10;ad.example.com"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              自定义额外屏蔽黑名单（每行一个域名）
            </label>
            <textarea
              rows={3}
              value={blacklist}
              onChange={(e) => setBlacklist(e.target.value)}
              placeholder="例如：&#10;tracking.example.com"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/7">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            SmartDNS 异常时会自动安全回退到 dnsmasq，保障局域网永不断解析。
          </span>
          <Button variant="primary" loading={busy === 'dns_save'} onClick={handleSaveDns}>
            保存并应用 DNS 策略
          </Button>
        </div>
      </Card>

      {/* ==================== SECTION 2: SQM Anti-Bufferbloat ==================== */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
              <Gauge className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-slate-900 dark:text-white">SQM 智能流控 (防缓冲膨胀)</h3>
                <Badge tone={sqm?.active ? 'ok' : 'neutral'} dot>
                  {sqm?.active ? `生效中 (${sqm.tc_qdisc || sqm.qdisc})` : '当前已关闭 · 满血模式'}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                挂载在物理 wan 口同时覆盖电信+联通双线；日常默认关闭保 190M 极速，打游戏或防室友抢网时一键开启。
              </p>
            </div>
          </div>
        </div>

        {/* 4 Preset Cards */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              {
                id: 'off',
                title: '关闭流控',
                badge: '默认满血',
                desc: '零 CPU 消耗，双线叠加跑满 190 Mbps 极限吞吐。',
              },
              {
                id: 'upload_only',
                title: '仅控上行',
                badge: '不掉下载推荐',
                desc: 'fq_codel 仅整形上行，干掉上传导致的爆 ping，下载仍满速。',
              },
              {
                id: 'gaming',
                title: '游戏双控',
                badge: '极低抖动',
                desc: '上下行双控 fq_codel（约 155M），满载打 FPS 游戏稳如直线。',
              },
              {
                id: 'cake',
                title: 'CAKE 精细队列',
                badge: '设备级公平',
                desc: '最强流控算法，但受限 MT7621 算力，上限约 100–115 Mbps。',
              },
            ] as const
          ).map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPreset(item.id)}
                className={`rounded-xl p-3.5 text-left transition cursor-pointer ring-1 ${
                  active
                    ? 'bg-[#006fff]/[0.06] ring-[#006fff] dark:bg-blue-500/12 dark:ring-blue-400'
                    : 'bg-slate-50 ring-slate-900/6 hover:bg-slate-100/80 dark:bg-[#0f1219] dark:ring-white/8'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">{item.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                      active
                        ? 'bg-[#006fff] text-white'
                        : 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Bandwidth Tuners when enabled */}
        {preset !== 'off' && (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 dark:bg-[#0f1219] sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>下行整形上限 (Mbps)</span>
                <span className="font-mono text-[#006fff]">
                  {preset === 'upload_only' ? '不限速 (0)' : `${dlMbps} Mbps`}
                </span>
              </label>
              <input
                type="number"
                min={10}
                max={250}
                disabled={preset === 'upload_only'}
                value={preset === 'upload_only' ? 0 : dlMbps}
                onChange={(e) => setDlMbps(Number(e.target.value) || 150)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>上行整形上限 (Mbps)</span>
                <span className="font-mono text-emerald-600">{ulMbps} Mbps</span>
              </label>
              <input
                type="number"
                min={5}
                max={150}
                value={ulMbps}
                onChange={(e) => setUlMbps(Number(e.target.value) || 38)}
                className={inputCls}
              />
            </div>
          </div>
        )}

        {/* Live tc qdisc Telemetry when active */}
        {sqm?.active && (
          <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-emerald-500/[0.06] px-4 py-3 text-xs ring-1 ring-emerald-500/20">
            <div>
              <span className="text-slate-500 dark:text-slate-400">活跃队列调度器</span>
              <div className="mt-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                {sqm.tc_qdisc || sqm.qdisc} on {sqm.interface}
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">已整形发送流量</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular">
                {fmtBytes(sqm.tc_sent_bytes)}
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">主动丢包 / 限速调节</span>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular">
                {sqm.tc_dropped} / {sqm.tc_overlimits}
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/7">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sliders className="h-3.5 w-3.5" />
            以太网开销补偿 Overhead 44 bytes，切换秒级生效，无需重启路由器。
          </span>
          <Button variant="primary" loading={busy === 'sqm_save'} onClick={handleSaveSqm}>
            <Zap className="h-3.5 w-3.5" />
            应用 SQM 设置
          </Button>
        </div>
      </Card>
    </div>
  );
}
