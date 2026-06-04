/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          dim: 'hsl(var(--primary-dim))',
          foreground: 'hsl(var(--on-primary))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
        },
        surface: {
          DEFAULT: 'hsl(var(--background))',
          container: {
            DEFAULT: 'hsl(var(--surface-container))',
            high: 'hsl(var(--surface-container-high))',
            highest: 'hsl(var(--surface-container-highest))',
          }
        },
        outline: {
          DEFAULT: 'hsl(var(--outline))',
          variant: 'hsl(var(--outline-variant))',
        },
        on: {
          surface: 'hsl(var(--on-surface))',
          'surface-variant': 'hsl(var(--on-surface-variant))',
          primary: 'hsl(var(--on-primary))',
        },
        error: {
          DEFAULT: 'hsl(var(--error))',
          container: 'hsl(var(--error-container))',
        },
        /* Fallbacks for existing standard classes */
        border: 'hsl(var(--outline))',
        input: 'hsl(var(--surface-container))',
        ring: 'hsl(var(--primary))',
        foreground: 'hsl(var(--on-surface))',
        destructive: {
          DEFAULT: 'hsl(var(--error))',
          foreground: 'hsl(var(--on-surface))',
        },
        muted: {
          DEFAULT: 'hsl(var(--surface-container))',
          foreground: 'hsl(var(--on-surface-variant))',
        },
        card: {
          DEFAULT: 'hsl(var(--surface-container-high))',
          foreground: 'hsl(var(--on-surface))',
        },
        popover: {
          DEFAULT: 'hsl(var(--surface-container-highest))',
          foreground: 'hsl(var(--on-surface))',
        },
      },
      boxShadow: {
        DEFAULT: 'none',
        sm: 'none',
        md: 'none',
        lg: 'none',
        xl: 'none',
        '2xl': 'none',
      },
      borderRadius: {
        DEFAULT: '0px',
        md: '0px',
        lg: '0px',
        sm: '0px',
        full: '0px',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['Space Grotesk', 'monospace'],
        technical: ['Space Grotesk', 'monospace'],
      },
    },
  },
  plugins: [],
};
