import type { Config } from 'tailwindcss'

/**
 * Theme colors are CSS variables (runtime theme switch), which Tailwind 3
 * cannot split into channels — so opacity modifiers like `bg-hextech-green/20`
 * were silently dropped (no CSS generated). color-mix keeps the variable and
 * applies the modifier; without a modifier <alpha-value> is 1 (= the color).
 */
const c = (v: string) => `color-mix(in srgb, var(${v}) calc(<alpha-value> * 100%), transparent)`

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}', './index.html'],
  theme: {
    extend: {
      // 07/12 (user: « arrête de niquer le foutu layering »): ONE layer scale for the whole app. Use these names, never a
      // raw z-[n]. In-page layers stay below `dock`; floating layers above it, in this order.
      zIndex: {
        raised: '10',   // a card lifted over its neighbours (hover, drag), the grid's now-marker
        sticky: '20',   // sticky headers and columns inside a scroll area
        dock: '30',     // the notice dock and the app's own bars
        overlay: '40',  // a dialog's backdrop
        modal: '50',    // dialogs and side sheets
        dropdown: '60', // menus, selects, pickers anchored to a control (above a dialog they open from)
        popover: '65',  // popovers opened by the user (roles picker, legend…)
        toast: '80',    // transient toasts (they live in the dock on desktop)
        tour: '85',     // the guided tour (src/components/Tour): above every page layer and toast, below tooltips
        tooltip: '90',  // tooltips, always on top
      },
      colors: {
        // Every hextech.* slot (and the shadcn-style aliases below) reads a
        // CSS custom property instead of a literal hex, so a `data-theme`
        // attribute switch (src/lib/theme.ts, index.css) re-colors the
        // whole app without a rebuild. See index.css for the actual values
        // per theme.
        hextech: {
          black: c('--hextech-black'),
          dark: c('--hextech-dark'),
          elevated: c('--hextech-elevated'),
          panel: c('--hextech-panel'),
          border: c('--hextech-border'),
          'border-dim': c('--hextech-border-dim'),
          // Outline of form controls (3:1, see src/index.css).
          'border-field': c('--hextech-border-field'),
          cyan: c('--hextech-cyan'),
          teal: c('--hextech-teal'),
          gold: c('--hextech-gold'),
          'gold-bright': c('--hextech-gold-bright'),
          red: c('--hextech-red'),
          green: c('--hextech-green'),
          text: c('--hextech-text'),
          'text-bright': c('--hextech-text-bright'),
          'text-dim': c('--hextech-text-dim'),
          blue: c('--hextech-blue'),
          'blue-bright': c('--hextech-blue-bright'),
        },
        // Design system v2 (src/index.css, docs/design/refonte-ui/TOKENS.md): the names new code uses.
        ground: c('--ground'),
        surface: c('--surface'),
        raised: c('--raised'),
        sidebar: { DEFAULT: c('--sidebar-bg'), hover: c('--sidebar-hover'), active: c('--sidebar-active'), 'active-text': c('--sidebar-active-text') },
        link: c('--link'),
        divider: c('--divider'),
        rule: c('--rule'),
        'rule-strong': c('--rule-strong'),
        field: c('--field'),
        ink: { DEFAULT: c('--text'), low: c('--text-low'), hi: c('--text-hi') },
        brand: { DEFAULT: c('--accent'), on: c('--on-accent') },
        fatale: c('--fatale'),
        grave: c('--grave'),
        win: c('--win'),
        side: c('--blue'),
        behind: c('--behind'),
        // Categorical series per theme (themeV3.seriesColors, B-2): chart series and calendar kinds.
        series: { gold: c('--series-gold'), teal: c('--series-teal'), violet: c('--series-violet'), rose: c('--series-rose'), cyan: c('--series-cyan'), orange: c('--series-orange') },
        // Win-rate scale, fixed across themes (src/index.css, docs/DESIGN_STATE.md § 9).
        wr: {
          high: c('--wr-high'),
          mid: c('--wr-mid'),
          low: c('--wr-low'),
          bad: c('--wr-bad'),
        },
        background: c('--hextech-black'),
        foreground: c('--hextech-gold-bright'),
        card: {
          DEFAULT: c('--hextech-dark'),
          foreground: c('--hextech-text'),
        },
        primary: {
          DEFAULT: c('--hextech-gold'),
          foreground: c('--hextech-black'),
        },
        secondary: {
          DEFAULT: c('--hextech-cyan'),
          foreground: c('--hextech-black'),
        },
        accent: {
          DEFAULT: c('--hextech-teal'),
          foreground: c('--hextech-gold-bright'),
        },
        destructive: {
          DEFAULT: c('--hextech-red'),
          // Ink on red: gold-bright only reached 3.1:1 (white 3.9:1).
          foreground: c('--hextech-black'),
        },
        muted: {
          DEFAULT: c('--hextech-elevated'),
          foreground: c('--hextech-text'),
        },
        border: c('--hextech-border'),
        input: c('--hextech-elevated'),
        ring: c('--hextech-gold'),
      },
      // Sofia Sans only (V3): Condensed for titles and scores. `font-mono` is kept as an alias of the body face (tabular
      // figures, src/index.css) so the screens not yet redone keep rendering.
      fontFamily: {
        sans: ['"Sofia Sans"', 'system-ui', 'sans-serif'],
        display: ['"Sofia Sans Condensed"', '"Sofia Sans"', '"Arial Narrow"', 'sans-serif'],
        condensed: ['"Sofia Sans Condensed"', '"Sofia Sans"', '"Arial Narrow"', 'sans-serif'],
        mono: ['"Sofia Sans"', 'system-ui', 'sans-serif'],
        logo: ['"Big Shoulders Display"', '"Arial Narrow"', 'sans-serif'],
      },
      // V4: 6 px for surfaces and controls, 4 px for chips and kbd, full for avatars.
      borderRadius: {
        '3xl': '6px',
        '2xl': '6px',
        xl: '6px',
        lg: '6px',
        md: '6px',
        DEFAULT: '4px',
        sm: '4px',
      },
      // One elevation (menus, pop-overs, toasts); everything else is told apart by value, not shadow.
      boxShadow: {
        sm: 'none',
        DEFAULT: 'none',
        md: 'none',
        lg: '0 8px 24px rgb(0 0 0 / 0.45)',
        xl: '0 8px 24px rgb(0 0 0 / 0.45)',
        '2xl': '0 8px 24px rgb(0 0 0 / 0.45)',
        menu: '0 8px 24px rgb(0 0 0 / 0.45)',
      },
      // V5 durations and curves.
      transitionDuration: { 0: '0ms', 1: '100ms', 2: '180ms', 3: '240ms', 4: '400ms' },
      transitionTimingFunction: { out: 'cubic-bezier(0.23, 1, 0.32, 1)', 'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)' },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-in': {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'translateX(0)' },
        },
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 8px rgba(212, 162, 76, 0.3)' },
          '50%': { boxShadow: '0 0 20px rgba(212, 162, 76, 0.6)' },
        },
        'xp-fill': {
          from: { width: '0%' },
          to: { width: 'var(--xp-width)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 100ms ease-out',
        'slide-in': 'slide-in 0.3s ease-out',
        'glow-pulse': 'none',
        'xp-fill': 'xp-fill 1s ease-out forwards',
      },
    },
  },
  plugins: [],
}

export default config
