import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, Moon, Router, Sun } from 'lucide-react';
import { Button, PasswordInput } from './ui';
import { loginSession } from '../lib/ubus';

export function LoginScreen({
  dark,
  onToggleTheme,
  onSuccess,
  expiredMsg,
}: {
  dark: boolean;
  onToggleTheme: () => void;
  onSuccess: () => void;
  expiredMsg?: string;
}) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(expiredMsg || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setError('');
    setLoading(true);
    try {
      await loginSession(password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请检查密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f4f5f7] p-6 dark:bg-[#0b0d11]">
      {/* Subtle architectural background glow */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full opacity-40 blur-3xl dark:opacity-20"
        style={{ background: 'radial-gradient(circle, rgba(0,111,255,0.22), transparent 70%)' }}
      />

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="relative w-full max-w-[390px] rounded-3xl bg-white p-7 ring-1 ring-slate-900/[0.08] shadow-xl dark:bg-[#151922] dark:ring-white/10"
      >
        <div className="mb-6 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-md dark:bg-[#006fff]">
            <Router className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">HiWiFi B70</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">校园网多拨与穿透硬件控制台</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              路由器管理员密码
            </label>
            <PasswordInput
              value={password}
              onChange={setPassword}
              placeholder="请输入管理密码"
              required
              autoFocus
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
            进入控制台
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-white/8 dark:text-slate-400">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {dark ? '切换浅色' : '切换深色'}
          </button>
          <a
            href="/cgi-bin/luci/"
            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
          >
            原生 LuCI 后台
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </motion.div>
    </div>
  );
}
