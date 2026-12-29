import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Lock, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, USE_MOCKS } from '@/lib/api';
import { assetUrl } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Card, Input, Label } from '@/components/ui/primitives';

export default function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const [email, setEmail] = useState(USE_MOCKS ? 'owner@khandanifood.com' : '');
  const [password, setPassword] = useState(USE_MOCKS ? 'admin123' : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.login(email, password);
      login(res.token, res.user);
      toast.success(`Welcome back, ${res.user.name}`);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md p-8">
        <div className="text-center">
          <img
            src={assetUrl('images/khandani-logo.webp')}
            alt="Khandani Foods"
            width={64}
            height={64}
            className="mx-auto h-16 w-16 rounded-full border border-border bg-white object-contain p-1"
          />
          <h1 className="mt-4 text-2xl font-bold">Khandani Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to manage orders, products, inventory & couriers.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="login-email"
                type="email"
                placeholder="owner@khandanifood.bd"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-9"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="login-password">Password</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9"
                required
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </Button>
        </form>

        {USE_MOCKS && (
          <div className="mt-6 rounded-lg bg-muted/70 p-3 text-[11px] text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">Mock Auth Accounts (VITE_USE_MOCKS=true)</p>
            <p>Owner (full access): <code>owner@khandanifood.com</code> / any 4+ char password</p>
            <p>Staff (no settings): <code>staff@khandanifood.com</code> / any 4+ char password</p>
          </div>
        )}
      </Card>
    </div>
  );
}
