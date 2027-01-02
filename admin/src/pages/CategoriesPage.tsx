import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, ExternalLink, FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, mediaProxyUrl } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import type { Category } from '@/types/api';
import { MediaPicker } from '@/components/MediaPicker';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton } from '@/components/ui/primitives';

export default function CategoriesPage() {
  const qc = useQueryClient();
  const isEn = useIsEn();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [search, setSearch] = useState('');
  const [proxyFallback, setProxyFallback] = useState<Record<string, boolean>>({});

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const filtered = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return categories;
    return categories.filter((c) => {
      const hay = `${c.name} ${c.name_bn || ''} ${c.slug}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [categories, search]);

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-categories'] }),
      qc.invalidateQueries({ queryKey: ['admin-products'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
    await qc.refetchQueries({ queryKey: ['admin-categories'] });
  };

  const saveMut = useMutation({
    mutationFn: (c: Partial<Category>) =>
      c.id ? adminApi.updateCategory(c.id, c) : adminApi.createCategory(c),
    onSuccess: async () => {
      toast.success(isEn ? 'Category saved' : 'ক্যাটাগরি সংরক্ষিত হয়েছে');
      setEditing(null);
      await refreshAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to save category'
          : 'ক্যাটাগরি সংরক্ষণ করা যায়নি'
      );
    },
  });

  const toggleMut = useMutation({
    mutationFn: (c: Category) =>
      adminApi.updateCategory(c.id, { show_on_website: !c.show_on_website }),
    onSuccess: async (_res, vars) => {
      toast.success(
        vars.show_on_website
          ? isEn
            ? 'Category hidden from storefront'
            : 'ক্যাটাগরি স্টোরফ্রন্ট থেকে লুকানো হয়েছে'
          : isEn
          ? 'Category visible on storefront'
          : 'ক্যাটাগরি স্টোরফ্রন্টে দৃশ্যমান হয়েছে'
      );
      await refreshAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to update visibility'
          : 'দৃশ্যমানতা আপডেট করা যায়নি'
      );
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteCategory,
    onSuccess: async () => {
      toast.success(isEn ? 'Category deleted' : 'ক্যাটাগরি মুছে ফেলা হয়েছে');
      setDeleteTarget(null);
      await refreshAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Cannot delete category while products are attached.'
          : 'পণ্য যুক্ত থাকায় এই ক্যাটাগরি মুছে ফেলা যাবে না।'
      );
      setDeleteTarget(null);
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{isEn ? 'Categories' : 'ক্যাটাগরি'}</h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Manage storefront categories, thumbnails, Bengali labels, product counts, and visibility.'
              : 'স্টোরফ্রন্ট ক্যাটাগরি, ছবি, বাংলা নাম, পণ্যের সংখ্যা ও দৃশ্যমানতা পরিচালনা করুন।'}
          </p>
        </div>
        <Button
          onClick={() =>
            setEditing({ name: '', name_bn: '', slug: '', image: null, show_on_website: true })
          }
        >
          <Plus className="h-4 w-4" /> {isEn ? 'Add Category' : 'নতুন ক্যাটাগরি'}
        </Button>
      </div>

      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isEn ? 'Search categories...' : 'ক্যাটাগরি খুঁজুন...'}
          className="pl-9"
        />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Image' : 'ছবি'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Name (EN)' : 'নাম (EN)'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Name (BN)' : 'নাম (BN)'}</th>
              <th className="px-4 py-3 font-semibold">Slug</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Products' : 'পণ্য সংখ্যা'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Website' : 'ওয়েবসাইট'}</th>
              <th className="px-4 py-3 font-semibold text-right">{isEn ? 'Actions' : 'অ্যাকশন'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={7} className="px-4 py-3">
                    <Skeleton className="h-10 w-full" />
                  </td>
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  <FolderKanban className="mx-auto mb-2 h-7 w-7 opacity-40" />
                  {isEn ? 'No categories found.' : 'কোনো ক্যাটাগরি পাওয়া যায়নি।'}
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const activeCount = c.active_count ?? c.product_count ?? 0;
                const archivedCount = c.archived_count ?? 0;
                const totalCount = c.total_count ?? activeCount + archivedCount;
                const hasProducts = totalCount > 0;
                const imgSrc = c.image
                  ? proxyFallback[c.id]
                    ? mediaProxyUrl(c.image)
                    : assetUrl(c.image)
                  : '';

                return (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="h-10 w-10 overflow-hidden rounded-lg border border-border bg-muted">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={c.name}
                            width={40}
                            height={40}
                            loading="lazy"
                            onError={() => {
                              if (!proxyFallback[c.id]) {
                                setProxyFallback((prev) => ({ ...prev, [c.id]: true }));
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <FolderKanban className="h-4 w-4 opacity-40" />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{c.name}</td>
                    <td className="px-4 py-3 font-bn">{c.name_bn}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.slug}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={activeCount > 0 ? 'default' : 'muted'}>
                          {isEn ? `Active: ${activeCount}` : `সক্রিয়: ${activeCount}`}
                        </Badge>
                        {archivedCount > 0 && (
                          <Badge variant="muted">
                            {isEn ? `Archived: ${archivedCount}` : `আর্কাইভ: ${archivedCount}`}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={toggleMut.isPending}
                        onClick={() => toggleMut.mutate(c)}
                      >
                        <Badge variant={c.show_on_website ? 'success' : 'muted'}>
                          {c.show_on_website
                            ? isEn
                              ? 'Visible'
                              : 'দৃশ্যমান'
                            : isEn
                            ? 'Hidden'
                            : 'লুকানো'}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <a
                          href={`https://khandanifood.bd/category/${c.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                          title={isEn ? 'View on storefront' : 'স্টোরফ্রন্টে দেখুন'}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(c)}
                          title={isEn ? 'Edit' : 'এডিট'}
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={hasProducts}
                          onClick={() => setDeleteTarget(c)}
                          title={
                            hasProducts
                              ? isEn
                                ? `Cannot delete: ${totalCount} product(s) attached`
                                : `মুছতে পারবেন না: ${totalCount}টি পণ্য যুক্ত আছে`
                              : isEn
                              ? 'Delete category'
                              : 'ক্যাটাগরি মুছুন'
                          }
                        >
                          <Trash2
                            className={`h-3.5 w-3.5 ${
                              hasProducts ? 'text-muted-foreground/40' : 'text-red-500'
                            }`}
                          />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </Card>

      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          title={
            editing.id
              ? isEn
                ? 'Edit Category'
                : 'ক্যাটাগরি এডিট'
              : isEn
              ? 'Add Category'
              : 'নতুন ক্যাটাগরি'
          }
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate(editing);
            }}
          >
            <div className="space-y-1.5">
              <Label>{isEn ? 'Name (EN) *' : 'নাম (EN) *'}</Label>
              <Input
                required
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{isEn ? 'Name (BN)' : 'নাম (BN)'}</Label>
              <Input
                value={editing.name_bn || ''}
                onChange={(e) => setEditing({ ...editing, name_bn: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Slug</Label>
              <Input
                value={editing.slug || ''}
                placeholder={isEn ? 'auto-generated if empty' : 'খালি রাখলে স্বয়ংক্রিয় হবে'}
                onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                {isEn ? 'Category Image (optional)' : 'ক্যাটাগরি ছবি (ঐচ্ছিক)'}
              </Label>
              <MediaPicker
                label={editing.name || 'Category'}
                value={editing.image || ''}
                emptyLabel={isEn ? 'No category image' : 'কোনো ছবি নেই'}
                onChange={(url) => setEditing({ ...editing, image: url || null })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editing.show_on_website ?? true}
                onChange={(e) => setEditing({ ...editing, show_on_website: e.target.checked })}
              />
              {isEn ? 'Show on website' : 'ওয়েবসাইটে দেখান'}
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending
                  ? isEn
                    ? 'Saving...'
                    : 'সংরক্ষণ হচ্ছে...'
                  : isEn
                  ? 'Save'
                  : 'সংরক্ষণ করুন'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          open
          onClose={() => setDeleteTarget(null)}
          title={isEn ? 'Delete Category' : 'ক্যাটাগরি মুছুন'}
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {isEn ? (
                <>
                  Are you sure you want to delete{' '}
                  <strong className="text-foreground">{deleteTarget.name}</strong>? Categories with
                  attached products cannot be deleted.
                </>
              ) : (
                <>
                  আপনি কি নিশ্চিত যে{' '}
                  <strong className="text-foreground">{deleteTarget.name}</strong> মুছে ফেলতে চান?
                  পণ্য যুক্ত থাকা ক্যাটাগরি মুছে ফেলা যাবে না।
                </>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={delMut.isPending}
                onClick={() => delMut.mutate(deleteTarget.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {delMut.isPending
                  ? isEn
                    ? 'Deleting...'
                    : 'মুছে ফেলা হচ্ছে...'
                  : isEn
                  ? 'Delete Category'
                  : 'ক্যাটাগরি মুছুন'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
