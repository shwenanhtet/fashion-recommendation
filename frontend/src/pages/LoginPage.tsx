import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fromLocation = (location.state as { from?: { pathname?: string } } | null)
    ?.from?.pathname;
  const redirectTo =
    fromLocation && fromLocation !== '/login' ? fromLocation : '/';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedUsername, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || 'Invalid username or password.');
      } else {
        setError('Unable to connect to the server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-login-backdrop flex min-h-screen items-center justify-center p-6 text-clover-ink">
      <div className="w-full max-w-[420px] rounded-xl border border-beige/80 bg-beige p-8 shadow-[0_24px_70px_rgba(103,27,58,0.25)]">
        <div className="mb-8 text-center">
          <h1 className="font-brand text-[2rem] leading-tight font-normal text-clover-ink">
            Pink Clover
          </h1>
          <p className="mt-1 text-[0.9rem] font-bold tracking-[0.1em] text-clover-muted uppercase">
            Fashion Shop
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="username"
              className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
            >
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              required
              placeholder="Enter username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-clover-border bg-powder-blush px-4 py-3 text-[0.95rem] font-semibold text-clover-ink transition focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="password"
              className="text-xs font-semibold tracking-[0.03em] text-clover-muted uppercase"
            >
              Password
            </label>
            <div className="relative w-full">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-clover-border bg-powder-blush py-3 pr-18 pl-4 text-[0.95rem] font-semibold text-clover-ink transition focus:border-neon-pink focus:ring-3 focus:ring-neon-pink/15 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer border-0 bg-transparent p-1 text-[0.85rem] font-semibold text-clover-muted"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-vibrant-coral bg-[#fde4df] px-4 py-3 text-[0.85rem] font-medium text-[#8f2928]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="bg-brand-gradient bg-brand-gradient-hover cursor-pointer rounded-lg border-0 px-4 py-3.5 text-base font-semibold text-clover-ink transition disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs font-semibold text-clover-muted">
          Single owner access only
        </p>
      </div>
    </div>
  );
}
