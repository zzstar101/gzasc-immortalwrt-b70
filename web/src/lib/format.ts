export function fmtMbps(bytesPerSec: number): string {
  const mbps = (Math.max(0, Number(bytesPerSec) || 0) * 8) / 1e6;
  if (mbps >= 100) return mbps.toFixed(1);
  return mbps.toFixed(2);
}

export function bytesToMbps(bytesPerSec: number): number {
  return Number(((Math.max(0, Number(bytesPerSec) || 0) * 8) / 1e6).toFixed(2));
}

export function fmtSpeedCompact(bytesPerSec: number): string {
  const bps = Math.max(0, Number(bytesPerSec) || 0);
  const mbps = (bps * 8) / 1e6;
  if (mbps >= 1) return `${mbps >= 10 ? mbps.toFixed(1) : mbps.toFixed(2)} Mbps`;
  const kbps = (bps * 8) / 1e3;
  if (kbps >= 1) return `${Math.round(kbps)} Kbps`;
  return '0 Kbps';
}

export function fmtBytes(b: string | number): string {
  const n = Number(b) || 0;
  if (n >= 1073741824) return `${(n / 1073741824).toFixed(2)} GB`;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

export function fmtUptime(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} 天 ${h} 小时 ${m} 分`;
  if (h > 0) return `${h} 小时 ${m} 分`;
  return `${m} 分钟`;
}

export function fmtHandshake(age: number): string {
  if (age == null || age < 0) return '尚未握手';
  if (age < 60) return `${age} 秒前`;
  if (age < 3600) return `${Math.floor(age / 60)} 分钟前`;
  return `${Math.floor(age / 3600)} 小时前`;
}

export function shortIsp(isp: string): string {
  if (!isp) return '';
  const parts = isp.trim().split(/\s+/);
  return parts[parts.length - 1] || isp;
}

export function fmtClockTime(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
