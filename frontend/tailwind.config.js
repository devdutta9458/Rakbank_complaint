/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        z: {
          0:    '#000000',
          50:   '#080808',
          100:  '#0f0f0f',
          150:  '#141414',
          200:  '#1a1a1a',
          300:  '#242424',
          400:  '#2e2e2e',
          500:  '#3d3d3d',
          600:  '#525252',
          700:  '#737373',
          800:  '#a1a1a1',
          900:  '#d4d4d4',
          950:  '#fafafa',
        },
        red: { brand: '#E60021', hover: '#CC001D', muted: 'rgba(230,0,33,0.08)', border: 'rgba(230,0,33,0.18)' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '8px',
        lg:  '12px',
        xl:  '16px',
        '2xl': '20px',
        '3xl': '24px',
      },
      boxShadow: {
        'xs':   '0 1px 2px rgba(0,0,0,0.8)',
        'sm':   '0 2px 4px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)',
        'md':   '0 4px 12px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.04)',
        'lg':   '0 8px 24px rgba(0,0,0,0.9), 0 0 0 1px rgba(255,255,255,0.05)',
        'xl':   '0 16px 48px rgba(0,0,0,1), 0 0 0 1px rgba(255,255,255,0.06)',
        'red':  '0 0 0 1px rgba(230,0,33,0.2), 0 0 20px rgba(230,0,33,0.15)',
        'red-lg': '0 0 40px rgba(230,0,33,0.25), 0 0 0 1px rgba(230,0,33,0.2)',
        'inset': 'inset 0 1px 0 rgba(255,255,255,0.04)',
      },
    },
  },
  plugins: [],
}
