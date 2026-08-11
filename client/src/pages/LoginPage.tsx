import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useShopTitle } from '../lib/useShopName';
import { Alert, Button, Field } from '../components/ui';

export default function LoginPage() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Hook stays above the early return below so its order never changes.
  const shopName = useShopTitle('Sign in');

  if (user) {
    const redirectTo = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  return (
    <div className="flex h-full">
      {/* The ink panel carries the identity so the form side stays quiet. */}
      <div className="relative hidden w-[46%] shrink-0 overflow-hidden bg-ink-900 lg:block">
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 size-[420px] rounded-full bg-jade-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-16 size-[360px] rounded-full bg-jade-500/10 blur-3xl"
        />

        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-md bg-jade-600 text-base font-extrabold text-white">
              ₦
            </span>
            <span className="text-base font-extrabold tracking-tight text-white">{shopName}</span>
          </div>

          <div>
            <h2 className="max-w-md text-[32px] font-extrabold leading-[1.15] tracking-tight text-white">
              Every sale, every item, every naira — accounted for.
            </h2>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/50">
              Point of sale and stock control for the shop floor. Ring up a sale in seconds, and know what's left on the
              shelf without counting it.
            </p>
          </div>

          <dl className="flex gap-10">
            {[
              ['Stock', 'Tracked per sale'],
              ['Records', 'Every change logged'],
              ['Backups', 'Nightly, automatic'],
            ].map(([term, detail]) => (
              <div key={term}>
                <dt className="text-[13px] font-bold text-white/90">{term}</dt>
                <dd className="mt-0.5 text-xs text-white/40">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-[340px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-md bg-jade-600 text-base font-extrabold text-white">
              ₦
            </span>
            <span className="text-base font-extrabold tracking-tight text-body">{shopName}</span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-body">Sign in</h1>
          <p className="mt-1.5 text-sm text-muted-500">Enter the details your shop owner gave you.</p>

          <div className="mt-7 flex flex-col gap-4">
            <Field
              id="username"
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
              autoComplete="username"
              placeholder="e.g. adaeze"
            />

            <Field
              id="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              adornment={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="rounded p-1.5 text-muted-400 transition-colors hover:text-body"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />

            {error && <Alert>{error}</Alert>}

            <Button type="submit" size="lg" disabled={loading || !username || !password} className="mt-1 w-full">
              {loading && <Loader2 size={16} className="animate-spin" />}
              {loading ? 'Signing in' : 'Sign in'}
            </Button>
          </div>

          <p className="mt-8 text-center text-xs text-muted-400">
            Lost your password? Ask your shop owner to set a new one.
          </p>
        </form>
      </div>
    </div>
  );
}
