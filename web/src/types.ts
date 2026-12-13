export type ViewId = 'overview' | 'multiwan' | 'optimize' | 'wireguard' | 'wifi' | 'system';

export interface WanLine {
  id: string;
  enabled: boolean;
  is_primary: boolean;
  remark: string;
  mac: string;
  weight: number;
  username: string;
  up: boolean;
  ip: string;
  gw: string;
  dev: string;
  uptime: number;
  rx_bytes: string;
  tx_bytes: string;
  auth_status: 'online' | 'portal' | 'error' | 'down' | 'unknown';
  auth_msg: string;
  exit_ip: string;
  isp: string;
  updated: number;
  mwan_status: string;
  has_session: boolean;
  acct_name: string;
  online_devices_count: number;
  has_mab: number; // -1 unknown, 0 false, 1 true
  mab_count: number;
  mab_max: number;
}

export interface WanStatus {
  enabled: boolean;
  mode: 'aggregate' | 'sticky';
  sticky_timeout: number;
  auto_offload: boolean;
  check_interval: number;
  hw_offload: boolean;
  sw_offload: boolean;
  instant_reauth: boolean;
  mem_total_kb: number;
  mem_avail_kb: number;
  conntrack_count: number;
  conntrack_max: number;
  load_1m: string;
  uptime: number;
  lines: WanLine[];
}

export interface WgStatus {
  enabled: boolean;
  up: boolean;
  interface: string;
  local_ip: string;
  public_key: string;
  peer_public_key: string;
  endpoint_host: string;
  endpoint_port: number;
  live_endpoint: string;
  allowed_ips: string;
  keepalive: number;
  allow_lan: boolean;
  allow_campus: boolean;
  latest_handshake: number;
  handshake_age: number;
  rx_bytes: string;
  tx_bytes: string;
}

export interface WifiRadio {
  id: string;
  band: '2.4G' | '5G';
  dev: string;
  enabled: boolean;
  up: boolean;
  ssid: string;
  key: string;
  encryption: string;
  channel: string;
  live_channel: number;
  htmode: string;
  txpower: number;
  frequency: number;
  hw: string;
  clients: number;
}

export interface WifiStatus {
  radios: WifiRadio[];
}

export interface LanClient {
  mac: string;
  ip: string;
  name: string;
  conn: 'wired' | '2.4G' | '5G' | 'offline';
  signal: number;
  rx_rate: string;
  state: string;
  online: boolean;
}

export interface SysOverview {
  hostname: string;
  model: string;
  os: string;
  kernel: string;
  arch: string;
  lan_ip: string;
  uptime: number;
  load: string;
  mem_total_kb: number;
  mem_avail_kb: number;
  overlay_total_kb: number;
  overlay_used_kb: number;
  overlay_avail_kb: number;
  conntrack_count: number;
  conntrack_max: number;
  instant_reauth: boolean;
  cron_interval: number;
  watchdog_enabled: boolean;
}

export interface AccountOnlineDevice {
  name: string;
  ip: string;
  mac: string;
  raw_mac: string;
  os: string;
  login_time: string;
  is_self: boolean;
}

export interface AccountMabDevice {
  mac: string;
  raw_mac: string;
  device_type: string;
  os: string;
  create_time: string;
  expire_time: string;
  is_self: boolean;
}

export interface AccountDetail {
  ok: boolean;
  iface: string;
  has_session: boolean;
  message?: string;
  user_id?: string;
  user_name?: string;
  user_ip?: string;
  user_mac?: string;
  package?: string;
  fee?: string;
  leaving_time?: string;
  allow_mab?: boolean;
  has_mab?: boolean;
  mab_max?: number;
  online_count?: number;
  online_devices?: AccountOnlineDevice[];
  mab_devices?: AccountMabDevice[];
  mab_count?: number;
  updated?: number;
}

export interface LineRate {
  rx: number; // bytes/sec
  tx: number; // bytes/sec
}

export interface SpeedPoint {
  time: string;
  totalRx: number; // Mbps
  totalTx: number; // Mbps
  [lineKey: string]: string | number;
}

export interface ActionResult {
  ok: boolean;
  message?: string;
  iface?: string;
}

export interface ToastItem {
  id: number;
  message: string;
  tone: 'ok' | 'err' | 'info';
}

export interface DnsStatus {
  enabled: boolean;
  running: boolean;
  adblock: boolean;
  adblock_rules: number;
  adblock_updated: number;
  speed_mode: string;
  serve_expired: boolean;
  prefetch: boolean;
  cache_size: number;
  force_ipv4: boolean;
  dns_hijack: boolean;
  mem_kb: number;
  whitelist: string[];
  blacklist: string[];
}

export interface DnsTestResult {
  ok: boolean;
  normal_domain: string;
  normal_ip: string;
  normal_ms: number;
  ad_domain: string;
  ad_ip: string;
  ad_blocked: boolean;
  ad_ms: number;
}

export interface SqmStatus {
  enabled: boolean;
  active: boolean;
  preset: 'off' | 'upload_only' | 'gaming' | 'cake';
  interface: string;
  download: number; // kbit/s
  upload: number; // kbit/s
  qdisc: string;
  script: string;
  tc_qdisc: string;
  tc_sent_bytes: string;
  tc_dropped: number;
  tc_overlimits: number;
}

export interface WolDevice {
  id: string;
  name: string;
  mac: string;
  iface: string;
  ip: string;
  online: boolean;
}

export interface ElasticSlot {
  id: string;
  parent: string;
  parent_remark: string;
  slot_idx: number;
  weight: number;
  mac: string;
  up: boolean;
  ip: string;
  desired: 'ACTIVE' | 'STANDBY';
  auth_status: string;
  auth_msg: string;
  exit_ip: string;
  isp: string;
  mwan_status: string;
  rx_bytes: string;
  tx_bytes: string;
  block_reason: string;
}

export interface ElasticStatus {
  enabled: boolean;
  running: boolean;
  mode: 'hybrid' | 'devices' | 'bandwidth';
  extra_slots: number;
  reserve_slots: number;
  dev_start: number;
  bw_up_mbps: number;
  bw_down_mbps: number;
  cooldown_sec: number;
  active_lan_devs: number;
  rx_mbps: number;
  cooldown_remaining: number;
  last_event: string;
  slots: ElasticSlot[];
}
