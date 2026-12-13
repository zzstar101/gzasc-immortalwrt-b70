'use strict';
'require view';

return view.extend({
	render: function() {
		var form = document.getElementById('noc-login-form');
		var btn = document.getElementById('noc-login-btn');
		var pwd = document.getElementById('luci_password');
		var eye = document.getElementById('noc-pwd-toggle');
		var tbtn = document.getElementById('noc-login-theme');

		if (tbtn) {
			tbtn.addEventListener('click', function() {
				var r = document.documentElement;
				var isDark = r.getAttribute('data-darkmode') === 'true';
				r.setAttribute('data-darkmode', isDark ? 'false' : 'true');
				try { localStorage.setItem('noc-theme', isDark ? 'light' : 'dark'); } catch(e) {}
			});
		}

		if (eye && pwd) {
			eye.addEventListener('click', function() {
				var p = pwd.type === 'password';
				pwd.type = p ? 'text' : 'password';
				eye.classList.toggle('active', p);
			});
		}

		if (form && btn) {
			form.addEventListener('submit', function() {
				btn.disabled = true;
				btn.textContent = 'AUTHENTICATING…';
			});
		}

		if (pwd) pwd.focus();
		return '';
	},
	addFooter: function() {}
});
