import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Phone, Plus, Search, Users } from 'lucide-react';
import { adminApi } from '@/lib/api';
import { formatBdt, formatDate } from '@/lib/utils';
import { Badge, Card, Input, Skeleton } from '@/components/ui/primitives';

function areaLabel(area: string | undefined): string {
  if (area === 'inside_dhaka') return 'Inside Dhaka';
  if (area === 'dhaka_suburb') return 'Dhaka Suburb';
  return 'Outside Dhaka';
}

export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['admin-customers'],
    queryFn: adminApi.getCustomers,
  });

  const filtered = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return customers;
    return customers.filter((c) => {
      const hay = `${c.name} ${c.phone} ${c.address || ''} ${areaLabel(c.area)}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [customers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="text-sm text-muted-foreground">
            Active spend totals exclude cancelled/returned orders.
          </p>
        </div>
        <Link
          to="/orders/new"
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" /> New Order
        </Link>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, area..."
          className="pl-9 h-10"
        />
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center space-y-2 text-sm text-muted-foreground">
          <Users className="mx-auto h-7 w-7 opacity-40" />
          <p className="font-medium text-foreground">
            {search.trim() ? `No customers matching "${search.trim()}"` : 'No customers yet'}
          </p>
          <p className="text-xs">Customers appear automatically once orders are placed.</p>
        </Card>
      ) : (
        <>
          {/* Mobile Cards (zero horizontal overflow at 360-430px) */}
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => {
              const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
              const waPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
              const params = new URLSearchParams({
                phone: c.phone || '',
                name: c.name || '',
                address: c.address || '',
                area: c.area || 'inside_dhaka',
              });
              return (
                <Card key={c.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {c.name}{' '}
                        {c.blacklisted && <Badge variant="danger">Blacklisted</Badge>}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">{c.phone}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {areaLabel(c.area)} · Last {formatDate(c.last_order_at)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold tabular-nums">{formatBdt(c.total_spent_bdt)}</p>
                      <p className="text-[11px] text-muted-foreground">{c.order_count} orders</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={`tel:${cleanPhone}`}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold hover:bg-muted"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold hover:bg-muted"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WA
                    </a>
                    <Link
                      to={`/orders/new?${params.toString()}`}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-primary text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <Plus className="h-3.5 w-3.5" /> Order
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Area</th>
                    <th className="px-4 py-3 font-semibold text-right">Orders</th>
                    <th className="px-4 py-3 font-semibold text-right">Returns</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Spent</th>
                    <th className="px-4 py-3 font-semibold">Last Order</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => {
                    const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
                    const waPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
                    const params = new URLSearchParams({
                      phone: c.phone || '',
                      name: c.name || '',
                      address: c.address || '',
                      area: c.area || 'inside_dhaka',
                    });
                    return (
                      <tr key={c.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium">
                          {c.name}{' '}
                          {c.blacklisted && <Badge variant="danger">Blacklisted</Badge>}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                        <td className="px-4 py-3 text-xs">{areaLabel(c.area)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{c.order_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {c.return_count > 0 ? (
                            <Badge variant="warning">{c.return_count}</Badge>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {formatBdt(c.total_spent_bdt)}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatDate(c.last_order_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={`tel:${cleanPhone}`}
                              aria-label={`Call ${c.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/${waPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`WhatsApp ${c.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                            <Link
                              to={`/orders/new?${params.toString()}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold hover:bg-muted whitespace-nowrap"
                            >
                              <Plus className="h-3 w-3" /> Order
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
