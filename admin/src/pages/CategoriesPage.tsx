import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import type { Category } from '@/types/api';
import { MediaPicker } from '@/components/MediaPicker';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

export default function CategoriesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const saveMut = useMutation({
    mutationFn: (c: Partial<Category>) =>
      c.id ? adminApi.updateCategory(c.id, c) : adminApi.createCategory(c),
    onSuccess: () => {
      toast.success('Category saved');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
    },
  });

  const toggleMut = useMutation({
    mutationFn: (c: Category) =>
      adminApi.updateCategory(c.id, { show_on_website: !c.show_on_website }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-categories'] }),
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteCategory,
    onSuccess: () => {
      toast.success('Category deleted');
      qc.invalidateQueries({ queryKey: ['admin-categories'] });
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Categories</h1>
          <p className="text-sm text-muted-foreground">
            Manage storefront categories, Bengali labels, and visibility.
          </p>
        </div>
        <Button onClick={() => setEditing({ name: '', name_bn: '', slug: '', show_on_website: true })}>
          <Plus className="h-4 w-4" /> Add Category
        </Button>
      </div>

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Name (EN)</th>
              <th className="px-4 py-3 font-semibold">Name (BN)</th>
              <th className="px-4 py-3 font-semibold">Slug</th>
              <th className="px-4 py-3 font-semibold">Website</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {categories.map((c) => (
              <tr key={c.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 font-bn">{c.name_bn}</td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.slug}</td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => toggleMut.mutate(c)}>
                    <Badge variant={c.show_on_website ? 'success' : 'muted'}>
                      {c.show_on_website ? 'Visible' : 'Hidden'}
                    </Badge>
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (confirm(`Delete category "${c.name}"?`)) delMut.mutate(c.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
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
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
