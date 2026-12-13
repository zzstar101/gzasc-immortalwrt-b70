import type {
  AccountDetail,
  ActionResult,
  DnsStatus,
  DnsTestResult,
  ElasticStatus,
  LanClient,
  SqmStatus,
  SysOverview,
  WanStatus,
  WgStatus,
  WifiStatus,
  WolDevice,
} from '../types';

const UBUS_URL = '/ubus';
const NULL_SID = '00000000000000000000000000000000';
const SID_KEY = 'b70_sid';

let rpcId = 1;
let onExpiredCallback: (() => void) | null = null;

export function setSessionExpiredHandler(fn: () => void) {
  onExpiredCallback = fn;
}

export function getSavedSid(): string {
  return sessionStorage.getItem(SID_KEY) || '';
}

export function saveSid(sid: string) {
  if (sid) sessionStorage.setItem(SID_KEY, sid);
  else sessionStorage.removeItem(SID_KEY);
}

export class UbusError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

export async function ubusCall<T = Record<string, unknown>>(
  object: string,
  method: string,
  params: Record<string, unknown> = {},
  sidOverride?: string
): Promise<T> {
  const sid = sidOverride !== undefined ? sidOverride : (getSavedSid() || NULL_SID);
  const res = await fetch(UBUS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: rpcId++,
      method: 'call',
      params: [sid, object, method, params],
    }),
  });

  if (!res.ok) throw new UbusError(`网络请求失败 (HTTP ${res.status})`, res.status);
  const data = await res.json();

  if (data.error) {
    if (data.error.code === -32002) {
      saveSid('');
      onExpiredCallback?.();
      throw new UbusError('登录会话已过期，请重新登录', -32002);
    }
    throw new UbusError(data.error.message || `RPC 错误 ${data.error.code}`, data.error.code);
  }

  const result = data.result;
  if (!Array.isArray(result)) throw new UbusError('路由器返回了无效的数据格式');
  if (result[0] !== 0) {
    if (result[0] === 6) {
      if (sidOverride === undefined) {
        saveSid('');
        onExpiredCallback?.();
      }
      throw new UbusError('认证失败或会话权限已失效', 6);
    }
    throw new UbusError(`接口返回异常 (${result[0]})`, result[0]);
  }
  return (result[1] || {}) as T;
}

export async function loginSession(password: string): Promise<string> {
  const r = await ubusCall<{ ubus_rpc_session?: string }>(
    'session',
    'login',
    { username: 'root', password },
    NULL_SID
  );
  if (!r.ubus_rpc_session) throw new UbusError('管理密码错误');
  saveSid(r.ubus_rpc_session);
  return r.ubus_rpc_session;
}

export async function logoutSession(): Promise<void> {
  const sid = getSavedSid();
  saveSid('');
  if (sid) {
    try {
      await ubusCall('session', 'destroy', {}, sid);
    } catch {
      // ignore destroy errors
    }
  }
}

export const routerApi = {
  status: () => ubusCall<WanStatus>('campus_multiwan', 'status'),
  wgStatus: () => ubusCall<WgStatus>('campus_multiwan', 'wg_status'),
  wifiStatus: () => ubusCall<WifiStatus>('campus_multiwan', 'wifi_status'),
  clients: () => ubusCall<{ clients: LanClient[] }>('campus_multiwan', 'clients'),
  sysOverview: () => ubusCall<SysOverview>('campus_multiwan', 'sys_overview'),
  logs: () => ubusCall<{ logs?: string; campus?: string; watchdog?: string }>('campus_multiwan', 'logs'),

  action: (op: string, iface = '') =>
    ubusCall<ActionResult>('campus_multiwan', 'action', { op, iface }),
  toggleLine: (iface: string, enabled: boolean) =>
    ubusCall<ActionResult>('campus_multiwan', 'toggle_line', { iface, enabled }),
  quickAdd: (p: { username: string; password: string; remark: string; weight: number }) =>
    ubusCall<ActionResult>('campus_multiwan', 'quick_add', p),
  quickEdit: (p: {
    iface: string;
    enabled: boolean;
    username: string;
    password: string;
    remark: string;
    weight: number;
  }) => ubusCall<ActionResult>('campus_multiwan', 'quick_edit', p),
  quickDel: (iface: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'quick_del', { iface }),
  setGlobal: (p: {
    enabled: boolean;
    mode: string;
    sticky_timeout: number;
    auto_offload: boolean;
    check_interval: number;
  }) => ubusCall<ActionResult>('campus_multiwan', 'set_global', p),

  accountDetail: (iface: string, force = false) =>
    ubusCall<AccountDetail>('campus_multiwan', 'account_detail', { iface, force }),
  mabToggle: (iface: string, enable: boolean) =>
    ubusCall<ActionResult>('campus_multiwan', 'mab_toggle', { iface, enable }),
  mabUnbind: (iface: string, mac: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'mab_unbind', { iface, mac }),
  kickDevice: (iface: string, ip: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'kick_device', { iface, ip }),

  wgToggle: (enabled: boolean) =>
    ubusCall<ActionResult>('campus_multiwan', 'wg_toggle', { enabled }),
  wgGenkey: () =>
    ubusCall<{ private_key: string; public_key: string }>('campus_multiwan', 'wg_genkey'),
  wgSave: (p: {
    enabled: boolean;
    local_ip: string;
    private_key: string;
    peer_public_key: string;
    endpoint_host: string;
    endpoint_port: number;
    allowed_ips: string;
    keepalive: number;
    allow_lan: boolean;
    allow_campus: boolean;
  }) => ubusCall<ActionResult>('campus_multiwan', 'wg_save', p),

  wifiSave: (p: {
    radio: string;
    enabled: boolean;
    ssid: string;
    key: string;
    channel: string;
    htmode: string;
  }) => ubusCall<ActionResult>('campus_multiwan', 'wifi_save', p),

  sysAction: (op: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'sys_action', { op }),

  dnsStatus: () => ubusCall<DnsStatus>('campus_multiwan', 'dns_status'),
  dnsSave: (p: {
    enabled: boolean;
    adblock: boolean;
    speed_mode: string;
    serve_expired: boolean;
    prefetch: boolean;
    cache_size: number;
    force_ipv4: boolean;
    dns_hijack: boolean;
    whitelist: string;
    blacklist: string;
  }) => ubusCall<ActionResult>('campus_multiwan', 'dns_save', p),
  dnsUpdateRules: () => ubusCall<ActionResult>('campus_multiwan', 'dns_update_rules'),
  dnsTest: () => ubusCall<DnsTestResult>('campus_multiwan', 'dns_test'),

  sqmStatus: () => ubusCall<SqmStatus>('campus_multiwan', 'sqm_status'),
  sqmSave: (p: {
    enabled: boolean;
    preset: string;
    download: number;
    upload: number;
    qdisc: string;
  }) => ubusCall<ActionResult>('campus_multiwan', 'sqm_save', p),

  wolList: () => ubusCall<{ devices: WolDevice[] }>('campus_multiwan', 'wol_list'),
  wolWake: (mac: string, name = '') =>
    ubusCall<ActionResult>('campus_multiwan', 'wol_wake', { mac, name }),
  wolSave: (name: string, mac: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'wol_save', { name, mac }),
  wolDel: (id: string) => ubusCall<ActionResult>('campus_multiwan', 'wol_del', { id }),

  elasticStatus: () => ubusCall<ElasticStatus>('campus_multiwan', 'elastic_status'),
  elasticSave: (p: {
    enabled: boolean;
    mode: string;
    extra_slots: number;
    reserve_slots: number;
    dev_start: number;
    bw_up_mbps: number;
    bw_down_mbps: number;
    cooldown_sec: number;
  }) => ubusCall<ActionResult>('campus_multiwan', 'elastic_save', p),
  elasticAction: (op: 'scale_up' | 'scale_down', iface: string) =>
    ubusCall<ActionResult>('campus_multiwan', 'elastic_action', { op, iface }),
};
