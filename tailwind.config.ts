import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  future: {
    // Touch devices: `hover:` no longer sticks after a tap. The card lift and
    // the "View details" reveal belong to pointers, not to a finger that has
    // already moved on.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        // UI face — unchanged, every existing surface keeps Inter.
        sans: ['var(--font-sans)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        // Editorial face — reserved for display headlines (hero, section
        // titles, product names on feature bands). Never body copy.
        display: ['var(--font-display)', 'Fraunces', 'Iowan Old Style', 'Palatino Linotype', 'Georgia', 'serif'],
      },
      colors: {
        accent: { DEFAULT: '#2d2b3d', light: '#3d3a50', 50: '#f0eff5', 100: '#d9d8e6', 200: '#b3b1cc' },
        plum: { DEFAULT: '#6b5b73', light: '#8b7e91' },
        sage: { DEFAULT: '#7a8b6f', light: '#95a68a' },
        ivory: { DEFAULT: '#f8f6f3', dark: '#efe9e2' },
        warm: { DEFAULT: '#8b7e74', light: '#a89d94' },
        // 2026 storefront refresh — neutrals for chrome, hairlines and cards.
        ink: { DEFAULT: '#1b1926', soft: '#2d2b3d', muted: '#57536a' },
        paper: '#fbfaf7',
        line: { DEFAULT: '#e9e4dc', strong: '#d9d2c7' },
        // 2026-11-19 commerce chrome (owner: "front design in the Amazon
        // screenshot"). Additive — no existing token changed, so admin
        // surfaces keep rendering identically.
        brand: { DEFAULT: '#f4a63c', deep: '#e08b1c', dark: '#c9761a' },
        forest: { DEFAULT: '#123a2e', deep: '#0c2a21', soft: '#1a4b3b' },
        cream: { DEFAULT: '#fbf5ec', deep: '#f4ebdd' },
        cardline: '#e6e0d6',
        gold: '#cfa25c',
      },
      maxWidth: { content: '1280px', narrow: '800px', prose: '68ch' },
      borderRadius: { '4xl': '1.75rem' },
      boxShadow: {
        hair: '0 1px 0 rgba(27,25,38,0.04)',
        card: '0 1px 2px rgba(27,25,38,0.04), 0 12px 28px -20px rgba(27,25,38,0.28)',
        lift: '0 2px 4px rgba(27,25,38,0.04), 0 24px 48px -24px rgba(27,25,38,0.30)',
        float: '0 30px 60px -30px rgba(27,25,38,0.35)',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(14px)' }, '100%': { opacity: '1', transform: 'none' } },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'progress': { '0%': { transform: 'scaleX(0)' }, '100%': { transform: 'scaleX(1)' } },
      },
      animation: {
        'fade-up': 'fade-up 600ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'fade-in': 'fade-in 400ms ease both',
        'progress': 'progress var(--hero-interval, 5000ms) linear both',
      },
    },
  },
  plugins: [],
};
export default config;
