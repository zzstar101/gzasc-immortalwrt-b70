import { useCallback, useEffect, useRef, useState } from 'react';
import { routerApi } from '../lib/ubus';
import { bytesToMbps, fmtClockTime } from '../lib/format';
import type {
  AccountDetail,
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
  WolDevice,
} from '../types';

const MAX_POINTS = 40;

export function useRouterStore(authed: boolean, view: ViewId) {
  const [wan, setWan] = useState<WanStatus | null>(null);
  const [wg, setWg] = useState<WgStatus | null>(null);
  const [wifi, setWifi] = useState<WifiStatus | null>(null);
  const [clients, setClients] = useState<LanClient[]>([]);
  const [sys, setSys] = useState<SysOverview | null>(null);
  const [dns, setDns] = useState<DnsStatus | null>(null);
  const [sqm, setSqm] = useState<SqmStatus | null>(null);
  const [elastic, setElastic] = useState<ElasticStatus | null>(null);
  const [wolDevices, setWolDevices] = useState<WolDevice[]>([]);
  const [logs, setLogs] = useState<{ campus: string; watchdog: string }>({ campus: '', watchdog: '' });

  const [lineRates, setLineRates] = useState<Record<string, LineRate>>({});
  const [totalRx, setTotalRx] = useState(0);
  const [totalTx, setTotalTx] = useState(0);
  const [history, setHistory] = useState<SpeedPoint[]>(() =>
    Array.from({ length: 18 }, () => ({ time: '', totalRx: 0, totalTx: 0 }))
  );

  const [accounts, setAccounts] = useState<Record<string, AccountDetail>>({});
  const [acctLoading, setAcctLoading] = useState<Record<string, boolean>>({});

  const prevTsRef = useRef(0);
  const prevBytesRef = useRef<Record<string, { rx: number; tx: number }>>({});
  const pollingRef = useRef(false);
  const warmedAtRef = useRef<Record<string, number>>({});
  const lastSlowRef = useRef(0);
  const elasticRef = useRef<ElasticStatus | null>(null);

  const computeRates = useCallback((nextWan: WanStatus, nextElastic?: ElasticStatus | null) => {
    const now = Date.now();
    const dt = prevTsRef.current > 0 ? (now - prevTsRef.current) / 1000 : 0;
    const rawRates: Record<string, LineRate> = {};

    let vwanRxSum = 0;
    let vwanTxSum = 0;
    let wanRawRx = 0;
    let wanRawTx = 0;

    const allIfaces: Array<{ id: string; is_primary?: boolean; rx_bytes: string; tx_bytes: string }> = [
      ...(nextWan.lines || []),
      ...((nextElastic?.slots) || []).map((s) => ({
        id: s.id,
        is_primary: false,
        rx_bytes: s.rx_bytes,
        tx_bytes: s.tx_bytes,
      })),
    ];

    for (const line of allIfaces) {
      const rx = Number(line.rx_bytes) || 0;
      const tx = Number(line.tx_bytes) || 0;
      const prev = prevBytesRef.current[line.id];
      let rRx = 0;
      let rTx = 0;
      if (prev && dt >= 0.4 && dt < 20) {
        rRx = rx >= prev.rx ? (rx - prev.rx) / dt : 0;
        rTx = tx >= prev.tx ? (tx - prev.tx) / dt : 0;
      }
      prevBytesRef.current[line.id] = { rx, tx };
      rawRates[line.id] = { rx: rRx, tx: rTx };
      if (line.is_primary || line.id === 'wan') {
        wanRawRx = rRx;
        wanRawTx = rTx;
      } else {
        vwanRxSum += rRx;
        vwanTxSum += rTx;
      }
    }

    const computed: Record<string, LineRate> = {};
    for (const line of allIfaces) {
      if (line.is_primary || line.id === 'wan') {
        computed[line.id] = {
          rx: Math.max(0, wanRawRx - vwanRxSum),
          tx: Math.max(0, wanRawTx - vwanTxSum),
        };
      } else {
        computed[line.id] = rawRates[line.id] || { rx: 0, tx: 0 };
      }
    }

    setLineRates(computed);

    if (dt >= 0.4 && dt < 20) {
      const hasPrimary = (nextWan.lines || []).some((l) => l.is_primary || l.id === 'wan');
      const totRx = hasPrimary ? Math.max(wanRawRx, vwanRxSum) : vwanRxSum;
      const totTx = hasPrimary ? Math.max(wanRawTx, vwanTxSum) : vwanTxSum;
      setTotalRx(totRx);
      setTotalTx(totTx);

      const point: SpeedPoint = {
        time: fmtClockTime(),
        totalRx: bytesToMbps(totRx),
        totalTx: bytesToMbps(totTx),
      };
      for (const line of nextWan.lines || []) {
        point[`rx_${line.id}`] = bytesToMbps(computed[line.id]?.rx || 0);
      }

      setHistory((prev) => {
        const next = [...prev, point];
        return next.length > MAX_POINTS ? next.slice(next.length - MAX_POINTS) : next;
      });
    }

    prevTsRef.current = now;
  }, []);

  const fetchAccountDetail = useCallback(async (iface: string, force = false) => {
    setAcctLoading((m) => ({ ...m, [iface]: true }));
    try {
      const detail = await routerApi.accountDetail(iface, force);
      setAccounts((m) => ({ ...m, [iface]: detail }));
      warmedAtRef.current[iface] = Date.now();
      return detail;
    } finally {
      setAcctLoading((m) => ({ ...m, [iface]: false }));
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    const r = await routerApi.logs();
    setLogs({ campus: r.campus || r.logs || '', watchdog: r.watchdog || '' });
  }, []);

  const refresh = useCallback(
    async (immediate = false) => {
      if (!authed || pollingRef.current) return;
      if (!immediate && typeof document !== 'undefined' && document.hidden) return;
      pollingRef.current = true;
      try {
        const nowTs = Date.now();
        const doSlow = immediate || nowTs - lastSlowRef.current >= 20000;
        if (doSlow) lastSlowRef.current = nowTs;

        const tasks: Array<Promise<unknown>> = [routerApi.status()];
        const keys: string[] = ['wan'];

        if (view === 'multiwan' || (view === 'overview' && (doSlow || elasticRef.current?.enabled))) {
          tasks.push(routerApi.elasticStatus());
          keys.push('elastic');
        }
        if (view === 'wireguard' || (view === 'overview' && doSlow)) {
          tasks.push(routerApi.wgStatus());
          keys.push('wg');
        }
        if (view === 'wifi' || (view === 'overview' && doSlow)) {
          tasks.push(routerApi.wifiStatus(), routerApi.clients());
          keys.push('wifi', 'clients');
          if (doSlow) {
            tasks.push(routerApi.wolList());
            keys.push('wol');
          }
        }
        if (view === 'optimize' || (view === 'overview' && doSlow)) {
          tasks.push(routerApi.dnsStatus(), routerApi.sqmStatus());
          keys.push('dns', 'sqm');
        }
        if (view === 'overview' || view === 'system' || immediate) {
          tasks.push(routerApi.sysOverview());
          keys.push('sys');
        }
        if (view === 'system' && immediate) {
          tasks.push(routerApi.logs());
          keys.push('logs');
        }

        const results = await Promise.allSettled(tasks);
        let latestWan: WanStatus | null = null;
        let latestElastic: ElasticStatus | null = elasticRef.current;
        results.forEach((res, idx) => {
          if (res.status !== 'fulfilled') return;
          const k = keys[idx];
          if (k === 'wan') {
            latestWan = res.value as WanStatus;
            setWan(latestWan);
          } else if (k === 'elastic') {
            latestElastic = res.value as ElasticStatus;
            elasticRef.current = latestElastic;
            setElastic(latestElastic);
          } else if (k === 'wg') {
            setWg(res.value as WgStatus);
          } else if (k === 'wifi') {
            setWifi(res.value as WifiStatus);
          } else if (k === 'clients') {
            setClients((res.value as { clients: LanClient[] }).clients || []);
          } else if (k === 'wol') {
            setWolDevices((res.value as { devices: WolDevice[] }).devices || []);
          } else if (k === 'dns') {
            setDns(res.value as DnsStatus);
          } else if (k === 'sqm') {
            setSqm(res.value as SqmStatus);
          } else if (k === 'sys') {
            setSys(res.value as SysOverview);
          } else if (k === 'logs') {
            const l = res.value as { logs?: string; campus?: string; watchdog?: string };
            setLogs({ campus: l.campus || l.logs || '', watchdog: l.watchdog || '' });
          }
        });

        if (latestWan) {
          computeRates(latestWan, latestElastic);
          const now = Date.now();
          for (const line of (latestWan as WanStatus).lines || []) {
            if (line.enabled && line.has_session) {
              const last = warmedAtRef.current[line.id] || 0;
              if (now - last > 60000) {
                warmedAtRef.current[line.id] = now;
                routerApi
                  .accountDetail(line.id, false)
                  .then((d) => setAccounts((prev) => ({ ...prev, [line.id]: d })))
                  .catch(() => {});
              }
            }
          }
        }
      } finally {
        pollingRef.current = false;
      }
    },
    [authed, view, computeRates]
  );

  useEffect(() => {
    if (!authed) return;
    refresh(true);
    const id = window.setInterval(() => refresh(false), 3500);
    const onVis = () => {
      if (!document.hidden) refresh(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authed, view, refresh]);

  return {
    wan,
    wg,
    wifi,
    clients,
    sys,
    dns,
    sqm,
    elastic,
    wolDevices,
    logs,
    lineRates,
    totalRx,
    totalTx,
    history,
    accounts,
    acctLoading,
    refresh,
    fetchLogs,
    fetchAccountDetail,
  };
}
