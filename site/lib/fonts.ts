import localFont from "next/font/local";

export const inter = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--f-inter",
  display: "swap",
});

export const cabin = localFont({
  src: "../node_modules/@fontsource/cabin/files/cabin-latin-700-normal.woff2",
  weight: "700",
  variable: "--f-cabin",
  display: "swap",
});

/* One face for each example business. They load when their screen first appears. */

const shoulders = localFont({
  src: "../node_modules/@fontsource/big-shoulders/files/big-shoulders-latin-800-normal.woff2",
  weight: "800",
  variable: "--f-bike-shop",
  preload: false,
});
const caprasimo = localFont({
  src: "../node_modules/@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2",
  weight: "400",
  variable: "--f-bakery",
  preload: false,
});
const bodoni = localFont({
  src: "../node_modules/@fontsource/bodoni-moda/files/bodoni-moda-latin-600-italic.woff2",
  weight: "600",
  style: "italic",
  variable: "--f-florist",
  preload: false,
});
const fredoka = localFont({
  src: "../node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2",
  weight: "600",
  variable: "--f-cleaning",
  preload: false,
});
const shrikhand = localFont({
  src: "../node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2",
  weight: "400",
  variable: "--f-surf-school",
  preload: false,
});
const dela = localFont({
  src: "../node_modules/@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2",
  weight: "400",
  variable: "--f-moving",
  preload: false,
});

export const screenFonts = [shoulders, caprasimo, bodoni, fredoka, shrikhand, dela]
  .map((font) => font.variable)
  .join(" ");
