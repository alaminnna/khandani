'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowUp, Facebook, MapPin, Phone, ShoppingBag } from 'lucide-react';
import { gsap } from 'gsap';
import { cn } from '@/lib/utils';

const STYLES = `
@keyframes kf-footer-breathe {
  0% { transform: translate(-50%, -50%) scale(1); opacity: 0.55; }
  100% { transform: translate(-50%, -50%) scale(1.08); opacity: 0.9; }
}
@keyframes kf-footer-marquee {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
.kf-animate-breathe {
  animation: kf-footer-breathe 9s ease-in-out infinite alternate;
}
.kf-animate-marquee {
  animation: kf-footer-marquee 34s linear infinite;
}
.kf-footer-grid {
  background-size: 56px 56px;
  background-image:
    linear-gradient(to right, rgba(227, 179, 65, 0.06) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(227, 179, 65, 0.06) 1px, transparent 1px);
  mask-image: linear-gradient(to bottom, transparent, black 25%, black 75%, transparent);
  -webkit-mask-image: linear-gradient(to bottom, transparent, black 25%, black 75%, transparent);
}
.kf-glass-pill {
  background: linear-gradient(145deg, rgba(251, 246, 236, 0.08), rgba(251, 246, 236, 0.02));
  border: 1px solid rgba(227, 179, 65, 0.25);
  box-shadow: 0 10px 26px -10px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  transition: border-color 0.3s ease, background 0.3s ease, color 0.3s ease;
}
.kf-glass-pill:hover {
  border-color: rgba(227, 179, 65, 0.7);
  background: linear-gradient(145deg, rgba(227, 179, 65, 0.18), rgba(227, 179, 65, 0.06));
}
`;

function MagneticPill({
  className,
  children,
  href,
  onClick,
  external,
  ariaLabel,
}: {
  className?: string;
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
  external?: boolean;
  ariaLabel?: string;
}) {
  const ref = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      const move = (e: MouseEvent) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left - r.width / 2;
        const y = e.clientY - r.top - r.height / 2;
        gsap.to(el, {
          x: x * 0.28,
          y: y * 0.28,
          scale: 1.04,
          duration: 0.35,
          ease: 'power2.out',
        });
      };
      const leave = () => {
        gsap.to(el, {
          x: 0,
          y: 0,
          scale: 1,
          duration: 0.9,
          ease: 'elastic.out(1, 0.38)',
        });
      };
      el.addEventListener('mousemove', move);
      el.addEventListener('mouseleave', leave);
      return () => {
        el.removeEventListener('mousemove', move);
        el.removeEventListener('mouseleave', leave);
      };
    }, el);

    return () => ctx.revert();
  }, []);

  if (href && external) {
    return (
      <a
        ref={ref as React.RefObject<HTMLAnchorElement>}
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={ariaLabel}
        className={cn('cursor-pointer', className)}
      >
        {children}
      </a>
    );
  }

  if (href) {
    return (
      <Link prefetch={false}
        ref={ref as React.RefObject<HTMLAnchorElement>}
        href={href}
        aria-label={ariaLabel}
        className={cn('cursor-pointer', className)}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn('cursor-pointer', className)}
    >
      {children}
    </button>
  );
}

const MarqueeChunk = () => (
  <div className="flex items-center space-x-10 px-5 font-bn">
    <span>খাঁটি সরিষার তেল</span>
    <span className="text-[#E3B341]">✦</span>
    <span>ঘানি ভাঙা সরিষার তেল</span>
    <span className="text-[#E3B341]">✦</span>
    <span>সারা দেশে ক্যাশ অন ডেলিভারি</span>
    <span className="text-[#E3B341]">✦</span>
    <span>ঢাকায় ২৪ ঘণ্টায় ডেলিভারি</span>
    <span className="text-[#E3B341]">✦</span>
  </div>
);

export function KhandaniMotionFooter({ className = '' }: { className?: string }) {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      className={cn(
        'relative overflow-hidden bg-[#0B2E1F] text-[#FBF6EC] border-t border-[#1D4834]',
        className
      )}
    >
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />

      {/* Warm mustard aura + subtle editorial grid */}
      <div
        aria-hidden="true"
        className="kf-animate-breathe pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(227,179,65,0.20)_0%,rgba(227,179,65,0.04)_45%,transparent_72%)] blur-3xl"
      />
      <div aria-hidden="true" className="kf-footer-grid pointer-events-none absolute inset-0" />

      {/* Diagonal subtle marquee */}
      <div className="relative z-10 mt-7 w-full overflow-hidden border-y border-[#E3B341]/25 bg-[#082217]/80 py-2.5 -rotate-1 scale-105">
        <div className="kf-animate-marquee flex w-max text-xs sm:text-sm font-semibold tracking-wider text-[#FBF6EC]/85">
          <MarqueeChunk />
          <MarqueeChunk />
        </div>
      </div>

      {/* Center hero statement + magnetic action pills */}
      <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-5 pt-14 pb-10 text-center">
        <p
          className="text-lg text-[#E3B341]"
          style={{ fontFamily: '"Palm Coffee", cursive' }}
        >
          Khandani Foods · Dhaka
        </p>
        <h2
          className="mt-2 text-4xl sm:text-6xl text-[#FBF6EC] leading-[1.2]"
          style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
        >
          খাঁটি স্বাদের বিশ্বস্ত ঠিকানা
        </h2>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <MagneticPill
            href="/products"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-[#E3B341] px-7 font-bn text-sm font-bold text-[#0B2E1F] shadow-lg"
          >
            <ShoppingBag className="h-4 w-4" />
            সব পণ্য দেখুন
          </MagneticPill>
          <MagneticPill
            href="tel:+8801896315082"
            external
            className="kf-glass-pill inline-flex h-12 items-center gap-2 rounded-full px-6 font-mono text-xs sm:text-sm font-semibold text-[#FBF6EC]"
          >
            <Phone className="h-4 w-4 text-[#E3B341]" />
            +880 18 9631 5082
          </MagneticPill>
          <MagneticPill
            href="https://www.facebook.com/food.khandani"
            external
            className="kf-glass-pill inline-flex h-12 items-center gap-2 rounded-full px-6 font-bn text-xs sm:text-sm font-semibold text-[#FBF6EC]"
          >
            <Facebook className="h-4 w-4 text-[#E3B341]" />
            Facebook
          </MagneticPill>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 text-xs font-bn">
          {[
            { label: 'অর্ডার ট্র্যাক', href: '/track' },
            { label: 'ডেলিভারি ও রিটার্ন', href: '/delivery-return' },
            { label: 'প্রাইভেসি', href: '/privacy' },
            { label: 'যোগাযোগ', href: '/contact' },
          ].map((l) => (
            <MagneticPill
              key={l.href}
              href={l.href}
              className="kf-glass-pill rounded-full px-4 py-1.5 text-[#FBF6EC]/80 hover:text-[#E3B341]"
            >
              {l.label}
            </MagneticPill>
          ))}
        </div>
      </div>

      {/* Giant subtle background wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none overflow-hidden text-center leading-none"
      >
        <p className="translate-y-[18%] text-[17vw] sm:text-[14vw] font-black tracking-[-0.05em] text-transparent bg-clip-text bg-gradient-to-b from-[#E3B341]/25 via-[#E3B341]/08 to-transparent uppercase">
          KHANDANI
        </p>
      </div>

      {/* Bottom legal & back-to-top bar */}
      <div className="relative z-20 mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-[#E3B341]/15 px-5 py-5 text-[11px] font-bn text-[#FBF6EC]/70">
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[#E3B341]" />
          © 2027 Khandani Foods · Dhaka, Bangladesh
        </span>
        <span className="text-[#E3B341]/90 font-semibold">
          Cash on Delivery · ঢাকার ভিতরে ৳60 / বাইরে ৳120
        </span>
        <MagneticPill
          onClick={scrollToTop}
          ariaLabel="Back to top"
          className="kf-glass-pill flex h-10 w-10 items-center justify-center rounded-full text-[#E3B341]"
        >
          <ArrowUp className="h-4 w-4" />
        </MagneticPill>
      </div>
    </footer>
  );
}
