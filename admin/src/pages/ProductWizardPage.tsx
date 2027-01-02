import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, cn, formatBdt, mediaProxyUrl } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import type { Category, MediaItem, Product, ProductStatus, ProductVariant } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Textarea } from '@/components/ui/primitives';

const STOREFRONT_URL = (
  import.meta.env.VITE_STOREFRONT_URL || 'https://khandanifood.bd'
).replace(/\/+$/, '');
const DRAFT_KEY = 'kf_product_wizard_draft_v1';

const STEPS = [
  { num: 1, en: 'Basic', bn: 'মৌলিক' },
  { num: 2, en: 'Photo', bn: 'ছবি' },
  { num: 3, en: 'Price', bn: 'দাম ও প্যাক' },
  { num: 4, en: 'Details', bn: 'বিবরণ' },
  { num: 5, en: 'SEO & Publish', bn: 'SEO ও প্রকাশ' },
] as const;

interface WizardVariant {
  id: string;
  size: string;
  price_bdt: string;
  compare_at_bdt: string;
  stock: string;
  weight_kg: string;
  sku: string;
  image?: string;
}

interface WizardDraft {
  name: string;
  name_bn: string;
  slug: string;
  sku: string;
  category_id: string;
  category_name: string;
  status: ProductStatus;
  featured: boolean;
  new_arrival: boolean;
  images: string[];
  alt_text: string;
  description_en: string;
  description_bn: string;
  benefits: string[];
  seo_title: string;
  seo_description: string;
  variants: WizardVariant[];
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function autoSku(name: string, size: string, idx: number): string {
  const prefix = (slugify(name).replace(/-/g, '').slice(0, 4) || 'KF').toUpperCase();
  const suffix = (size.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4) || String(idx + 1)).toUpperCase();
  return `${prefix}-${suffix}`;
}

function emptyDraft(): WizardDraft {
  return {
    name: '',
    name_bn: '',
    slug: '',
    sku: '',
    category_id: '',
    category_name: '',
    status: 'Active',
    featured: false,
    new_arrival: true,
    images: [],
    alt_text: '',
    description_en: '',
    description_bn: '',
    benefits: [],
    seo_title: '',
    seo_description: '',
    variants: [
      {
        id: `tmp-${Date.now()}`,
        size: '1L',
        price_bdt: '',
        compare_at_bdt: '',
        stock: '20',
        weight_kg: '1.02',
        sku: '',
      },
    ],
  };
}

function productToDraft(p: Product, categories: Category[]): WizardDraft {
  const matchedCat = categories.find(
    (c) =>
      c.slug === p.category_slug ||
      c.name.toLowerCase() === (p.category || '').toLowerCase()
  );
  const vars: WizardVariant[] = (p.variants || []).map((v, i) => ({
    id: v.id || `tmp-${Date.now()}-${i}`,
    size: v.size || '',
    price_bdt: v.price_bdt != null ? String(v.price_bdt) : '',
    compare_at_bdt: v.compare_at_bdt != null ? String(v.compare_at_bdt) : '',
    stock: v.stock != null ? String(v.stock) : '0',
    weight_kg: v.weight_kg != null ? String(v.weight_kg) : '1',
    sku: v.sku || '',
    image: v.image,
  }));
  return {
    name: p.name || '',
    name_bn: p.name_bn || '',
    slug: p.slug || '',
    sku: p.sku || '',
    category_id: matchedCat?.id || '',
    category_name: p.category || matchedCat?.name || '',
    status: p.status === 'Active' ? 'Active' : 'Archived',
    featured: Boolean(p.featured),
    new_arrival: Boolean(p.new_arrival),
    images: Array.isArray(p.images) ? [...p.images] : [],
    alt_text: '',
    description_en: p.description_en || '',
    description_bn: p.description_bn || '',
    benefits: [],
    seo_title: p.seo_title || '',
    seo_description: p.seo_description || '',
    variants:
      vars.length > 0
        ? vars
        : [
            {
              id: `tmp-${Date.now()}`,
              size: '1L',
              price_bdt: String(p.base_price_bdt || ''),
              compare_at_bdt: '',
              stock: '0',
              weight_kg: '1',
              sku: p.sku || '',
            },
          ],
  };
}

export default function ProductWizardPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isEn = useIsEn();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);

  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<WizardDraft>(emptyDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [showAdvancedSlug, setShowAdvancedSlug] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [benefitInput, setBenefitInput] = useState('');
  const [resumePrompt, setResumePrompt] = useState<WizardDraft | null>(null);

  // Photo upload & picker state
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'gallery' | number>('gallery');
  const [pickerSearch, setPickerSearch] = useState('');
  const [proxyFallback, setProxyFallback] = useState<Record<string, boolean>>({});

  // Success screen state
  const [published, setPublished] = useState<{
    id: string;
    name: string;
    slug: string;
    status: string;
  } | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: adminApi.getCategories,
  });

  const { data: products = [], isLoading: loadingProducts } = useQuery({
    queryKey: ['admin-products'],
    queryFn: adminApi.getProducts,
    enabled: !isNew,
  });

  const { data: media = [] } = useQuery({
    queryKey: ['admin-media'],
    queryFn: () => adminApi.getMedia(),
    staleTime: 60_000,
    enabled: pickerOpen || draft.images.length > 0,
  });

  // Load existing product when editing via wizard
  useEffect(() => {
    if (isNew) {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as WizardDraft;
          if (parsed && (parsed.name?.trim() || parsed.images?.length)) {
            setResumePrompt(parsed);
          }
        }
      } catch {
        // ignore corrupt draft
      }
      return;
    }
    const found = products.find((p) => p.id === id);
    if (found && categories.length >= 0) {
      setDraft(productToDraft(found, categories));
      setSlugTouched(true);
      setDirty(false);
    }
  }, [id, isNew, products, categories]);

  // Default first category for new product
  useEffect(() => {
    if (isNew && !draft.category_id && categories.length > 0 && !resumePrompt) {
      const oil = categories.find((c) => c.slug === 'mustard-oil') || categories[0];
      setDraft((d) => ({ ...d, category_id: oil.id, category_name: oil.name }));
    }
  }, [isNew, categories, draft.category_id, resumePrompt]);

  // Autosave draft locally for new products
  useEffect(() => {
    if (!isNew || published || !dirty) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // quota exceeded ignored
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draft, dirty, isNew, published]);

  // Warn on tab close with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty && !published) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, published]);

  const update = (patch: Partial<WizardDraft>) => {
    setDraft((cur) => {
      const next = { ...cur, ...patch };
      if (patch.name !== undefined && !slugTouched && isNew) {
        next.slug = slugify(patch.name);
      }
      return next;
    });
    setDirty(true);
    setErrors((prev) => {
      const copy = { ...prev };
      for (const k of Object.keys(patch)) delete copy[k];
      return copy;
    });
  };

  const updateVariant = (idx: number, patch: Partial<WizardVariant>) => {
    setDraft((cur) => {
      const next = [...cur.variants];
      next[idx] = { ...next[idx], ...patch };
      return { ...cur, variants: next };
    });
    setDirty(true);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy[`variant_${idx}_size`];
      delete copy[`variant_${idx}_price`];
      delete copy[`variant_${idx}_stock`];
      return copy;
    });
  };

  const validateStep = (targetStep: number): { ok: boolean; errs: Record<string, string> } => {
    const errs: Record<string, string> = {};
    if (targetStep === 1) {
      if (!draft.name.trim()) {
        errs.name = isEn ? 'Product name (EN) is required' : 'পণ্যের নাম (ইংরেজি) আবশ্যক';
      }
      if (!draft.category_id && categories.length > 0) {
        errs.category_id = isEn ? 'Please select a category' : 'একটি ক্যাটাগরি নির্বাচন করুন';
      }
    }
    if (targetStep === 3) {
      if (draft.variants.length === 0) {
        errs.variants = isEn ? 'Add at least one pack/variant' : 'কমপক্ষে একটি প্যাক/ভ্যারিয়েন্ট যোগ করুন';
      }
      const seenSkus = new Map<string, number>();
      draft.variants.forEach((v, idx) => {
        if (!v.size.trim()) {
          errs[`variant_${idx}_size`] = isEn ? 'Pack name / size is required' : 'প্যাক নাম / সাইজ লিখুন';
        }
        const price = Number(v.price_bdt);
        if (!v.price_bdt.trim() || Number.isNaN(price) || price <= 0) {
          errs[`variant_${idx}_price`] = isEn ? 'Enter a valid sale price (> 0)' : 'সঠিক বিক্রয় মূল্য লিখুন (০-এর বেশি)';
        }
        if (v.compare_at_bdt.trim()) {
          const cmp = Number(v.compare_at_bdt);
          if (Number.isNaN(cmp) || cmp < 0) {
            errs[`variant_${idx}_compare`] = isEn ? 'Regular price must be numeric' : 'রেগুলার দাম সংখ্যায় লিখুন';
          } else if (!Number.isNaN(price) && price > 0 && cmp <= price) {
            errs[`variant_${idx}_compare`] = isEn
              ? 'Regular price must be greater than sale price'
              : 'রেগুলার দাম বিক্রয় মূল্যের চেয়ে বেশি হতে হবে';
          }
        }
        const stock = Number(v.stock);
        if (v.stock.trim() === '' || Number.isNaN(stock) || stock < 0) {
          errs[`variant_${idx}_stock`] = isEn ? 'Enter valid stock (0 or more)' : 'সঠিক স্টক লিখুন (০ বা বেশি)';
        }
        if (v.weight_kg.trim()) {
          const w = Number(v.weight_kg);
          if (Number.isNaN(w) || w <= 0) {
            errs[`variant_${idx}_weight`] = isEn ? 'Weight must be > 0 kg' : 'ওজন ০ কেজির বেশি হতে হবে';
          }
        }
        const cleanSku = v.sku.trim().toLowerCase();
        if (cleanSku) {
          if (seenSkus.has(cleanSku)) {
            errs[`variant_${idx}_sku`] = isEn
              ? `Duplicate SKU (already used in Pack ${seenSkus.get(cleanSku)! + 1})`
              : `ডুপ্লিকেট SKU (প্যাক ${seenSkus.get(cleanSku)! + 1}-এ ব্যবহৃত)`;
          } else {
            seenSkus.set(cleanSku, idx);
          }
        }
      });
    }
    return { ok: Object.keys(errs).length === 0, errs };
  };

  const scrollToFirstError = (errs: Record<string, string>) => {
    const firstKey = Object.keys(errs)[0];
    if (!firstKey) return;
    window.setTimeout(() => {
      const el = document.querySelector(`[data-error-field="${firstKey}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    }, 50);
  };

  const handleNext = () => {
    const { ok, errs } = validateStep(step);
    if (!ok) {
      setErrors(errs);
      const firstMsg = Object.values(errs)[0];
      toast.error(firstMsg || (isEn ? 'Please fix the highlighted field(s)' : 'চিহ্নিত ঘরগুলো ঠিক করুন'));
      scrollToFirstError(errs);
      return;
    }
    setErrors({});
    setStep((s) => Math.min(5, s + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setStep((s) => Math.max(1, s - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const uploadOneFile = async (
    file: File,
    target: 'gallery' | number = 'gallery',
    idxLabel?: string
  ) => {
    lastFileRef.current = file;
    setUploadError('');
    setUploading(true);
    setUploadLabel(idxLabel ? `${idxLabel}: ${file.name}` : file.name);
    setUploadProgress(20);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });
      setUploadProgress(55);
      const dims = await new Promise<{ width?: number; height?: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({});
        img.src = dataUrl;
      });
      setUploadProgress(80);
      const res = await adminApi.uploadMedia({
        filename: file.name,
        content_base64: dataUrl,
        size_bytes: file.size,
        mime_type: file.type || 'image/jpeg',
        alt: draft.alt_text.trim() || draft.name.trim(),
        width: dims.width,
        height: dims.height,
      });
      setUploadProgress(100);
      if (res.url) {
        if (typeof target === 'number') {
          updateVariant(target, { image: res.url });
          // Ensure pack image also appears in gallery
          setDraft((cur) => ({
            ...cur,
            images: cur.images.includes(res.url) ? cur.images : [...cur.images, res.url],
          }));
        } else {
          setDraft((cur) => ({
            ...cur,
            images: cur.images.includes(res.url) ? cur.images : [...cur.images, res.url],
          }));
          setDirty(true);
        }
        await qc.invalidateQueries({ queryKey: ['admin-media'] });
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : isEn ? 'Upload failed' : 'আপলোড ব্যর্থ';
      setUploadError(msg);
      toast.error(`${file.name}: ${msg}`);
      return false;
    } finally {
      setUploading(false);
      setUploadLabel('');
    }
  };

  const uploadFiles = async (files: FileList | File[], target: 'gallery' | number = 'gallery') => {
    const list = Array.from(files);
    if (list.length === 0) return;
    let okCount = 0;
    for (let i = 0; i < list.length; i++) {
      const label = list.length > 1 ? `${i + 1}/${list.length}` : undefined;
      const ok = await uploadOneFile(list[i], target, label);
      if (ok) okCount++;
    }
    if (okCount > 0) {
      toast.success(
        isEn
          ? `${okCount} photo${okCount > 1 ? 's' : ''} uploaded!`
          : `${okCount}টি ছবি আপলোড হয়েছে!`
      );
    }
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.images.length) return;
    const next = [...draft.images];
    [next[idx], next[target]] = [next[target], next[idx]];
    update({ images: next });
  };

  const saveMut = useMutation({
    mutationFn: async (targetStatus: ProductStatus) => {
      const benefitText =
        draft.benefits.length > 0
          ? `\n\n${draft.benefits.map((b) => `• ${b}`).join('\n')}`
          : '';
      const descBn = (draft.description_bn.trim() + (draft.description_bn.includes('•') ? '' : benefitText)).trim();
      const descEn = draft.description_en.trim();
      const variants: ProductVariant[] = draft.variants.map((v, idx) => ({
        id: v.id,
        product_id: isNew ? '' : id!,
        size: v.size.trim(),
        price_bdt: Math.round(Number(v.price_bdt)) || 0,
        compare_at_bdt: v.compare_at_bdt.trim() ? Math.round(Number(v.compare_at_bdt)) : null,
        stock: Math.round(Number(v.stock)) || 0,
        weight_kg: Number(v.weight_kg) > 0 ? Number(v.weight_kg) : undefined,
        sku: v.sku.trim() || autoSku(draft.name, v.size, idx),
        image: v.image,
      }));
      const minPrice = variants.length ? Math.min(...variants.map((v) => v.price_bdt)) : 0;
      const payload: Partial<Product> & { category_id?: string } = {
        name: draft.name.trim(),
        name_bn: draft.name_bn.trim() || draft.name.trim(),
        slug: (draft.slug.trim() ? slugify(draft.slug) : slugify(draft.name)) || undefined,
        sku: draft.sku.trim() || undefined,
        category_id: draft.category_id || undefined,
        category: draft.category_name || undefined,
        base_price_bdt: minPrice,
        description_en: descEn,
        description_bn: descBn,
        featured: draft.featured,
        new_arrival: draft.new_arrival,
        status: targetStatus,
        images: draft.images,
        seo_title: draft.seo_title.trim(),
        seo_description: draft.seo_description.trim(),
        variants,
      };
      const res = isNew
        ? await adminApi.createProduct(payload)
        : await adminApi.updateProduct(id!, payload);
      return { res, status: targetStatus };
    },
    onSuccess: async ({ res, status }) => {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      setDirty(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-products'] }),
        qc.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        qc.invalidateQueries({ queryKey: ['admin-inventory'] }),
        qc.invalidateQueries({ queryKey: ['admin-categories'] }),
      ]);
      await qc.refetchQueries({ queryKey: ['admin-products'] });

      const savedSlug =
        (res as Product)?.slug ||
        (draft.slug.trim() ? slugify(draft.slug) : slugify(draft.name));
      setPublished({
        id: (res as Product)?.id || id || '',
        name: draft.name.trim(),
        slug: savedSlug,
        status,
      });
      toast.success(
        status === 'Archived'
          ? isEn
            ? 'Saved as hidden draft'
            : 'ড্রাফট হিসেবে সংরক্ষিত হয়েছে'
          : isNew
          ? isEn
            ? 'Product published!'
            : 'পণ্য প্রকাশিত হয়েছে!'
          : isEn
          ? 'Product updated!'
          : 'পণ্য আপডেট হয়েছে!'
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Failed to save product' : 'পণ্য সংরক্ষণ করা যায়নি');
    },
  });

  const handlePublish = (targetStatus: ProductStatus) => {
    for (const s of [1, 3]) {
      const { ok, errs } = validateStep(s);
      if (!ok) {
        setErrors(errs);
        setStep(s);
        toast.error(
          isEn
            ? `Please fix required fields in Step ${s}`
            : `ধাপ ${s}-এর আবশ্যক ঘরগুলো ঠিক করুন`
        );
        return;
      }
    }
    saveMut.mutate(targetStatus);
  };

  const filteredCats = useMemo(() => {
    const tokens = catSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return categories;
    return categories.filter((c) =>
      tokens.every((t) => `${c.name} ${c.name_bn} ${c.slug}`.toLowerCase().includes(t))
    );
  }, [categories, catSearch]);

  const filteredMedia = useMemo(() => {
    const tokens = pickerSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return media;
    return media.filter((m: MediaItem) =>
      tokens.every((t) => `${m.filename} ${m.alt || ''}`.toLowerCase().includes(t))
    );
  }, [media, pickerSearch]);

  const prices = draft.variants.map((v) => Number(v.price_bdt) || 0).filter((n) => n > 0);
  const minP = prices.length ? Math.min(...prices) : 0;
  const maxP = prices.length ? Math.max(...prices) : 0;
  const totalStock = draft.variants.reduce((s, v) => s + (Number(v.stock) || 0), 0);

  if (!isNew && loadingProducts) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-6">
        <div className="adm-shimmer h-10 w-48 rounded-xl" />
        <div className="adm-shimmer h-64 w-full rounded-2xl" />
      </div>
    );
  }

  // Success Screen
  if (published) {
    const liveUrl = `${STOREFRONT_URL}/products/${encodeURIComponent(published.slug)}`;
    return (
      <div className="mx-auto max-w-lg py-10 px-1 space-y-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold">
            {published.status === 'Archived'
              ? isEn
                ? 'Draft Saved'
                : 'ড্রাফট সংরক্ষিত'
              : isEn
              ? 'Product Published!'
              : 'পণ্য প্রকাশিত হয়েছে!'}
          </h1>
          <p className="text-sm text-muted-foreground">{published.name}</p>
        </div>

        <div className="flex flex-col gap-3">
          {published.status === 'Active' && published.slug && (
            <a
              href={liveUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground hover:opacity-90"
            >
              <ExternalLink className="h-4 w-4" />
              {isEn ? 'View Product on Store' : 'স্টোরে পণ্যটি দেখুন'}
            </a>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-[48px] w-full text-base"
            onClick={() => {
              setPublished(null);
              setDraft(emptyDraft());
              setSlugTouched(false);
              setStep(1);
              setDirty(false);
              navigate('/products/new');
            }}
          >
            <Plus className="h-4 w-4" />
            {isEn ? 'Add Another Product' : 'আরেকটি পণ্য যোগ করুন'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-[48px] w-full text-base"
            onClick={() => navigate('/products')}
          >
            {isEn ? 'Back to Products' : 'পণ্য তালিকায় ফিরুন'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pb-48 lg:pb-28 space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            to="/products"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card hover:bg-muted"
            aria-label={isEn ? 'Back to products' : 'পণ্যে ফিরুন'}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold truncate">
              {isNew
                ? isEn
                  ? 'Add Product'
                  : 'নতুন পণ্য যোগ'
                : isEn
                ? 'Edit Product'
                : 'পণ্য সম্পাদনা'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {isEn ? `Step ${step} of 5 · ${STEPS[step - 1].en}` : `ধাপ ${step} / ৫ · ${STEPS[step - 1].bn}`}
            </p>
          </div>
        </div>
        {!isNew && id && (
          <Link
            to={`/products/${id}`}
            className="shrink-0 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted"
          >
            {isEn ? 'Full Editor' : 'ফুল এডিটর'}
          </Link>
        )}
      </div>

      {/* Resume local draft banner */}
      {resumePrompt && (
        <Card className="border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-amber-900 dark:text-amber-200">
              {isEn ? 'Unsaved draft found' : 'অসম্পূর্ণ ড্রাফট পাওয়া গেছে'}
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90 truncate">
              {resumePrompt.name || (isEn ? 'Untitled product' : 'নামহীন পণ্য')}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button
              size="sm"
              className="min-h-[40px]"
              onClick={() => {
                setDraft(resumePrompt);
                setResumePrompt(null);
                setDirty(true);
              }}
            >
              {isEn ? 'Resume' : 'চালু করুন'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="min-h-[40px]"
              onClick={() => {
                try {
                  localStorage.removeItem(DRAFT_KEY);
                } catch {
                  // ignore
                }
                setResumePrompt(null);
              }}
            >
              {isEn ? 'Discard' : 'বাদ দিন'}
            </Button>
          </div>
        </Card>
      )}

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none"
            style={{ width: `${(step / 5) * 100}%` }}
          />
        </div>
        <div className="grid grid-cols-5 gap-1">
          {STEPS.map((s) => {
            const done = s.num < step;
            const active = s.num === step;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num <= step || validateStep(step).ok) setStep(s.num);
                }}
                className={cn(
                  'flex flex-col items-center rounded-lg py-1.5 text-[10px] sm:text-xs font-semibold transition-colors',
                  active
                    ? 'text-primary bg-primary/10'
                    : done
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-muted-foreground'
                )}
              >
                <span className="truncate max-w-full px-0.5">
                  {done ? '✓ ' : `${s.num}. `}
                  {isEn ? s.en : s.bn}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step Content */}
      <div className="transition-opacity duration-200 motion-reduce:transition-none">
        {/* STEP 1: Basic */}
        {step === 1 && (
          <Card className="p-4 sm:p-6 space-y-5">
            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                {isEn ? 'Product Name (English) *' : 'পণ্যের নাম (ইংরেজি) *'}
              </Label>
              <Input
                value={draft.name}
                onChange={(e) => update({ name: e.target.value })}
                placeholder="e.g. Pure Mustard Oil"
                className="min-h-[48px] text-base"
              />
              {errors.name && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors.name}</p>}
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                {isEn ? 'Product Name (Bangla)' : 'পণ্যের নাম (বাংলা)'}
              </Label>
              <Input
                value={draft.name_bn}
                onChange={(e) => update({ name_bn: e.target.value })}
                placeholder="যেমন: খাঁটি সরিষার তেল"
                className="min-h-[48px] text-base"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                {isEn ? 'Category *' : 'ক্যাটাগরি *'}
              </Label>
              {categories.length > 4 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder={isEn ? 'Search category...' : 'ক্যাটাগরি খুঁজুন...'}
                    className="min-h-[44px] pl-9 text-base"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                {filteredCats.map((c) => {
                  const active = draft.category_id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => update({ category_id: c.id, category_name: c.name })}
                      className={cn(
                        'flex min-h-[52px] items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm font-semibold transition-all',
                        active
                          ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                          : 'border-border bg-card hover:bg-muted'
                      )}
                    >
                      <span className="truncate">{isEn ? c.name : c.name_bn || c.name}</span>
                      {active && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {errors.category_id && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors.category_id}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => update({ status: draft.status === 'Active' ? 'Archived' : 'Active' })}
                className={cn(
                  'min-h-[52px] rounded-xl border px-3 text-sm font-semibold transition-all',
                  draft.status === 'Active'
                    ? 'border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-card text-muted-foreground'
                )}
              >
                {draft.status === 'Active'
                  ? isEn
                    ? '● Active'
                    : '● সক্রিয়'
                  : isEn
                  ? '○ Draft'
                  : '○ ড্রাফট'}
              </button>
              <button
                type="button"
                onClick={() => update({ featured: !draft.featured })}
                className={cn(
                  'min-h-[52px] rounded-xl border px-3 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all',
                  draft.featured
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-border bg-card text-muted-foreground'
                )}
              >
                <Star className={cn('h-4 w-4', draft.featured && 'fill-current')} />
                {isEn ? 'Featured' : 'ফিচার্ড'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => update({ new_arrival: !draft.new_arrival })}
              className={cn(
                'flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 text-sm font-semibold transition-all',
                draft.new_arrival
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-card text-muted-foreground'
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                {isEn ? 'Mark as New Arrival' : 'নতুন পণ্য হিসেবে দেখান'}
              </span>
              {draft.new_arrival && <Check className="h-4 w-4" />}
            </button>

            <div className="border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setShowAdvancedSlug((v) => !v)}
                className="flex w-full items-center justify-between py-2 text-xs font-semibold text-muted-foreground"
              >
                <span>{isEn ? 'Advanced: URL Slug & Master SKU' : 'অ্যাডভান্সড: URL স্লাগ ও SKU'}</span>
                <ChevronDown className={cn('h-4 w-4 transition-transform', showAdvancedSlug && 'rotate-180')} />
              </button>
              {showAdvancedSlug && (
                <div className="space-y-3 pt-2">
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'URL Slug' : 'URL স্লাগ'}</Label>
                    <Input
                      value={draft.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        update({ slug: e.target.value });
                      }}
                      placeholder="auto-generated"
                      className="min-h-[48px] text-base font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Master SKU' : 'মাস্টার SKU'}</Label>
                    <Input
                      value={draft.sku}
                      onChange={(e) => update({ sku: e.target.value })}
                      placeholder="Auto"
                      className="min-h-[48px] text-base font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          </Card>
        )}

        {/* STEP 2: Photo */}
        {step === 2 && (
          <Card className="p-4 sm:p-6 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary bg-primary/5 p-3 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
              >
                <Camera className="h-5 w-5" />
                <span>{isEn ? 'Take Photo' : 'ক্যামেরা'}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary bg-primary/5 p-3 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
              >
                <Upload className="h-5 w-5" />
                <span>{isEn ? 'Upload Gallery' : 'গ্যালারি থেকে'}</span>
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadFiles([f], 'gallery');
                  e.target.value = '';
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void uploadFiles(e.target.files, 'gallery');
                  e.target.value = '';
                }}
              />
            </div>

            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] w-full text-base"
              onClick={() => {
                setPickerTarget('gallery');
                setPickerOpen(true);
              }}
            >
              <ImagePlus className="h-4 w-4" />
              {isEn ? 'Choose Multiple from Media Library' : 'মিডিয়া লাইব্রেরি থেকে একাধিক ছবি বাছুন'}
            </Button>

            {uploading && (
              <div className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                  <span className="truncate">
                    {isEn
                      ? `Uploading ${uploadLabel || ''}... ${uploadProgress}%`
                      : `আপলোড হচ্ছে ${uploadLabel || ''}... ${uploadProgress}%`}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                <span className="truncate">{uploadError}</span>
                {lastFileRef.current && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => lastFileRef.current && void uploadFiles([lastFileRef.current], 'gallery')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {isEn ? 'Retry' : 'আবার চেষ্টা'}
                  </Button>
                )}
              </div>
            )}

            {/* Main image large preview */}
            {draft.images.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold">
                    {isEn
                      ? `${draft.images.length} photo(s) in gallery`
                      : `গ্যালারিতে ${draft.images.length}টি ছবি`}
                  </span>
                  <span>
                    {isEn ? 'First photo is main' : 'প্রথম ছবিটি প্রধান'}
                  </span>
                </div>
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-border bg-muted">
                  <img
                    src={
                      proxyFallback[draft.images[0]]
                        ? mediaProxyUrl(draft.images[0])
                        : assetUrl(draft.images[0])
                    }
                    alt={draft.alt_text || draft.name || 'Product'}
                    className="h-full w-full object-contain"
                    onError={() =>
                      setProxyFallback((p) => ({ ...p, [draft.images[0]]: true }))
                    }
                  />
                  <Badge variant="success" className="absolute left-3 top-3">
                    {isEn ? 'Main Photo' : 'প্রধান ছবি'}
                  </Badge>
                </div>

                {/* Gallery strip with Set Main, reorder & remove */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {draft.images.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className={cn(
                        'rounded-xl border bg-card p-1.5 space-y-1.5',
                        idx === 0 ? 'border-primary ring-1 ring-primary' : 'border-border'
                      )}
                    >
                      <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
                        <img
                          src={proxyFallback[url] ? mediaProxyUrl(url) : assetUrl(url)}
                          alt=""
                          className="h-full w-full object-cover"
                          onError={() => setProxyFallback((p) => ({ ...p, [url]: true }))}
                        />
                        {idx === 0 && (
                          <span className="absolute left-1 top-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {isEn ? 'Main' : 'প্রধান'}
                          </span>
                        )}
                      </div>
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...draft.images];
                            const [picked] = next.splice(idx, 1);
                            next.unshift(picked);
                            update({ images: next });
                          }}
                          className="w-full min-h-[32px] rounded-md border border-border bg-muted/50 text-[11px] font-semibold hover:bg-muted"
                        >
                          {isEn ? 'Set Main' : 'প্রধান করুন'}
                        </button>
                      )}
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:opacity-30"
                          aria-label="Move left"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            update({ images: draft.images.filter((_, i) => i !== idx) })
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-rose-500/30 text-rose-600"
                          aria-label="Remove image"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.images.length - 1}
                          onClick={() => moveImage(idx, 1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:opacity-30"
                          aria-label="Move right"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                {isEn
                  ? 'No photo selected yet. You can upload one now or add it later.'
                  : 'এখনো কোনো ছবি যোগ করা হয়নি। এখন আপলোড করুন অথবা পরে যোগ করতে পারবেন।'}
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{isEn ? 'Alt Text (SEO / Accessibility)' : 'ছবির বর্ণনা (Alt Text)'}</Label>
              <Input
                value={draft.alt_text}
                onChange={(e) => update({ alt_text: e.target.value })}
                placeholder={isEn ? 'e.g. Pure cold-pressed mustard oil 1L bottle' : 'যেমন: খাঁটি ঘানি ভাঙা সরিষার তেল ১ লিটার'}
                className="min-h-[48px] text-base"
              />
            </div>
          </Card>
        )}

        {/* STEP 3: Price & Variants (Cards, NOT table) */}
        {step === 3 && (
          <div className="space-y-4">
            {draft.variants.map((v, idx) => {
              const saleNum = Number(v.price_bdt);
              const cmpNum = Number(v.compare_at_bdt);
              const showCompareWarn =
                v.compare_at_bdt.trim() !== '' &&
                v.price_bdt.trim() !== '' &&
                !Number.isNaN(cmpNum) &&
                !Number.isNaN(saleNum) &&
                cmpNum <= saleNum;
              return (
              <Card key={v.id} className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">
                      {isEn ? `Pack ${idx + 1}` : `প্যাক ${idx + 1}`}
                    </span>
                    {idx === 0 && (
                      <Badge variant="success">{isEn ? 'Default' : 'ডিফল্ট'}</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {idx > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-[38px]"
                        onClick={() => {
                          const next = [...draft.variants];
                          const [picked] = next.splice(idx, 1);
                          next.unshift(picked);
                          update({ variants: next });
                        }}
                      >
                        {isEn ? 'Set Default' : 'ডিফল্ট করুন'}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-[38px]"
                      onClick={() =>
                        update({
                          variants: [
                            ...draft.variants,
                            { ...v, id: `tmp-${Date.now()}`, sku: '' },
                          ],
                        })
                      }
                      aria-label={isEn ? 'Duplicate variant' : 'কপি করুন'}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    {draft.variants.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-[38px] text-rose-600"
                        onClick={() =>
                          update({ variants: draft.variants.filter((_, i) => i !== idx) })
                        }
                        aria-label={isEn ? 'Remove variant' : 'মুছুন'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Optional Pack Image */}
                <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-2.5">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted flex items-center justify-center">
                    {v.image ? (
                      <img
                        src={proxyFallback[v.image] ? mediaProxyUrl(v.image) : assetUrl(v.image)}
                        alt={v.size || `Pack ${idx + 1}`}
                        className="h-full w-full object-cover"
                        onError={() =>
                          setProxyFallback((p) => ({ ...p, [v.image!]: true }))
                        }
                      />
                    ) : (
                      <ImagePlus className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs font-semibold truncate">
                      {isEn ? 'Pack Photo (optional)' : 'প্যাকের ছবি (ঐচ্ছিক)'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPickerTarget(idx);
                          setPickerOpen(true);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold hover:bg-muted"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {isEn ? 'Library' : 'লাইব্রেরি'}
                      </button>
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold hover:bg-muted">
                        <Upload className="h-3.5 w-3.5" />
                        {isEn ? 'Upload' : 'আপলোড'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void uploadFiles([f], idx);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {v.image && (
                        <button
                          type="button"
                          onClick={() => updateVariant(idx, { image: undefined })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 text-[11px] font-semibold text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isEn ? 'Size / Pack Label *' : 'সাইজ / প্যাক নাম *'}</Label>
                  <Input
                    data-error-field={`variant_${idx}_size`}
                    value={v.size}
                    onChange={(e) => updateVariant(idx, { size: e.target.value })}
                    placeholder="e.g. 500ml, 1L, 1kg"
                    className={cn(
                      'min-h-[48px] text-base',
                      errors[`variant_${idx}_size`] && 'border-rose-500 ring-1 ring-rose-500'
                    )}
                  />
                  {errors[`variant_${idx}_size`] ? (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_size`]}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      {isEn ? 'Required — shown on product & cart' : 'আবশ্যক — পণ্য ও কার্টে দেখাবে'}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Sale Price (৳) *' : 'বিক্রয় মূল্য (৳) *'}</Label>
                    <Input
                      data-error-field={`variant_${idx}_price`}
                      type="text"
                      inputMode="numeric"
                      value={v.price_bdt}
                      onChange={(e) =>
                        updateVariant(idx, { price_bdt: e.target.value.replace(/[^\d.]/g, '') })
                      }
                      placeholder="300"
                      className={cn(
                        'min-h-[48px] text-base font-semibold tabular-nums',
                        errors[`variant_${idx}_price`] && 'border-rose-500 ring-1 ring-rose-500'
                      )}
                    />
                    {errors[`variant_${idx}_price`] && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_price`]}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Regular Price (৳)' : 'রেগুলার দাম (৳)'}</Label>
                    <Input
                      data-error-field={`variant_${idx}_compare`}
                      type="text"
                      inputMode="numeric"
                      value={v.compare_at_bdt}
                      onChange={(e) =>
                        updateVariant(idx, {
                          compare_at_bdt: e.target.value.replace(/[^\d.]/g, ''),
                        })
                      }
                      placeholder="340"
                      className={cn(
                        'min-h-[48px] text-base tabular-nums',
                        errors[`variant_${idx}_compare`] && 'border-rose-500 ring-1 ring-rose-500'
                      )}
                    />
                    {errors[`variant_${idx}_compare`] ? (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_compare`]}</p>
                    ) : showCompareWarn ? (
                      <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {isEn ? 'Usually higher than sale price' : 'সাধারণত বিক্রয় মূল্যের বেশি হয়'}
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Stock *' : 'স্টক *'}</Label>
                    <Input
                      data-error-field={`variant_${idx}_stock`}
                      type="text"
                      inputMode="numeric"
                      value={v.stock}
                      onChange={(e) =>
                        updateVariant(idx, { stock: e.target.value.replace(/[^\d]/g, '') })
                      }
                      placeholder="20"
                      className={cn(
                        'min-h-[48px] text-base tabular-nums',
                        errors[`variant_${idx}_stock`] && 'border-rose-500 ring-1 ring-rose-500'
                      )}
                    />
                    {errors[`variant_${idx}_stock`] && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_stock`]}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Weight (kg)' : 'ওজন (কেজি)'}</Label>
                    <Input
                      data-error-field={`variant_${idx}_weight`}
                      type="text"
                      inputMode="decimal"
                      value={v.weight_kg}
                      onChange={(e) =>
                        updateVariant(idx, { weight_kg: e.target.value.replace(/[^\d.]/g, '') })
                      }
                      placeholder="1.02"
                      className={cn(
                        'min-h-[48px] text-base tabular-nums',
                        errors[`variant_${idx}_weight`] && 'border-rose-500 ring-1 ring-rose-500'
                      )}
                    />
                    {errors[`variant_${idx}_weight`] && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_weight`]}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isEn ? 'SKU (auto if blank)' : 'SKU (ফাঁকা রাখলে অটো)'}</Label>
                  <Input
                    data-error-field={`variant_${idx}_sku`}
                    value={v.sku}
                    onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                    placeholder={autoSku(draft.name, v.size, idx)}
                    className={cn(
                      'min-h-[48px] text-base font-mono',
                      errors[`variant_${idx}_sku`] && 'border-rose-500 ring-1 ring-rose-500'
                    )}
                  />
                  {errors[`variant_${idx}_sku`] ? (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errors[`variant_${idx}_sku`]}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      {isEn ? 'Optional — must be unique per pack' : 'ঐচ্ছিক — প্রতিটি প্যাকের জন্য আলাদা হতে হবে'}
                    </p>
                  )}
                </div>
              </Card>
              );
            })}

            <Button
              type="button"
              variant="outline"
              className="min-h-[52px] w-full text-base border-dashed"
              onClick={() =>
                update({
                  variants: [
                    ...draft.variants,
                    {
                      id: `tmp-${Date.now()}`,
                      size: '',
                      price_bdt: '',
                      compare_at_bdt: '',
                      stock: '20',
                      weight_kg: '1',
                      sku: '',
                    },
                  ],
                })
              }
            >
              <Plus className="h-4 w-4" />
              {isEn ? 'Add Another Variant' : 'আরেকটি প্যাক যোগ করুন'}
            </Button>
          </div>
        )}

        {/* STEP 4: Description */}
        {step === 4 && (
          <Card className="p-4 sm:p-6 space-y-5">
            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                {isEn ? 'Description (Bangla)' : 'বিবরণ (বাংলা)'}
              </Label>
              <Textarea
                rows={4}
                value={draft.description_bn}
                onChange={(e) => update({ description_bn: e.target.value })}
                placeholder="পণ্যের গুণগত মান, উৎস ও ব্যবহারের নিয়ম লিখুন..."
                className="text-base min-h-[120px]"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold">
                {isEn ? 'Description (English)' : 'বিবরণ (ইংরেজি)'}
              </Label>
              <Textarea
                rows={3}
                value={draft.description_en}
                onChange={(e) => update({ description_en: e.target.value })}
                placeholder="Describe quality, sourcing, and usage..."
                className="text-base min-h-[100px]"
              />
            </div>

            <div className="space-y-2.5 border-t border-border pt-4">
              <Label className="text-sm font-semibold">
                {isEn ? 'Short Benefit Points (optional)' : 'সংক্ষিপ্ত সুবিধা পয়েন্ট (ঐচ্ছিক)'}
              </Label>
              <div className="flex gap-2">
                <Input
                  value={benefitInput}
                  onChange={(e) => setBenefitInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && benefitInput.trim()) {
                      e.preventDefault();
                      update({ benefits: [...draft.benefits, benefitInput.trim()] });
                      setBenefitInput('');
                    }
                  }}
                  placeholder={isEn ? 'e.g. 100% wood-pressed' : 'যেমন: ১০০% কাঠের ঘানিতে ভাঙা'}
                  className="min-h-[48px] text-base flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[48px] px-4 shrink-0"
                  onClick={() => {
                    if (!benefitInput.trim()) return;
                    update({ benefits: [...draft.benefits, benefitInput.trim()] });
                    setBenefitInput('');
                  }}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {draft.benefits.length > 0 && (
                <ul className="space-y-1.5">
                  {draft.benefits.map((b, i) => (
                    <li
                      key={`${b}-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm"
                    >
                      <span>• {b}</span>
                      <button
                        type="button"
                        onClick={() =>
                          update({ benefits: draft.benefits.filter((_, idx) => idx !== i) })
                        }
                        className="text-rose-600 p-1"
                        aria-label="Remove benefit"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        )}

        {/* STEP 5: SEO & Publish */}
        {step === 5 && (
          <div className="space-y-4">
            <Card className="p-4 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>{isEn ? 'SEO Title' : 'SEO টাইটেল'}</Label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {draft.seo_title.length}/60
                  </span>
                </div>
                <Input
                  value={draft.seo_title}
                  onChange={(e) => update({ seo_title: e.target.value })}
                  placeholder={`${draft.name_bn || draft.name || 'Product'} | Khandani Food`}
                  className="min-h-[48px] text-base"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>{isEn ? 'SEO Description' : 'SEO বিবরণ'}</Label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {draft.seo_description.length}/160
                  </span>
                </div>
                <Textarea
                  rows={3}
                  value={draft.seo_description}
                  onChange={(e) => update({ seo_description: e.target.value })}
                  placeholder={isEn ? 'Short description for Google search...' : 'গুগল সার্চের জন্য সংক্ষিপ্ত বিবরণ...'}
                  className="text-base"
                />
              </div>

              {/* Google Preview */}
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {isEn ? 'Google Preview' : 'গুগল প্রিভিউ'}
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-400 truncate">
                  {STOREFRONT_URL}/products/{draft.slug || slugify(draft.name) || 'product'}
                </p>
                <p className="text-sm font-semibold text-blue-700 dark:text-blue-400 line-clamp-1">
                  {draft.seo_title || `${draft.name_bn || draft.name || 'Product'} | Khandani Food`}
                </p>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {draft.seo_description || draft.description_bn || draft.description_en || 'Pure natural food — Cash on Delivery nationwide.'}
                </p>
              </div>
            </Card>

            {/* Summary Card */}
            <Card className="p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold">
                {isEn ? 'Review Summary' : 'প্রকাশের সারসংক্ষেপ'}
              </h3>
              <div className="flex items-start gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                  {draft.images[0] ? (
                    <img
                      src={
                        proxyFallback[draft.images[0]]
                          ? mediaProxyUrl(draft.images[0])
                          : assetUrl(draft.images[0])
                      }
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <p className="text-sm font-bold truncate">{draft.name || '—'}</p>
                  {draft.name_bn && (
                    <p className="text-muted-foreground truncate">{draft.name_bn}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="muted">{draft.category_name || '—'}</Badge>
                    {draft.featured && <Badge variant="warning">{isEn ? 'Featured' : 'ফিচার্ড'}</Badge>}
                    {draft.new_arrival && <Badge variant="success">{isEn ? 'New' : 'নতুন'}</Badge>}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-center text-xs">
                <div>
                  <p className="text-muted-foreground">{isEn ? 'Variants' : 'প্যাক'}</p>
                  <p className="font-bold text-sm tabular-nums">{draft.variants.length}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">{isEn ? 'Price Range' : 'দাম'}</p>
                  <p className="font-bold text-sm tabular-nums">
                    {minP === maxP ? formatBdt(minP) : `${formatBdt(minP)}–${formatBdt(maxP)}`}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">{isEn ? 'Total Stock' : 'মোট স্টক'}</p>
                  <p className="font-bold text-sm tabular-nums">{totalStock}</p>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Sticky Bottom Back / Next / Publish Bar */}
      <div
        className="fixed bottom-[64px] left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] lg:bottom-0 lg:left-64"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto flex max-w-2xl items-center gap-2.5">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-[48px] px-4 text-base shrink-0"
              onClick={handleBack}
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn ? 'Back' : 'পিছনে'}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="min-h-[48px] px-4 text-base shrink-0"
              onClick={() => navigate('/products')}
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </Button>
          )}

          {step < 5 ? (
            <Button
              type="button"
              className="min-h-[48px] flex-1 text-base font-semibold"
              onClick={handleNext}
            >
              {isEn ? 'Next' : 'পরবর্তী'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <div className="flex flex-1 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saveMut.isPending}
                className="min-h-[48px] px-3 text-sm sm:text-base font-semibold"
                onClick={() => handlePublish('Archived')}
              >
                {isEn ? 'Draft' : 'ড্রাফট'}
              </Button>
              <Button
                type="button"
                disabled={saveMut.isPending}
                className="min-h-[48px] flex-1 text-base font-semibold"
                onClick={() => handlePublish('Active')}
              >
                {saveMut.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {isEn ? 'Publish' : 'প্রকাশ করুন'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Media Library Picker Modal */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={
          typeof pickerTarget === 'number'
            ? isEn
              ? `Choose Photo for Pack ${pickerTarget + 1}`
              : `প্যাক ${pickerTarget + 1}-এর ছবি বাছুন`
            : isEn
            ? 'Choose Photos from Media Library'
            : 'মিডিয়া লাইব্রেরি থেকে ছবি বাছুন'
        }
        wide
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder={isEn ? 'Search filename or alt text...' : 'ফাইলের নাম খুঁজুন...'}
              className="min-h-[44px] pl-9 text-base"
            />
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-[55vh] overflow-y-auto">
            {filteredMedia.map((m) => {
              const selected =
                typeof pickerTarget === 'number'
                  ? draft.variants[pickerTarget]?.image === m.url
                  : draft.images.includes(m.url);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (typeof pickerTarget === 'number') {
                      updateVariant(pickerTarget, { image: m.url });
                      if (!draft.images.includes(m.url)) {
                        setDraft((cur) => ({
                          ...cur,
                          images: [...cur.images, m.url],
                        }));
                      }
                      setPickerOpen(false);
                    } else {
                      update({
                        images: selected
                          ? draft.images.filter((u) => u !== m.url)
                          : [...draft.images, m.url],
                      });
                    }
                  }}
                  className={cn(
                    'relative aspect-square overflow-hidden rounded-xl border bg-muted transition-all',
                    selected ? 'border-primary ring-2 ring-primary' : 'border-border'
                  )}
                >
                  <img
                    src={proxyFallback[m.url] ? mediaProxyUrl(m.url) : assetUrl(m.url)}
                    alt={m.alt || m.filename}
                    loading="lazy"
                    className="h-full w-full object-cover"
                    onError={() => setProxyFallback((p) => ({ ...p, [m.url]: true }))}
                  />
                  {selected && (
                    <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={() => setPickerOpen(false)}>
              {isEn ? 'Done' : 'সম্পন্ন'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
