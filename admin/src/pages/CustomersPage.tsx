import { useQuery } from '@tanstack/react-query';
import { adminApi } from '@/lib/api';
import { formatBdt, formatDate } from '@/lib/utils';
import { Badge, Card } from '@/components/ui/primitives';

export default function CustomersPage() {
  const { data: customers = [] } = useQuery({
    queryKey: ['admin-customers'],
    queryFn: adminApi.getCustomers,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Customers</h1>
        <p className="text-sm text-muted-foreground">
          Derived from order history with spend totals and return counts.
        </p>
      </div>

      <Card className="overflow-hidden">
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
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">
                    {c.name}{' '}
                    {c.blacklisted && <Badge variant="danger">Blacklisted</Badge>}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                  <td className="px-4 py-3 text-xs">
                    {c.area === 'inside_dhaka' ? 'Inside Dhaka' : 'Outside Dhaka'}
                  </td>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
