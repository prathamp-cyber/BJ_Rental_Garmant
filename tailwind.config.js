/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: '#FAF4EA',
        white: '#FFFFFF',
        surface: '#FFFFFF',
        beige: '#E6D3B3',
        brown: {
          DEFAULT: '#4A2E1F',
          mid: '#6B4A2F',
          hover: '#6B4A2F',
        },
        ink: {
          DEFAULT: '#2B1D14',
          muted: '#6B4A2F',
        },
        tan: '#A07C54',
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
