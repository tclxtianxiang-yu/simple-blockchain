/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: require('tailwindcss/colors').slate,
        'sb-bg': '#050814',
        'sb-card': '#111827',
        'sb-border': 'rgba(148, 163, 184, 0.2)',
        'sb-accent': '#8b5cf6',
        'sb-accent-2': '#22d3ee',
      },
      fontFamily: {
        display: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 25px 65px rgba(15, 118, 255, 0.25)',
      },
    },
  },
  plugins: [],
}
