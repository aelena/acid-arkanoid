// Regenerates the home-screen icons in icons/. Run with: npm run icons
// Android masks icons to a circle or squircle, so the art stays in the middle 70%.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const ART = [ // 14 x 14
  'RRRRYYYYGGGGCC', 'RRRRYYYYGGGGCC', '..............', 'YYGGGGCCCCMMMM', 'YYGGGGCCCCMMMM', '..............',
  'GGGGCCCC..RRRR', 'GGGGCCCC..RRRR', '..............', '........WW....', '........WW....', '..............',
  '..RWWWWWWWWR..', '..RWWWWWWWWR..',
];
const INK = { R: '#ff2020', Y: '#ffe000', G: '#00e030', C: '#00e0ff', M: '#ff30ff', W: '#ffffff' };
mkdirSync('icons', { recursive: true });
const browser = await chromium.launch();
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const cells = ART.flatMap((row, y) => [...row].map((c, x) => (INK[c] ? `<rect x="${x + 3}" y="${y + 3}" width="1" height="1" fill="${INK[c]}"/>` : ''))).join('');
  await page.setContent(`<body style="margin:0"><svg style="display:block" width="${size}" height="${size}" viewBox="0 0 20 20" shape-rendering="crispEdges"><rect width="20" height="20" fill="#0000b0"/><rect x="1.5" y="1.5" width="17" height="17" fill="#000"/>${cells}</svg>`);
  await page.screenshot({ path: `icons/icon-${size}.png` });
  await page.close();
}
await browser.close();
