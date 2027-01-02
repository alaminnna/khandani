import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Boxes,
  FileText,
  FolderTree,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Search,
  Server,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Sun,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { assetUrl, cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useLangStore } from '@/stores/langStore';
import { useThemeStore } from '@/stores/themeStore';
import { CommandPalette } from '@/components/CommandPalette';
import { ForcePasswordModal } from '@/components/ForcePasswordModal';
import { SessionExpiredModal } from '@/components/SessionExpiredModal';
import { NotificationsDrawer } from '@/components/NotificationsDrawer';

interface NavItem {
  to: string;
  label_en: string;
  label_bn: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  ownerOnly?: boolean;
  badgeKey?: 'pending' | 'lowStock';
}

interface NavGroup {
  id: string;
  title_en: string;
  title_bn: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'ops',
    title_en: 'Operations',
    title_bn: 'অপারেশনস',
    items: [
      { to: '/', label_en: 'Dashboard', label_bn: 'ড্যাশবোর্ড', icon: LayoutDashboard, end: true },
      { to: '/orders', label_en: 'Orders', label_bn: 'অর্ডার', icon: ShoppingCart, badgeKey: 'pending' },
      { to: '/reviews', label_en: 'Reviews', label_bn: 'রিভিউ', icon: Star },
      { to: '/customers', label_en: 'Customers', label_bn: 'গ্রাহক', icon: Users },
    ],
  },
  {
    id: 'catalog',
    title_en: 'Catalog',
    title_bn: 'পণ্য তালিকা',
    items: [
      { to: '/products', label_en: 'Products', label_bn: 'পণ্য', icon: Package },
      { to: '/categories', label_en: 'Categories', label_bn: 'ক্যাটাগরি', icon: FolderTree },
      { to: '/inventory', label_en: 'Inventory', label_bn: 'স্টক', icon: Boxes, badgeKey: 'lowStock' },
      { to: '/media', label_en: 'Media Library', label_bn: 'মিডিয়া', icon: ImageIcon },
    ],
  },
  {
    id: 'storefront',
    title_en: 'Storefront',
    title_bn: 'স্টোরফ্রন্ট',
    items: [
      { to: '/hero-slides', label_en: 'Hero Slides', label_bn: 'হিরো স্লাইড', icon: SlidersHorizontal },
      { to: '/pages', label_en: 'Pages', label_bn: 'পেইজসমূহ', icon: FileText },
    ],
  },
  {
    id: 'finance',
    title_en: 'Logistics & Finance',
    title_bn: 'ডেলিভারি ও হিসাব',
    items: [
      { to: '/coupons', label_en: 'Coupons', label_bn: 'কুপন', icon: Tag, ownerOnly: true },
      { to: '/delivery', label_en: 'Delivery Slabs', label_bn: 'ডেলিভারি স্ল্যাব', icon: Scale, ownerOnly: true },
      { to: '/courier', label_en: 'Courier', label_bn: 'কুরিয়ার', icon: Truck },
      { to: '/whatsapp', label_en: 'WhatsApp', label_bn: 'হোয়াটসঅ্যাপ', icon: MessageSquare },
      { to: '/reports', label_en: 'Reports', label_bn: 'রিপোর্ট', icon: BarChart3, ownerOnly: true },
    ],
  },
  {
    id: 'system',
    title_en: 'System',
    title_bn: 'সিস্টেম',
    items: [
      { to: '/servers', label_en: 'Servers', label_bn: 'সার্ভার', icon: Server, ownerOnly: true },
      { to: '/settings', label_en: 'Settings', label_bn: 'সেটিংস', icon: Settings, ownerOnly: true },
    ],
  },
];

const RAIL_KEY = 'kf_admin_rail_v1';

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const { theme, toggle: toggleTheme } = useThemeStore();
  const { lang, setLang } = useLangStore();
  const isEn = lang === 'en';
  const isOwner = user?.role === 'owner';
  const isWhatsAppRoute = location.pathname === '/whatsapp';

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(RAIL_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const toggleRail = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(RAIL_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const { data: counts } = useQuery({
    queryKey: ['order-counts'],
    queryFn: adminApi.getOrderCounts,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  });

  const { data: inventory } = useQuery({
    queryKey: ['sidebar-inventory'],
    queryFn: adminApi.getInventory,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const pendingCount = counts?.pending ?? 0;
  const lowThreshold = (() => {
    try {
      const saved = Number(localStorage.getItem('kf_low_stock_threshold_v1'));
      return saved > 0 ? saved : 50;
    } catch {
      return 50;
    }
  })();
  const lowStockCount = (inventory?.rows ?? []).filter(
    (r) => r.status === 'Active' && r.stock <= lowThreshold
  ).length;
  const totalAlerts = pendingCount + lowStockCount;

  // Cmd+K / Ctrl+K opens global command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((it) => !it.ownerOnly || isOwner),
  })).filter((g) => g.items.length > 0);

  const bottomNavItems = [
    { to: '/', label: isEn ? 'Home' : 'হোম', icon: LayoutDashboard, end: true },
    { to: '/orders', label: isEn ? 'Orders' : 'অর্ডার', icon: ShoppingCart, badge: pendingCount },
    { to: '/products', label: isEn ? 'Products' : 'পণ্য', icon: Package },
    { to: '/reviews', label: isEn ? 'Reviews' : 'রিভিউ', icon: Star },
  ];

  const renderSidebarLinks = (isRail: boolean, onNav?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-border',
          isRail ? 'justify-center px-2' : 'gap-3 px-4'
        )}
      >
        <img
          src={assetUrl('images/khandani-logo.png')}
          alt="Khandani Foods"
          width={36}
          height={36}
          className="h-9 w-9 shrink-0 rounded-full border border-border bg-white object-contain p-0.5"
        />
        {!isRail && (
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight">Khandani Foods</p>
            <p className="text-[11px] font-medium text-[#A36F0D] dark:text-[#E3B341]">
              {isEn ? 'Admin Console' : 'অ্যাডমিন প্যানেল'}
            </p>
          </div>
        )}
        {onNav && (
          <button
            type="button"
            onClick={onNav}
            className="ml-auto rounded-xl p-1.5 hover:bg-muted"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Admin navigation">
        {visibleGroups.map((group) => (
          <div key={group.id} className="space-y-0.5">
            {!isRail && (
              <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                {isEn ? group.title_en : group.title_bn}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const badge =
                item.badgeKey === 'pending'
                  ? pendingCount
                  : item.badgeKey === 'lowStock'
                  ? lowStockCount
                  : 0;
              const label = isEn ? item.label_en : item.label_bn;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNav}
                  title={isRail ? label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center rounded-xl text-sm font-medium transition-colors',
                      isRail ? 'h-10 w-10 mx-auto justify-center' : 'gap-2.5 px-3 py-2',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/75 hover:bg-muted hover:text-foreground'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && !isRail && (
                        <span
                          aria-hidden="true"
                          className="absolute left-1 top-2 bottom-2 w-[3px] rounded-full bg-[#D9A441]"
                        />
                      )}
                      <Icon className="h-4 w-4 shrink-0" />
                      {!isRail && <span className="flex-1 truncate">{label}</span>}
                      {!isRail && badge > 0 && (
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                            item.badgeKey === 'pending'
                              ? 'bg-[#D9A441] text-[#0B2E1F]'
                              : 'bg-red-500/15 text-red-700 dark:text-red-400'
                          )}
                        >
                          {badge}
                        </span>
                      )}
                      {isRail && badge > 0 && (
                        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#D9A441]" />
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Profile & Sign Out */}
      <div className="border-t border-border p-2.5">
        {!isRail && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-muted/60 px-3 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground uppercase">
              {(user?.name || 'A')[0]}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{user?.name}</p>
              <p className="truncate text-[10px] capitalize text-muted-foreground">
                {user?.role} {isEn ? 'account' : 'অ্যাকাউন্ট'}
              </p>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login');
          }}
          title={isEn ? 'Sign out' : 'লগ আউট'}
          className={cn(
            'flex items-center justify-center rounded-xl border border-border text-xs font-semibold text-foreground/80 hover:bg-red-500/10 hover:text-red-600 transition-colors',
            isRail ? 'h-10 w-10 mx-auto' : 'w-full gap-2 py-2'
          )}
        >
          <LogOut className="h-3.5 w-3.5" />
          {!isRail && (isEn ? 'Sign out' : 'লগ আউট')}
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'flex bg-background text-foreground',
        isWhatsAppRoute ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      )}
    >
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'no-print hidden shrink-0 border-r border-border bg-card transition-[width] duration-200 lg:block',
          collapsed ? 'w-[68px]' : 'w-60'
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebarLinks(collapsed)}</div>
      </aside>

      {/* Main Content Area */}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          isWhatsAppRoute && 'h-full min-h-0 overflow-hidden'
        )}
      >
        {/* Sticky Topbar */}
        <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* Desktop rail toggle */}
            <button
              type="button"
              onClick={toggleRail}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {/* Mobile Logo */}
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img
                src={assetUrl('images/khandani-logo.png')}
                alt="Khandani Food"
                width={32}
                height={32}
                className="h-8 w-8 rounded-full border border-border bg-white object-contain p-0.5 shrink-0"
              />
              <span className="truncate text-sm font-bold">Khandani</span>
            </div>

            {/* Global Cmd+K Search Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden sm:flex h-9 w-full max-w-xs items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 text-xs text-muted-foreground hover:border-[#D9A441] transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                {isEn ? 'Search orders, products...' : 'অর্ডার, পণ্য, গ্রাহক খুঁজুন...'}
              </span>
              <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Mobile search icon */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Global search"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted sm:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            {/* BN / EN Toggle */}
            <div
              role="group"
              aria-label="Language toggle"
              className="inline-flex h-9 items-center rounded-xl border border-border bg-background p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={cn(
                  'h-full rounded-lg px-2 transition-colors',
                  lang === 'bn' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                )}
              >
                বাং
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={cn(
                  'h-full rounded-lg px-2 transition-colors',
                  lang === 'en' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                )}
              >
                EN
              </button>
            </div>

            {/* Notifications */}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted"
            >
              <Bell className="h-4 w-4" />
              {totalAlerts > 0 && (
                <span className="animate-adm-pop absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D9A441] px-1 text-[9px] font-bold text-[#0B2E1F] tabular-nums">
                  {totalAlerts}
                </span>
              )}
            </button>

            {/* Dark / Light Mode */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border hover:bg-muted"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Role Badge (Desktop) */}
            <span className="hidden md:inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-1 text-[11px] font-semibold capitalize">
              {isOwner ? (isEn ? 'Owner' : 'ওনার') : isEn ? 'Staff' : 'স্টাফ'}
            </span>
          </div>
        </header>

        <main
          className={cn(
            'flex-1',
            isWhatsAppRoute
              ? 'flex min-h-0 flex-col overflow-hidden p-2 sm:p-3 lg:p-4 pb-[calc(58px+env(safe-area-inset-bottom,0px)+8px)] lg:pb-4'
              : 'animate-adm-in p-4 sm:p-6 lg:p-7'
          )}
          key={location.pathname}
        >
          {children}
        </main>
      </div>

      {/* Phone Bottom Navigation (Solid Opaque, Safe-Area Aware) */}
      <nav
        aria-label="Mobile admin navigation"
        className="no-print fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-card shadow-[0_-4px_20px_rgba(11,46,31,0.08)] lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-5">
          {bottomNavItems.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors',
                  isActive
                    ? 'text-primary dark:text-[#E3B341]'
                    : 'text-muted-foreground'
                )
              }
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {badge !== undefined && badge > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D9A441] px-1 text-[9px] font-bold text-[#0B2E1F] tabular-nums">
                    {badge}
                  </span>
                )}
              </div>
              <span className="leading-none">{label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              'flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold',
              moreOpen ? 'text-primary dark:text-[#E3B341]' : 'text-muted-foreground'
            )}
          >
            <Menu className="h-5 w-5" />
            <span className="leading-none">{isEn ? 'More' : 'আরও'}</span>
          </button>
        </div>
      </nav>

      {/* Phone Full Menu Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end bg-black/50 lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="animate-adm-sheet max-h-[84vh] w-full overflow-hidden rounded-t-3xl border-t border-border bg-card shadow-2xl"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2.5">
              <span className="h-1.5 w-12 rounded-full bg-border" />
            </div>
            <div className="h-[76vh] overflow-y-auto">
              {renderSidebarLinks(false, () => setMoreOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Global Command Palette (Cmd+K) */}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />

      {/* Notifications Drawer */}
      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />

      {/* Forced Password Change Modal (when owner logs in with seed default password) */}
      <ForcePasswordModal />

      {/* Graceful 401 Re-authentication Modal (preserves current page/drafts) */}
      <SessionExpiredModal />
    </div>
  );
}
