import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-hind-siliguri)', 'system-ui', 'sans-serif'],
        display: ['var(--font-baloo-da-2)', 'var(--font-hind-siliguri)', 'sans-serif'],
        bn: ['var(--font-hind-siliguri)', 'sans-serif'],
        mono: ['var(--font-space-mono)', 'ui-monospace', 'monospace'],
        'accent-bn': ['"Kobiguru"', 'var(--font-hind-siliguri)', 'serif'],
        'accent-en': ['"Palm Coffee"', 'var(--font-baloo-da-2)', 'cursive'],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        gold: {
          50: '#fdf9ec',
          100: '#f9eecb',
          200: '#f2db93',
          300: '#e9c254',
          400: '#dfa829',
          500: '#c48f14',
          600: '#a36f0d',
          700: '#81520e',
          800: '#6a4212',
          900: '#583714',
        },
        forest: {
          950: '#101812',
          900: '#18241B',
          800: '#213125',
          700: '#2D4232',
        },
      },
    },
  },
  plugins: [],
};

export default config;
