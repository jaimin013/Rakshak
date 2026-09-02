/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        gov: {
          950: '#070B19', // Darkest Command Navy
          900: '#0B132B', // Header & Sidebar Dark Navy
          850: '#111C38', // Deep Card / Surface
          800: '#1C2942', // Border / Muted Surface
          750: '#233350', // Input & control border
          700: '#2A3C5D', // Soft Muted Blue
          600: '#3A527B',
          500: '#4A6999',
          400: '#6488BE',
          300: '#8EADE0',
          200: '#C2D6F5',
          100: '#E4ECF9',
          50: '#F4F7FC',
        },
        gold: {
          500: '#D4AF37', // Indian Emblem Gold Accent
          600: '#B8901C',
          400: '#E6C453',
        },
        alert: {
          success: '#10B981',
          warning: '#F59E0B',
          danger: '#EF4444',
          info: '#3B82F6',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        'gov-glow': '0 0 15px rgba(212, 175, 55, 0.15)',
        'gov-card': '0 4px 6px -1px rgba(0, 0, 0, 0.4), 0 2px 4px -1px rgba(0, 0, 0, 0.3)',
      }
    },
  },
  plugins: [],
}
