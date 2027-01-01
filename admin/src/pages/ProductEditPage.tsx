import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { MediaPicker } from '@/components/MediaPicker';
import type { Product, ProductVariant } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Skeleton, Textarea } from '@/components/ui/primitives';

const EMPTY_PRODUCT: Partial<Product> = {
  name: '',
  name_bn: '',
  slug: '',
  sku: '',
  category: 'Mustard Oil',
  description_en: '',
  description_bn: '',
  base_price_bdt: 0,
  unit: 'L',
  featured: false,
  new_arrival: false,
  status: 'Active',
  images: [],
  seo_title: '',
  seo_description: '',
  variants: [
    { id: 'tmp-1', product_id: '', size: '1L', price_bdt: 300, compare_at_bdt: null, stock: 50, sku: 'SKU-NEW-1', weight_kg: 1.02 },
  ],
};

export default function ProductEditPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: adminApi.getProducts,
  });
  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const [form, setForm] = useState<Partial<Product>>(EMPTY_PRODUCT);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (isNew) {
      setForm(EMPTY_PRODUCT);
      return;
    }
    const found = products.find((p) => p.id === id);
    if (found) {
      setForm({ ...found });
      setDirty(false);
    }
  }, [id, isNew, products]);

  const saveMut = useMutation({
    mutationFn: (payload: Partial<Product>) => {
      const normalized = { ...payload };
      if (!normalized.images?.length) {
        const firstVarImg = normalized.variants?.find((v) => v.image)?.image;
        if (firstVarImg) normalized.images = [firstVarImg];
      }
      return isNew ? adminApi.createProduct(normalized) : adminApi.updateProduct(id!, normalized);
    },
    onSuccess: async () => {
      toast.success(isNew ? 'Product created' : 'Product saved');
      setDirty(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-products'] }),
        qc.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        qc.invalidateQueries({ queryKey: ['admin-inventory'] }),
        qc.invalidateQueries({ queryKey: ['admin-categories'] }),
      ]);
      await qc.refetchQueries({ queryKey: ['admin-products'] });
      if (isNew) navigate('/products');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save product');
    },
  });

  const patch = (next: Partial<Product>) => {
    setForm((cur) => ({ ...cur, ...next }));
    setDirty(true);
  };

  const updateVariant = (idx: number, vp: Partial<ProductVariant>) => {
    const next = [...(form.variants || [])];
    next[idx] = { ...next[idx], ...vp };
    patch({ variants: next });
  };

  if (!isNew && isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const seoTitle = form.seo_title || `${form.name_bn || form.name || 'Product'} | Khandani Food`;
  const seoDesc =
    form.seo_description ||
    form.description_bn ||
    form.description_en ||
    'Pure cold-pressed mustard oil — Cash on Delivery nationwide in Bangladesh.';

  return (
    <form
      className="space-y-6 pb-24"
      onSubmit={(e) => {
        e.preventDefault();
        saveMut.mutate(form);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/products"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted"
            aria-label="Back to products"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
              {isNew ? 'Add New Product' : form.name || 'Edit Product'}
              {dirty && <Badge variant="warning">Unsaved</Badge>}
            </h1>
            <p className="text-xs text-muted-foreground">
              Full editor: BN/EN details, variants, SEO preview, and storefront visibility.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isNew && id && (
            <Link
              to={`/products/${id}/wizard`}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
            >
              Step Wizard
            </Link>
          )}
          <Button type="submit" disabled={saveMut.isPending} className="gap-1.5">
            <Save className="h-4 w-4" />
            {saveMut.isPending ? 'Saving...' : isNew ? 'Create Product' : 'Save Changes'}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold">Basic Details (BN & EN)</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Product Name (EN) *</Label>
                <Input required value={form.name || ''} onChange={(e) => patch({ name: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Product Name (BN)</Label>
                <Input value={form.name_bn || ''} onChange={(e) => patch({ name_bn: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Slug</Label>
                <Input
                  value={form.slug || ''}
                  placeholder="auto-generated"
                  onChange={(e) => patch({ slug: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>SKU</Label>
                <Input value={form.sku || ''} onChange={(e) => patch({ sku: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description (BN)</Label>
              <Textarea
                rows={4}
                value={form.description_bn || ''}
                onChange={(e) => patch({ description_bn: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description (EN)</Label>
              <Textarea
                rows={3}
                value={form.description_en || ''}
                onChange={(e) => patch({ description_en: e.target.value })}
              />
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Variants (Price / Compare / Stock / Weight kg / SKU)</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  patch({
                    variants: [
                      ...(form.variants || []),
                      {
                        id: `tmp-${Date.now()}`,
                        product_id: form.id || '',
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
                <Plus className="h-3.5 w-3.5" /> Add Variant
              </Button>
            </div>
            <div className="space-y-2.5">
              {(form.variants || []).map((v, idx) => (
                <div key={v.id || idx} className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-end rounded-xl border border-border p-3">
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
                      placeholder="Price ৳"
                      value={v.price_bdt}
                      onChange={(e) => updateVariant(idx, { price_bdt: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium text-muted-foreground">Compare (৳)</span>
                    <Input
                      type="number"
                      placeholder="Compare ৳"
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      patch({
                        variants: (form.variants || []).filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold">SEO & Live Google Preview</h2>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label>SEO Title</Label>
                <span className="text-[11px] text-muted-foreground">{seoTitle.length}/60</span>
              </div>
              <Input
                value={form.seo_title || ''}
                placeholder="Auto from product name"
                onChange={(e) => patch({ seo_title: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <Label>Meta Description</Label>
                <span className="text-[11px] text-muted-foreground">{seoDesc.length}/160</span>
              </div>
              <Textarea
                rows={2}
                value={form.seo_description || ''}
                onChange={(e) => patch({ seo_description: e.target.value })}
              />
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                https://khandanifood.bd/products/{form.slug || 'product-slug'}
              </p>
              <p className="text-base font-semibold text-blue-700 dark:text-blue-400 truncate">
                {seoTitle}
              </p>
              <p className="text-xs text-muted-foreground line-clamp-2">{seoDesc}</p>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold">Organization</h2>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <select
                value={form.status || 'Active'}
                onChange={(e) => patch({ status: e.target.value as 'Active' | 'Archived' })}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="Active">Active</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <select
                value={form.category || ''}
                onChange={(e) => patch({ category: e.target.value })}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.name_bn})
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(form.featured)}
                onChange={(e) => patch({ featured: e.target.checked })}
              />
              Featured on homepage
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(form.new_arrival)}
                onChange={(e) => patch({ new_arrival: e.target.checked })}
              />
              Mark as New Arrival
            </label>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold">Main Product Image</h2>
            <MediaPicker
              label={form.name || 'Product Image'}
              value={form.images?.[0] || ''}
              emptyLabel="Pick product image"
              onChange={(url) => {
                const rest = (form.images || []).slice(1);
                patch({ images: url ? [url, ...rest] : rest });
              }}
            />
          </Card>
        </div>
      </div>

      {/* Sticky Save Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-end gap-3 border-t border-border bg-card/95 px-6 py-3 backdrop-blur">
        <Link
          to="/products"
          className="inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted"
        >
          Cancel
        </Link>
        <Button type="submit" disabled={saveMut.isPending} className="gap-1.5">
          <Save className="h-4 w-4" />
          {saveMut.isPending ? 'Saving...' : 'Save Product'}
        </Button>
      </div>
    </form>
  );
}
