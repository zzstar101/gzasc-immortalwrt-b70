'use strict';
'require baseclass';
'require ui';
'require rpc';
'require poll';

var callSysInfo = rpc.declare({
	object: 'system',
	method: 'info',
	expect: {}
});

var ICONS = {
	status: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
	system: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
	network: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3a13 13 0 0 0 0 18M12 3a13 13 0 0 1 0 18"/></svg>',
	services: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>',
	vpn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>',
	logout: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>',
	fallback: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>'
};

var CHEV = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>';

function fmtUp(sec) {
	sec = Number(sec || 0);
	var d = Math.floor(sec / 86400);
	var h = Math.floor((sec % 86400) / 3600);
	var m = Math.floor((sec % 3600) / 60);
	if (d > 0) return d + 'd' + h + 'h';
	if (h > 0) return h + 'h' + m + 'm';
	return m + 'm';
}

function bindAccordion(ul) {
	if (!ul || ul._nocBound) return;
	ul._nocBound = true;
	ul.addEventListener('click', function(ev) {
		var trig = ev.target.closest ? ev.target.closest('.noc-trigger') : null;
		if (!trig) return;
		var grp = trig.parentNode;
		if (grp) grp.classList.toggle('open');
	});
}

return baseclass.extend({
	__init__: function() {
		this.bindShell();
		bindAccordion(document.getElementById('topmenu'));
		ui.menu.load().then(L.bind(this.render, this));
		this.startSidebarTelemetry();
	},

	bindShell: function() {
		var openBtn = document.getElementById('noc-open-nav');
		var closeBtn = document.getElementById('noc-close-nav');
		var backdrop = document.getElementById('noc-backdrop');
		var themeBtn = document.getElementById('noc-theme-toggle');

		var setOpen = function(v) { document.body.classList.toggle('noc-nav-open', !!v); };
		if (openBtn) openBtn.addEventListener('click', function() { setOpen(true); });
		if (closeBtn) closeBtn.addEventListener('click', function() { setOpen(false); });
		if (backdrop) backdrop.addEventListener('click', function() { setOpen(false); });

		if (themeBtn) {
			themeBtn.addEventListener('click', function() {
				var r = document.documentElement;
				var isDark = r.getAttribute('data-darkmode') === 'true';
				r.setAttribute('data-darkmode', isDark ? 'false' : 'true');
				try { localStorage.setItem('noc-theme', isDark ? 'light' : 'dark'); } catch(e) {}
			});
		}
	},

	startSidebarTelemetry: function() {
		var memEl = document.getElementById('noc-st-mem');
		var barEl = document.getElementById('noc-st-membar');
		var loadEl = document.getElementById('noc-st-load');
		var upEl = document.getElementById('noc-st-up');
		if (!memEl) return;

		var update = function() {
			return callSysInfo().then(function(info) {
				if (!info || !info.memory) return;
				var tot = info.memory.total || 1;
				var avail = info.memory.available || info.memory.free || 0;
				var usedPct = Math.max(0, Math.min(100, Math.round(((tot - avail) / tot) * 100)));
				memEl.textContent = usedPct + '%';
				if (barEl) barEl.style.width = usedPct + '%';
				if (loadEl && Array.isArray(info.load)) {
					loadEl.textContent = (info.load[0] / 65536).toFixed(2);
				}
				if (upEl) upEl.textContent = fmtUp(info.uptime);
			}).catch(function() {});
		};

		update();
		poll.add(update, 6);
	},

	render: function(tree) {
		var node = tree;
		var url = '';
		this.renderModeMenu(tree);

		if (L.env.dispatchpath.length >= 3) {
			for (var i = 0; i < 3 && node; i++) {
				node = node.children ? node.children[L.env.dispatchpath[i]] : null;
				url = url + (url ? '/' : '') + L.env.dispatchpath[i];
			}
			if (node)
				this.renderTabMenu(node, url);
		}
	},

	renderTabMenu: function(tree, url, level) {
		var container = document.querySelector('#tabmenu');
		if (!container) return E([]);
		var ul = E('ul', { 'class': 'tabs' });
		var children = ui.menu.getChildren(tree);
		var activeNode = null;

		children.forEach(function(child) {
			var isActive = (L.env.dispatchpath[3 + (level || 0)] === child.name);
			ul.appendChild(E('li', { 'class': 'tabmenu-item-' + child.name + (isActive ? ' active' : '') }, [
				E('a', { 'href': L.url(url, child.name) }, [ _(child.title) ])
			]));
			if (isActive) activeNode = child;
		});

		if (ul.children.length === 0) return E([]);
		container.appendChild(ul);
		container.style.display = '';

		if (activeNode)
			this.renderTabMenu(activeNode, url + '/' + activeNode.name, (level || 0) + 1);

		return ul;
	},

	renderMainMenu: function(tree, url) {
		var ul = document.querySelector('#topmenu');
		if (!ul) return;
		var children = ui.menu.getChildren(tree);
		var curGroup = L.env.dispatchpath[1] || '';
		var curLeaf = L.env.dispatchpath[2] || '';
		var htmlParts = [];

		children.forEach(function(child) {
			var subs = ui.menu.getChildren(child);
			var ico = ICONS[child.name] || ICONS.fallback;
			var isGroup = (curGroup === child.name);

			if (subs.length === 0) {
				htmlParts.push(
					'<li class="noc-item' + (isGroup ? ' active' : '') + '">' +
					'<a class="noc-link" href="' + L.url(url, child.name) + '">' +
					'<span class="noc-ico">' + ico + '</span>' +
					'<span class="noc-lbl">' + _(child.title) + '</span>' +
					'</a></li>'
				);
				return;
			}

			var subHtml = subs.map(function(s) {
				var isLeaf = (isGroup && curLeaf === s.name);
				return '<li class="noc-subitem' + (isLeaf ? ' active' : '') + '">' +
					'<a href="' + L.url(url, child.name, s.name) + '">' + _(s.title) + '</a></li>';
			}).join('');

			htmlParts.push(
				'<li class="noc-group' + (isGroup ? ' open active' : '') + '">' +
				'<button type="button" class="noc-link noc-trigger">' +
				'<span class="noc-ico">' + ico + '</span>' +
				'<span class="noc-lbl">' + _(child.title) + '</span>' +
				'<span class="noc-chev">' + CHEV + '</span>' +
				'</button><ul class="noc-sub">' + subHtml + '</ul></li>'
			);
		});

		var finalHtml = htmlParts.join('');
		if (ul.innerHTML !== finalHtml) {
			ul.innerHTML = finalHtml;
		}
		try { sessionStorage.setItem('noc_nav_v21', finalHtml); } catch(e) {}
	},

	renderModeMenu: function(tree) {
		var ul = document.querySelector('#modemenu');
		var children = ui.menu.getChildren(tree);
		children.forEach(L.bind(function(child, index) {
			var isActive = L.env.requestpath.length
				? child.name === L.env.requestpath[0]
				: index === 0;
			if (ul) {
				ul.appendChild(E('li', { 'class': isActive ? 'active' : '' }, [
					E('a', { 'href': L.url(child.name) }, [ _(child.title) ])
				]));
			}
			if (isActive)
				this.renderMainMenu(child, child.name);
		}, this));
		if (ul && ul.children.length > 1)
			ul.style.display = '';
	}
});
