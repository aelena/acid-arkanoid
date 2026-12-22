// Original 5x7 bitmap font drawn into an 8x8 character cell, the way 8-bit
// home computers did it. Each glyph is seven 5-bit rows (bit 16 = leftmost).
// `^` is a heart, `~` an arrow and `{` a solid block.
const G = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [1, 1, 1, 1, 17, 17, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [14, 17, 16, 14, 1, 17, 14], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31],
  3: [14, 17, 1, 6, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
  6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 12],
  '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], '!': [4, 4, 4, 4, 4, 0, 4],
  '?': [14, 17, 1, 2, 4, 0, 4], '-': [0, 0, 0, 31, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0],
  '/': [1, 1, 2, 4, 8, 16, 16], ':': [0, 12, 12, 0, 12, 12, 0], "'": [4, 4, 8, 0, 0, 0, 0],
  '"': [10, 10, 0, 0, 0, 0, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
  '=': [0, 0, 31, 0, 31, 0, 0], '*': [0, 21, 14, 31, 14, 21, 0], '<': [2, 4, 8, 16, 8, 4, 2],
  '>': [8, 4, 2, 1, 2, 4, 8], _: [0, 0, 0, 0, 0, 0, 31], '%': [24, 25, 2, 4, 8, 19, 3],
  '#': [10, 10, 31, 10, 31, 10, 10], '[': [14, 8, 8, 8, 8, 8, 14], ']': [14, 2, 2, 2, 2, 2, 14],
  '^': [0, 10, 31, 31, 14, 4, 0], '~': [8, 12, 14, 15, 14, 12, 8], '{': [31, 31, 31, 31, 31, 31, 31],
};

/** Width in canvas pixels of `str` at the given scale. */
export function textWidth(str, scale = 3, bold = true) {
  return String(str).length * (bold ? 8 : 6) * scale;
}

/**
 * Draw pixel text. `bold` doubles every pixel horizontally and uses the full
 * 8px cell (32 columns at scale 3, like a classic 256px-wide display).
 * @param {CanvasRenderingContext2D} g
 * @param {'left'|'center'|'right'} align
 */
export function drawText(g, str, x, y, scale = 3, color = '#fff', align = 'left', bold = true) {
  str = String(str).toUpperCase();
  const adv = (bold ? 8 : 6) * scale;
  if (align === 'center') x -= str.length * adv / 2;
  else if (align === 'right') x -= str.length * adv;
  x = Math.round(x); y = Math.round(y);
  g.fillStyle = color;
  const pw = bold ? scale * 2 : scale;
  for (let i = 0; i < str.length; i++) {
    const rows = G[str[i]];
    if (rows) {
      const ox = x + i * adv + (bold ? scale : 0);
      for (let r = 0; r < 7; r++) {
        const bits = rows[r];
        if (!bits) continue;
        for (let c = 0; c < 5; c++) if (bits & (16 >> c)) g.fillRect(ox + c * scale, y + r * scale, pw, scale);
      }
    }
  }
}

/** Draw a string-mask sprite ('.' = empty). `colors` maps mask chars to fill styles. */
export function drawMask(g, mask, x, y, scale, colors) {
  for (let r = 0; r < mask.length; r++) {
    const row = mask[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      g.fillStyle = colors[ch] || colors['#'];
      g.fillRect(x + c * scale, y + r * scale, scale, scale);
    }
  }
}
