'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var callStatus = rpc.declare({ object: 'campus_multiwan', method: 'status', expect: {} });
var callAction = rpc.declare({ object: 'campus_multiwan', method: 'action', params: ['op', 'iface'], expect: {} });
var callQuickAdd = rpc.declare({ object: 'campus_multiwan', method: 'quick_add', params: ['username', 'password', 'remark', 'weight'], expect: {} });
var callQuickDel = rpc.declare({ object: 'campus_multiwan', method: 'quick_del', params: ['iface'], expect: {} });
var callQuickEdit = rpc.declare({ object: 'campus_multiwan', method: 'quick_edit', params: ['iface', 'enabled', 'username', 'password', 'remark', 'weight'], expect: {} });
var callSetGlobal = rpc.declare({ object: 'campus_multiwan', method: 'set_global', params: ['enabled', 'mode', 'sticky_timeout', 'auto_offload', 'check_interval'], expect: {} });
var callLogs = rpc.declare({ object: 'campus_multiwan', method: 'logs', expect: {} });

var MAX_PTS = 45;
var SVG_NS = 'http://www.w3.org/2000/svg';

function fmtMbps(bps) {
	if (!bps || bps <= 0) return '0.0 Mbps';
	var m = (bps * 8) / 1000000;
	if (m < 0.8) return (bps / 1024).toFixed(0) + ' KB/s';
	return m.toFixed(1) + ' Mbps';
}

function fmtBytes(b) {
	var n = Number(b || 0);
	if (n < 1024) return n + ' B';
	if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
	if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
	return (n / 1073741824).toFixed(2) + ' GB';
}

function svgEl(tag, attrs) {
	var el = document.createElementNS(SVG_NS, tag);
	for (var k in attrs) el.setAttribute(k, attrs[k]);
	return el;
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
	if (closed) {
		var lastX = ((n - 1) * step).toFixed(1);
		pts.push('L' + lastX + ',' + (h - 4) + ' L0,' + (h - 4) + ' Z');
	}
	return pts.join(' ');
}

function lineLed(l) {
	if (!l.enabled) return 'noc-led';
	if (l.mwan_status === 'online' || l.auth_status === 'online') return 'noc-led noc-led-live';
	if (l.up) return 'noc-led noc-led-warn';
	return 'noc-led noc-led-err';
}

function linePill(l) {
	if (!l.enabled) return ['noc-pill noc-pill-dim', '已停用'];
	if (l.mwan_status === 'online') return ['noc-pill noc-pill-ok', '在线 · 聚合中'];
	if (l.auth_status === 'online') return ['noc-pill noc-pill-ok', '已认证在线'];
	if (l.auth_status === 'portal') return ['noc-pill noc-pill-warn', '待认证'];
	if (l.auth_status === 'error') return ['noc-pill noc-pill-err', '认证异常'];
	if (l.up) return ['noc-pill noc-pill-warn', '已获取 IP'];
	return ['noc-pill noc-pill-err', '离线'];
}

return view.extend({
	prevSamples: {},
	prevTs: 0,
	rxHist: [],
	txHist: [],
	cardRefs: {},
	lineKeySig: '',

	load: function() {
		return callStatus();
	},

	computeRates: function(lines) {
		var now = Date.now();
		var dt = this.prevTs ? (now - this.prevTs) / 1000 : 0;
		var deltas = {};
		var childRx = 0, childTx = 0;

		lines.forEach(L.bind(function(l) {
			var rx = Number(l.rx_bytes || 0);
			var tx = Number(l.tx_bytes || 0);
			var p = this.prevSamples[l.id];
			var drx = (p && dt > 0.4 && rx >= p.rx) ? (rx - p.rx) / dt : 0;
			var dtx = (p && dt > 0.4 && tx >= p.tx) ? (tx - p.tx) / dt : 0;
			deltas[l.id] = { rx: drx, tx: dtx };
			if (!l.is_primary) { childRx += drx; childTx += dtx; }
			this.prevSamples[l.id] = { rx: rx, tx: tx };
		}, this));
		this.prevTs = now;

		var totalRx = 0, totalTx = 0, per = {};
		lines.forEach(function(l) {
			var d = deltas[l.id] || { rx: 0, tx: 0 };
			if (l.is_primary) {
				totalRx = d.rx;
				totalTx = d.tx;
				per[l.id] = { rx: Math.max(0, d.rx - childRx), tx: Math.max(0, d.tx - childTx) };
			} else {
				per[l.id] = d;
			}
		});
		return { per: per, totalRx: totalRx, totalTx: totalTx };
	},

	openEditModal: function(line) {
		var self = this;
		var enChk = E('input', { 'type': 'checkbox', 'checked': line.enabled ? 'checked' : null });
		var rmkIn = E('input', { 'type': 'text', 'value': line.remark || '' });
		var usrIn = E('input', { 'type': 'text', 'value': line.username || '', 'placeholder': '留空表示仅用无感知' });
		var pwdIn = E('input', { 'type': 'password', 'value': '', 'placeholder': '留空则保持原密码不变' });
		var wIn = E('input', { 'type': 'number', 'min': '1', 'max': '20', 'value': String(line.weight || 1) });

		ui.showModal('编辑线路 · ' + line.id, [
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '启用此线路'), E('div', { 'class': 'cbi-value-field' }, [ enChk ]) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '备注名称'), E('div', { 'class': 'cbi-value-field' }, [ rmkIn ]) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '校园网学号'), E('div', { 'class': 'cbi-value-field' }, [ usrIn ]) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '校园网密码'), E('div', { 'class': 'cbi-value-field' }, [ pwdIn ]) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, '负载权重 (1-20)'), E('div', { 'class': 'cbi-value-field' }, [ wIn ]) ]),
			E('div', { 'class': 'right', 'style': 'margin-top:14px' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, '取消'),
				E('button', {
					'class': 'btn cbi-button-positive',
					'click': function() {
						ui.hideModal();
						ui.addNotification(null, E('p', '正在保存 ' + line.id + ' 并同步规则…'), 'info');
						callQuickEdit(line.id, !!enChk.checked, usrIn.value.trim(), pwdIn.value, rmkIn.value.trim(), parseInt(wIn.value, 10) || 1)
							.then(function(r) {
								ui.addNotification(null, E('p', (r && r.message) || '已保存'), (r && r.ok) ? 'info' : 'warning');
								return callStatus().then(L.bind(self.updateView, self));
							});
					}
				}, '保存并应用')
			])
		]);
	},

	createLineCard: function(l) {
		var self = this;
		var refs = {};
		refs.led = E('span', { 'class': lineLed(l) });
		refs.title = E('span', {}, l.remark || l.id);
		refs.metaTag = E('span', { 'class': 'mono', 'style': 'font-size:11px;color:var(--muted)' }, l.id + ' · W' + (l.weight || 1));
		var pInfo = linePill(l);
		refs.pill = E('span', { 'class': pInfo[0] }, pInfo[1]);
		refs.ip = E('span', { 'class': 'noc-kv-v mono' }, '-');
		refs.exit = E('span', { 'class': 'noc-kv-v mono' }, '-');
		refs.rate = E('span', { 'class': 'noc-kv-v mono' }, '↓ 0.0 Mbps  ↑ 0.0 Mbps');
		refs.mac = E('span', { 'class': 'noc-kv-v mono' }, '-');
		refs.bar = E('i', {});
		refs.msg = E('span', { 'class': 'mono', 'style': 'font-size:11.5px;color:var(--muted)' }, '');

		var runOp = function(op, label) {
			ui.addNotification(null, E('p', label), 'info');
			callAction(op, l.id).then(function(r) {
				ui.addNotification(null, E('p', (r && r.message) || '完成'), (r && r.ok) ? 'info' : 'warning');
				return callStatus().then(L.bind(self.updateView, self));
			});
		};

		var btns = [
			E('button', { 'type': 'button', 'class': 'btn cbi-button-action', 'click': function() { runOp('login', '正在认证 ' + l.id + '…'); } }, '登录'),
			E('button', { 'type': 'button', 'class': 'btn', 'click': function() { runOp('probe', '正在探测 ' + l.id + ' 出口…'); } }, '测出口'),
			E('button', { 'type': 'button', 'class': 'btn', 'click': function() { self.openEditModal(refs.lastData || l); } }, '编辑')
		];

		if (!l.is_primary) {
			btns.push(E('button', {
				'type': 'button',
				'class': 'btn cbi-button-remove',
				'click': function() {
					ui.addNotification(null, E('p', '正在移除 ' + l.id + ' 及对应 macvlan…'), 'info');
					callQuickDel(l.id).then(function(r) {
						ui.addNotification(null, E('p', (r && r.message) || '已删除'), (r && r.ok) ? 'info' : 'warning');
						return callStatus().then(L.bind(self.updateView, self));
					});
				}
			}, '删除'));
		}

		refs.el = E('div', { 'class': 'noc-line' }, [
			E('div', { 'class': 'noc-line-top' }, [
				E('div', { 'class': 'noc-line-name' }, [ refs.led, refs.title, refs.metaTag ]),
				refs.pill
			]),
			E('div', { 'class': 'noc-bar-thin' }, [ refs.bar ]),
			E('div', { 'class': 'noc-line-kv' }, [
				E('div', {}, [ E('span', { 'class': 'noc-kv-k' }, '内网 IP / 网关'), refs.ip ]),
				E('div', {}, [ E('span', { 'class': 'noc-kv-k' }, '公网出口 / 运营商'), refs.exit ]),
				E('div', {}, [ E('span', { 'class': 'noc-kv-k' }, '实时吞吐'), refs.rate ]),
				E('div', {}, [ E('span', { 'class': 'noc-kv-k' }, 'MAC / 累计下行'), refs.mac ])
			]),
			E('div', { 'class': 'noc-line-foot' }, [
				refs.msg,
				E('div', { 'class': 'noc-line-btns' }, btns)
			])
		]);

		this.cardRefs[l.id] = refs;
		return refs.el;
	},

	updateView: function(st) {
		if (!st || !this.refs) return;
		var lines = Array.isArray(st.lines) ? st.lines : [];
		var rates = this.computeRates(lines);
		var rxMbps = (rates.totalRx * 8) / 1000000;
		var txMbps = (rates.totalTx * 8) / 1000000;

		this.rxHist.push(rxMbps);
		this.txHist.push(txMbps);
		if (this.rxHist.length > MAX_PTS) this.rxHist.shift();
		if (this.txHist.length > MAX_PTS) this.txHist.shift();

		var peak = 10;
		for (var i = 0; i < this.rxHist.length; i++) {
			if (this.rxHist[i] > peak) peak = this.rxHist[i];
			if (this.txHist[i] > peak) peak = this.txHist[i];
		}
		var scaleMax = Math.ceil(peak / 20) * 20;
		if (scaleMax < 20) scaleMax = 20;

		this.refs.svgRxArea.setAttribute('d', buildPath(this.rxHist, scaleMax, 520, 118, true));
		this.refs.svgRxLine.setAttribute('d', buildPath(this.rxHist, scaleMax, 520, 118, false));
		this.refs.svgTxLine.setAttribute('d', buildPath(this.txHist, scaleMax, 520, 118, false));
		this.refs.chartMaxLbl.textContent = scaleMax + ' Mbps';
		this.refs.legRx.textContent = '↓ ' + fmtMbps(rates.totalRx);
		this.refs.legTx.textContent = '↑ ' + fmtMbps(rates.totalTx);

		var onlineCnt = lines.filter(function(l) {
			return l.enabled && (l.mwan_status === 'online' || l.auth_status === 'online');
		}).length;
		var enCnt = lines.filter(function(l) { return l.enabled; }).length;
		var memAvail = Math.round((st.mem_avail_kb || 0) / 1024);
		var memTot = Math.round((st.mem_total_kb || 0) / 1024);

		this.refs.kpiLines.textContent = onlineCnt + ' / ' + enCnt;
		this.refs.kpiMode.textContent = st.mode === 'sticky' ? '粘性防掉线' : '极速并发聚合';
		this.refs.kpiRate.textContent = fmtMbps(rates.totalRx);
		this.refs.kpiTx.textContent = '↑ ' + fmtMbps(rates.totalTx);
		this.refs.kpiCt.textContent = (st.conntrack_count || 0) + ' / ' + (st.conntrack_max || 32768);
		this.refs.kpiLoad.textContent = 'LOAD ' + (st.load_1m || '0.00');
		this.refs.kpiMem.textContent = memAvail + ' MB';
		this.refs.kpiOff.textContent = '总 ' + memTot + ' MB · ' + (st.hw_offload ? '硬件 NAT 开启' : 'mwan3 多路接管');

		// Rebuild card grid ONLY when line list changes (prevents any poll flicker!)
		var sig = lines.map(function(l) { return l.id + ':' + (l.is_primary ? 1 : 0); }).join(',');
		if (sig !== this.lineKeySig) {
			this.lineKeySig = sig;
			this.cardRefs = {};
			this.refs.lineGrid.innerHTML = '';
			lines.forEach(L.bind(function(l) {
				this.refs.lineGrid.appendChild(this.createLineCard(l));
			}, this));
		}

		// In-place update every card's metrics
		lines.forEach(L.bind(function(l) {
			var r = this.cardRefs[l.id];
			if (!r) return;
			r.lastData = l;
			var lr = rates.per[l.id] || { rx: 0, tx: 0 };
			var pInfo = linePill(l);
			r.led.className = lineLed(l);
			r.title.textContent = l.remark || l.id;
			r.metaTag.textContent = l.id + ' · W' + (l.weight || 1);
			r.pill.className = pInfo[0];
			r.pill.textContent = pInfo[1];
			r.ip.textContent = (l.ip || '未获取') + (l.gw ? ' → ' + l.gw : '');
			r.exit.textContent = l.exit_ip ? (l.exit_ip + (l.isp ? ' · ' + l.isp.replace(/^中国\s*/, '') : '')) : '待探测';
			r.rate.textContent = '↓ ' + fmtMbps(lr.rx) + '  ↑ ' + fmtMbps(lr.tx);
			r.mac.textContent = (l.mac || '-') + ' · ' + fmtBytes(l.rx_bytes);
			var pct = Math.min(100, Math.round((((lr.rx * 8) / 1000000) / 140) * 100));
			r.bar.style.width = pct + '%';
			r.msg.textContent = l.username ? ('账号 ' + l.username + (l.auth_msg ? ' · ' + l.auth_msg : '')) : (l.auth_msg || '无感知主线');
		}, this));
	},

	render: function(st) {
		var self = this;
		st = st || {};

		// Pre-fill flat zero baseline for smooth initial chart
		this.rxHist = [];
		this.txHist = [];
		for (var i = 0; i < MAX_PTS; i++) { this.rxHist.push(0); this.txHist.push(0); }

		var svg = svgEl('svg', { 'viewBox': '0 0 520 118', 'preserveAspectRatio': 'none', 'class': 'noc-svg-box' });
		[28, 60, 92].forEach(function(y) {
			svg.appendChild(svgEl('line', { x1: 0, y1: y, x2: 520, y2: y, stroke: 'var(--border)', 'stroke-width': '1', 'stroke-dasharray': '3,3' }));
		});
		var svgRxArea = svgEl('path', { fill: 'var(--accent-dim)', d: '' });
		var svgRxLine = svgEl('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': '2', d: '' });
		var svgTxLine = svgEl('path', { fill: 'none', stroke: 'var(--warn)', 'stroke-width': '1.6', 'stroke-dasharray': '4,2', d: '' });
		svg.appendChild(svgRxArea);
		svg.appendChild(svgRxLine);
		svg.appendChild(svgTxLine);

		var legRx = E('span', { 'class': 'noc-leg-rx mono' }, '↓ 0.0 Mbps');
		var legTx = E('span', { 'class': 'noc-leg-tx mono' }, '↑ 0.0 Mbps');
		var chartMaxLbl = E('span', { 'class': 'mono', 'style': 'font-size:10.5px;color:var(--muted)' }, '20 Mbps');

		var kpiLines = E('div', { 'class': 'noc-kpi-v mono' }, '0 / 0');
		var kpiMode = E('div', { 'class': 'noc-kpi-s' }, '-');
		var kpiRate = E('div', { 'class': 'noc-kpi-v mono' }, '0.0 Mbps');
		var kpiTx = E('div', { 'class': 'noc-kpi-s mono' }, '↑ 0.0 Mbps');
		var kpiCt = E('div', { 'class': 'noc-kpi-v mono', 'style': 'font-size:17px' }, '0 / 32768');
		var kpiLoad = E('div', { 'class': 'noc-kpi-s mono' }, 'LOAD 0.00');
		var kpiMem = E('div', { 'class': 'noc-kpi-v mono' }, '-- MB');
		var kpiOff = E('div', { 'class': 'noc-kpi-s' }, '-');

		// Quick-Add Account Bar (Zero-friction: just enter username + password!)
		var inUser = E('input', { 'type': 'text', 'placeholder': '输入校园网学号' });
		var inPass = E('input', { 'type': 'password', 'placeholder': '输入密码' });
		var inRmk = E('input', { 'type': 'text', 'placeholder': '备注 (可选，自动识别运营商)' });
		var btnAdd = E('button', {
			'type': 'button',
			'class': 'btn cbi-button-positive',
			'click': function() {
				var u = inUser.value.trim(), p = inPass.value;
				if (!u || !p) {
					ui.addNotification(null, E('p', '请先填写学号和密码'), 'warning');
					return;
				}
				btnAdd.disabled = true;
				callQuickAdd(u, p, inRmk.value.trim(), 0).then(function(r) {
					btnAdd.disabled = false;
					if (r && r.ok) { inUser.value = ''; inPass.value = ''; inRmk.value = ''; }
					ui.addNotification(null, E('p', (r && r.message) || '已提交'), (r && r.ok) ? 'info' : 'warning');
					return callStatus().then(L.bind(self.updateView, self));
				});
			}
		}, '+ 添加账号并自动多拨');

		// Global policy inline controls
		var selMode = E('select', { 'style': 'max-width:190px;min-height:31px' }, [
			E('option', { 'value': 'aggregate', 'selected': st.mode !== 'sticky' ? 'selected' : null }, '极速聚合模式 (满速叠加)'),
			E('option', { 'value': 'sticky', 'selected': st.mode === 'sticky' ? 'selected' : null }, '粘性防掉线模式')
		]);
		var inInt = E('input', { 'type': 'number', 'min': '1', 'max': '60', 'value': String(st.check_interval || 2), 'style': 'width:68px;min-height:31px' });
		var btnSavePol = E('button', {
			'type': 'button',
			'class': 'btn cbi-button-action',
			'click': function() {
				callSetGlobal(true, selMode.value, st.sticky_timeout || 600, true, parseInt(inInt.value, 10) || 2).then(function(r) {
					ui.addNotification(null, E('p', (r && r.message) || '已保存'), 'info');
					return callStatus().then(L.bind(self.updateView, self));
				});
			}
		}, '应用策略');

		var btnKeep = E('button', {
			'type': 'button',
			'class': 'btn',
			'click': function() {
				ui.addNotification(null, E('p', '正在全线路巡检认证…'), 'info');
				callAction('keepalive', '').then(function(r) {
					ui.addNotification(null, E('p', (r && r.message) || '巡检完成'), 'info');
					return callStatus().then(L.bind(self.updateView, self));
				});
			}
		}, '全线巡检');

		var btnLogs = E('button', {
			'type': 'button',
			'class': 'btn',
			'click': function() {
				callLogs().then(function(r) {
					ui.showModal('校园网多拨运行日志', [
						E('pre', { 'style': 'max-height:360px' }, (r && r.logs) ? r.logs : '暂无日志'),
						E('div', { 'class': 'right' }, [ E('button', { 'class': 'btn cbi-button-positive', 'click': ui.hideModal }, '关闭') ])
					]);
				});
			}
		}, '日志');

		var lineGrid = E('div', { 'class': 'noc-line-grid' });

		this.refs = {
			svgRxArea: svgRxArea, svgRxLine: svgRxLine, svgTxLine: svgTxLine,
			chartMaxLbl: chartMaxLbl, legRx: legRx, legTx: legTx,
			kpiLines: kpiLines, kpiMode: kpiMode, kpiRate: kpiRate, kpiTx: kpiTx,
			kpiCt: kpiCt, kpiLoad: kpiLoad, kpiMem: kpiMem, kpiOff: kpiOff,
			lineGrid: lineGrid
		};

		this.updateView(st);

		poll.add(L.bind(function() {
			return callStatus().then(L.bind(this.updateView, this)).catch(function() {});
		}, this), 2);

		return E('div', {}, [
			E('div', { 'class': 'noc-grid-top' }, [
				E('div', { 'class': 'noc-panel' }, [
					E('div', { 'class': 'noc-panel-head' }, [
						E('span', { 'class': 'noc-panel-title' }, 'LIVE AGGREGATE THROUGHPUT · 实时总吞吐'),
						E('div', { 'class': 'noc-chart-legend' }, [ legRx, legTx, chartMaxLbl ])
					]),
					svg
				]),
				E('div', { 'class': 'noc-kpi-2x2' }, [
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'ACTIVE LINES · 在线线路'), kpiLines, kpiMode ]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'TOTAL SPEED · 合计速率'), kpiRate, kpiTx ]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'CONNTRACK · 并发连接'), kpiCt, kpiLoad ]),
					E('div', { 'class': 'noc-kpi-tile' }, [ E('div', { 'class': 'noc-kpi-k' }, 'MEMORY · 可用内存'), kpiMem, kpiOff ])
				])
			]),

			E('div', { 'class': 'noc-quickbar' }, [
				E('span', { 'class': 'noc-panel-title', 'style': 'margin-right:4px' }, '快速加号'),
				inUser, inPass, inRmk, btnAdd,
				E('span', { 'style': 'flex:1' }),
				btnKeep, btnLogs
			]),

			lineGrid,

			E('div', { 'class': 'noc-quickbar' }, [
				E('span', { 'class': 'noc-panel-title' }, '分流策略'),
				selMode,
				E('span', { 'style': 'font-size:12px;color:var(--muted)' }, '巡检(分钟)'),
				inInt,
				btnSavePol
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
