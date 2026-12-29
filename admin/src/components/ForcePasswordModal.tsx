import { useState } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Card, Input, Label } from '@/components/ui/primitives';

export function ForcePasswordModal() {
  const isEn = useIsEn();
  const { token, user, login } = useAuthStore();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user?.must_change_password) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setError(isEn ? 'Enter your current password' : 'বর্তমান পাসওয়ার্ড দিন');
      return;
    }
    if (newPassword.trim().length < 8) {
      setError(isEn ? 'New password must be at least 8 characters' : 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isEn ? 'Passwords do not match' : 'নতুন পাসওয়ার্ড দুটি মেলেনি');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await adminApi.changePassword(currentPassword, newPassword);
      if (token && user) {
        login(token, { ...user, must_change_password: false });
      }
      toast.success(isEn ? 'Password updated securely!' : 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!');
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? 'Failed to change password' : 'পাসওয়ার্ড পরিবর্তন করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Password change required"
    >
      <Card className="w-full max-w-md p-6 space-y-5 shadow-2xl border-[#D9A441]/50">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold">
              {isEn ? 'Change Default Password' : 'ডিফল্ট পাসওয়ার্ড পরিবর্তন করুন'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEn
                ? 'For security, you must replace the initial seed password before using the admin panel.'
                : 'নিরাপত্তার জন্য অ্যাডমিন প্যানেল ব্যবহারের আগে ডিফল্ট পাসওয়ার্ডটি পরিবর্তন করা বাধ্যতামূলক।'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label>{isEn ? 'Current Password' : 'বর্তমান পাসওয়ার্ড'}</Label>
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="rounded-xl"
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <Label>{isEn ? 'New Password (min 8 chars)' : 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)'}</Label>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <Label>{isEn ? 'Confirm New Password' : 'নতুন পাসওয়ার্ড আবার লিখুন'}</Label>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="rounded-xl"
            />
          </div>

          {error && <p className="text-xs font-semibold text-destructive">{error}</p>}

          <Button type="submit" disabled={saving} className="w-full rounded-xl h-11">
            {saving
              ? isEn ? 'Updating…' : 'আপডেট হচ্ছে…'
              : isEn ? 'Update Password & Continue' : 'পাসওয়ার্ড আপডেট করুন'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
