'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Map, Package, Phone, ShoppingBag } from 'lucide-react';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { cn } from '@/lib/utils';

export function BottomNav({
  supportPhone = '+880 18 9631 5082',
  callButtonEnabled = true,
}: {
  supportPhone?: string;
  callButtonEnabled?: boolean;
}) {
  const pathname = usePathname();
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const count = useCartStore((s) => s.items.reduce((sum, i) => sum + i.qty, 0));
  const [pop, setPop] = useState(false);
  const telHref = `tel:${supportPhone.replace(/\s/g, '')}`;

  useEffect(() => {
    if (count > 0) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 340);
      return () => clearTimeout(t);
    }
  }, [count]);

  const items = [
    { href: '/', label: isEn ? 'Home' : 'হোম', icon: Home },
    { href: '/products', label: isEn ? 'Shop' : 'পণ্য', icon: Package },
    { href: '/cart', label: isEn ? 'Cart' : 'কার্ট', icon: ShoppingBag, badge: count },
    { href: '/track', label: isEn ? 'Track' : 'ট্র্যাক', icon: Map },
  ];

  const activeIdx = Math.max(
    0,
    items.findIndex((it) =>
      it.href === '/'
        ? pathname === '/'
        : it.href === '/products'
        ? pathname.startsWith('/products') || pathname.startsWith('/category')
        : pathname.startsWith(it.href)
    )
  );

  // Hide BottomNav on product detail and order/checkout pages so their dedicated sticky action bars own the bottom cleanly
  if ((pathname.startsWith('/products/') && pathname !== '/products/') || pathname === '/order') {
    return null;
  }

  return (
    <>
      {/* Floating Call button bottom-right ABOVE BottomNav (uses live settings.support_phone) */}
      {callButtonEnabled && (
        <a
          href={telHref}
          aria-label={isEn ? 'Call Khandani Foods' : 'খানদানী ফুডসে কল করুন'}
          className="fixed right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#0B2E1F] text-[#E3B341] border border-[#E3B341]/50 shadow-[0_8px_22px_rgba(11,46,31,0.35)] active:scale-95 transition-transform md:hidden"
          style={{ bottom: 'calc(74px + env(safe-area-inset-bottom, 0px))' }}
        >
          <Phone className="h-5 w-5" />
        </a>
      )}

      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#E6DAC6] bg-[#FBF6EC] shadow-[0_-4px_20px_rgba(11,46,31,0.10)] md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
      <div className="relative grid grid-cols-4">
        {/* Sliding active indicator */}
        <span
          aria-hidden="true"
          className="absolute top-0 h-[3px] w-1/4 rounded-b-full bg-[#D9A441] transition-transform duration-200 ease-out"
          style={{ transform: `translate3d(${activeIdx * 100}%, 0, 0)` }}
        />

        {items.map(({ href, label, icon: Icon, badge }, idx) => {
          const active = idx === activeIdx;
          return (
            <Link
              key={href}
              href={href}
              prefetch={false}
              className={cn(
                'relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bn font-semibold transition-colors active:scale-95',
                active ? 'text-gold-700' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <div className="relative">
                <Icon className={cn('h-5 w-5 transition-transform', active && 'scale-105')} />
                {badge !== undefined && badge > 0 && (
                  <span
                    className={cn(
                      'absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-500 px-1 text-[9px] font-extrabold text-forest-950 tabular-nums',
                      pop && 'animate-badge-pop'
                    )}
                  >
                    {badge}
                  </span>
                )}
              </div>
              <span className="leading-none">{label}</span>
            </Link>
          );
        })}
      </div>
      </nav>
    </>
  );
}
