import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import type { AdminUserAccount, IntegrationsSettings } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

export function UsersSecurityTab({ integrations }: { integrations: IntegrationsSettings }) {
  const qc = useQueryClient();
  const [newUser, setNewUser] = useState<Partial<AdminUserAccount> | null>(null);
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

  const createMut = useMutation({
    mutationFn: adminApi.createUser,
    onSuccess: () => {
      toast.success('Admin user created');
      setNewUser(null);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

  const togglePermMut = useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: AdminUserAccount['permissions'] }) =>
      adminApi.updateUser(id, { permissions }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteUser,
    onSuccess: () => {
      toast.success('User removed');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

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
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">Admin Users & Permissions</h3>
            <p className="text-xs text-muted-foreground">Owner-only controls for roles and staff access checkboxes.</p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setNewUser({
                name: '',
                email: '',
                role: 'staff',
                permissions: { orders: true, products: true, inventory: true, reports: false, settings_view: false, settings_edit: false },
              })
            }
          >
            <Plus className="h-3.5 w-3.5" /> Add User
          </Button>
        </div>

        <div className="space-y-3">
          {users.map((u) => (
            <div key={u.id} className="rounded-xl border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm flex items-center gap-2">
                    {u.name}
                    <Badge variant={u.role === 'owner' ? 'default' : 'muted'} className="capitalize">
                      {u.role}
                    </Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">{u.email} · Last login {formatDateTime(u.last_login_at)}</p>
                </div>
                {u.role !== 'owner' && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => delMut.mutate(u.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                {(['orders', 'products', 'inventory', 'reports', 'settings_view', 'settings_edit'] as const).map((perm) => (
                  <label key={perm} className="flex items-center gap-1.5 capitalize">
                    <input
                      type="checkbox"
                      disabled={u.role === 'owner'}
                      checked={u.permissions[perm]}
                      onChange={(e) =>
                        togglePermMut.mutate({
                          id: u.id,
                          permissions: { ...u.permissions, [perm]: e.target.checked },
                        })
                      }
                    />
                    {perm.replace('_', ' ')}
                  </label>
                ))}
              </div>
            </div>
          ))}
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

      {newUser && (
        <Modal open onClose={() => setNewUser(null)} title="Add Admin User">
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name *</Label>
              <Input value={newUser.name || ''} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input type="email" value={newUser.email || ''} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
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
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewUser(null)}>Cancel</Button>
              <Button type="button" onClick={() => createMut.mutate(newUser)}>Create User</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
