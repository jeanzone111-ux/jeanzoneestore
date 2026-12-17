'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Store, ChevronLeft, Loader2 } from '@/components/common/Icons';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const { isBusy: loading, run } = useSingleFlightAction();
  const supabase = createClient();

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Safety check: only allow resetting if the email is an admin
    // (env allow-list is a build-time constant, so accept any listed email).
    const allowedAdminEmails = (process.env.NEXT_PUBLIC_ADMIN_EMAIL || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (allowedAdminEmails.length > 0 && !allowedAdminEmails.includes(email.trim().toLowerCase())) {
      toast.error('Unauthorized email address');
      return;
    }

    await run('reset-request', async () => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/admin/reset-password`,
      });

      if (error) throw error;

      toast.success('Reset link sent! Please check your email inbox.');
      setEmail('');
    } catch (err) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : 'Failed to send reset link';
      toast.error(errMsg);
    }
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-[#0f0f1b] px-4 py-12 sm:px-6 lg:px-8 transition-colors">
      <div className="w-full max-w-md space-y-8 bg-white dark:bg-[#16162a] p-8 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1a1a2e] dark:bg-[#e94560] text-white">
            <Store className="h-7 w-7 text-[#e94560] dark:text-white" />
          </div>
          <h2 className="mt-6 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Forgot Password
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Enter your admin email to receive a password reset link
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleResetRequest}>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Email Address
            </label>
            <div className="relative mt-1">
              <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="email"
                required
                placeholder="admin@yourstore.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 py-2.5 pl-10 pr-4 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-4">
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading || undefined}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1a1a2e] dark:bg-[#e94560] hover:bg-[#e94560] dark:hover:bg-[#e94560]/80 active:scale-98 text-white px-5 py-3 text-sm font-bold transition-all duration-200 shadow-md cursor-pointer disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:cursor-not-allowed"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Sending link...' : 'Send Reset Link'}</span>
            </button>

            <Link
              href="/admin/login"
              className="flex items-center justify-center gap-1 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-[#e94560] transition-colors pt-2"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to Login</span>
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
