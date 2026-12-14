import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth, mapFirebaseAuthError } from '../contexts/AuthContext';

export default function LoginPage() {
  const { login, resetPassword, isFirebaseConfigured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Forgot password state
  const [forgotMode, setForgotMode] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setResetMessage('');

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setResetMessage('');

    if (!email.trim()) {
      setError('Enter your email address to receive a password reset link.');
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(email);
      setResetMessage('Password reset email sent. Check your inbox (and spam folder).');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D12] flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <BrandLogo to="/" />
        </div>

        <div className="rounded-xl border border-white/10 bg-[#171B25] p-7 shadow-2xl">
          <h1 className="text-xl font-semibold text-[#F5F5F7]">
            {forgotMode ? 'Reset your password' : 'Welcome back'}
          </h1>
          <p className="mt-1 text-sm text-[#969BAA]">
            {forgotMode
              ? 'We will send a password reset link to your email.'
              : 'Sign in to access your uploaded documents and chats.'}
          </p>

          {!isFirebaseConfigured && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
              Firebase credentials are not configured yet. Copy{' '}
              <code className="font-mono">frontend/.env.example</code> to{' '}
              <code className="font-mono">frontend/.env</code> and add your Firebase Web App keys.
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {resetMessage && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#37C9B5]/30 bg-[#37C9B5]/10 p-3 text-xs text-[#37C9B5]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{resetMessage}</span>
            </div>
          )}

          {forgotMode ? (
            <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-[#969BAA]">
                  Email address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#686E80] focus:border-[#7C6CFF] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#6A58F5] transition-colors disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Send Reset Link
              </button>

              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError('');
                  setResetMessage('');
                }}
                className="w-full text-center text-xs text-[#969BAA] hover:text-[#F5F5F7]"
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#969BAA]">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#686E80] focus:border-[#7C6CFF] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-[#969BAA]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setError('');
                      setResetMessage('');
                    }}
                    className="text-xs text-[#7C6CFF] hover:text-[#A398FF] transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 pr-10 text-sm text-[#F5F5F7] placeholder-[#686E80] focus:border-[#7C6CFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#969BAA] hover:text-[#F5F5F7]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#6A58F5] transition-colors disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Log In
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-[#969BAA]">
            Don&apos;t have an account?{' '}
            <Link to="/signup" className="font-medium text-[#7C6CFF] hover:text-[#A398FF]">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
