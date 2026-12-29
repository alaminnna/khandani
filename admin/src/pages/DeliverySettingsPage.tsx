import { useState } from 'react';
import { AlertTriangle, Calculator, MapPin, Save, Truck } from 'lucide-react';
import { toast } from 'sonner';
import {
  DEFAULT_DELIVERY_CONFIG,
  calculateDeliveryQuote,
  resolveZoneByQuery,
  type DeliveryEngineConfig,
  type DeliveryZoneId,
} from '@/lib/delivery';
import { formatBdt } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label } from '@/components/ui/primitives';

const STORAGE_KEY = 'kf_delivery_config_v1';

function loadConfig(): DeliveryEngineConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DeliveryEngineConfig;
  } catch {
    // ignore
  }
  return DEFAULT_DELIVERY_CONFIG;
}

export default function DeliverySettingsPage() {
  const [config, setConfig] = useState<DeliveryEngineConfig>(loadConfig);
  const [testArea, setTestArea] = useState('Savar');
  const [testWeight, setTestWeight] = useState(5);
  const [testAmount, setTestAmount] = useState(1450);

  const resolved = resolveZoneByQuery(testArea);
  const testZoneId: DeliveryZoneId = resolved?.zone || 'outside_dhaka';
  const quote = calculateDeliveryQuote(testZoneId, testWeight, testAmount, config);

  const handleSave = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    toast.success('Delivery slabs & Steadfast cost rates saved (mock)');
  };

  const updateSlab = (
    zoneId: DeliveryZoneId,
    idx: number,
    field: 'customer_charge' | 'courier_cost',
    value: number
  ) => {
    setConfig((prev) => ({
      ...prev,
      zones: {
        ...prev.zones,
        [zoneId]: {
          ...prev.zones[zoneId],
          slabs: prev.zones[zoneId].slabs.map((s, i) =>
            i === idx ? { ...s, [field]: value } : s
          ),
        },
      },
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Delivery & Weight Slabs</h1>
          <p className="text-sm text-muted-foreground">
            Bangladesh geo-zones, Steadfast real cost table (Dec 2026), customer charges, and live margin simulator.
          </p>
        </div>
        <Button onClick={handleSave}>
          <Save className="h-4 w-4" /> Save Delivery Rules
        </Button>
      </div>

      {/* Global Parameters */}
      <Card className="p-5 grid gap-4 sm:grid-cols-5">
        <div className="space-y-1.5">
          <Label>Packaging Weight (kg)</Label>
          <Input
            type="number"
            step="0.05"
            value={config.packaging_weight_kg}
            onChange={(e) => setConfig({ ...config, packaging_weight_kg: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Steadfast COD Fee (%)</Label>
          <Input
            type="number"
            step="0.1"
            value={config.cod_fee_pct}
            onChange={(e) => setConfig({ ...config, cod_fee_pct: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Free Delivery Threshold (৳)</Label>
          <Input
            type="number"
            value={config.free_delivery_threshold_bdt}
            onChange={(e) => setConfig({ ...config, free_delivery_threshold_bdt: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Free Cap Max Weight (kg)</Label>
          <Input
            type="number"
            step="0.5"
            value={config.free_delivery_max_weight_kg ?? 5}
            onChange={(e) => setConfig({ ...config, free_delivery_max_weight_kg: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Max Parcel Weight (kg)</Label>
          <Input
            type="number"
            value={config.max_weight_per_parcel_kg}
            onChange={(e) => setConfig({ ...config, max_weight_per_parcel_kg: Number(e.target.value) })}
          />
        </div>
      </Card>

      {/* Live Zone + Margin Test Calculator */}
      <Card className="p-5 space-y-4 border-primary/30 bg-accent/25">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold">Instant Geo-Zone & Margin Calculator</h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label>Type Area / District (EN or BN)</Label>
            <Input value={testArea} onChange={(e) => setTestArea(e.target.value)} placeholder="Savar, ধানমন্ডি, Sylhet..." />
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              Resolved: <strong>{quote.zone_label_en}</strong>
            </p>
          </div>
          <div className="space-y-1">
            <Label>Product Weight (kg)</Label>
            <Input type="number" step="0.1" value={testWeight} onChange={(e) => setTestWeight(Number(e.target.value))} />
            <p className="text-[11px] text-muted-foreground">
              Billable (+{config.packaging_weight_kg}kg pkg): <strong>{quote.billable_weight_kg} kg</strong> ({quote.slab_label} slab)
            </p>
          </div>
          <div className="space-y-1">
            <Label>Order Subtotal (৳)</Label>
            <Input type="number" value={testAmount} onChange={(e) => setTestAmount(Number(e.target.value))} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-sm">
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Customer Pays</p>
            <p className="text-lg font-extrabold tabular-nums">{quote.is_free ? 'FREE' : formatBdt(quote.customer_charge)}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Steadfast Cost</p>
            <p className="text-lg font-extrabold tabular-nums">{formatBdt(quote.courier_cost)}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">COD Fee ({config.cod_fee_pct}%)</p>
            <p className="text-lg font-extrabold tabular-nums">{formatBdt(quote.cod_fee)}</p>
          </div>
          <div className={`rounded-xl border p-3 ${quote.is_loss ? 'border-red-500/40 bg-red-500/10' : 'border-emerald-500/40 bg-emerald-500/10'}`}>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              {quote.is_loss && <AlertTriangle className="h-3 w-3 text-red-600" />} Net Delivery Margin
            </p>
            <p className={`text-lg font-extrabold tabular-nums ${quote.is_loss ? 'text-red-600' : 'text-emerald-700'}`}>
              {quote.net_margin >= 0 ? `+${formatBdt(quote.net_margin)}` : `-${formatBdt(Math.abs(quote.net_margin))}`}
            </p>
          </div>
        </div>
        {quote.split_parcel_warning && (
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" /> Weight exceeds {config.max_weight_per_parcel_kg}kg max parcel limit — consider splitting parcel.
          </p>
        )}
      </Card>

      {/* Weight Slab Editors */}
      <div className="grid gap-5 lg:grid-cols-3">
        {(['inside_dhaka', 'dhaka_suburb', 'outside_dhaka'] as DeliveryZoneId[]).map((zId) => {
          const z = config.zones[zId];
          return (
            <Card key={zId} className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-primary" /> {z.label_en}
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-bn">{z.label_bn} · {z.eta_en}</p>
                </div>
                <Badge variant="muted">+{formatBdt(z.extra_per_kg_courier)}/kg</Badge>
              </div>

              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-1.5">Up to</th>
                    <th className="py-1.5">Customer (৳)</th>
                    <th className="py-1.5">Steadfast (৳)</th>
                    <th className="py-1.5 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {z.slabs.map((s, idx) => {
                    const margin = s.customer_charge - s.courier_cost;
                    return (
                      <tr key={s.max_kg}>
                        <td className="py-2 font-semibold tabular-nums">{s.max_kg} kg</td>
                        <td className="py-1.5 pr-1.5">
                          <Input
                            type="number"
                            className="h-8 text-xs tabular-nums"
                            value={s.customer_charge}
                            onChange={(e) => updateSlab(zId, idx, 'customer_charge', Number(e.target.value))}
                          />
                        </td>
                        <td className="py-1.5 pr-1.5">
                          <Input
                            type="number"
                            className="h-8 text-xs tabular-nums"
                            value={s.courier_cost}
                            onChange={(e) => updateSlab(zId, idx, 'courier_cost', Number(e.target.value))}
                          />
                        </td>
                        <td className="py-1.5 text-right">
                          <Badge variant={margin < 0 ? 'danger' : 'success'} className="tabular-nums text-[10px]">
                            {margin >= 0 ? `+৳${margin}` : `-৳${Math.abs(margin)}`}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
