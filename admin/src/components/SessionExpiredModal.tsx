import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Input, Label, Modal } from '@/components/ui/primitives';

/**
 * In-place re-authentication modal triggered by 401 responses.
 * Preserves the exact current page, URL, and any unsaved form/draft state.
 * Admin sign-out here NEVER logs out the separate WhatsApp business session.
 */
export function SessionExpiredModal() {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const { user, sessionExpired, login, logout, setSessionExpired } = useAuthStore();
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  if (!sessionExpired || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    try {
      const res = await adminApi.login(user.email, password);
      login(res.token, res.user);
      setPassword('');
      toast.success(
        isEn ? 'Session refreshed — continuing where you left off.' : 'সেশন রিফ্রেশ হয়েছে — আগের কাজ চালিয়ে যান।'
      );
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Invalid password. Please try again.'
          : 'পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => setSessionExpired(false)}
      title={isEn ? 'Session Expired — Re-authenticate' : 'সেশনের মেয়াদ শেষ — পুনরায় লগইন করুন'}
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-muted-foreground">
          <Lock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            {isEn
              ? `An API request returned 401 for ${user.email}. Enter your password to refresh your token without losing your current page or drafts. Your WhatsApp session is NOT affected.`
              : `${user.email}-এর একটি অনুরোধ 401 ফেরত দিয়েছে। আপনার বর্তমান পেজ বা ড্রাফট না হারিয়ে টোকেন রিফ্রেশ করতে পাসওয়ার্ড দিন। আপনার হোয়াটসঅ্যাপ সেশন প্রভাবিত হবে না।`}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label>{isEn ? 'Password' : 'পাসওয়ার্ড'}</Label>
          <Input
            type="password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="ghost" size="sm" onClick={logout}>
            <LogOut className="h-3.5 w-3.5" />
            {isEn ? 'Sign Out' : 'সাইন আউট'}
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setSessionExpired(false)}>
              {isEn ? 'Dismiss' : 'বন্ধ করুন'}
            </Button>
            <Button type="submit" size="sm" disabled={loading || !password}>
              {loading
                ? isEn
                  ? 'Signing in...'
                  : 'যাচাই হচ্ছে...'
                : isEn
                ? 'Resume Session'
                : 'চালিয়ে যান'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
