'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callWgStatus = rpc.declare({ object: 'campus_multiwan', method: 'wg_status', expect: {} });
var callWgSave = rpc.declare({
	object: 'campus_multiwan',
	method: 'wg_save',
	params: ['enabled', 'local_ip', 'private_key', 'peer_public_key', 'endpoint_host', 'endpoint_port', 'allowed_ips', 'keepalive', 'allow_lan', 'allow_campus'],
	expect: {}
});
var callWgGenKey = rpc.declare({ object: 'campus_multiwan', method: 'wg_genkey', expect: {} });

var MAX_PTS = 40;
var SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs) {
	var el = document.createElementNS(SVG_NS, tag);
	for (var k in attrs) el.setAttribute(k, attrs[k]);
	return el;
}

function fmtRate(bps) {
	if (!bps || bps <= 0) return '0.0 Mbps';
	var m = (bps * 8) / 1000000;
	if (m < 0.5) return (bps / 1024).toFixed(0) + ' KB/s';
	return m.toFixed(1) + ' Mbps';
}

function fmtBytes(b) {
	var n = Number(b || 0);
	if (n < 1024) return n + ' B';
	if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
	if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
	return (n / 1073741824).toFixed(2) + ' GB';
}

function fmtAge(sec) {
	if (sec < 0) return '尚未握手';
	if (sec < 60) return sec + ' 秒前';
	if (sec < 3600) return Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒前';
	return Math.floor(sec / 3600) + ' 小时前';
}

function buildPath(series, maxVal, w, h, closed) {
	var n = series.length;
	if (!n) return '';
	var step = w / (MAX_PTS - 1);
	var pts = [];
	for (var i = 0; i < n; i++) {
		var x = (i * step).toFixed(1);
		var v = Math.max(0, Math.min(maxVal, series[i]));
		var y = (h - 6 - ((v / maxVal) * (h - 14))).toFixed(1);
		pts.push((i === 0 ? 'M' : 'L') + x + ',' + y);
	}
	if (closed) pts.push('L' + ((n - 1) * step).toFixed(1) + ',' + (h - 4) + ' L0,' + (h - 4) + ' Z');
	return pts.join(' ');
}

return view.extend({
	prevRx: null,
	prevTx: null,
	prevTs: 0,
	rxHist: [],
	txHist: [],

	load: function() {
		return callWgStatus();
	},

	updateTelemetry: function(st) {
		if (!st || !this.refs) return;
		var now = Date.now();
		var dt = this.prevTs ? (now - this.prevTs) / 1000 : 0;
		var rx = Number(st.rx_bytes || 0);
		var tx = Number(st.tx_bytes || 0);
		var rxRate = (this.prevRx !== null && dt > 0.4 && rx >= this.prevRx) ? (rx - this.prevRx) / dt : 0;
		var txRate = (this.prevTx !== null && dt > 0.4 && tx >= this.prevTx) ? (tx - this.prevTx) / dt : 0;
		this.prevRx = rx;
		this.prevTx = tx;
		this.prevTs = now;

		this.rxHist.push((rxRate * 8) / 1000000);
		this.txHist.push((txRate * 8) / 1000000);
		if (this.rxHist.length > MAX_PTS) this.rxHist.shift();
		if (this.txHist.length > MAX_PTS) this.txHist.shift();

		var peak = 5;
		for (var i = 0; i < this.rxHist.length; i++) {
			if (this.rxHist[i] > peak) peak = this.rxHist[i];
			if (this.txHist[i] > peak) peak = this.txHist[i];
		}
		var scaleMax = Math.ceil(peak / 10) * 10;
		if (scaleMax < 10) scaleMax = 10;

		this.refs.svgRxArea.setAttribute('d', buildPath(this.rxHist, scaleMax, 520, 118, true));
		this.refs.svgRxLine.setAttribute('d', buildPath(this.rxHist, scaleMax, 520, 118, false));
		this.refs.svgTxLine.setAttribute('d', buildPath(this.txHist, scaleMax, 520, 118, false));
		this.refs.legRx.textContent = '↓ ' + fmtRate(rxRate);
		this.refs.legTx.textContent = '↑ ' + fmtRate(txRate);

		var healthy = st.enabled && st.up && st.handshake_age >= 0 && st.handshake_age < 180;
		this.refs.led.className = !st.enabled ? 'noc-led' : (healthy ? 'noc-led noc-led-wg' : 'noc-led noc-led-warn');
		this.refs.stateTxt.textContent = !st.enabled ? '已停用' : (healthy ? '内核隧道已握手' : (st.up ? '等待握手' : '接口未启动'));
		this.refs.hsTxt.textContent = '握手：' + fmtAge(st.handshake_age);
		this.refs.epTxt.textContent = st.live_endpoint || ((st.endpoint_host || '-') + ':' + (st.endpoint_port || 51820));
		this.refs.ipTxt.textContent = st.local_ip || '-';
		this.refs.xferTxt.textContent = '↓ ' + fmtBytes(rx) + '  ↑ ' + fmtBytes(tx);
		this.refs.exposeTxt.textContent = (st.allow_lan ? 'LAN (192.168.1.0/24)' : '') + (st.allow_lan && st.allow_campus ? ' + ' : '') + (st.allow_campus ? '校园网 NAT' : '');
	},

	render: function(st) {
		var self = this;
		st = st || {};
		this.rxHist = [];
		this.txHist = [];
		for (var i = 0; i < MAX_PTS; i++) { this.rxHist.push(0); this.txHist.push(0); }

		var svg = svgEl('svg', { 'viewBox': '0 0 520 118', 'preserveAspectRatio': 'none', 'class': 'noc-svg-box' });
		[28, 60, 92].forEach(function(y) {
			svg.appendChild(svgEl('line', { x1: 0, y1: y, x2: 520, y2: y, stroke: 'var(--border)', 'stroke-width': '1', 'stroke-dasharray': '3,3' }));
		});
		var svgRxArea = svgEl('path', { fill: 'var(--wg-dim)', d: '' });
		var svgRxLine = svgEl('path', { fill: 'none', stroke: 'var(--wg)', 'stroke-width': '2', d: '' });
		var svgTxLine = svgEl('path', { fill: 'none', stroke: 'var(--warn)', 'stroke-width': '1.6', 'stroke-dasharray': '4,2', d: '' });
		svg.appendChild(svgRxArea);
		svg.appendChild(svgRxLine);
		svg.appendChild(svgTxLine);

		var legRx = E('span', { 'class': 'mono', 'style': 'color:var(--wg)' }, '↓ 0.0 Mbps');
		var legTx = E('span', { 'class': 'noc-leg-tx mono' }, '↑ 0.0 Mbps');
		var led = E('span', { 'class': 'noc-led' });
		var stateTxt = E('div', { 'class': 'noc-kpi-v', 'style': 'font-size:17px' }, '-');
		var hsTxt = E('div', { 'class': 'noc-kpi-s mono' }, '-');
		var epTxt = E('div', { 'class': 'noc-kpi-v mono', 'style': 'font-size:15px' }, '-');
		var ipTxt = E('div', { 'class': 'noc-kpi-s mono' }, '-');
		var xferTxt = E('div', { 'class': 'noc-kpi-v mono', 'style': 'font-size:15px' }, '-');
		var exposeTxt = E('div', { 'class': 'noc-kpi-s' }, '-');

		// Form Controls
		var chkEn = E('input', { 'type': 'checkbox', 'checked': st.enabled ? 'checked' : null });
		var inHost = E('input', { 'type': 'text', 'value': st.endpoint_host || '', 'placeholder': '中转 VPS IP 或域名' });
		var inPort = E('input', { 'type': 'number', 'value': String(st.endpoint_port || 51820), 'style': 'max-width:120px' });
		var inPeerPub = E('input', { 'type': 'text', 'class': 'mono', 'value': st.peer_public_key || '', 'placeholder': '中转服务器公钥', 'style': 'max-width:440px' });
		var inLocalIp = E('input', { 'type': 'text', 'class': 'mono', 'value': st.local_ip || '10.66.0.2/24', 'style': 'max-width:200px' });
		var inAllowed = E('input', { 'type': 'text', 'class': 'mono', 'value': st.allowed_ips || '10.66.0.0/24', 'style': 'max-width:300px' });
		var inKa = E('input', { 'type': 'number', 'value': String(st.keepalive || 25), 'style': 'max-width:100px' });
		var inPub = E('input', { 'type': 'text', 'class': 'mono', 'readonly': 'readonly', 'value': st.public_key || '', 'style': 'max-width:440px;opacity:.85' });
		var inPriv = E('input', { 'type': 'password', 'class': 'mono', 'value': '', 'placeholder': '已保存 · 留空保持不变，或点击下方生成新密钥', 'style': 'max-width:440px' });
		var chkLan = E('input', { 'type': 'checkbox', 'checked': st.allow_lan !== false ? 'checked' : null });
		var chkCamp = E('input', { 'type': 'checkbox', 'checked': st.allow_campus !== false ? 'checked' : null });

		var btnCopyPub = E('button', {
			'type': 'button',
			'class': 'btn',
			'click': function() {
				if (navigator.clipboard && inPub.value) {
					navigator.clipboard.writeText(inPub.value);
					ui.addNotification(null, E('p', '已复制 B70 公钥到剪贴板'), 'info');
				}
			}
		}, '复制公钥');

		var btnGen = E('button', {
			'type': 'button',
			'class': 'btn cbi-button-action',
			'click': function() {
				callWgGenKey().then(function(k) {
					if (k && k.private_key) {
						inPriv.value = k.private_key;
						inPub.value = k.public_key;
						ui.addNotification(null, E('p', '已生成新密钥对，请记得同步更新 VPS 端公钥后再保存'), 'info');
					}
				});
			}
		}, '生成新密钥对');

		var btnSave = E('button', {
			'type': 'button',
			'class': 'btn cbi-button-positive',
			'click': function() {
				btnSave.disabled = true;
				callWgSave(
					!!chkEn.checked,
					inLocalIp.value.trim(),
					inPriv.value.trim(),
					inPeerPub.value.trim(),
					inHost.value.trim(),
					parseInt(inPort.value, 10) || 51820,
					inAllowed.value.trim(),
					parseInt(inKa.value, 10) || 25,
					!!chkLan.checked,
					!!chkCamp.checked
				).then(function(r) {
					btnSave.disabled = false;
					inPriv.value = '';
					ui.addNotification(null, E('p', (r && r.message) || '已保存'), 'info');
					setTimeout(function() { callWgStatus().then(L.bind(self.updateTelemetry, self)); }, 2500);
				});
			}
		}, '保存并自动配置 WireGuard 隧道');

		this.refs = {
			svgRxArea: svgRxArea, svgRxLine: svgRxLine, svgTxLine: svgTxLine,
			legRx: legRx, legTx: legTx, led: led, stateTxt: stateTxt,
			hsTxt: hsTxt, epTxt: epTxt, ipTxt: ipTxt, xferTxt: xferTxt, exposeTxt: exposeTxt
		};

		this.updateTelemetry(st);
		poll.add(L.bind(function() {
			return callWgStatus().then(L.bind(this.updateTelemetry, this)).catch(function() {});
		}, this), 2);

		return E('div', {}, [
			E('div', { 'class': 'noc-grid-top' }, [
				E('div', { 'class': 'noc-panel' }, [
					E('div', { 'class': 'noc-panel-head' }, [
						E('span', { 'class': 'noc-panel-title' }, 'WIREGUARD KERNEL TUNNEL · 实时隧道吞吐'),
						E('div', { 'class': 'noc-chart-legend' }, [ legRx, legTx ])
					]),
					svg
				]),
				E('div', { 'class': 'noc-kpi-2x2' }, [
					E('div', { 'class': 'noc-kpi-tile' }, [
						E('div', { 'class': 'noc-kpi-k', 'style': 'display:flex;align-items:center;gap:6px' }, [ led, 'TUNNEL STATE · 状态' ]),
						stateTxt, hsTxt
					]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'HUB ENDPOINT · 中转端点'), epTxt, ipTxt ]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'TRANSFER · 累计流量'), xferTxt, E('div', { 'class': 'noc-kpi-s' }, '内核态 kmod-wireguard') ]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'EXPOSED ROUTES · 暴露网段'), E('div', { 'class': 'noc-kpi-v', 'style': 'font-size:14px' }, '校内 + LAN'), exposeTxt ])
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '中转隧道一键配置（自动配置 wg0 接口、防火墙转发与 mwan3 固定主线）'),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '启用内核 WireGuard'), E('div', { 'class': 'cbi-value-field' }, [ chkEn ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '中转服务器地址 / 端口'), E('div', { 'class': 'cbi-value-field', 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [ inHost, inPort ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '中转服务端公钥'), E('div', { 'class': 'cbi-value-field' }, [ inPeerPub ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, 'B70 隧道 IP / 允许网段'), E('div', { 'class': 'cbi-value-field', 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [ inLocalIp, inAllowed ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, 'NAT 保活心跳 (秒)'), E('div', { 'class': 'cbi-value-field' }, [ inKa ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, 'B70 本机公钥'), E('div', { 'class': 'cbi-value-field', 'style': 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [ inPub, btnCopyPub, btnGen ]) ]),
				E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, 'B70 本机私钥 (可选覆盖)'), E('div', { 'class': 'cbi-value-field' }, [ inPriv ]) ]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '自动暴露访问权限'),
					E('div', { 'class': 'cbi-value-field', 'style': 'display:flex;gap:18px;flex-wrap:wrap;padding-top:4px' }, [
						E('label', { 'class': 'cbi-checkbox' }, [ chkLan, '允许访问宿舍 LAN (192.168.1.0/24)' ]),
						E('label', { 'class': 'cbi-checkbox' }, [ chkCamp, '允许经 B70 访问校园网服务器 (10.x.x.x)' ])
					])
				]),
				E('div', { 'class': 'cbi-page-actions' }, [ btnSave ])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
