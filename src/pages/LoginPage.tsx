import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { UserPublic } from '../types/plan';

export function LoginPage() {
  const { authLoading, authStatus, user, completeAuth } = useWorkspace();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'claim'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (!authStatus) return;
    if (authStatus.needsClaim && authStatus.unclaimedAccounts.length > 0) {
      setMode('claim');
      setUsername((prev) => prev || authStatus.unclaimedAccounts[0].username);
    } else {
      setMode('login');
    }
  }, [authStatus]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const endpoint = mode === 'claim' ? '/api/auth/claim' : '/api/auth/login';
      const res = await apiRequest<{ user: UserPublic; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      await completeAuth(res.user, res.token);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6">
          <div className="h-6 w-32 rounded bg-slate-200 animate-pulse" />
          <div className="mt-4 space-y-3">
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const unclaimed = authStatus?.unclaimedAccounts || [];
  const canClaimOther = !authStatus?.hasPasscodeOverride && unclaimed.length > 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5">
          <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            Plan Manager
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {mode === 'claim'
              ? 'Activate a pre-provisioned team account by setting your workspace password.'
              : 'Sign in with your team username and password.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Username
            </label>
            {mode === 'claim' && unclaimed.length > 0 ? (
              <select
                id="login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {unclaimed.map((acc) => (
                  <option key={acc.username} value={acc.username}>
                    {acc.display_name} ({acc.username})
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. maya.lin"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {mode === 'claim' ? 'Create Password (min. 6 characters)' : 'Password'}
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete={mode === 'claim' ? 'new-password' : 'current-password'}
              required
              minLength={mode === 'claim' ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'claim' ? 'Choose a password...' : 'Enter password...'}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting
              ? mode === 'claim'
                ? 'Activating...'
                : 'Signing in...'
              : mode === 'claim'
                ? 'Activate & Enter Workspace'
                : 'Sign In'}
          </button>
        </form>

        {canClaimOther && !authStatus?.needsClaim && (
          <div className="mt-4 border-t border-slate-100 pt-3 text-center">
            <button
              type="button"
              onClick={() => {
                setError('');
                setPassword('');
                if (mode === 'login') {
                  setMode('claim');
                  setUsername(unclaimed[0].username);
                } else {
                  setMode('login');
                  setUsername('');
                }
              }}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              {mode === 'login'
                ? 'Activate an unclaimed team account'
                : 'Back to standard sign in'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
