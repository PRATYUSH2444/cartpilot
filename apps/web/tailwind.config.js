/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: 'var(--brand)',
        'brand-dark': 'var(--brand-hover)',
        'brand-soft': 'var(--brand-soft)',
        'brand-btn': 'var(--brand-btn-bg)',
        'brand-btn-ink': 'var(--brand-btn-ink)',
        go: 'var(--ok)',
        ask: 'var(--warn)',
        stop: 'var(--danger)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        ink: 'var(--ink)',
        mut: 'var(--mut)',
        line: 'var(--line)',
        bg: 'var(--bg)',
        // Legacy aliases mapped cleanly to neutral CSS tokens
        paper: 'var(--bg)',
        card: 'var(--surface)',
        'card-top': 'var(--surface-2)',
        brd: 'var(--line)',
        'brd-h': 'var(--mut)',
        acc: 'var(--brand)',
        sub: 'var(--mut)',
        ai: {
          DEFAULT: 'var(--ai-accent)',
          soft: 'var(--ai-soft)',
          border: 'var(--ai-border)',
        },
        stone: {
          850: '#18181b',
          750: '#27272a',
        },
      },
      fontFamily: {
        heading: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        body: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        sans: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        mono: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: 'var(--r-lg)',
        bubble: 'var(--r-lg)',
        chip: 'var(--r-full)',
        input: 'var(--r-md)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
      },
    },
  },
  plugins: [],
};
