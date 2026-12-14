import { useEffect, useState } from 'react';
import { Server, User, Shield, RefreshCw, CheckCircle2, AlertCircle, KeyRound } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import { useAuth, mapFirebaseAuthError } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { checkBackendHealth } from '../services/authService';

export default function SettingsPage() {
  const { user, resetPassword } = useAuth();
  const { showToast } = useToast();

  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);
  const [healthError, setHealthError] = useState('');
  const [sendingReset, setSendingReset] = useState(false);

  const runHealthCheck = async () => {
    setChecking(true);
    setHealthError('');
    try {
      const data = await checkBackendHealth();
      setHealth(data);
    } catch {
      setHealth(null);
      setHealthError('Backend API is currently unreachable.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    runHealthCheck();
  }, []);

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      await resetPassword(user.email);
      showToast(`Password reset email sent to ${user.email}.`, 'success');
    } catch (err) {
      showToast(mapFirebaseAuthError(err), 'error');
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-4xl px-4 sm:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F5F5F7]">Settings</h1>
          <p className="mt-1 text-sm text-[#969BAA]">
            Manage your account security and inspect backend RAG service health.
          </p>
        </div>

        {/* Account Profile */}
        <section className="rounded-xl border border-white/8 bg-[#171B25] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <User className="h-4 w-4 text-[#7C6CFF]" />
            <h2 className="text-base font-semibold text-[#F5F5F7]">Account Profile</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-white/6 bg-[#0B0D12]/60 p-3.5">
              <p className="text-xs text-[#969BAA]">Display Name</p>
              <p className="mt-1 text-sm font-medium text-[#F5F5F7]">
                {user?.displayName || 'Not set'}
              </p>
            </div>
            <div className="rounded-lg border border-white/6 bg-[#0B0D12]/60 p-3.5">
              <p className="text-xs text-[#969BAA]">Email Address</p>
              <p className="mt-1 text-sm font-medium text-[#F5F5F7]">{user?.email}</p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={sendingReset}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0B0D12] px-4 py-2 text-xs font-medium text-[#F5F5F7] hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#37C9B5]" />
              {sendingReset ? 'Sending Reset Email...' : 'Send Password Reset Email'}
            </button>
          </div>
        </section>

        {/* System Status */}
        <section className="rounded-xl border border-white/8 bg-[#171B25] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-[#37C9B5]" />
              <h2 className="text-base font-semibold text-[#F5F5F7]">Backend &amp; AI Status</h2>
            </div>
            <button
              type="button"
              onClick={runHealthCheck}
              disabled={checking}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {healthError ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{healthError}</span>
            </div>
          ) : health ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#37C9B5]">
                <CheckCircle2 className="h-4 w-4" />
                <span>API Status: {health.status}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-white/6 bg-[#0B0D12]/60 p-3">
                  <p className="text-[#969BAA]">LLM Provider</p>
                  <p className="mt-1 font-medium text-[#F5F5F7]">
                    Groq ({health.groq_configured ? 'Configured' : 'Missing Key'})
                  </p>
                </div>
                <div className="rounded-lg border border-white/6 bg-[#0B0D12]/60 p-3">
                  <p className="text-[#969BAA]">Embedding Model</p>
                  <p className="mt-1 truncate font-medium text-[#F5F5F7]">
                    {health.embedding_model || 'all-MiniLM-L6-v2'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/6 bg-[#0B0D12]/60 p-3">
                  <p className="text-[#969BAA]">Auth Verification</p>
                  <p className="mt-1 font-medium text-[#F5F5F7]">
                    {health.firebase_configured ? 'Active' : 'Needs Project ID'}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Privacy Note */}
        <section className="rounded-xl border border-white/8 bg-[#171B25] p-5 flex items-start gap-3">
          <Shield className="h-5 w-5 shrink-0 text-[#7C6CFF]" />
          <div className="text-xs text-[#969BAA] leading-relaxed">
            <p className="font-medium text-[#F5F5F7]">Data Isolation &amp; Security</p>
            <p className="mt-1">
              Every uploaded PDF, FAISS vector index, and chat conversation is scoped strictly to
              your verified Firebase user ID. Requests without a valid Firebase token are rejected.
            </p>
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
