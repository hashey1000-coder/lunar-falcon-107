/**
 * One-off generator for the static icon files Next.js serves from src/app:
 *   favicon.ico (16/32/48, PNG-in-ICO), apple-icon.png (180, no transparency)
 *   and opengraph-image.png (1200x630, the default share card).
 * Re-run after changing the logo: node scripts/make-icons.mjs
 */
import fs from "fs";
import sharp from "sharp";

const BRAND = "#5b21b6";
const ACCENT = "#f59e0b";
const PAPER = "#faf8f5";
const INK = "#1a1530";

const logo = (rx) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="${rx}" fill="${BRAND}"/><circle cx="16" cy="16" r="9" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M16 10.5V16l3.5 2.5" fill="none" stroke="${ACCENT}" stroke-width="2.5" stroke-linecap="round"/></svg>`;

async function png(svg, size) {
  return sharp(Buffer.from(svg), { density: 72 * Math.ceil(size / 32) * 2 })
    .resize(size, size)
    .png()
    .toBuffer();
}

// favicon.ico: ICONDIR + one ICONDIRENTRY per size, each image a PNG.
async function ico(sizes) {
  const imgs = await Promise.all(sizes.map((s) => png(logo(9), s)));
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(imgs.length, 4);
  let offset = head.length;
  imgs.forEach((img, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(sizes[i] % 256, e);
    head.writeUInt8(sizes[i] % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(img.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += img.length;
  });
  return Buffer.concat([head, ...imgs]);
}

const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <rect x="0" y="0" width="1200" height="14" fill="${BRAND}"/>
  <g transform="translate(90 110) scale(3.4)">
    <rect width="32" height="32" rx="9" fill="${BRAND}"/>
    <circle cx="16" cy="16" r="9" fill="none" stroke="#fff" stroke-width="2.5"/>
    <path d="M16 10.5V16l3.5 2.5" fill="none" stroke="${ACCENT}" stroke-width="2.5" stroke-linecap="round"/>
  </g>
  <text x="225" y="187" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="64" font-weight="800" fill="${INK}">UrgentWaits</text>
  <text x="90" y="345" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="70" font-weight="800" fill="${INK}">Live urgent care wait times</text>
  <text x="90" y="430" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="70" font-weight="800" fill="${BRAND}">near you</text>
  <text x="90" y="535" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="32" fill="#5a5470">2,000+ clinics across the US, as published by the clinics themselves</text>
  <text x="1110" y="595" text-anchor="end" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="28" font-weight="700" fill="${BRAND}">urgentwaits.com</text>
</svg>`;

fs.writeFileSync("src/app/favicon.ico", await ico([16, 32, 48]));
fs.writeFileSync("src/app/apple-icon.png", await png(logo(0), 180));
fs.writeFileSync("src/app/opengraph-image.png", await sharp(Buffer.from(og)).png().toBuffer());
fs.writeFileSync("src/app/opengraph-image.alt.txt", "UrgentWaits: live urgent care wait times near you");
console.log("wrote favicon.ico, apple-icon.png, opengraph-image.png");
