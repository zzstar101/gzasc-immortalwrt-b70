# GZASC 极路由 B70 校园网深度定制版 ImmortalWrt 25.12.2

> 面向 **广州应用科技学院（GZASC）** 锐捷 ePortal 校园网与 **极路由 B70（HiWiFi HC5962 · MT7621A）** 打造的轻量、高性能、现代化定制固件。
> 集成 **全自动多账号多拨负载均衡、纯加密 DoH/DoT 绕过校园网 DNS 劫持 + 10 万条广告拦截、MT7621A 全核 RFS + Linux 6.12 软件流量分载超频、现代 React 19 控制台、账号实时在线设备与无感认证管理、WireGuard 异地回校、WOL 局域网唤醒与 5G 防假死守护**。

---

## 核心特性

- **GZASC 锐捷 ePortal 全自动认证 & 三层防断网保活**
  - 原生对接广应科 `10.228.9.7` 锐捷 ePortal（纯 Shell + `openssl` RSA 加密，零 Python/Node 运行时开销）与 `10.224.5.5:8080` 自服务系统。
  - **三层保活**：接口热插拔认证（`95-campus-multiwan`）+ `mwan3` 掉线秒级重连（`mwan3.user`）+ 定时保活巡检，含满载防误踢阈值调优（`timeout=3, down=3`）。
- **多账号多拨叠加 + 零冲突 MAC 自动派生**
  - 后台一键 `+ 添加校园网账号`，自动创建 `macvlan` 虚拟接口、独立策略路由表与 `mwan3` 权重分流。
  - 每台路由器均基于**自身出厂 `wan` MAC** 派生本地管理单播（LAA）虚拟 MAC，避免同一楼栋多台路由器产生 MAC 冲突。
  - 支持单账号内可选的**零闪断弹性按需扩容**（预置待命槽位，仅认证上下线、不重载 `network`/`mwan3`，支持外部手机预留名额防顶号）。
- **账号实时在线设备监控 & 无感认证（MAB）管理**
  - 在控制台直接查看每个账号的套餐档位、余额/剩余时长、当前实时在线终端（IP / MAC / 登录时间）、一键远程踢下线，以及开关/解绑锐捷无感认证 MAC。
- **MT7621A 极限转发超频（实测提速 4 倍、消除 166ms 网关延迟）**
  - 开启全 4 核 RPS + RFS（`packet_steering=2`、`rps_sock_flow_entries=4096`、`rps_flow_cnt=512`）与内核网络队列优化（[99-b70-net-tune.conf](files/etc/sysctl.d/99-b70-net-tune.conf)）。
  - **智能流量分载**：多拨时自动启用 Linux 6.12 `nftables` **软件流量分载**（`flow_offloading=1, hw=0`，兼顾 `mwan3` 多线聚合与低 CPU 软中断）；切回单线时自动开启 **MT7621 硬件流量分载**（`hw=1`，直跑千兆线速）。
- **绕过校园网 UDP:53 透明劫持 + 全局去广告**
  - 内置 **SmartDNS** 纯 IP 加密 DoH/DoT 上游（阿里 `223.5.5.5` / `223.6.6.6`、腾讯 `1.12.12.12` / `120.53.53.53`），彻底阻断校园网明文 53 端口 DNS 劫持与污染。
  - 一键启用 / 更新 **Anti-AD** 规则库（10 万+ 条拦截规则，内存仅占 ~15 MB）。
- **现代 React 19 + Tailwind CSS v4 硬件控制台（保留完整 LuCI）**
  - 访问 `http://192.168.1.1/` 直达极简苹果 / UniFi 风格硬件控制台，支持明暗主题切换、实时动态拓扑、分线路吞吐曲线、后台标签页自动休眠降载。
  - 原生 LuCI 仍完整保留在 `http://192.168.1.1/cgi-bin/luci/`（附带轻量定制 `Neo` 主题）。
- **实用周边全家桶**
  - **WireGuard 一键组网**：放假/外出通过公网 VPS 中转安全回连宿舍局域网与校内 `10.0.0.0/8` 服务器，自带防代理冲突分流规则。
  - **SQM QoS 流控（`fq_codel` / `CAKE`）**：默认关闭（不拖慢高速下载），可按需开启仅上行整形。
  - **WOL 局域网唤醒**（`etherwake`）+ **MT7612E 5G Wi-Fi 防假死守护脚本**（`5g-watchdog.sh`）。

---

## GZASC 校园网 + 极路由 B70 实测参考数据

> 以下数据均在广州应用科技学院宿舍千兆网口 + 极路由 B70（MT7621A 880MHz / 256MB RAM）实机测得：

| 实测项目 | 优化前（默认配置） | 优化后（本固件默认调优） |
|---|---|---|
| 电脑多线程下载（双/多账号聚合） | 7.7 MB/s（`cpu2` 单核 98% 锁死） | **26 ~ 31 MB/s 持续（大包峰值 47 MB/s / 378 Mbps）** |
| 满载时第一跳网关延迟（`192.168.1.1`） | 均值 77.9 ms（峰值 166 ms） | **均值 0 ~ 6 ms** |
| 校内 `10.0.0.0/8` 内网速率（所有账号） | — | 校园内网**不限速（千兆）**；B70 软转发单流 **58 MB/s**，路由器侧 **91.5 MB/s** |
| DNS 冷查询延迟（绕过校园网 53 劫持） | 202.5 ms（且存在污染） | **21 ~ 29 ms**（热缓存 3 ~ 8 ms，零污染） |
| 路由器运行内存占用（含 SmartDNS 10万规则） | — | 已用 ~118 MB / **剩余 ~129 MB 空闲** |

**GZASC 多拨经验提示：**
- 普通学生号（电信 ~130–160M / 联通 ~100M）在同有线口下为**账号级共享限速**，需使用**不同学号**叠加；
- 教职工/免费不限时长档实测为**单会话独立 ~200 Mbps**，同账号多会话可真叠加；
- 建议单台 B70 挂载 **3 ~ 4 条通道**即可吃满 MT7621A 转发极限，同时远离楼宇交换机端口 MAC 数限制（Port-Security）。

---

## 快速上手（刷机与默认凭据）

### 1. 下载固件
前往本仓库右侧 **[Releases](../../releases)** 下载最新预编译固件：
- **已刷 OpenWrt / ImmortalWrt**：下载 `*-squashfs-sysupgrade.bin`，在原后台 `系统 → 备份与升级` 刷入（**建议取消勾选保留配置**）。
- **Breed / 不死 Boot 首次刷机**：下载 `*-squashfs-factory.bin`（或按你当前 Breed 分区布局选择对应镜像，刷机前请务必先备份 `EEPROM` / 原厂分区）。

### 2. 默认访问信息（刷入后请立即修改密码！）

| 项目 | 默认值 |
|---|---|
| 现代控制台地址 | `http://192.168.1.1/` |
| 原生 LuCI 地址 | `http://192.168.1.1/cgi-bin/luci/` |
| 管理员账号 / 密码 | `root` / `password` |
| 默认 2.4G Wi-Fi（CH 13 / HT20 / CN） | `GZASC-Router` / 密码 `12345678` |
| 默认 5G Wi-Fi（CH 48 / VHT80 / CN） | `GZASC-Router-5G` / 密码 `12345678` |

### 3. 首次配置步骤
1. 连接 `GZASC-Router-5G` 或有线网口，打开 `http://192.168.1.1/`，用默认密码 `password` 登录；
2. 进入 **多拨与账号**，填写你的校园网主线账号密码并保存登录；有第二个账号可点 **+ 添加校园网账号** 自动开启多拨聚合；
3. 进入 **Wi-Fi 与终端** 修改 Wi-Fi 名称与密码；进入 **系统管理 / LuCI** 修改 `root` 管理员密码；
4. 进入 **DNS 与加速** 可一键更新 Anti-AD 广告过滤规则；如需异地回校访问内网，进入 **WireGuard 组网** 填入你的中转服务器密钥即可。

---

## 本地自行编译 & GitHub Actions 自动构建

### 方式一：GitHub Actions 云端编译（推荐）
直接 Fork 本仓库 → 点击顶部 **Actions** → 运行 **Build GZASC HiWiFi B70 Firmware** 工作流，约 2 分钟即可下载自动打包好的 `.bin` 固件。

### 方式二：Linux / WSL2 本地编译
需要 Node.js 20+、Bash、`curl`、`zstd` 及基础构建工具：

```bash
# 1. 编译 React 19 前端控制台到 files/www/
cd web
npm ci
npm run build
cd ..

# 2. 自动下载 ImmortalWrt 25.12.2 ImageBuilder 并打包固件（输出至 output/）
chmod +x build.sh
./build.sh
```

> 如果本地已有缓存的 ImageBuilder 目录，可指定环境变量加速秒编：`IB_DIR=/path/to/ib ./build.sh`。

---

## 目录结构

```text
.
├── build.sh                          # 一键复现构建脚本（支持 Linux / WSL2 / CI）
├── .github/workflows/                # GitHub Actions 自动构建与 Release 发布
├── web/                              # React 19 + Vite 6 + Tailwind v4 控制台源码
└── files/                            # 写入固件根文件系统的 Overlay 层
    ├── etc/
    │   ├── config/                   # 脱敏默认 UCI 配置（多拨 / DNS / SQM / WOL / WG / Wi-Fi）
    │   ├── init.d/campus-elastic     # 弹性多拨 procd 守护服务
    │   ├── hotplug.d/iface/          # WAN 上线自动认证钩子
    │   ├── mwan3.user                # mwan3 掉线秒级重连钩子
    │   ├── sysctl.d/                 # MT7621A 全核 RFS & 内核高吞吐调优
    │   └── uci-defaults/             # 首次开机自动初始化脚本
    ├── usr/
    │   ├── bin/5g-watchdog.sh        # MT7612E 5G Wi-Fi 动态防假死守护
    │   └── libexec/
    │       ├── campus-multiwan/      # ePortal 认证 / 自服务信息 / 多拨编排 / DNS / WG / 弹性引擎
    │       └── rpcd/campus_multiwan  # 零常驻内存 ubus rpcd 后端 API
    └── www/                          # 编译后的 React 控制台与定制 LuCI Neo 主题
```

---

## 适配其他高校或设备

- **其他使用锐捷 ePortal 的高校**：修改 `files/usr/libexec/campus-multiwan/auth.sh` 与 `account_info.sh` 中的认证服务器地址（`10.228.9.7` / `10.224.5.5:8080`）即可快速适配。
- **其他 MT7621 设备**：在 `build.sh` 中将 `PROFILE="hiwifi_hc5962"` 改为目标设备的 ImmortalWrt Profile，并按需调整 `files/etc/config/wireless` 中的无线 PCIe 路径。

---

## 免责声明 & 协议

- 本项目仅供校园网学习研究与个人路由器折腾交流使用，请遵守所在学校的网络管理规范与相关法律法规。
- 刷机存在一定风险，操作前请务必备份原厂分区及 EEPROM。
- 本项目基于 [MIT License](LICENSE) 开源。
