const test = require('node:test');
const assert = require('node:assert');
const { QUADRANT_COLOURS, BACKGROUNDS } = require('../scripts/build');

// How colours look with each kind of colour blindness at full strength, as matrices on linear RGB (Machado, Oliveira and
// Fernandes, 2009).
const VISION = {
  full: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
// The least difference allowed between two colours, as 100 × their distance in OKLab.
const LEAST = { full: 15, protanopia: 8, deuteranopia: 8, tritanopia: 8 };

const linear = (hex) => (hex.length === 4 ? [...hex.slice(1)].map((c) => c + c) : hex.slice(1).match(/../g))
  .map((c) => parseInt(c, 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const times = (matrix, v) => matrix.map((r) => r.reduce((sum, x, i) => sum + x * v[i], 0));

function oklab(rgb) {
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], rgb).map(Math.cbrt);
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms);
}

function difference(a, b, vision) {
  const [p, q] = [a, b].map((c) => oklab(times(VISION[vision], linear(c)).map((v) => Math.max(0, Math.min(1, v)))));
  return 100 * Math.hypot(...p.map((v, i) => v - q[i]));
}

function contrast(a, b) {
  const [x, y] = [a, b].map((c) => times([[0.2126, 0.7152, 0.0722]], linear(c))[0] + 0.05);
  return Math.max(x, y) / Math.min(x, y);
}

test('the check catches colours that look alike with colour blindness', () => {
  // The blue and purple once used for Alpha and extra-dimensional.
  assert.ok(difference('#3b82f6', '#8b5cf6', 'deuteranopia') < 2);
  assert.ok(Math.abs(difference('#000000', '#ffffff', 'full') - 100) < 0.1);
});

for (const vision of Object.keys(VISION)) {
  test(`quadrant colours can be told apart with ${vision === 'full' ? 'full colour vision' : vision}`, () => {
    const all = Object.entries(QUADRANT_COLOURS);
    all.forEach(([p, a], i) => all.slice(i + 1).forEach(([q, b]) => {
      const d = difference(a, b, vision);
      assert.ok(d >= LEAST[vision], `${p} and ${q} differ by ${d.toFixed(1)}, under ${LEAST[vision]}`);
    }));
  });
}

test('quadrant colours stand out on both backgrounds', () => {
  for (const [theme, background] of Object.entries(BACKGROUNDS)) for (const [q, colour] of Object.entries(QUADRANT_COLOURS)) {
    assert.ok(contrast(colour, background) >= 3, `${q} on ${theme}: ${contrast(colour, background).toFixed(2)}`);
  }
});
