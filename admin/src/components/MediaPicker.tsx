import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Eye,
  EyeOff,
  FolderOpen,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, cn, mediaProxyUrl } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import type { MediaItem } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Input, Modal } from '@/components/ui/primitives';

const PAGE_SIZE = 20;

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExt(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop()!.toUpperCase() : 'IMG';
}

function basenameFromUrl(url: string): string {
  const clean = url.split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || url;
}

interface MediaPickerProps {
  value: string;
  onChange: (url: string) => void;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  label?: string;
  compact?: boolean;
}

/**
 * Zero-egress, metadata-first media picker.
 * Renders ZERO <img> tags by default — images load ONLY when the user explicitly clicks "View".
 */
export function MediaPicker({
  value,
  onChange,
  placeholder,
  allowEmpty = true,
  emptyLabel,
  label,
  compact = false,
}: MediaPickerProps) {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewSelected, setPreviewSelected] = useState(false);
  const [brokenSelected, setBrokenSelected] = useState(false);
  const [proxyFallbackSelected, setProxyFallbackSelected] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [proxyFallbackIds, setProxyFallbackIds] = useState<Record<string, boolean>>({});

  // Metadata-only fetch — NO polling, NO background refetch
  const { data: media = [], isLoading } = useQuery({
    queryKey: ['admin-media'],
    queryFn: () => adminApi.getMedia(),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const selectedItem = useMemo(
    () => (value ? media.find((m) => m.url === value) : undefined),
    [media, value]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return media;
    return media.filter((m) =>
      `${m.filename} ${m.alt || ''}`.toLowerCase().includes(q)
    );
  }, [media, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const displayName = selectedItem?.filename || (value ? basenameFromUrl(value) : '');
  const displayMeta = selectedItem
    ? [
        getFileExt(selectedItem.filename),
        formatBytes(selectedItem.size_bytes),
        selectedItem.width && selectedItem.height
          ? `${selectedItem.width}×${selectedItem.height}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const toggleRowReveal = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelect = (item: MediaItem) => {
    onChange(item.url);
    setPreviewSelected(false);
    setBrokenSelected(false);
    setOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setPreviewSelected(false);
    setBrokenSelected(false);
  };

  const handlePickerUpload = async (file: File | undefined) => {
    if (!file) return;
    const allowed = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'image/svg+xml',
    ]);
    if (!allowed.has(file.type)) {
      toast.error(`"${file.name}" সাপোর্টেড নয় — JPG, PNG, WebP, AVIF বা SVG দিন।`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(`"${file.name}" ১০ MB-এর বেশি বড়।`);
      return;
    }
    setUploading(true);
    try {
      const content_base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const dims = await new Promise<{ width?: number; height?: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({});
        img.src = content_base64;
      });
      const res = await adminApi.uploadMedia({
        filename: file.name,
        content_base64,
        size_bytes: file.size,
        mime_type: file.type,
        width: dims.width,
        height: dims.height,
      });
      await qc.invalidateQueries({ queryKey: ['admin-media'] });
      onChange(res.url);
      setPreviewSelected(false);
      setBrokenSelected(false);
      setOpen(false);
      toast.success(
        res.deduped
          ? `"${file.name}" আগেই ছিল — সিলেক্ট করা হয়েছে`
          : `"${file.name}" আপলোড ও সিলেক্ট হয়েছে`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div
        className={cn(
          'flex items-center gap-2.5 rounded-xl border border-input bg-card',
          compact ? 'p-1.5' : 'p-2'
        )}
      >
        {/* Real lazy-loaded thumbnail with automatic backend proxy fallback */}
        <div
          className={cn(
            'flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted',
            compact ? 'h-9 w-9' : 'h-10 w-10'
          )}
        >
          {value ? (
            brokenSelected ? (
              <ImageOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <img
                src={proxyFallbackSelected ? mediaProxyUrl(value) : assetUrl(value)}
                alt={displayName || label || 'Preview'}
                width={40}
                height={40}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
                onError={() => {
                  if (!proxyFallbackSelected) {
                    setProxyFallbackSelected(true);
                  } else {
                    setBrokenSelected(true);
                  }
                }}
              />
            )
          ) : (
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
          )}
        </div>

        {/* Metadata text */}
        <div className="min-w-0 flex-1">
          {displayName ? (
            <>
              <p className="truncate font-mono text-xs font-medium" title={displayName}>
                {displayName}
              </p>
              {displayMeta && (
                <p className="truncate text-[10px] text-muted-foreground tabular-nums">
                  {displayMeta}
                </p>
              )}
            </>
          ) : (
            <p className="truncate text-xs text-muted-foreground">
              {placeholder ||
                emptyLabel ||
                (isEn ? 'Default / no image selected' : 'কোনো ছবি সিলেক্ট করা হয়নি')}
            </p>
          )}
        </div>

        {/* Explicit action buttons */}
        <div className="flex shrink-0 items-center gap-1">
          {value && (
            <button
              type="button"
              onClick={() => {
                setBrokenSelected(false);
                setPreviewSelected((v) => !v);
              }}
              title={previewSelected ? (isEn ? 'Hide' : 'লুকান') : isEn ? 'View' : 'ছবি দেখুন'}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted"
            >
              {previewSelected ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-[#A36F0D] dark:text-[#E3B341]" />
              )}
              <span className="hidden sm:inline">
                {previewSelected ? (isEn ? 'Hide' : 'লুকান') : isEn ? 'View' : 'দেখুন'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setPage(1);
              setOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>{isEn ? 'Pick' : 'বাছুন'}</span>
          </button>

          {allowEmpty && value && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={isEn ? 'Clear image' : 'ছবি বাদ দিন'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {open && (
        <Modal
          open
          wide
          onClose={() => setOpen(false)}
          title={
            label
              ? `${isEn ? 'Select Image' : 'ছবি বাছুন'} — ${label}`
              : isEn
                ? 'Select Media (Metadata-First)'
                : 'মিডিয়া থেকে ছবি বাছুন (জিরো-ইগ্রেস)'
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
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
              <Button
                type="button"
                size="sm"
                className="rounded-xl shrink-0"
                disabled={uploading}
                onClick={() => uploadInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploading
                  ? isEn ? 'Uploading...' : 'আপলোড হচ্ছে...'
                  : isEn ? 'Upload New' : 'নতুন আপলোড'}
              </Button>
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  void handlePickerUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {isEn
                ? `${filtered.length} files · 0 images loaded until you click View`
                : `${filtered.length}টি ফাইল · দেখুন ক্লিক না করলে কোনো ছবি লোড হয় না`}
            </p>

            {allowEmpty && (
              <button
                type="button"
                onClick={() => {
                  handleClear();
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-xl border border-dashed px-3 py-2 text-xs font-medium transition-colors hover:bg-muted/40',
                  !value ? 'border-[#D9A441] bg-accent/30' : 'border-border'
                )}
              >
                <span>
                  {emptyLabel ||
                    (isEn ? 'Use default / no image' : 'ডিফল্ট / কোনো ছবি ছাড়া')}
                </span>
                {!value && <Check className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341]" />}
              </button>
            )}

            <div className="max-h-[380px] overflow-y-auto divide-y divide-border rounded-xl border border-border">
              {isLoading ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {isEn ? 'Loading metadata...' : 'মেটাডেটা লোড হচ্ছে...'}
                </div>
              ) : pageItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {isEn ? 'No matching files found.' : 'কোনো ফাইল পাওয়া যায়নি।'}
                </div>
              ) : (
                pageItems.map((m) => {
                  const isSelected = value === m.url;
                  const revealed = Boolean(revealedIds[m.id]);
                  const broken = brokenIds[m.id];
                  return (
                    <div
                      key={m.id}
                      onClick={() => handleSelect(m)}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40',
                        isSelected && 'bg-accent/35'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                          {broken ? (
                            <ImageOff className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <img
                              src={proxyFallbackIds[m.id] ? mediaProxyUrl(m.filename) : assetUrl(m.url)}
                              alt={m.alt || m.filename}
                              width={40}
                              height={40}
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
                          <p className="truncate font-mono text-xs font-semibold" title={m.filename}>
                            {m.filename}
                          </p>
                          <p className="truncate text-[10px] text-muted-foreground tabular-nums">
                            {getFileExt(m.filename)} · {formatBytes(m.size_bytes)}
                            {m.width && m.height ? ` · ${m.width}×${m.height}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => toggleRowReveal(m.id, e)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted"
                        >
                          {revealed ? (
                            <>
                              <EyeOff className="h-3 w-3" />
                              {isEn ? 'Hide' : 'লুকান'}
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3 text-[#A36F0D] dark:text-[#E3B341]" />
                              {isEn ? 'View' : 'দেখুন'}
                            </>
                          )}
                        </button>
                        {isSelected && (
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#D9A441]/20 text-[#A36F0D] dark:text-[#E3B341]">
                            <Check className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                <span className="tabular-nums">
                  Page {safePage} / {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Prev
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
