/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
    "./lib/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Only for the ClearBill name beside the icon.
        brand: ['"Rethink Sans"', '"Google Sans Flex"', "sans-serif"],
      },
      colors: {
        // Surfaces are separated by shade, not by border lines.
        ink: "#111214",
        surface: "#1C1E21",
        raised: "#2A2D31",
        lifted: "#373B40",
        content: "#FFFFFF",
        muted: "#A9AEB5",
        accent: "#00BFFF", // deepskyblue
        "accent-hover": "#4DD2FF",
        alert: "#E34D16",
        "alert-hover": "#F0632F",
        // #E34D16 is too dark for small text on these backgrounds.
        "alert-text": "#F39271",
      },
    },
  },
  plugins: [],
};
