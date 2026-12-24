import bjColors from './assets/BJ-Rental-brand-kit/colors/tailwind-colors.js'

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ...bjColors,
        maroon: {
          DEFAULT: bjColors.bj.wine,
          hover: '#610C1B',
          deep: '#4A0814',
          light: '#F7E9EC',
          border: '#E5C4CA',
        },
        gold: {
          DEFAULT: bjColors.bj.gold,
          dark: bjColors.bj['gold-dark'],
          light: bjColors.bj['gold-light'],
        },
        ivory: {
          DEFAULT: bjColors.bj.cream,
          soft: '#F3E6D3',
        },
        surface: '#FFFFFF',
        ink: {
          DEFAULT: bjColors.bj.ink,
          muted: '#665448',
        },
        sand: '#E4D4BB',
      },
      fontFamily: {
        brand: ['"Cinzel"', 'Georgia', 'serif'],
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        script: ['"Great Vibes"', 'cursive'],
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
}
