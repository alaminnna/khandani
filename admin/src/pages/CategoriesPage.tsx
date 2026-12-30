import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import type { Category } from '@/types/api';
import { MediaPicker } from '@/components/MediaPicker';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

export default function CategoriesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [search, setSearch] = useState('');

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.name_bn || '').includes(search.trim()) ||
        c.slug.toLowerCase().includes(q)
    );
  }, [categories, search]);

  const saveMut = useMutation({
    mutationFn: (c: Partial<Category>) =>
      c.id ? adminApi.updateCategory(c.id, c) : adminApi.createCategory(c),
    onSuccess: () => {
      toast.success('Category saved');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save category');
    },
  });

  const toggleMut = useMutation({
    mutationFn: (c: Category) =>
      adminApi.updateCategory(c.id, { show_on_website: !c.show_on_website }),
    onSuccess: (_res, vars) => {
      toast.success(vars.show_on_website ? 'Category hidden from storefront' : 'Category visible on storefront');
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteCategory,
    onSuccess: () => {
      toast.success('Category deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Cannot delete category while products are attached.'
      );
      setDeleteTarget(null);
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Categories</h1>
          <p className="text-sm text-muted-foreground">
            Manage storefront categories, Bengali labels, product counts, and visibility.
          </p>
        </div>
        <Button onClick={() => setEditing({ name: '', name_bn: '', slug: '', show_on_website: true })}>
          <Plus className="h-4 w-4" /> Add Category
        </Button>
      </div>

      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search categories..."
          className="pl-9"
        />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Name (EN)</th>
              <th className="px-4 py-3 font-semibold">Name (BN)</th>
              <th className="px-4 py-3 font-semibold">Slug</th>
              <th className="px-4 py-3 font-semibold">Products</th>
              <th className="px-4 py-3 font-semibold">Website</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((c) => {
              const count = (c as Category & { product_count?: number }).product_count ?? 0;
              return (
                <tr key={c.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-semibold">{c.name}</td>
                  <td className="px-4 py-3 font-bn">{c.name_bn}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.slug}</td>
                  <td className="px-4 py-3">
                    <Badge variant={count > 0 ? 'default' : 'muted'}>{count}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => toggleMut.mutate(c)}>
                      <Badge variant={c.show_on_website ? 'success' : 'muted'}>
                        {c.show_on_website ? 'Visible' : 'Hidden'}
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
                        title="View on storefront"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <Button variant="outline" size="sm" onClick={() => setEditing(c)} title="Edit">
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(c)}
                        title="Delete category"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No categories found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {editing && (
        <Modal open onClose={() => setEditing(null)} title={editing.id ? 'Edit Category' : 'Add Category'}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate(editing);
            }}
          >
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
              <Label>Slug</Label>
              <Input
                value={editing.slug || ''}
                placeholder="auto-generated if empty"
                onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Category Image (optional — metadata-first)</Label>
              <MediaPicker
                label={editing.name || 'Category'}
                value={editing.image || ''}
                emptyLabel="No category image"
                onChange={(url) => setEditing({ ...editing, image: url || null })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editing.show_on_website ?? true}
                onChange={(e) => setEditing({ ...editing, show_on_website: e.target.checked })}
              />
              Show on website
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save</Button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal open onClose={() => setDeleteTarget(null)} title="Delete Category">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete{' '}
              <strong className="text-foreground">{deleteTarget.name}</strong>? Categories with
              attached products cannot be deleted.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={delMut.isPending}
                onClick={() => delMut.mutate(deleteTarget.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {delMut.isPending ? 'Deleting...' : 'Delete Category'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
