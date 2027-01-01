import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Archive, Copy, Download, Edit, Eye, EyeOff, Image as ImageIcon, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, downloadCsv, formatBdt, mediaProxyUrl } from '@/lib/utils';
import type { Product, ProductVariant } from '@/types/api';
import { MediaPicker } from '@/components/MediaPicker';
import { Button } from '@/components/ui/button';
import {
  Badge,
  Card,
  Input,
  Label,
  Modal,
  Textarea,
} from '@/components/ui/primitives';

const EMPTY_PRODUCT: Partial<Product> = {
  name: '',
  name_bn: '',
  sku: '',
  category: 'Mustard Oil',
  description_en: '',
  description_bn: '',
  base_price_bdt: 0,
  unit: 'kg',
  weight: 1,
  featured: false,
  new_arrival: false,
  status: 'Active',
  images: [],
  seo_title: '',
  seo_description: '',
  variants: [{ id: 'tmp-1', product_id: '', size: '1L', price_bdt: 300, compare_at_bdt: null, stock: 50, sku: 'SKU-NEW-1', weight_kg: 1.02 }],
};

export default function ProductsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [revealedProductIds, setRevealedProductIds] = useState<Record<string, boolean>>({});
  const [proxyFallbackIds, setProxyFallbackIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Active' | 'Archived' | 'All'>('Active');
  const [searchQuery, setSearchQuery] = useState('');

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: adminApi.getProducts,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const refreshProductCaches = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-products'] }),
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] }),
      qc.invalidateQueries({ queryKey: ['admin-inventory'] }),
      qc.invalidateQueries({ queryKey: ['admin-categories'] }),
    ]);
    await qc.refetchQueries({ queryKey: ['admin-products'] });
  };

  const saveMut = useMutation({
    mutationFn: (payload: Partial<Product>) => {
      const normalized = { ...payload };
      if (!normalized.images?.length) {
        const firstVarImg = normalized.variants?.find((v) => v.image)?.image;
        if (firstVarImg) normalized.images = [firstVarImg];
      }
      return isNew
        ? adminApi.createProduct(normalized)
        : adminApi.updateProduct(normalized.id!, normalized);
    },
    onSuccess: async () => {
      toast.success(isNew ? 'Product created' : 'Product updated');
      setEditing(null);
      await refreshProductCaches();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save product');
    },
  });

  const toggleArchiveMut = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: 'Active' | 'Archived' }) =>
      adminApi.updateProduct(id, { status: nextStatus }),
    onSuccess: async (_res, vars) => {
      toast.success(vars.nextStatus === 'Archived' ? 'Product archived' : 'Product restored');
      await refreshProductCaches();
    },
  });

  const deleteProductMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteProduct(id),
    onSuccess: async () => {
      toast.success('Product permanently deleted');
      setDeleteTarget(null);
      setDeleteConfirmName('');
      await refreshProductCaches();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Could not delete product. Archive it instead if it has order history.'
      );
    },
  });

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    if (!editing) return;
    const next = [...(editing.variants || [])];
    next[idx] = { ...next[idx], ...patch };
    setEditing({ ...editing, variants: next });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products</h1>
          <p className="text-sm text-muted-foreground">
            Manage catalog, variants, prices, BN/EN descriptions, and archive status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={products.length === 0}
            onClick={() =>
              downloadCsv(
                `khandani-products-${new Date().toISOString().slice(0, 10)}.csv`,
                products.map((p) => ({
                  name: p.name,
                  name_bn: p.name_bn,
                  sku: p.sku,
                  category: p.category,
                  base_price_bdt: p.base_price_bdt,
                  status: p.status,
                  variants: (p.variants || []).length,
                }))
              )
            }
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Link
            to="/products/new"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4" /> Add Product
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-card p-1 text-xs font-semibold">
          {(['Active', 'Archived', 'All'] as const).map((tab) => {
            const count =
              tab === 'All'
                ? products.length
                : products.filter((x) => x.status === tab).length;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  statusFilter === tab
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab} ({count})
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, BN, SKU..."
            className="pl-9"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Price Range</th>
                <th className="px-4 py-3 font-semibold">Stock</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Loading products...
                  </td>
                </tr>
              ) : (() => {
                const filteredProducts = products
                  .filter((p) => (statusFilter === 'All' ? true : p.status === statusFilter))
                  .filter((p) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      p.name.toLowerCase().includes(q) ||
                      (p.name_bn || '').includes(searchQuery.trim()) ||
                      (p.sku || '').toLowerCase().includes(q)
                    );
                  });
                if (filteredProducts.length === 0) {
                  return (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                        {searchQuery.trim()
                          ? `No products matching "${searchQuery.trim()}".`
                          : `No ${statusFilter.toLowerCase()} products found.`}
                      </td>
                    </tr>
                  );
                }
                return filteredProducts.map((p) => {
                  const variants = Array.isArray(p.variants) ? p.variants : [];
                  const images = Array.isArray(p.images) ? p.images : [];
                  const prices = variants.map((v) => v.price_bdt);
                  const minP = prices.length ? Math.min(...prices) : p.base_price_bdt;
                  const maxP = prices.length ? Math.max(...prices) : p.base_price_bdt;
                  const stock = variants.reduce((s, v) => s + v.stock, 0);
                  return (
                    <tr key={p.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                            {(() => {
                              const thumb = images[0] || variants.find((v) => v.image)?.image;
                              if (!thumb) return <ImageIcon className="h-4 w-4 text-muted-foreground" />;
                              return (
                                <img
                                  src={proxyFallbackIds[p.id] ? mediaProxyUrl(thumb) : assetUrl(thumb)}
                                  alt={p.name}
                                  width={44}
                                  height={44}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                  onError={() => {
                                    if (!proxyFallbackIds[p.id]) {
                                      setProxyFallbackIds((prev) => ({ ...prev, [p.id]: true }));
                                    }
                                  }}
                                />
                              );
                            })()}
                          </div>
                          <div>
                            <p className="font-semibold">{p.name}</p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                              <span>
                                {p.sku} · {variants.length} variant(s)
                              </span>
                              {images[0] && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedProductIds((prev) => ({
                                      ...prev,
                                      [p.id]: !prev[p.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 font-sans text-[10px] font-semibold text-foreground hover:bg-muted"
                                >
                                  {revealedProductIds[p.id] ? (
                                    <>
                                      <EyeOff className="h-3 w-3" /> Hide
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3 w-3 text-[#A36F0D] dark:text-[#E3B341]" /> View
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">{p.category}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-xs">
                        {minP === maxP ? formatBdt(minP) : `${formatBdt(minP)} – ${formatBdt(maxP)}`}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs">{stock}</td>
                      <td className="px-4 py-3">
                        <Badge variant={p.status === 'Active' ? 'success' : 'muted'}>
                          {p.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            to={`/products/${p.id}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-muted"
                          >
                            <Edit className="h-3.5 w-3.5" /> Edit
                          </Link>
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Duplicate product"
                            onClick={() => {
                              setIsNew(true);
                              setEditing({
                                ...p,
                                id: undefined,
                                name: `${p.name} (Copy)`,
                                slug: `${p.slug}-copy`,
                                sku: `${p.sku}-COPY`,
                                status: 'Active',
                                variants: (p.variants || []).map((vr, i) => ({
                                  ...vr,
                                  id: `tmp-${Date.now()}-${i}`,
                                  product_id: '',
                                  sku: `${vr.sku}-COPY`,
                                })),
                              });
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              toggleArchiveMut.mutate({
                                id: p.id,
                                nextStatus: p.status === 'Active' ? 'Archived' : 'Active',
                              })
                            }
                            title={p.status === 'Active' ? 'Archive' : 'Restore'}
                          >
                            {p.status === 'Active' ? (
                              <Archive className="h-3.5 w-3.5" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setDeleteTarget(p);
                              setDeleteConfirmName('');
                            }}
                            title="Delete permanently (owner only)"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </Card>

      {editing && (
        <Modal
          open
          wide
          onClose={() => setEditing(null)}
          title={isNew ? 'Add Product' : `Edit ${editing.name}`}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate(editing);
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Name (EN) *</Label>
                <Input
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Name (BN)</Label>
                <Input
                  value={editing.name_bn || ''}
                  onChange={(e) => setEditing({ ...editing, name_bn: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <select
                  value={editing.category || ''}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Master SKU</Label>
                <Input
                  value={editing.sku || ''}
                  onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Description (BN)</Label>
                <Textarea
                  value={editing.description_bn || ''}
                  onChange={(e) => setEditing({ ...editing, description_bn: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description (EN)</Label>
                <Textarea
                  value={editing.description_en || ''}
                  onChange={(e) => setEditing({ ...editing, description_en: e.target.value })}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>SEO Title</Label>
                <Input
                  placeholder="Optional custom meta title"
                  value={editing.seo_title || ''}
                  onChange={(e) => setEditing({ ...editing, seo_title: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>SEO Description</Label>
                <Input
                  placeholder="Optional custom meta description"
                  value={editing.seo_description || ''}
                  onChange={(e) => setEditing({ ...editing, seo_description: e.target.value })}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editing.featured)}
                  onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                />
                Featured product
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editing.new_arrival)}
                  onChange={(e) => setEditing({ ...editing, new_arrival: e.target.checked })}
                />
                New arrival
              </label>
            </div>

            <div className="space-y-1.5">
              <Label>Main Product Image</Label>
              <MediaPicker
                label={editing.name || 'Main Product Image'}
                value={editing.images?.[0] || ''}
                emptyLabel="Pick main image (or leave blank to use first variant image)"
                onChange={(url) => {
                  const rest = (editing.images || []).slice(1);
                  setEditing({ ...editing, images: url ? [url, ...rest] : rest });
                }}
              />
            </div>

            {/* Variants Editor */}
            <div className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <Label>Variants (Size / Price / Compare-at / Stock / Weight kg / SKU)</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      variants: [
                        ...(editing.variants || []),
                        {
                          id: `tmp-${Date.now()}`,
                          product_id: editing.id || '',
                          size: '',
                          price_bdt: 0,
                          compare_at_bdt: null,
                          stock: 0,
                          sku: '',
                          weight_kg: 1,
                        },
                      ],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Row
                </Button>
              </div>
              <div className="space-y-2.5">
                {(editing.variants || []).map((v, idx) => (
                  <div key={v.id} className="rounded-xl border border-border bg-muted/30 p-2.5 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-end">
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">Size</span>
                        <Input
                          placeholder="1L"
                          value={v.size}
                          onChange={(e) => updateVariant(idx, { size: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">Price (৳)</span>
                        <Input
                          type="number"
                          placeholder="Price"
                          value={v.price_bdt}
                          onChange={(e) => updateVariant(idx, { price_bdt: Number(e.target.value) })}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">Compare (৳)</span>
                        <Input
                          type="number"
                          placeholder="Compare"
                          value={v.compare_at_bdt ?? ''}
                          onChange={(e) =>
                            updateVariant(idx, {
                              compare_at_bdt: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">Stock</span>
                        <Input
                          type="number"
                          placeholder="Stock"
                          value={v.stock}
                          onChange={(e) => updateVariant(idx, { stock: Number(e.target.value) })}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">Weight (kg)</span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.56"
                          value={v.weight_kg ?? ''}
                          onChange={(e) =>
                            updateVariant(idx, {
                              weight_kg: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-medium text-muted-foreground">SKU</span>
                        <Input
                          placeholder="SKU"
                          value={v.sku}
                          onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              variants: (editing.variants || []).filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="Remove variant"
                        >
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                    <MediaPicker
                      compact
                      label={`Variant ${v.size || idx + 1}`}
                      value={v.image || ''}
                      emptyLabel="Default product image"
                      onChange={(url) => updateVariant(idx, { image: url || undefined })}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                Save Product
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          open
          onClose={() => {
            setDeleteTarget(null);
            setDeleteConfirmName('');
          }}
          title="Permanently Delete Product"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This permanently removes <strong className="text-foreground">{deleteTarget.name}</strong> and its
              variants. Products with order history cannot be deleted (archive them instead).
            </p>
            <div className="space-y-1.5">
              <Label>Type &ldquo;{deleteTarget.name}&rdquo; to confirm</Label>
              <Input
                value={deleteConfirmName}
                onChange={(e) => setDeleteConfirmName(e.target.value)}
                placeholder={deleteTarget.name}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteConfirmName('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={
                  deleteConfirmName.trim() !== deleteTarget.name.trim() ||
                  deleteProductMut.isPending
                }
                onClick={() => deleteProductMut.mutate(deleteTarget.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleteProductMut.isPending ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
