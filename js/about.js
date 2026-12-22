// Everything the About window shows, plus sharing and installing.
export const VERSION = '1.1.0'; // keep in step with package.json (a unit test checks)
export const SHARE_URL = 'https://aelena.com/acid-arkanoid/';

/** QR code for SHARE_URL (version 3, error level M). Regenerate it if the URL changes. */
export const QR = [
  '#######.#.#..###.##...#######',
  '#.....#...#....#..#.#.#.....#',
  '#.###.#.##.#.#...####.#.###.#',
  '#.###.#.....#..###.#..#.###.#',
  '#.###.#..###...##.#...#.###.#',
  '#.....#.#...###.#.#.#.#.....#',
  '#######.#.#.#.#.#.#.#.#######',
  '.........#####....##.........',
  '#.#...##.#.#.#.##..##..#..#.#',
  '.#..##.####.#...#..##.##...##',
  '#####.#..##.###.####....###.#',
  '.##.#..######.###.#...##.#...',
  '.###.##.#######.#..##.##....#',
  '.......#.#.#.##...###.##...##',
  '..#..##.##.....#..##.####...#',
  '##.#.#.##.####.##..###.##....',
  '......####.###..#...####....#',
  '..#.#...###....#.#.#..##..###',
  '####.######.#####.##....##..#',
  '..###.....##..#.#.#.#.##.....',
  '###.#.##.#.#.####...######.#.',
  '........#..######...#...###.#',
  '#######.#####..#.##.#.#.#...#',
  '#.....#....#.#....###...#..#.',
  '#.###.#..#.###..#..#######.##',
  '#.###.#..#.#...###.###..###.#',
  '#.###.#.######.#.....#..#..##',
  '#.....#.....##.##...#..#.#...',
  '#######.##..#...#...#..###..#',
];

/** Paint the QR with the four-module quiet zone scanners need. */
export function drawQR(canvas, scale = 6) {
  const n = QR.length + 8, g = canvas.getContext('2d');
  canvas.width = canvas.height = n * scale;
  g.fillStyle = '#fff'; g.fillRect(0, 0, n * scale, n * scale);
  g.fillStyle = '#000';
  QR.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') g.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale); }));
}

/**
 * Wire up the About window and the Install button.
 * @param {{ onOpen: () => void, onChange: () => void }} hooks
 */
export function setupAbout({ onOpen, onChange }) {
  const $ = (id) => document.getElementById(id);
  const box = $('about-box');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // iPadOS calls itself a Mac; the touch points give it away.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let prompt = null;

  $('version').textContent = VERSION;
  $('share-url').textContent = SHARE_URL.replace('https://', '');
  $('share-url').href = SHARE_URL;
  $('ios-hint').hidden = !ios || standalone;
  drawQR($('qr'));

  const open = () => { if (!box.open) { onOpen(); box.showModal(); } };
  $('about').onclick = open;
  $('about-close').onclick = $('about-ok').onclick = () => box.close();
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // backdrop

  $('share').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'BRICKMAS.EXE', text: '1986 called. Reality is no longer supported.', url: SHARE_URL });
      else { await navigator.clipboard.writeText(SHARE_URL); $('share').textContent = 'Copied!'; setTimeout(() => { $('share').textContent = 'Share'; }, 1500); }
    } catch { /* cancelled, or no clipboard access: the link is on screen anyway */ }
  };

  // Chrome and Edge hand us the install prompt; iOS has none, so explain instead.
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; onChange(); });
  window.addEventListener('appinstalled', () => { prompt = null; onChange(); });
  $('install').onclick = async () => {
    if (!prompt) return open();
    const p = prompt; prompt = null; // each prompt works only once
    await p.prompt();
    onChange();
  };
  return { isOpen: () => box.open, canInstall: () => !standalone && (ios || !!prompt) };
}
