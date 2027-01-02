import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import type { AdminUserAccount, IntegrationsSettings } from '@/types/api';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

const PERM_KEYS = [
  'orders',
  'products',
  'inventory',
  'reports',
  'settings_view',
  'settings_edit',
] as const;

const DEFAULT_STAFF_PERMS: AdminUserAccount['permissions'] = {
  orders: true,
  products: true,
  inventory: true,
  reports: false,
  settings_view: false,
  settings_edit: false,
};

export function UsersSecurityTab({ integrations }: { integrations: IntegrationsSettings }) {
  const qc = useQueryClient();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [newUser, setNewUser] = useState<(Partial<AdminUserAccount> & { password?: string }) | null>(null);
  const [editUser, setEditUser] = useState<Partial<AdminUserAccount> | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminUserAccount | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUserAccount | null>(null);
  const [showPass, setShowPass] = useState(false);

  const { data: rawUsers = [] } = useQuery({ queryKey: ['admin-users'], queryFn: adminApi.getUsers });
  const { data: rawAuditLog = [] } = useQuery({ queryKey: ['admin-audit-log'], queryFn: adminApi.getAuditLog });
  const users = Array.isArray(rawUsers)
    ? rawUsers
    : Array.isArray((rawUsers as unknown as { items?: AdminUserAccount[] })?.items)
    ? (rawUsers as unknown as { items: AdminUserAccount[] }).items
    : [];
  const auditLog = Array.isArray(rawAuditLog)
    ? rawAuditLog
    : Array.isArray((rawAuditLog as unknown as { items?: typeof rawAuditLog })?.items)
    ? (rawAuditLog as unknown as { items: typeof rawAuditLog }).items
    : [];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-users'] });
    qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
  };

  const createMut = useMutation({
    mutationFn: adminApi.createUser,
    onSuccess: () => {
      toast.success('Admin user created');
      setNewUser(null);
      setShowPass(false);
      invalidate();
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<AdminUserAccount> }) =>
      adminApi.updateUser(id, patch),
    onSuccess: () => {
      toast.success('User updated');
      setEditUser(null);
      invalidate();
    },
  });

  const resetMut = useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      adminApi.resetUserPassword(id, password),
    onSuccess: () => {
      toast.success('Password reset & active sessions revoked');
      setResetTarget(null);
      setResetPassword('');
      setShowPass(false);
      invalidate();
    },
  });

  const revokeMut = useMutation({
    mutationFn: adminApi.revokeUserSessions,
    onSuccess: () => {
      toast.success('Active sessions revoked');
      invalidate();
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteUser,
    onSuccess: () => {
      toast.success('User removed');
      setDeleteTarget(null);
      invalidate();
    },
  });

  const handleCreateSubmit = () => {
    if (!newUser) return;
    if (!newUser.name?.trim() || newUser.name.trim().length < 2) {
      toast.error('Enter a valid name (at least 2 characters)');
      return;
    }
    if (!newUser.email?.trim() || !newUser.email.includes('@')) {
      toast.error('Enter a valid email address');
      return;
    }
    if (!newUser.password || newUser.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    createMut.mutate(newUser);
  };

  const maskedOverview = [
    { name: 'Meta CAPI Token', val: integrations.analytics.meta_capi_token_masked },
    { name: 'Steadfast API Key', val: integrations.courier.steadfast_api_key_masked },
    { name: 'Pathao Client Secret', val: integrations.courier.pathao_client_secret_masked },
    { name: 'SMS Gateway Key', val: integrations.sms.api_key_masked },
    { name: 'bKash App Secret', val: integrations.payments.bkash_app_secret_masked },
    { name: 'SSLCommerz Password', val: integrations.payments.sslcommerz_store_password_masked },
  ];

  return (
    <div className="space-y-5">
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">Admin Users & Permissions</h3>
            <p className="text-xs text-muted-foreground">
              Owner-only controls for roles, passwords, access, and session revocation.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setShowPass(false);
              setNewUser({
                name: '',
                email: '',
                password: '',
                role: 'staff',
                permissions: { ...DEFAULT_STAFF_PERMS },
              });
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add User
          </Button>
        </div>

        <div className="space-y-3">
          {users.map((u) => {
            const isSelf = u.id === currentUserId;
            const isActive = u.active !== false;
            return (
              <div
                key={u.id}
                className="rounded-xl border border-border p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm flex flex-wrap items-center gap-2">
                      {u.name}
                      <Badge variant={u.role === 'owner' ? 'default' : 'muted'} className="capitalize">
                        {u.role}
                      </Badge>
                      <Badge variant={isActive ? 'success' : 'danger'}>
                        {isActive ? 'Active' : 'Disabled'}
                      </Badge>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {u.email} · Last login {formatDateTime(u.last_login_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Edit user"
                      onClick={() => setEditUser({ ...u })}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Reset password"
                      onClick={() => {
                        setResetPassword('');
                        setShowPass(false);
                        setResetTarget(u);
                      }}
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Reset
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Revoke active sessions"
                      disabled={revokeMut.isPending}
                      onClick={() => revokeMut.mutate(u.id)}
                    >
                      <LogOut className="h-3.5 w-3.5" /> Revoke
                    </Button>
                    {!isSelf && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        title={isActive ? 'Disable account' : 'Enable account'}
                        disabled={updateMut.isPending}
                        onClick={() =>
                          updateMut.mutate({ id: u.id, patch: { active: !isActive } })
                        }
                      >
                        {isActive ? (
                          <>
                            <Ban className="h-3.5 w-3.5 text-amber-600" /> Disable
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Enable
                          </>
                        )}
                      </Button>
                    )}
                    {!isSelf && u.role !== 'owner' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title="Delete user"
                        onClick={() => setDeleteTarget(u)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  {PERM_KEYS.map((perm) => (
                    <label key={perm} className="flex items-center gap-1.5 capitalize">
                      <input
                        type="checkbox"
                        disabled={u.role === 'owner'}
                        checked={Boolean(u.permissions?.[perm])}
                        onChange={(e) =>
                          updateMut.mutate({
                            id: u.id,
                            patch: {
                              permissions: { ...u.permissions, [perm]: e.target.checked },
                            },
                          })
                        }
                      />
                      {perm.replace('_', ' ')}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold">API Keys Overview (Masked)</h3>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {maskedOverview.map((k) => (
            <div key={k.name} className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
              <span className="text-muted-foreground">{k.name}</span>
              <span className="font-mono font-semibold">{k.val || 'Not set'}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold">Audit Log</h3>
        </div>
        <div className="divide-y divide-border text-xs">
          {auditLog.map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold">
                  {entry.actor} <span className="font-normal text-muted-foreground">({entry.role})</span> — {entry.action}
                </p>
                <p className="text-muted-foreground">Target: {entry.target} · IP {entry.ip}</p>
              </div>
              <span className="text-muted-foreground">{formatDateTime(entry.created_at)}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Add User Modal */}
      {newUser && (
        <Modal open onClose={() => setNewUser(null)} title="Add Admin User">
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name *</Label>
              <Input
                value={newUser.name || ''}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                placeholder="e.g. Rahim Staff"
              />
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input
                type="email"
                value={newUser.email || ''}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                placeholder="staff@khandanifood.bd"
              />
            </div>
            <div className="space-y-1">
              <Label>Initial Password * (min 8 chars)</Label>
              <div className="relative">
                <Input
                  type={showPass ? 'text' : 'password'}
                  value={newUser.password || ''}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="At least 8 characters"
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <select
                value={newUser.role || 'staff'}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'owner' | 'staff' })}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="staff">Staff</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            {newUser.role !== 'owner' && (
              <div className="space-y-1.5 pt-1">
                <Label>Permissions</Label>
                <div className="flex flex-wrap gap-3 text-xs">
                  {PERM_KEYS.map((perm) => (
                    <label key={perm} className="flex items-center gap-1.5 capitalize">
                      <input
                        type="checkbox"
                        checked={Boolean(newUser.permissions?.[perm])}
                        onChange={(e) =>
                          setNewUser({
                            ...newUser,
                            permissions: {
                              ...(newUser.permissions || DEFAULT_STAFF_PERMS),
                              [perm]: e.target.checked,
                            },
                          })
                        }
                      />
                      {perm.replace('_', ' ')}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewUser(null)}>
                Cancel
              </Button>
              <Button type="button" disabled={createMut.isPending} onClick={handleCreateSubmit}>
                {createMut.isPending ? 'Creating…' : 'Create User'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Edit User Modal */}
      {editUser && editUser.id && (
        <Modal open onClose={() => setEditUser(null)} title="Edit Admin User">
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name *</Label>
              <Input
                value={editUser.name || ''}
                onChange={(e) => setEditUser({ ...editUser, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input
                type="email"
                value={editUser.email || ''}
                onChange={(e) => setEditUser({ ...editUser, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <select
                value={editUser.role || 'staff'}
                onChange={(e) => setEditUser({ ...editUser, role: e.target.value as 'owner' | 'staff' })}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="staff">Staff</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditUser(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={updateMut.isPending}
                onClick={() =>
                  updateMut.mutate({
                    id: editUser.id!,
                    patch: { name: editUser.name, email: editUser.email, role: editUser.role },
                  })
                }
              >
                Save Changes
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <Modal open onClose={() => setResetTarget(null)} title={`Reset Password — ${resetTarget.name}`}>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Setting a new password will immediately revoke all active sessions for {resetTarget.email}.
            </p>
            <div className="space-y-1">
              <Label>New Password * (min 8 chars)</Label>
              <div className="relative">
                <Input
                  type={showPass ? 'text' : 'password'}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={resetPassword.length < 8 || resetMut.isPending}
                onClick={() => resetMut.mutate({ id: resetTarget.id, password: resetPassword })}
              >
                Reset & Revoke
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <Modal open onClose={() => setDeleteTarget(null)} title="Delete Admin User">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Remove <strong>{deleteTarget.name}</strong> ({deleteTarget.email})? They will immediately lose access to the admin panel.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={delMut.isPending}
                onClick={() => delMut.mutate(deleteTarget.id)}
              >
                Delete User
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
