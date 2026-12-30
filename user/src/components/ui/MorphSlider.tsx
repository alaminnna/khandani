'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Renderer, Triangle, Program, Mesh, Texture } from 'ogl';
import { gsap } from 'gsap';

import './MorphSlider.css';

export type MorphTransition = 'melt' | 'ripple' | 'shear' | 'swirl';

export interface MorphSlideItem {
  image: string;
  alt?: string;
  caption?: string;
}

export interface MorphSliderProps {
  items: MorphSlideItem[];
  startIndex?: number;
  transition?: MorphTransition;
  duration?: number;
  ease?: string;
  intensity?: number;
  scale?: number;
  aberration?: number;
  drift?: number;
  autoplay?: boolean;
  autoplayDelay?: number;
  loop?: boolean;
  radius?: number;
  overlayColor?: string;
  showCaptions?: boolean;
  showControls?: boolean;
  showIndicators?: boolean;
  className?: string;
  onIndexChange?: (index: number) => void;
}

const TRANSITIONS: Record<MorphTransition, number> = {
  melt: 0,
  ripple: 1,
  shear: 2,
  swirl: 3,
};

const vertexShader = `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragmentShader = `
precision highp float;

uniform sampler2D tCurrent;
uniform sampler2D tNext;
uniform vec2 uResolution;
uniform vec2 uCurrentSize;
uniform vec2 uNextSize;
uniform float uProgress;
uniform float uDir;
uniform int uMode;
uniform float uIntensity;
uniform float uScale;
uniform float uAberration;
uniform float uDrift;
uniform float uTime;
uniform float uReduce;
uniform vec2 uPointer;
uniform vec3 uOverlay;

varying vec2 vUv;

const float PI = 3.14159265359;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

mat2 rot(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

vec2 coverUV(vec2 uv, vec2 res, vec2 img) {
  float rA = res.x / max(res.y, 1.0);
  float iA = img.x / max(img.y, 1.0);
  vec2 s = vec2(1.0);
  float ratio = rA / max(iA, 0.0001);
  if (ratio > 1.0) {
    s.y = 1.0 / ratio;
  } else {
    s.x = ratio;
  }
  return (uv - 0.5) * s + 0.5;
}

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float env = sin(p * PI);

  vec2 uv = vUv;

  uv += vec2(sin(uTime * 0.25 + uv.y * 4.0), cos(uTime * 0.22 + uv.x * 4.0)) * uDrift * 0.008;
  uv = (uv - 0.5) * (1.0 - uDrift * 0.02 * sin(uTime * 0.4)) + 0.5;

  vec2 uvC = uv;
  vec2 uvN = uv;
  float m = smoothstep(0.0, 1.0, p);

  if (uReduce < 0.5) {
    if (uMode == 3) {
      vec2 c = uv - 0.5;
      float r = length(c);
      float ang = env * uIntensity * 3.5 * (1.0 - r);
      uvC = rot(ang) * c + 0.5;
      uvN = rot(-ang) * c + 0.5;
      m = smoothstep(0.0, 1.0, p);
    } else if (uMode == 1) {
      float d = distance(uv, uPointer);
      float ring = p * 1.6;
      float wave = sin((d - ring) * 30.0) * env;
      vec2 dir = normalize(uv - uPointer + 1e-4);
      vec2 disp = dir * wave * uIntensity * 0.25;
      uvC = uv + disp;
      uvN = uv + disp * 0.6;
      m = 1.0 - smoothstep(ring - 0.03, ring + 0.03, d);
    } else if (uMode == 2) {
      float slices = 14.0;
      float row = floor(uv.y * slices);
      float rnd = hash11(row);
      vec2 disp = vec2((rnd - 0.5) * env * uIntensity * 0.6, 0.0);
      uvC = uv + disp;
      uvN = uv + disp;
      float localX = uDir > 0.0 ? uv.x : 1.0 - uv.x;
      float th = p * 1.5 - 0.25 + (rnd - 0.5) * 0.25;
      m = 1.0 - smoothstep(th - 0.06, th + 0.06, localX);
    } else {
      float nn = fbm(uv * uScale + uTime * 0.03);
      float warp = fbm(uv * uScale * 1.7 - uTime * 0.02);
      vec2 g = vec2(nn, warp) - 0.5;
      uvC = uv + g * uIntensity * 0.5 * p;
      uvN = uv - g * uIntensity * 0.5 * (1.0 - p);
      m = smoothstep(nn - 0.15, nn + 0.15, p);
    }
  }

  vec2 sC = coverUV(uvC, uResolution, uCurrentSize);
  vec2 sN = coverUV(uvN, uResolution, uNextSize);

  float ca = uReduce < 0.5 ? uAberration * env * 0.03 : 0.0;

  vec3 colC = vec3(
    texture2D(tCurrent, clamp(sC + vec2(ca, 0.0), 0.002, 0.998)).r,
    texture2D(tCurrent, clamp(sC, 0.002, 0.998)).g,
    texture2D(tCurrent, clamp(sC - vec2(ca, 0.0), 0.002, 0.998)).b
  );
  vec3 colN = vec3(
    texture2D(tNext, clamp(sN + vec2(ca, 0.0), 0.002, 0.998)).r,
    texture2D(tNext, clamp(sN, 0.002, 0.998)).g,
    texture2D(tNext, clamp(sN - vec2(ca, 0.0), 0.002, 0.998)).b
  );

  vec3 col = mix(colC, colN, m);

  float vig = smoothstep(1.25, 0.25, length(uv - 0.5));
  col = mix(col, uOverlay, (1.0 - vig) * 0.18);

  gl_FragColor = vec4(col, 1.0);
}
`;

function makeFallbackTexture(gl: Renderer['gl']) {
  const size = 4;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 239;
    data[i * 4 + 1] = 231;
    data[i * 4 + 2] = 214;
    data[i * 4 + 3] = 255;
  }
  return new Texture(gl, { image: data, width: size, height: size, generateMipmaps: false });
}

function hexToRgb(hex: string): [number, number, number] {
  let h = (hex || '#000000').replace('#', '');
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

interface EngineOptions {
  transition: MorphTransition;
  duration: number;
  ease: string;
  intensity: number;
  scale: number;
  aberration: number;
  drift: number;
  overlayColor: string;
  loop: boolean;
}

class MorphEngine {
  container: HTMLDivElement;
  items: MorphSlideItem[];
  getOptions: () => EngineOptions;
  onIndexChange: (idx: number) => void;
  onReady: () => void;
  onFail: () => void;
  reducedMotion: boolean;
  current: number;
  pendingTarget: number | null = null;
  animating = false;
  dragging = false;
  dragDir = 0;
  shownIndex: number;
  tween: gsap.core.Tween | null = null;
  renderer: Renderer;
  gl: Renderer['gl'];
  canvas: HTMLCanvasElement;
  geometry: Triangle;
  textures: Texture[];
  sizes: Array<[number, number]>;
  program: Program;
  mesh: Mesh;
  resizeObserver: ResizeObserver;
  raf = 0;
  disposed = false;
  visible = true;
  io: IntersectionObserver;

  constructor(
    container: HTMLDivElement,
    config: {
      items: MorphSlideItem[];
      startIndex: number;
      reducedMotion: boolean;
      getOptions: () => EngineOptions;
      onIndexChange: (idx: number) => void;
      onReady: () => void;
      onFail: () => void;
      dprCap: number;
    }
  ) {
    this.container = container;
    this.items = config.items;
    this.getOptions = config.getOptions;
    this.onIndexChange = config.onIndexChange;
    this.onReady = config.onReady;
    this.onFail = config.onFail;
    this.reducedMotion = config.reducedMotion;

    this.current = Math.max(0, Math.min(config.items.length - 1, config.startIndex));
    this.shownIndex = this.current;

    this.renderer = new Renderer({
      alpha: false,
      antialias: true,
      dpr: Math.min(window.devicePixelRatio || 1, config.dprCap),
    });
    this.gl = this.renderer.gl;
    this.gl.clearColor(0.937, 0.906, 0.839, 1);

    this.canvas = this.gl.canvas;
    this.canvas.className = 'morph-slider-canvas';
    this.canvas.style.opacity = '0';
    this.canvas.style.transition = 'opacity 320ms ease-out';
    container.appendChild(this.canvas);

    this.geometry = new Triangle(this.gl);
    this.textures = this.items.map(() => makeFallbackTexture(this.gl));
    this.sizes = this.items.map(() => [1, 1]);

    const opts = this.getOptions();
    this.program = new Program(this.gl, {
      vertex: vertexShader,
      fragment: fragmentShader,
      uniforms: {
        tCurrent: { value: this.textures[this.current] },
        tNext: { value: this.textures[this.current] },
        uResolution: { value: [1, 1] },
        uCurrentSize: { value: this.sizes[this.current] },
        uNextSize: { value: this.sizes[this.current] },
        uProgress: { value: 0 },
        uDir: { value: 1 },
        uMode: { value: TRANSITIONS[opts.transition] ?? 0 },
        uIntensity: { value: opts.intensity },
        uScale: { value: opts.scale },
        uAberration: { value: opts.aberration },
        uDrift: { value: opts.drift },
        uTime: { value: 0 },
        uReduce: { value: config.reducedMotion ? 1 : 0 },
        uPointer: { value: [0.5, 0.5] },
        uOverlay: { value: hexToRgb(opts.overlayColor) },
      },
    });

    this.mesh = new Mesh(this.gl, { geometry: this.geometry, program: this.program });

    this.canvas.addEventListener('webglcontextlost', this.boundContextLost, false);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.io = new IntersectionObserver(
      ([entry]) => {
        this.visible = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    this.io.observe(container);

    this.loadTextures();
    this.raf = requestAnimationFrame(this.boundLoop);
  }

  boundContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.raf);
    this.onFail();
  };

  loadTextures() {
    this.items.forEach((item, index) => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.src = item.image;
      img.onload = () => {
        if (this.disposed) return;
        const texture = new Texture(this.gl, { generateMipmaps: false });
        texture.image = img;
        this.textures[index] = texture;
        this.sizes[index] = [img.naturalWidth || 1, img.naturalHeight || 1];
        if (index === this.current) {
          this.program.uniforms.tCurrent.value = texture;
          this.program.uniforms.uCurrentSize.value = this.sizes[index];
          this.renderer.render({ scene: this.mesh });
          this.canvas.style.opacity = '1';
          this.onReady();
        }
      };
      img.onerror = () => {
        if (!this.disposed && index === this.current) {
          this.onFail();
        }
      };
    });
  }

  resize() {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    this.renderer.setSize(w, h);
    this.program.uniforms.uResolution.value = [this.gl.canvas.width, this.gl.canvas.height];
    this.renderer.render({ scene: this.mesh });
  }

  syncOptions() {
    const opts = this.getOptions();
    this.program.uniforms.uMode.value = TRANSITIONS[opts.transition] ?? 0;
    this.program.uniforms.uIntensity.value = opts.intensity;
    this.program.uniforms.uScale.value = opts.scale;
    this.program.uniforms.uAberration.value = opts.aberration;
    this.program.uniforms.uDrift.value = opts.drift;
    this.program.uniforms.uOverlay.value = hexToRgb(opts.overlayColor);
  }

  boundLoop = (t: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.boundLoop);
    if (!this.visible) return;
    this.program.uniforms.uTime.value = t * 0.001;
    if (!this.dragging && !this.animating) this.syncOptions();
    this.renderer.render({ scene: this.mesh });
  };

  wrap(i: number) {
    const n = this.items.length;
    return ((i % n) + n) % n;
  }

  prepareTarget(target: number, dir: number) {
    this.program.uniforms.tCurrent.value = this.textures[this.current];
    this.program.uniforms.uCurrentSize.value = this.sizes[this.current];
    this.program.uniforms.tNext.value = this.textures[target];
    this.program.uniforms.uNextSize.value = this.sizes[target];
    this.program.uniforms.uDir.value = dir;
  }

  goToIndex(targetRaw: number) {
    if (this.animating || this.dragging || this.items.length < 2) return;
    const opts = this.getOptions();
    const target = opts.loop
      ? this.wrap(targetRaw)
      : Math.max(0, Math.min(this.items.length - 1, targetRaw));
    if (target === this.current) return;
    const dir = target > this.current ? 1 : -1;
    this.syncOptions();
    this.prepareTarget(target, dir);
    this.animating = true;
    this.announce(target);
    const duration = this.reducedMotion ? Math.min(opts.duration, 0.4) : opts.duration;
    this.tween = gsap.fromTo(
      this.program.uniforms.uProgress,
      { value: 0 },
      {
        value: 1,
        duration,
        ease: opts.ease,
        onComplete: () => this.commit(target),
      }
    );
  }

  goTo(dir: number) {
    if (this.animating || this.dragging || this.items.length < 2) return;
    const opts = this.getOptions();
    if (!opts.loop) {
      const raw = this.current + dir;
      if (raw < 0 || raw > this.items.length - 1) return;
    }
    const target = this.wrap(this.current + dir);
    this.syncOptions();
    this.prepareTarget(target, dir);
    this.animating = true;
    this.pendingTarget = target;
    this.announce(target);
    const duration = this.reducedMotion ? Math.min(opts.duration, 0.4) : opts.duration;
    this.tween = gsap.fromTo(
      this.program.uniforms.uProgress,
      { value: 0 },
      {
        value: 1,
        duration,
        ease: opts.ease,
        onComplete: () => this.commit(target),
      }
    );
  }

  announce(index: number) {
    if (index === this.shownIndex) return;
    this.shownIndex = index;
    this.onIndexChange(index);
  }

  commit(target: number) {
    this.current = target;
    this.pendingTarget = null;
    this.program.uniforms.tCurrent.value = this.textures[target];
    this.program.uniforms.uCurrentSize.value = this.sizes[target];
    this.program.uniforms.uProgress.value = 0;
    this.animating = false;
    this.tween = null;
    this.announce(target);
  }

  next() {
    this.goTo(1);
  }

  prev() {
    this.goTo(-1);
  }

  setPointer(x: number, y: number) {
    this.program.uniforms.uPointer.value = [x, y];
  }

  beginDrag() {
    if (this.items.length < 2) return false;
    // Settle any in-flight transition cleanly so it never snaps backward on the next touch
    if (this.tween) {
      this.tween.kill();
      this.tween = null;
      if (this.pendingTarget !== null && this.program.uniforms.uProgress.value >= 0.45) {
        this.commit(this.pendingTarget);
      } else {
        this.pendingTarget = null;
        this.program.uniforms.uProgress.value = 0;
        this.animating = false;
      }
    } else if (this.animating) {
      this.animating = false;
      this.pendingTarget = null;
      this.program.uniforms.uProgress.value = 0;
    }
    this.dragging = true;
    this.dragDir = 0;
    this.syncOptions();
    return true;
  }

  drag(ndx: number) {
    if (!this.dragging) return;
    const opts = this.getOptions();

    // Lock drag direction once past tiny jitter deadzone — never flip prev/next mid-swipe
    if (this.dragDir === 0) {
      if (Math.abs(ndx) < 0.015) return;
      const dir = ndx < 0 ? 1 : -1;
      if (!opts.loop) {
        const raw = this.current + dir;
        if (raw < 0 || raw > this.items.length - 1) {
          this.program.uniforms.uProgress.value = 0;
          return;
        }
      }
      this.dragDir = dir;
      const target = this.wrap(this.current + dir);
      this.pendingTarget = target;
      this.prepareTarget(target, dir);
    }

    // Clamp to 0 if user drags back past start in the opposite direction (no opposite-slide flash!)
    const signed = this.dragDir === 1 ? -ndx : ndx;
    const progress = Math.max(0, Math.min(signed, 1));
    this.program.uniforms.uProgress.value = progress;
  }

  endDrag() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.tween) {
      this.tween.kill();
      this.tween = null;
    }
    const p = this.program.uniforms.uProgress.value;
    if (this.dragDir === 0) {
      this.pendingTarget = null;
      this.program.uniforms.uProgress.value = 0;
      this.animating = false;
      return;
    }
    const dir = this.dragDir;
    this.dragDir = 0;
    const target = this.wrap(this.current + dir);
    const shouldAdvance = p > 0.25;
    const duration = this.reducedMotion ? 0.3 : 0.45;
    this.animating = true;
    if (shouldAdvance) {
      this.pendingTarget = target;
      this.announce(target);
      this.tween = gsap.to(this.program.uniforms.uProgress, {
        value: 1,
        duration,
        ease: 'power2.out',
        onComplete: () => this.commit(target),
      });
    } else {
      this.pendingTarget = null;
      this.announce(this.current);
      this.tween = gsap.to(this.program.uniforms.uProgress, {
        value: 0,
        duration: this.reducedMotion ? 0.25 : 0.35,
        ease: 'power2.out',
        onComplete: () => {
          this.animating = false;
          this.tween = null;
        },
      });
    }
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.tween) this.tween.kill();
    this.resizeObserver.disconnect();
    this.io.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.boundContextLost);
    this.textures.forEach((tex) => {
      if (tex && tex.texture) this.gl.deleteTexture(tex.texture);
    });
    if (this.program && this.program.program) this.gl.deleteProgram(this.program.program);
    const ext = this.gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
}

export default function MorphSlider({
  items,
  startIndex = 0,
  transition = 'melt',
  duration = 1.1,
  ease = 'power2.inOut',
  intensity = 0.55,
  scale = 2.4,
  aberration = 0.35,
  drift = 0.4,
  autoplay = false,
  autoplayDelay = 4,
  loop = true,
  radius = 16,
  overlayColor = '#000000',
  showCaptions = true,
  showControls = true,
  showIndicators = true,
  className = '',
  onIndexChange,
}: MorphSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MorphEngine | null>(null);
  const [index, setIndex] = useState(startIndex);
  const [hovering, setHovering] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  const optsRef = useRef<EngineOptions>({
    transition,
    duration,
    ease,
    intensity,
    scale,
    aberration,
    drift,
    overlayColor,
    loop,
  });
  optsRef.current = {
    transition,
    duration,
    ease,
    intensity,
    scale,
    aberration,
    drift,
    overlayColor,
    loop,
  };

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;

  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    if (!containerRef.current || items.length === 0) return undefined;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setUseFallback(true);
      return undefined;
    }

    try {
      const engine = new MorphEngine(containerRef.current, {
        items,
        startIndex,
        reducedMotion,
        dprCap: window.innerWidth < 768 ? 1.5 : 2,
        getOptions: () => optsRef.current,
        onIndexChange: (next) => {
          setIndex(next);
          onIndexChangeRef.current?.(next);
        },
        onReady: () => {},
        onFail: () => setUseFallback(true),
      });
      engineRef.current = engine;
      setIndex(startIndex);

      return () => {
        engine.destroy();
        engineRef.current = null;
      };
    } catch {
      setUseFallback(true);
      return undefined;
    }
  }, [items, startIndex]);

  const goFallback = useCallback(
    (nextRaw: number) => {
      const n = items.length;
      if (n < 2) return;
      const next = loop ? ((nextRaw % n) + n) % n : Math.max(0, Math.min(n - 1, nextRaw));
      setIndex(next);
      onIndexChangeRef.current?.(next);
    },
    [items.length, loop]
  );

  const handleNext = useCallback(() => {
    if (useFallback) goFallback(index + 1);
    else engineRef.current?.next();
  }, [useFallback, goFallback, index]);

  const handlePrev = useCallback(() => {
    if (useFallback) goFallback(index - 1);
    else engineRef.current?.prev();
  }, [useFallback, goFallback, index]);

  useEffect(() => {
    if (!autoplay || hovering || items.length < 2) return undefined;
    const id = setTimeout(handleNext, Math.max(autoplayDelay, 1) * 1000);
    return () => clearTimeout(id);
  }, [autoplay, autoplayDelay, hovering, index, handleNext, items.length]);

  // PC Pointer drag-to-scrub + Mobile Touch swipe (flick-aware, never tears down mid-drag!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let startTime = 0;
    let width = 1;
    let active = false;
    let lockedAxis: 'x' | 'y' | null = null;

    const finishDrag = () => {
      const dx = lastX - startX;

      if (useFallback) {
        if (Math.abs(dx) > 36) {
          goFallback(dx < 0 ? indexRef.current + 1 : indexRef.current - 1);
        }
      } else if (active) {
        active = false;
        engineRef.current?.endDrag();
      }
      lockedAxis = null;
      active = false;
    };

    // Mouse / Pen drag
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if ((e.target as HTMLElement).closest('button,a')) return;
      const rect = el.getBoundingClientRect();
      width = rect.width || 1;
      startX = e.clientX;
      lastX = e.clientX;
      startTime = performance.now();
      engineRef.current?.setPointer((e.clientX - rect.left) / rect.width, 1 - (e.clientY - rect.top) / rect.height);
      active = engineRef.current?.beginDrag() ?? false;
      if (active) {
        try {
          el.setPointerCapture(e.pointerId);
        } catch {}
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!active || e.pointerType === 'touch') return;
      lastX = e.clientX;
      engineRef.current?.drag((e.clientX - startX) / width);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!active || e.pointerType === 'touch') return;
      lastX = e.clientX;
      finishDrag();
    };

    // Dedicated Touch events (iOS Safari + Android Chrome)
    const onTouchStart = (e: TouchEvent) => {
      if ((e.target as HTMLElement).closest('button,a')) return;
      const t = e.touches[0];
      if (!t) return;
      const rect = el.getBoundingClientRect();
      width = rect.width || 1;
      startX = t.clientX;
      lastX = t.clientX;
      startY = t.clientY;
      startTime = performance.now();
      lockedAxis = null;
      active = false;
      engineRef.current?.setPointer((t.clientX - rect.left) / rect.width, 1 - (t.clientY - rect.top) / rect.height);
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      lastX = t.clientX;
      if (!lockedAxis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (lockedAxis === 'x' && !useFallback) {
          active = engineRef.current?.beginDrag() ?? false;
        }
      }
      if (lockedAxis === 'x') {
        if (e.cancelable) e.preventDefault();
        if (active && !useFallback) {
          engineRef.current?.drag(dx / width);
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (t) lastX = t.clientX;
      if (lockedAxis === 'x' || active) {
        finishDrag();
      } else {
        lockedAxis = null;
      }
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [useFallback, goFallback]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    },
    [handleNext, handlePrev]
  );

  const hasCaptions = items.some((item) => item.caption);

  return (
    <div
      className={`morph-slider ${className}`.trim()}
      style={
        {
          borderRadius: `${radius}px`,
          '--ms-swap': `${(duration * 0.66).toFixed(3)}s`,
          '--ms-dot': `${(duration * 0.45).toFixed(3)}s`,
        } as React.CSSProperties
      }
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div
        ref={containerRef}
        className="morph-slider-stage"
        role="group"
        aria-roledescription="carousel"
        aria-label="Image morph slider"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        {useFallback &&
          items.map((item, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${item.image}-${i}`}
              src={item.image}
              alt={item.alt || item.caption || `Slide ${i + 1}`}
              className={`morph-slider-fallback-img ${i === index ? 'is-active' : ''}`}
            />
          ))}
      </div>

      {showCaptions && hasCaptions && (
        <div className="morph-slider-caption" aria-live="polite">
          {items.map((item, i) =>
            item.caption ? (
              <span
                key={i}
                aria-hidden={i === index ? undefined : true}
                className={`morph-slider-caption-text ${i === index ? 'is-active' : ''}`}
              >
                {item.caption}
              </span>
            ) : null
          )}
        </div>
      )}

      {showControls && items.length > 1 && (
        <div className="morph-slider-controls">
          <button type="button" className="morph-slider-btn" aria-label="Previous slide" onClick={handlePrev}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M15 5l-7 7 7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button type="button" className="morph-slider-btn" aria-label="Next slide" onClick={handleNext}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M9 5l7 7-7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}

      {showIndicators && items.length > 1 && (
        <div className="morph-slider-indicators" role="tablist" aria-label="Slides">
          {items.map((_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Go to slide ${i + 1}`}
              className={`morph-slider-dot ${i === index ? 'is-active' : ''}`}
              onClick={() => {
                if (i === index) return;
                if (useFallback) goFallback(i);
                else engineRef.current?.goToIndex(i);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
