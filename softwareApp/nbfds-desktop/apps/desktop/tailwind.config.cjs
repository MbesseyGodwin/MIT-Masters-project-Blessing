/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#07101f",
          900: "#0b1930",
          800: "#122645",
          700: "#1a365d",
        },
      },
    },
  },
  plugins: [],
};
