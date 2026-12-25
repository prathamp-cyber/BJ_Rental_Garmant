/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bj: {
          wine: '#4A2E1F',
          brown: '#4A2E1F',
          'mid-brown': '#6B4A2F',
          tan: '#A07C54',
          beige: '#E6D3B3',
          gold: '#A07C54',
          'gold-dark': '#6B4A2F',
          'gold-light': '#E6D3B3',
          cream: '#FAF4EA',
          ink: '#2B1D14',
        },
        maroon: {
          DEFAULT: '#4A2E1F',
          hover: '#3A2316',
          deep: '#2B1D14',
          light: '#F4E9D6',
          border: '#D5BFA0',
        },
        gold: {
          DEFAULT: '#A07C54',
          dark: '#6B4A2F',
          light: '#E6D3B3',
        },
        ivory: {
          DEFAULT: '#FAF4EA',
          soft: '#EFE3CE',
        },
        cream: '#FAF4EA',
        beige: '#E6D3B3',
        brown: {
          DEFAULT: '#4A2E1F',
          mid: '#6B4A2F',
          dark: '#2B1D14',
        },
        tan: '#A07C54',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#2B1D14',
          muted: '#6B4A2F',
        },
        sand: '#E6D3B3',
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
