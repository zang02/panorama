/* Конфиг Tailwind CSS 3 для статической сборки css/tailwind.css (tools/vendor.sh).
   Тема — та же, что была во встроенном tailwind.config страниц: шрифт Manrope и цвета ink. */
module.exports = {
  content: {
    relative: true,
    files: ['../index.html', '../admin.html', '../js/**/*.js'],
  },
  theme: {
    extend: {
      fontFamily: { sans: ['Manrope', 'sans-serif'] },
      colors: { ink: { 900: '#0a0f1e', 850: '#111933', 800: '#18213f' } },
    },
  },
};
