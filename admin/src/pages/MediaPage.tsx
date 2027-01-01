import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckSquare,
  Copy,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Image as ImageIcon,
  ImageOff,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, cn, formatDate, mediaProxyUrl } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import type { MediaItem } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton } from '@/components/ui/primitives';

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
]);
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const PAGE_SIZE = 20;
const B2_FREE_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExt(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop()! : '';
}

interface UploadProgressItem {
  id: string;
  name: string;
  progress: number;
}

export default function MediaPage() {
  const qc = useQueryClient();
  const isEn = useIsEn();
  const fileRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'png' | 'jpg' | 'webp' | 'svg'>('all');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [page, setPage] = useState(1);
  const [uploadAlt, setUploadAlt] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploads, setUploads] = useState<UploadProgressItem[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [activeItem, setActiveItem] = useState<MediaItem | null>(null);
  const [editAlt, setEditAlt] = useState('');
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [proxyFallbackIds, setProxyFallbackIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Metadata-only fetch — NO polling, NO background refetch, ZERO image downloads on open
  const { data: media = [], isLoading } = useQuery({
    queryKey: ['admin-media', { search, sort }],
    queryFn: () => adminApi.getMedia({ search: search.trim() || undefined, sort }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['admin-media'] });
    await qc.refetchQueries({ queryKey: ['admin-media'] });
  };

  const altMut = useMutation({
    mutationFn: ({ id, alt }: { id: string; alt: string }) =>
      adminApi.updateMediaAlt(id, alt),
    onSuccess: async (updated) => {
      toast.success(isEn ? 'Alt text saved' : 'Alt text সংরক্ষিত হয়েছে');
      setActiveItem((cur) => (cur ? { ...cur, alt: updated.alt } : null));
      await refresh();
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteMedia,
    onSuccess: async () => {
      toast.success(isEn ? 'Image deleted' : 'ছবি মুছে ফেলা হয়েছে');
      setDeleteTarget(null);
      setActiveItem(null);
      await refresh();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : (isEn ? 'Failed to delete image' : 'ছবি মোছা যায়নি'));
    },
  });

  const bulkDelMut = useMutation({
    mutationFn: adminApi.bulkDeleteMedia,
    onSuccess: async (res) => {
      toast.success(`Deleted ${res.deleted_count} image(s)`);
      setBulkDeleteOpen(false);
      setSelectedIds([]);
      setSelectMode(false);
      await refresh();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : (isEn ? 'Bulk delete failed' : 'একসাথে মোছা যায়নি'));
    },
  });

  // DB metadata storage estimate (zero B2 list API calls)
  const totalBytes = useMemo(() => media.reduce((s, m) => s + (m.size_bytes || 0), 0), [media]);
  const storagePct = Math.min(100, (totalBytes / B2_FREE_STORAGE_BYTES) * 100);

  const filteredMedia = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return media.filter((m) => {
      const ext = getFileExt(m.filename);
      if (typeFilter === 'jpg' && ext !== 'jpg' && ext !== 'jpeg') return false;
      if (typeFilter === 'png' && ext !== 'png') return false;
      if (typeFilter === 'webp' && ext !== 'webp') return false;
      if (typeFilter === 'svg' && ext !== 'svg') return false;
      if (tokens.length > 0) {
        const hay = `${m.filename} ${m.alt || ''}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [media, search, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMedia.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredMedia.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const revealedCount = Object.values(revealedIds).filter(Boolean).length;

  const processFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      if (!ALLOWED_TYPES.has(file.type)) {
        toast.error(
          `"${file.name}" সাপোর্টেড নয় — শুধু JPG, PNG, WebP, AVIF, SVG আপলোড করুন।`
        );
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`"${file.name}" ১০ MB-এর বেশি বড়। ছোট ফাইল দিন।`);
        return;
      }

      // Dedupe check against existing DB metadata (filename + byte size)
      const duplicate = media.find(
        (m) =>
          m.filename.toLowerCase() === file.name.toLowerCase() &&
          m.size_bytes === file.size
      );
      if (duplicate) {
        toast.info(
          isEn
            ? `Duplicate skipped: "${file.name}" already exists — reusing existing file (0 extra B2 storage).`
            : `ডুপ্লিকেট ফাইল বাদ দেওয়া হয়েছে: "${file.name}" আগেই আছে (অতিরিক্ত B2 স্টোরেজ খরচ হয়নি)।`
        );
        return;
      }

      const taskId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setUploads((prev) => [...prev, { id: taskId, name: file.name, progress: 15 }]);

      const readFileAsBase64 = (f: File) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(f);
        });

      const getDims = (dataUrl: string) =>
        new Promise<{ width?: number; height?: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
          img.onerror = () => resolve({});
          img.src = dataUrl;
        });

      void (async () => {
        try {
          const content_base64 = await readFileAsBase64(file);
          setUploads((prev) =>
            prev.map((u) => (u.id === taskId ? { ...u, progress: 55 } : u))
          );
          const { width, height } = await getDims(content_base64);
          setUploads((prev) =>
            prev.map((u) => (u.id === taskId ? { ...u, progress: 80 } : u))
          );

          const res = await adminApi.uploadMedia({
            filename: file.name,
            content_base64,
            size_bytes: file.size,
            mime_type: file.type,
            alt: uploadAlt.trim(),
            width,
            height,
          });
          setUploads((prev) => prev.filter((u) => u.id !== taskId));
          if (res.deduped) {
            toast.info(
              isEn
                ? `"${file.name}" already exists — reused existing file.`
                : `"${file.name}" আগেই আছে — অতিরিক্ত স্টোরেজ খরচ হয়নি।`
            );
          } else {
            toast.success(
              isEn ? `Uploaded "${file.name}" to B2` : `"${file.name}" B2-তে আপলোড হয়েছে`
            );
          }
          await refresh();
        } catch (err) {
          setUploads((prev) => prev.filter((u) => u.id !== taskId));
          toast.error(
            err instanceof Error
              ? `Failed "${file.name}": ${err.message}`
              : `Failed to upload "${file.name}"`
          );
        }
      })();
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleReveal = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openDetail = (item: MediaItem) => {
    if (selectMode) {
      toggleSelect(item.id);
      return;
    }
    setActiveItem(item);
    setEditAlt(item.alt || '');
  };

  const confirmDeleteSingle = (item: MediaItem) => {
    setDeleteTarget(item);
  };

  return (
    <div className="space-y-5">
      {/* Header + B2 Metadata Storage Meter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Media Library (Zero-Egress Mode)' : 'মিডিয়া লাইব্রেরি (B2 সেভিং মোড)'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? `${media.length} files · 0 images fetched on page load (${revealedCount} previewed). Click "View" or a row to load.`
              : `${media.length}টি ফাইল · পেজ খোলার সময় ০টি ছবি ডাউনলোড হয় (${revealedCount}টি খোলা)। দেখতে ক্লিক করুন।`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
            <HardDrive className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341] shrink-0" />
            <div>
              <p className="font-semibold tabular-nums">
                {formatBytes(totalBytes)} / 10 GB B2
              </p>
              <div className="mt-0.5 h-1 w-28 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-[#D9A441]"
                  style={{ width: `${Math.max(1, storagePct)}%` }}
                />
              </div>
            </div>
          </div>

          <Button
            variant={selectMode ? 'default' : 'outline'}
            size="sm"
            className="rounded-xl"
            onClick={() => {
              setSelectMode((v) => !v);
              setSelectedIds([]);
            }}
          >
            <CheckSquare className="h-4 w-4" />
            {selectMode ? (isEn ? 'Exit Select' : 'বাদ দিন') : isEn ? 'Select' : 'সিলেক্ট'}
          </Button>
        </div>
      </div>

      {/* Drag-and-Drop Upload Zone */}
      <Card
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          processFiles(e.dataTransfer.files);
        }}
        className={cn(
          'border-2 border-dashed p-5 transition-colors rounded-2xl',
          dragActive ? 'border-[#D9A441] bg-accent/40' : 'border-border'
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              {isEn
                ? 'Drag & drop images to upload (deduped automatically)'
                : 'ছবি এখানে ছাড়ুন অথবা আপলোড বাটনে ক্লিক করুন (ডুপ্লিকেট অটো বাদ পড়ে)'}
            </p>
            <p className="text-xs text-muted-foreground">
              JPG, PNG, WebP, AVIF, SVG · Max 10 MB · Cache-Control: immutable 1 year
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={uploadAlt}
              onChange={(e) => setUploadAlt(e.target.value)}
              placeholder={isEn ? 'Optional alt text...' : 'Alt টেক্সট (ঐচ্ছিক)...'}
              className="h-9 w-52 text-xs rounded-xl"
            />
            <Button type="button" className="rounded-xl" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" /> {isEn ? 'Upload Files' : 'আপলোড'}
            </Button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                processFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {uploads.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-border pt-3">
            {uploads.map((u) => (
              <div key={u.id} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="truncate font-medium">{u.name}</span>
                  <span className="tabular-nums text-muted-foreground">{u.progress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${u.progress}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Toolbar: Search + Type Filter + Sort + Bulk Delete */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={isEn ? 'Search filename or alt...' : 'ফাইলনাম বা alt খুঁজুন...'}
              className="pl-9 rounded-xl"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as typeof typeFilter);
              setPage(1);
            }}
            aria-label="Filter by type"
            className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-medium"
          >
            <option value="all">All Types</option>
            <option value="jpg">JPG / JPEG</option>
            <option value="png">PNG</option>
            <option value="webp">WebP</option>
            <option value="svg">SVG</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'oldest' | 'name')}
            aria-label="Sort media"
            className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-medium"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>

        {selectMode && selectedIds.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-red-500/10 px-3 py-1.5">
            <span className="text-xs font-semibold text-red-700 dark:text-red-300">
              {selectedIds.length} selected
            </span>
            <Button
              variant="destructive"
              size="sm"
              className="rounded-xl"
              onClick={() => setBulkDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </div>
        )}
      </div>

      {/* Metadata-First List/Cards (ZERO <img> tags rendered until user clicks View!) */}
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <Card className="p-12 text-center space-y-3 rounded-2xl">
          <p className="text-sm text-muted-foreground">
            {isEn ? 'No media files match your filter.' : 'কোনো ফাইল পাওয়া যায়নি।'}
          </p>
          <Button variant="outline" className="rounded-xl" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" /> Upload Image
          </Button>
        </Card>
      ) : (
        <Card className="overflow-hidden rounded-2xl shadow-soft">
          <div className="divide-y divide-border">
            {pageItems.map((m) => {
              const selected = selectedIds.includes(m.id);
              const revealed = Boolean(revealedIds[m.id]);
              const broken = brokenIds[m.id];
              const ext = getFileExt(m.filename).toUpperCase() || 'IMG';

              return (
                <div
                  key={m.id}
                  onClick={() => openDetail(m)}
                  className={cn(
                    'flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40',
                    selected && 'bg-accent/40'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {selectMode && (
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSelect(m.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${m.filename}`}
                        className="h-4 w-4 shrink-0"
                      />
                    )}

                    {/* Real lazy-loaded thumbnail with automatic backend proxy fallback */}
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
                      {broken ? (
                        <ImageOff className="h-5 w-5 text-muted-foreground" />
                      ) : (
                        <img
                          src={proxyFallbackIds[m.id] ? mediaProxyUrl(m.filename) : assetUrl(m.url)}
                          alt={m.alt || m.filename}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                          onError={() => {
                            if (!proxyFallbackIds[m.id]) {
                              setProxyFallbackIds((prev) => ({ ...prev, [m.id]: true }));
                            } else {
                              setBrokenIds((prev) => ({ ...prev, [m.id]: true }));
                            }
                          }}
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold font-mono" title={m.filename}>
                        {m.filename}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                        <span className="font-semibold">{ext}</span> · {formatBytes(m.size_bytes)}
                        {m.width && m.height ? ` · ${m.width}×${m.height}` : ''}
                        {m.uploaded_at ? ` · ${formatDate(m.uploaded_at)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {m.used_in && m.used_in.length > 0 && (
                      <Badge variant="muted" className="hidden sm:inline-flex">
                        {m.used_in.length} used
                      </Badge>
                    )}
                    <button
                      type="button"
                      onClick={(e) => toggleReveal(m.id, e)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      {revealed ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          {isEn ? 'Hide' : 'লুকান'}
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#A36F0D] dark:text-[#E3B341]" />
                          {isEn ? 'View' : 'ছবি দেখুন'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Pagination (20 per page) */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">
            Page {safePage} of {totalPages} ({filteredMedia.length} files)
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Detail Modal (explicit single-image preview) */}
      {activeItem && (
        <Modal open wide onClose={() => setActiveItem(null)} title={activeItem.filename}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {brokenIds[activeItem.id] ? (
                <div className="text-center text-muted-foreground p-4">
                  <ImageOff className="mx-auto h-10 w-10 mb-2" />
                  <p className="text-xs">{activeItem.filename}</p>
                </div>
              ) : (
                <img
                  src={
                    proxyFallbackIds[activeItem.id]
                      ? mediaProxyUrl(activeItem.filename)
                      : assetUrl(activeItem.url)
                  }
                  alt={activeItem.alt || activeItem.filename}
                  decoding="async"
                  className="max-h-full max-w-full object-contain"
                  onError={() => {
                    if (!proxyFallbackIds[activeItem.id]) {
                      setProxyFallbackIds((prev) => ({ ...prev, [activeItem.id]: true }));
                    } else {
                      setBrokenIds((prev) => ({ ...prev, [activeItem.id]: true }));
                    }
                  }}
                />
              )}
            </div>

            <div className="flex flex-col space-y-4 text-sm">
              <div className="space-y-1.5 text-xs">
                <p>
                  <span className="text-muted-foreground">Filename:</span>{' '}
                  <span className="font-mono break-all">{activeItem.filename}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Size:</span>{' '}
                  <span className="tabular-nums font-semibold">
                    {formatBytes(activeItem.size_bytes)}
                  </span>
                </p>
                {activeItem.width && activeItem.height && (
                  <p>
                    <span className="text-muted-foreground">Dimensions:</span>{' '}
                    <span className="tabular-nums">{activeItem.width}×{activeItem.height}</span>
                  </p>
                )}
              </div>

              {activeItem.used_in && activeItem.used_in.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Used in {activeItem.used_in.length} place(s):
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                    {activeItem.used_in.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>SEO Alt Text</Label>
                <div className="flex gap-2">
                  <Input
                    value={editAlt}
                    onChange={(e) => setEditAlt(e.target.value)}
                    placeholder="Describe this image..."
                    className="rounded-xl"
                  />
                  <Button
                    size="sm"
                    className="rounded-xl shrink-0"
                    onClick={() => altMut.mutate({ id: activeItem.id, alt: editAlt })}
                  >
                    <Save className="h-3.5 w-3.5" /> Save
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 mt-auto">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl gap-1"
                  onClick={() => {
                    navigator.clipboard.writeText(assetUrl(activeItem.url));
                    toast.success('URL copied');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy URL
                </Button>
                <a
                  href={
                    proxyFallbackIds[activeItem.id]
                      ? mediaProxyUrl(activeItem.filename)
                      : assetUrl(activeItem.url)
                  }
                  download={activeItem.filename}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <Button
                  variant="destructive"
                  size="sm"
                  className="rounded-xl gap-1 ml-auto"
                  onClick={() => confirmDeleteSingle(activeItem)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* In-app Single Delete Confirmation Modal (replaces native JS confirm) */}
      {deleteTarget && (
        <Modal
          open
          onClose={() => setDeleteTarget(null)}
          title={isEn ? 'Delete Image?' : 'ছবিটি মুছে ফেলবেন?'}
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {isEn ? (
                <>
                  Permanently delete <strong className="font-mono text-foreground">{deleteTarget.filename}</strong>?
                  This action cannot be undone.
                </>
              ) : (
                <>
                  <strong className="font-mono text-foreground">{deleteTarget.filename}</strong> স্থায়ীভাবে মুছে ফেলবেন?
                  এটি ফিরিয়ে আনা যাবে না।
                </>
              )}
            </p>
            {deleteTarget.used_in && deleteTarget.used_in.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {isEn ? 'Currently used in:' : 'বর্তমানে ব্যবহৃত হচ্ছে:'}
                </p>
                <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                  {deleteTarget.used_in.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-3">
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
                  ? isEn ? 'Deleting...' : 'মুছে ফেলা হচ্ছে...'
                  : isEn ? 'Delete Permanently' : 'স্থায়ীভাবে মুছুন'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* In-app Bulk Delete Confirmation Modal (replaces native JS confirm) */}
      {bulkDeleteOpen && (
        <Modal
          open
          onClose={() => setBulkDeleteOpen(false)}
          title={isEn ? 'Delete Selected Images?' : 'নির্বাচিত ছবিগুলো মুছে ফেলবেন?'}
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {isEn
                ? `Permanently delete ${selectedIds.length} selected image(s)? This cannot be undone.`
                : `নির্বাচিত ${selectedIds.length}টি ছবি স্থায়ীভাবে মুছে ফেলবেন? এটি ফিরিয়ে আনা যাবে না।`}
            </p>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" onClick={() => setBulkDeleteOpen(false)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={bulkDelMut.isPending}
                onClick={() => bulkDelMut.mutate(selectedIds)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {bulkDelMut.isPending
                  ? isEn ? 'Deleting...' : 'মুছে ফেলা হচ্ছে...'
                  : isEn ? `Delete (${selectedIds.length})` : `মুছুন (${selectedIds.length})`}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
