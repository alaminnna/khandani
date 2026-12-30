'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Renderer, Program, Mesh, Triangle, Texture } from 'ogl';
import gsap from 'gsap';
import './MorphSlider.css';

export interface MorphSlideItem {
  image: string;
  alt: string;
}

export interface MorphSliderProps {
  items: MorphSlideItem[];
  intensity?: number;
  aberration?: number;
  drift?: number;
  autoplay?: boolean;
  autoplayDelay?: number;
  loop?: boolean;
  radius?: number;
  showControls?: boolean;
  showIndicators?: boolean;
  onIndexChange?: (index: number) => void;
}

const VERTEX_SHADER = `
  attribute vec2 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uProgress;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uAberration;
  uniform float uDrift;
  uniform vec2 uResolution;
  uniform vec2 uTexASize;
  uniform vec2 uTexBSize;
  varying vec2 vUv;

  vec2 coverUv(vec2 uv, vec2 res, vec2 imgSize) {
    float rRes = res.x / max(res.y, 1.0);
    float rImg = imgSize.x / max(imgSize.y, 1.0);
    vec2 scale = rRes > rImg ? vec2(1.0, rImg / rRes) : vec2(rRes / rImg, 1.0);
    return (uv - 0.5) * scale + 0.5;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 uvA = coverUv(vUv, uResolution, uTexASize);
    vec2 uvB = coverUv(vUv, uResolution, uTexBSize);

    // Subtle organic melt wave
    float wave = noise(vUv * 4.2 + uTime * uDrift * 0.35);
    float p = clamp(uProgress, 0.0, 1.0);
    float edge = smoothstep(0.0, 1.0, p);
    float disp = sin(edge * 3.14159265) * uIntensity * 0.14;

    vec2 dA = vec2(wave - 0.5, (noise(vUv * 3.1 - uTime * 0.2) - 0.5)) * disp * edge;
    vec2 dB = -vec2(wave - 0.5, (noise(vUv * 3.1 + uTime * 0.2) - 0.5)) * disp * (1.0 - edge);

    float ab = sin(edge * 3.14159265) * uAberration * 0.012;

    vec4 colA = vec4(
      texture2D(uTexA, clamp(uvA + dA + vec2(ab, 0.0), 0.002, 0.998)).r,
      texture2D(uTexA, clamp(uvA + dA, 0.002, 0.998)).g,
      texture2D(uTexA, clamp(uvA + dA - vec2(ab, 0.0), 0.002, 0.998)).b,
      1.0
    );

    vec4 colB = vec4(
      texture2D(uTexB, clamp(uvB + dB + vec2(ab, 0.0), 0.002, 0.998)).r,
      texture2D(uTexB, clamp(uvB + dB, 0.002, 0.998)).g,
      texture2D(uTexB, clamp(uvB + dB - vec2(ab, 0.0), 0.002, 0.998)).b,
      1.0
    );

    float mask = smoothstep(wave - 0.25, wave + 0.25, edge * 1.4 - 0.2);
    gl_FragColor = mix(colA, colB, mask);
  }
`;

export function MorphSlider({
  items,
  intensity = 0.45,
  aberration = 0.25,
  drift = 0.3,
  autoplay = true,
  autoplayDelay = 5,
  loop = true,
  radius = 0,
  showControls = true,
  showIndicators = true,
  onIndexChange,
}: MorphSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [useFallback, setUseFallback] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);

  const indexRef = useRef(0);
  const transitioningRef = useRef(false);
  const visibleRef = useRef(true);
  const reducedMotionRef = useRef(false);
  const dragStartX = useRef<number | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const texturesRef = useRef<Array<{ tex: Texture; w: number; h: number }>>([]);
  const programRef = useRef<Program | null>(null);

  const goTo = useCallback(
    (nextRaw: number) => {
      if (items.length <= 1 || transitioningRef.current) return;
      let next = nextRaw;
      if (loop) {
        next = ((nextRaw % items.length) + items.length) % items.length;
      } else {
        next = Math.max(0, Math.min(items.length - 1, nextRaw));
      }
      if (next === indexRef.current) return;

      const prog = programRef.current;
      const fromEntry = texturesRef.current[indexRef.current];
      const toEntry = texturesRef.current[next];

      if (useFallback || reducedMotionRef.current || !prog || !fromEntry || !toEntry) {
        indexRef.current = next;
        setActiveIndex(next);
        onIndexChange?.(next);
        return;
      }

      transitioningRef.current = true;
      setActiveIndex(next);
      onIndexChange?.(next);
      prog.uniforms.uTexA.value = fromEntry.tex;
      prog.uniforms.uTexASize.value = [fromEntry.w, fromEntry.h];
      prog.uniforms.uTexB.value = toEntry.tex;
      prog.uniforms.uTexBSize.value = [toEntry.w, toEntry.h];
      prog.uniforms.uProgress.value = 0;

      gsap.to(prog.uniforms.uProgress, {
        value: 1,
        duration: 1.05,
        ease: 'power2.inOut',
        onComplete: () => {
          indexRef.current = next;
          prog.uniforms.uTexA.value = toEntry.tex;
          prog.uniforms.uTexASize.value = [toEntry.w, toEntry.h];
          prog.uniforms.uProgress.value = 0;
          transitioningRef.current = false;
        },
      });
    },
    [items.length, loop, onIndexChange, useFallback]
  );

  // Initialize WebGL via ogl
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || items.length === 0) return;

    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotionRef.current) {
      setUseFallback(true);
      return;
    }

    let renderer: Renderer | null = null;
    let rafId = 0;
    let disposed = false;

    try {
      const isPhone = window.innerWidth < 768;
      const dpr = Math.min(window.devicePixelRatio || 1, isPhone ? 1.5 : 2);
      renderer = new Renderer({
        canvas,
        alpha: false,
        antialias: false,
        dpr,
        powerPreference: 'high-performance',
      });
      const gl = renderer.gl;
      if (!gl) throw new Error('WebGL unavailable');

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        setUseFallback(true);
      });

      const geometry = new Triangle(gl);
      const blank = new Texture(gl);
      const program = new Program(gl, {
        vertex: VERTEX_SHADER,
        fragment: FRAGMENT_SHADER,
        uniforms: {
          uTexA: { value: blank },
          uTexB: { value: blank },
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uIntensity: { value: intensity },
          uAberration: { value: aberration },
          uDrift: { value: drift },
          uResolution: { value: [container.clientWidth || 1, container.clientHeight || 1] },
          uTexASize: { value: [1600, 900] },
          uTexBSize: { value: [1600, 900] },
        },
      });
      programRef.current = program;
      const mesh = new Mesh(gl, { geometry, program });

      const resize = () => {
        if (!renderer || !container) return;
        const w = container.clientWidth || 1;
        const h = container.clientHeight || 1;
        renderer.setSize(w, h);
        program.uniforms.uResolution.value = [w, h];
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(container);

      // Load textures
      texturesRef.current = items.map((item, idx) => {
        const tex = new Texture(gl, { generateMipmaps: false, minFilter: gl.LINEAR, magFilter: gl.LINEAR });
        const entry = { tex, w: 1600, h: 900 };
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.src = item.image;
        img.onload = () => {
          if (disposed) return;
          tex.image = img;
          entry.w = img.naturalWidth || 1600;
          entry.h = img.naturalHeight || 900;
          if (idx === 0) {
            program.uniforms.uTexA.value = tex;
            program.uniforms.uTexASize.value = [entry.w, entry.h];
            setCanvasReady(true);
          }
          if (idx === 1) {
            program.uniforms.uTexB.value = tex;
            program.uniforms.uTexBSize.value = [entry.w, entry.h];
          }
        };
        img.onerror = () => {
          if (!disposed && idx === 0) setUseFallback(true);
        };
        return entry;
      });

      // Pause when off-screen
      const io = new IntersectionObserver(
        ([entry]) => {
          visibleRef.current = entry.isIntersecting;
        },
        { threshold: 0.05 }
      );
      io.observe(container);

      const onVisibility = () => {
        visibleRef.current = document.visibilityState === 'visible';
      };
      document.addEventListener('visibilitychange', onVisibility);

      const start = performance.now();
      const loopRaf = (now: number) => {
        if (disposed) return;
        rafId = requestAnimationFrame(loopRaf);
        if (!visibleRef.current || !renderer) return;
        program.uniforms.uTime.value = (now - start) * 0.001;
        renderer.render({ scene: mesh });
      };
      rafId = requestAnimationFrame(loopRaf);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener('visibilitychange', onVisibility);
        gsap.killTweensOf(program.uniforms.uProgress);
      };
    } catch {
      setUseFallback(true);
    }
  }, [items, intensity, aberration, drift]);

  // Autoplay
  useEffect(() => {
    if (!autoplay || items.length <= 1 || reducedMotionRef.current) return;
    const id = setInterval(() => {
      if (visibleRef.current && document.visibilityState === 'visible') {
        goTo(indexRef.current + 1);
      }
    }, autoplayDelay * 1000);
    return () => clearInterval(id);
  }, [autoplay, autoplayDelay, items.length, goTo]);

  // Pointer swipe handlers (PC mouse drag)
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('a,button')) return;
    dragStartX.current = e.clientX;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (dragStartX.current === null) return;
    const delta = e.clientX - dragStartX.current;
    dragStartX.current = null;
    if (Math.abs(delta) > 40) {
      goTo(delta < 0 ? indexRef.current + 1 : indexRef.current - 1);
    }
  };

  // Dedicated mobile touch swipe handlers (Android Chrome + iOS Safari)
  const onTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    const t = e.touches[0];
    if (!t) return;
    touchStartX.current = t.clientX;
    touchStartY.current = t.clientY;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const t = e.changedTouches[0];
    const startX = touchStartX.current;
    const startY = touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (!t) return;
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      goTo(dx < 0 ? indexRef.current + 1 : indexRef.current - 1);
    }
  };

  return (
    <div
      ref={containerRef}
      className="morph-slider"
      style={{ borderRadius: radius ? `${radius}px` : undefined }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {useFallback ? (
        <div className="morph-slider-fallback">
          {items.map((item, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={item.image}
              src={item.image}
              alt={item.alt}
              className={`morph-slider-fallback-img ${i === activeIndex ? 'is-active' : ''}`}
            />
          ))}
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="morph-slider-canvas"
          aria-hidden="true"
          style={{
            opacity: canvasReady ? 1 : 0,
            transition: 'opacity 320ms ease-out',
          }}
        />
      )}

      {showControls && items.length > 1 && (
        <>
          <div className="morph-slider-controls morph-slider-controls--prev">
            <button
              type="button"
              className="morph-slider-arrow"
              onClick={() => goTo(activeIndex - 1)}
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          </div>
          <div className="morph-slider-controls morph-slider-controls--next">
            <button
              type="button"
              className="morph-slider-arrow"
              onClick={() => goTo(activeIndex + 1)}
              aria-label="Next slide"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </>
      )}

      {showIndicators && items.length > 1 && (
        <div className="morph-slider-dots" role="tablist" aria-label="Hero slides">
          {items.map((item, i) => (
            <button
              key={item.image}
              type="button"
              role="tab"
              aria-selected={i === activeIndex}
              aria-label={`Slide ${i + 1}`}
              onClick={() => goTo(i)}
              className={`morph-slider-dot ${i === activeIndex ? 'is-active' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default MorphSlider;
