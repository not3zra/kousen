/* eslint-disable import/no-anonymous-default-export */
export default {
  content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'sans-serif'],
      },
    },
  },
   plugins: [
    'tailwind-scrollbar',
  ],
}

