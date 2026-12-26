// Shared Character Customization ("Karakterim"), Exact 6 Team Kits (formalar.jpeg),
// Clash Prevention, Procedural Kit Textures, Mini Thumbnails & 3D Toy Character Builder

export const HAIR_STYLES = [
  { id: 'none', label: 'Yok / Kel' },
  { id: 'short', label: 'Kısa Düz' },
  { id: 'spiky', label: 'Dikenli' },
  { id: 'curly', label: 'Kıvırcık' },
  { id: 'ponytail', label: 'At Kuyruğu' },
  { id: 'headband', label: 'Saç Bandı' },
  { id: 'cap', label: 'Şapka' },
];

export const GLASSES_STYLES = [
  { id: 'none', label: 'Yok' },
  { id: 'classic', label: 'Klasik' },
  { id: 'sunglasses', label: 'Güneş Gözlüğü' },
];

export const HAIR_COLORS = [
  { hex: '#1c1f26', label: 'Siyah' },
  { hex: '#4a2e1b', label: 'Koyu Kahve' },
  { hex: '#8b5a2b', label: 'Açık Kahve' },
  { hex: '#e6c25a', label: 'Sarı' },
  { hex: '#c9592b', label: 'Kızıl' },
  { hex: '#e2e8f0', label: 'Gümüş' },
  { hex: '#131b38', label: 'Gece Mavisi' },
  { hex: '#c82838', label: 'Kırmızı' },
];

export const SKIN_COLORS = [
  { hex: '#fde2c8', label: 'Çok Açık' },
  { hex: '#f5cfa8', label: 'Açık' },
  { hex: '#e0ac7e', label: 'Buğday' },
  { hex: '#c28455', label: 'Bronz' },
  { hex: '#8d5524', label: 'Esmer' },
  { hex: '#5c3820', label: 'Koyu' },
];

export const BOOT_COLORS = [
  { hex: '#1b1f28', label: 'Siyah' },
  { hex: '#f8fafc', label: 'Beyaz' },
  { hex: '#39e75f', label: 'Neon Yeşil' },
  { hex: '#2589ff', label: 'Elektrik Mavi' },
  { hex: '#e63946', label: 'Kırmızı' },
  { hex: '#eab308', label: 'Altın' },
  { hex: '#f97316', label: 'Turuncu' },
  { hex: '#9333ea', label: 'Mor' },
];

export const DEFAULT_APPEARANCE = {
  hairStyle: 'short',
  hairColor: '#1c1f26',
  skinColor: '#f5cfa8',
  bootColor: '#1b1f28',
  glasses: 'none',
  jerseyNumber: 10,
};

const VALID_HAIR = new Set(HAIR_STYLES.map((s) => s.id));
const VALID_GLASSES = new Set(GLASSES_STYLES.map((s) => s.id));
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeAppearance(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hairStyle = VALID_HAIR.has(src.hairStyle) ? src.hairStyle : DEFAULT_APPEARANCE.hairStyle;
  const hairColor = typeof src.hairColor === 'string' && HEX_RE.test(src.hairColor) ? src.hairColor : DEFAULT_APPEARANCE.hairColor;
  const skinColor = typeof src.skinColor === 'string' && HEX_RE.test(src.skinColor) ? src.skinColor : DEFAULT_APPEARANCE.skinColor;
  const bootColor = typeof src.bootColor === 'string' && HEX_RE.test(src.bootColor) ? src.bootColor : DEFAULT_APPEARANCE.bootColor;
  const glasses = VALID_GLASSES.has(src.glasses) ? src.glasses : DEFAULT_APPEARANCE.glasses;
  const num = Math.round(Number(src.jerseyNumber));
  const jerseyNumber = Number.isFinite(num) ? Math.max(1, Math.min(99, num)) : DEFAULT_APPEARANCE.jerseyNumber;
  return { hairStyle, hairColor, skinColor, bootColor, glasses, jerseyNumber };
}

export function appearanceKey(app, kitId, role, team) {
  const a = sanitizeAppearance(app);
  return `${team}|${role}|${kitId}|${a.hairStyle}|${a.hairColor}|${a.skinColor}|${a.bootColor}|${a.glasses}|${a.jerseyNumber}`;
}

export function generateBotAppearance(team, slotIndex = 1) {
  const seed = (team === 'red' ? 37 : 13) + slotIndex * 17;
  const styleList = HAIR_STYLES.map((s) => s.id);
  const hairStyle = styleList[seed % styleList.length];
  const hairColor = HAIR_COLORS[(seed * 3) % HAIR_COLORS.length].hex;
  const skinColor = SKIN_COLORS[(seed * 5) % SKIN_COLORS.length].hex;
  const bootColor = BOOT_COLORS[(seed * 7) % BOOT_COLORS.length].hex;
  const glasses = seed % 5 === 0 ? 'sunglasses' : seed % 7 === 0 ? 'classic' : 'none';
  const jerseyNumber = slotIndex === 0 ? 1 : ((slotIndex * 2 + (team === 'red' ? 5 : 3)) % 20) + 2;
  return sanitizeAppearance({ hairStyle, hairColor, skinColor, bootColor, glasses, jerseyNumber });
}

// ==================== EXACT 6 TEAM KITS (MATCHES formalar.jpeg) ====================
export const KIT_ORDER = [
  'red_white',
  'yellow_black',
  'orange_navy',
  'pink_black',
  'turquoise_gold',
  'white_gold',
];

export const DEFAULT_TEAM_KITS = {
  blue: 'turquoise_gold',
  red: 'red_white',
};

export const TEAM_KITS = {
  red_white: {
    id: 'red_white',
    name: 'Kırmızı - Beyaz',
    pattern: 'vertical_stripes',
    primary: '#D92B2B',
    secondary: '#FFFFFF',
    collar: '#FFFFFF',
    sleeve: '#D92B2B',
    cuff: '#FFFFFF',
    shorts: '#FFFFFF',
    shortsTrim: '#D92B2B',
    socks: '#FFFFFF',
    sockStripe: '#D92B2B',
    numColor: '#D92B2B',
    numOutline: '#FFFFFF',
    crest: null,
    badgeBg: '#D92B2B',
    badgeText: '#FFFFFF',
    ringHex: 0xd92b2b,
  },
  yellow_black: {
    id: 'yellow_black',
    name: 'Sarı - Siyah',
    pattern: 'horizontal_hoops',
    primary: '#F5C518',
    secondary: '#1C1C1E',
    collar: '#1C1C1E',
    sleeve: '#F5C518',
    cuff: '#1C1C1E',
    shorts: '#1C1C1E',
    shortsTrim: '#F5C518',
    socks: '#1C1C1E',
    sockStripe: '#F5C518',
    numColor: '#1C1C1E',
    numOutline: '#F5C518',
    crest: null,
    badgeBg: '#F5C518',
    badgeText: '#1C1C1E',
    ringHex: 0xf5c518,
  },
  orange_navy: {
    id: 'orange_navy',
    name: 'Turuncu - Lacivert',
    pattern: 'solid_shoulder_trim',
    primary: '#F47A20',
    secondary: '#1B2B4B',
    collar: '#1B2B4B',
    sleeve: '#F47A20',
    cuff: '#1B2B4B',
    shorts: '#1B2B4B',
    shortsTrim: '#F47A20',
    socks: '#1B2B4B',
    sockStripe: '#F47A20',
    numColor: '#FFFFFF',
    numOutline: '#1B2B4B',
    crest: '#1B2B4B',
    badgeBg: '#F47A20',
    badgeText: '#FFFFFF',
    ringHex: 0xf47a20,
  },
  pink_black: {
    id: 'pink_black',
    name: 'Pembe - Siyah',
    pattern: 'side_panels',
    primary: '#EC4899',
    secondary: '#18181B',
    collar: '#18181B',
    sleeve: '#EC4899',
    cuff: '#18181B',
    shorts: '#18181B',
    shortsTrim: '#EC4899',
    socks: '#18181B',
    sockStripe: '#EC4899',
    numColor: '#18181B',
    numOutline: '#FDE7F3',
    crest: null,
    badgeBg: '#EC4899',
    badgeText: '#FFFFFF',
    ringHex: 0xec4899,
  },
  turquoise_gold: {
    id: 'turquoise_gold',
    name: 'Turkuaz - Altın',
    pattern: 'angled_gold_trim',
    primary: '#17A5A8',
    secondary: '#E5B84B',
    collar: '#E5B84B',
    sleeve: '#17A5A8',
    cuff: '#E5B84B',
    shorts: '#17A5A8',
    shortsTrim: '#E5B84B',
    socks: '#E5B84B',
    sockStripe: '#17A5A8',
    numColor: '#E5B84B',
    numOutline: '#0B4F51',
    crest: null,
    badgeBg: '#17A5A8',
    badgeText: '#FFFFFF',
    ringHex: 0x17a5a8,
  },
  white_gold: {
    id: 'white_gold',
    name: 'Beyaz - Altın',
    pattern: 'piping_gold',
    primary: '#F8FAFC',
    secondary: '#D9AD42',
    collar: '#D9AD42',
    sleeve: '#F8FAFC',
    cuff: '#D9AD42',
    shorts: '#F8FAFC',
    shortsTrim: '#D9AD42',
    socks: '#F8FAFC',
    sockStripe: '#D9AD42',
    numColor: '#D9AD42',
    numOutline: '#6B5314',
    crest: null,
    badgeBg: '#D9AD42',
    badgeText: '#1F2937',
    ringHex: 0xd9ad42,
  },
};

export function sanitizeKitId(id, fallback = 'turquoise_gold') {
  return TEAM_KITS[id] ? id : fallback;
}

export function isKitClash(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  // Avoid low-contrast white-base pairing
  if ((a === 'red_white' && b === 'white_gold') || (a === 'white_gold' && b === 'red_white')) {
    return true;
  }
  return false;
}

const CONTRAST_PREF = {
  red_white: ['turquoise_gold', 'yellow_black', 'orange_navy', 'pink_black'],
  yellow_black: ['turquoise_gold', 'red_white', 'pink_black', 'orange_navy', 'white_gold'],
  orange_navy: ['turquoise_gold', 'white_gold', 'yellow_black', 'pink_black'],
  pink_black: ['turquoise_gold', 'yellow_black', 'white_gold', 'orange_navy'],
  turquoise_gold: ['red_white', 'orange_navy', 'pink_black', 'yellow_black', 'white_gold'],
  white_gold: ['orange_navy', 'pink_black', 'yellow_black', 'turquoise_gold'],
};

export function pickContrastingKit(kitId) {
  const safe = sanitizeKitId(kitId);
  const prefs = CONTRAST_PREF[safe] || KIT_ORDER;
  for (const cand of prefs) {
    if (!isKitClash(safe, cand)) return cand;
  }
  return KIT_ORDER.find((id) => !isKitClash(safe, id)) || 'yellow_black';
}

function tallyVotes(voteMap) {
  const counts = {};
  for (const id of KIT_ORDER) counts[id] = 0;
  if (voteMap && typeof voteMap === 'object') {
    for (const v of Object.values(voteMap)) {
      if (counts[v] !== undefined) counts[v] += 1;
    }
  }
  return counts;
}

export function getSortedVoteRanking(voteMap) {
  const counts = tallyVotes(voteMap);
  return KIT_ORDER.slice().sort((a, b) => {
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return 0;
  });
}

export function resolveTeamKits(blueVotes, redVotes) {
  const bCounts = tallyVotes(blueVotes);
  const rCounts = tallyVotes(redVotes);
  const bTotal = Object.values(bCounts).reduce((a, b) => a + b, 0);
  const rTotal = Object.values(rCounts).reduce((a, b) => a + b, 0);

  const bRank = KIT_ORDER.slice().sort((a, b) => bCounts[b] - bCounts[a]);
  const rRank = KIT_ORDER.slice().sort((a, b) => rCounts[b] - rCounts[a]);

  let blueKit = bTotal > 0 ? bRank[0] : DEFAULT_TEAM_KITS.blue;
  let redKit = rTotal > 0 ? rRank[0] : DEFAULT_TEAM_KITS.red;

  if (isKitClash(blueKit, redKit)) {
    const bShare = bTotal > 0 ? bCounts[blueKit] / bTotal : 0;
    const rShare = rTotal > 0 ? rCounts[redKit] / rTotal : 0;
    let loser = 'red';
    if (bShare < rShare) loser = 'blue';
    else if (Math.abs(bShare - rShare) < 1e-4) loser = Math.random() < 0.5 ? 'blue' : 'red';

    const winnerKit = loser === 'blue' ? redKit : blueKit;
    const loserRank = loser === 'blue' ? bRank : rRank;
    const loserCounts = loser === 'blue' ? bCounts : rCounts;

    // Prefer loser team's second-most-voted non-clashing kit; otherwise high-contrast fallback
    const altVoted = loserRank.find((id) => loserCounts[id] > 0 && !isKitClash(winnerKit, id));
    const chosen = altVoted || pickContrastingKit(winnerKit);
    if (loser === 'blue') blueKit = chosen;
    else redKit = chosen;
  }

  return { blue: blueKit, red: redKit };
}

const GK_CANDIDATES = [
  { id: 'gk_emerald', primary: '#16c47f', secondary: '#ffeb66', numColor: '#ffffff', numOutline: '#0b5d3b', avoid: ['turquoise_gold'] },
  { id: 'gk_royal', primary: '#2563eb', secondary: '#93c5fd', numColor: '#ffffff', numOutline: '#1e3a8a', avoid: ['turquoise_gold'] },
  { id: 'gk_violet', primary: '#7c3aed', secondary: '#e9d5ff', numColor: '#ffffff', numOutline: '#4c1d95', avoid: ['pink_black'] },
  { id: 'gk_crimson', primary: '#b91c1c', secondary: '#fca5a5', numColor: '#ffffff', numOutline: '#7f1d1d', avoid: ['red_white', 'orange_navy', 'pink_black'] },
  { id: 'gk_lime', primary: '#65a30d', secondary: '#ecfccb', numColor: '#1a2e05', numOutline: '#ecfccb', avoid: ['yellow_black', 'turquoise_gold'] },
];

export function pickGkKit(blueKitId, redKitId, team) {
  const b = sanitizeKitId(blueKitId);
  const r = sanitizeKitId(redKitId);
  const free = GK_CANDIDATES.filter((g) => !g.avoid.includes(b) && !g.avoid.includes(r));
  const pool = free.length > 0 ? free : GK_CANDIDATES;
  if (team === 'blue') return pool[0];
  return pool[Math.min(1, pool.length - 1)] || pool[0];
}

// ==================== PROCEDURAL CANVAS TEXTURES (CACHED) ====================
const torsoTexCache = new Map();
const shortsTexCache = new Map();

function drawKitPattern(ctx, w, h, kit) {
  ctx.fillStyle = kit.primary;
  ctx.fillRect(0, 0, w, h);

  if (kit.pattern === 'vertical_stripes') {
    const stripeW = w / 16;
    ctx.fillStyle = kit.secondary;
    for (let i = 0; i < 16; i += 2) {
      ctx.fillRect(i * stripeW, 0, stripeW, h);
    }
  } else if (kit.pattern === 'horizontal_hoops') {
    ctx.fillStyle = kit.secondary;
    const bands = [0.22, 0.46, 0.70];
    for (const yFrac of bands) {
      ctx.fillRect(0, yFrac * h, w, h * 0.13);
    }
  } else if (kit.pattern === 'solid_shoulder_trim') {
    // Clean orange torso with navy shoulder yoke/collar trim
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(0, 0, w, h * 0.14);
    ctx.fillRect(0, h * 0.90, w, h * 0.10);
  } else if (kit.pattern === 'side_panels') {
    // Bright pink torso with black side panels under arms (u ~ 0, 0.5, 1.0)
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(0, 0, w, h * 0.11);
    ctx.fillRect(0, 0, w * 0.06, h);
    ctx.fillRect(w * 0.94, 0, w * 0.06, h);
    ctx.fillRect(w * 0.44, 0, w * 0.12, h);
  } else if (kit.pattern === 'angled_gold_trim') {
    // Turquoise torso with metallic gold collar and angled diagonal gold side slashes
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(0, 0, w, h * 0.12);
    ctx.fillRect(0, h * 0.90, w, h * 0.10);
    // Slash lines on both sides
    ctx.strokeStyle = kit.secondary;
    ctx.lineWidth = w * 0.025;
    ctx.beginPath();
    ctx.moveTo(w * 0.03, h * 0.2);
    ctx.lineTo(w * 0.16, h * 0.85);
    ctx.moveTo(w * 0.47, h * 0.2);
    ctx.lineTo(w * 0.34, h * 0.85);
    ctx.moveTo(w * 0.53, h * 0.2);
    ctx.lineTo(w * 0.66, h * 0.85);
    ctx.moveTo(w * 0.97, h * 0.2);
    ctx.lineTo(w * 0.84, h * 0.85);
    ctx.stroke();
  } else if (kit.pattern === 'piping_gold') {
    // Clean white torso with crisp metallic gold collar & side/shoulder piping
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(0, 0, w, h * 0.12);
    ctx.fillRect(0, h * 0.91, w, h * 0.09);
    ctx.fillRect(w * 0.015, h * 0.12, w * 0.022, h * 0.79);
    ctx.fillRect(w * 0.488, h * 0.12, w * 0.024, h * 0.79);
    ctx.fillRect(w * 0.963, h * 0.12, w * 0.022, h * 0.79);
  }
}

function drawOutlinedNumber(ctx, text, x, y, fontPx, fill, outline) {
  ctx.font = `900 ${fontPx}px "Segoe UI Rounded", "Trebuchet MS", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, fontPx * 0.14);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outline;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function getTorsoTexture(THREE, kit, jerseyNumber) {
  const key = `${kit.id}|${jerseyNumber}`;
  const cached = torsoTexCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  drawKitPattern(ctx, w, h, kit);

  // CylinderGeometry UV convention:
  // u=0.25 faces +X (front chest), u=0.75 faces -X (back jersey number!)
  const numStr = String(jerseyNumber);
  // Subtle front chest number (+ crest for orange_navy)
  if (kit.crest) {
    ctx.fillStyle = kit.crest;
    ctx.beginPath();
    ctx.moveTo(w * 0.25 + 26, h * 0.36);
    ctx.lineTo(w * 0.25 + 48, h * 0.36);
    ctx.lineTo(w * 0.25 + 48, h * 0.50);
    ctx.lineTo(w * 0.25 + 37, h * 0.62);
    ctx.lineTo(w * 0.25 + 26, h * 0.50);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    drawOutlinedNumber(ctx, numStr, w * 0.25 - 16, h * 0.50, 50, kit.numColor, kit.numOutline);
  } else {
    drawOutlinedNumber(ctx, numStr, w * 0.25, h * 0.52, 54, kit.numColor, kit.numOutline);
  }

  // Bold large jersey number on back (-X)
  drawOutlinedNumber(ctx, numStr, w * 0.75, h * 0.52, 96, kit.numColor, kit.numOutline);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  torsoTexCache.set(key, tex);
  return tex;
}

function getShortsTexture(THREE, kit, jerseyNumber) {
  const key = `${kit.id}|${jerseyNumber}`;
  const cached = shortsTexCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = kit.shorts;
  ctx.fillRect(0, 0, w, h);

  // Side trims and bottom hem stripe
  ctx.fillStyle = kit.shortsTrim;
  ctx.fillRect(0, h * 0.80, w, h * 0.20);
  ctx.fillRect(w * 0.48, 0, w * 0.04, h);
  ctx.fillRect(0, 0, w * 0.025, h);
  ctx.fillRect(w * 0.975, 0, w * 0.025, h);

  // Subtle front-right shorts number
  drawOutlinedNumber(ctx, String(jerseyNumber), w * 0.30, h * 0.46, 30, kit.numColor, kit.numOutline);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  shortsTexCache.set(key, tex);
  return tex;
}

// ==================== COLOR HARMONIZATION & SHARED GEOMETRY CACHE ====================
function deriveHarmonizedColor(hex, lightnessDelta = 0) {
  const safe = typeof hex === 'string' && HEX_RE.test(hex) ? hex : '#1c1f26';
  let r = parseInt(safe.slice(1, 3), 16) / 255;
  let g = parseInt(safe.slice(3, 5), 16) / 255;
  let b = parseInt(safe.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  l = Math.max(0.06, Math.min(0.92, l + lightnessDelta));
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (v) => Math.round(Math.max(0, Math.min(255, v * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function getEyebrowColor(hairColor) {
  const safe = typeof hairColor === 'string' && HEX_RE.test(hairColor) ? hairColor : '#1c1f26';
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum > 0.62) return deriveHarmonizedColor(safe, -0.34);
  return deriveHarmonizedColor(safe, -0.08);
}

const sharedCache = {
  ready: false,
  eyeMat: null,
  whiteMat: null,
  smileMat: null,
  soleMat: null,
  glassesFrameMat: null,
  classicLensMat: null,
  sunglassLensMat: null,
  headbandRedMat: null,
  headbandWhiteMat: null,
  glovePalmMat: null,
  carriageMat: null,
  // Head & face
  headGeo: null,
  earGeo: null,
  innerEarGeo: null,
  noseGeo: null,
  eyeGeo: null,
  glintGeo: null,
  glintSmallGeo: null,
  browGeo: null,
  smileGeo: null,
  // Body & limbs
  neckGeo: null,
  torsoGeo: null,
  shoulderDomeGeo: null,
  collarRingGeo: null,
  vNeckTabGeo: null,
  shortsGeo: null,
  shortsBandGeo: null,
  shortsCuffGeo: null,
  shoulderJointGeo: null,
  sleeveGeo: null,
  sleeveCuffGeo: null,
  forearmGeo: null,
  handGeo: null,
  thumbGeo: null,
  gkWristGeo: null,
  gkMittGeo: null,
  gkPalmGeo: null,
  thighGeo: null,
  kneeGeo: null,
  sockGeo: null,
  sockStripeWideGeo: null,
  sockStripeThinGeo: null,
  bootUpperGeo: null,
  bootToeGeo: null,
  bootHeelGeo: null,
  bootSoleGeo: null,
  bootStudGeo: null,
  laceGeo: null,
  carriageGeo: null,
  shadowGeo: null,
  // Hair & accessories
  hairCapShortGeo: null,
  hairCapFullGeo: null,
  sideburnGeo: null,
  tuftGeo: null,
  spikeGeo: null,
  curlPuffGeo: null,
  ponytailBandGeo: null,
  ponytailSeg1Geo: null,
  ponytailSeg2Geo: null,
  ponytailTipGeo: null,
  headbandMainGeo: null,
  headbandStripeGeo: null,
  headbandKnotGeo: null,
  headbandTailGeo: null,
  capDomeGeo: null,
  capVisorGeo: null,
  capFrontGeo: null,
  capBtnGeo: null,
  capStrapGeo: null,
  capFringeSideGeo: null,
  capFringeBackGeo: null,
  classicRimGeo: null,
  classicLensGeo: null,
  classicBridgeGeo: null,
  classicTempleGeo: null,
  sunFrameGeo: null,
  sunLensGeo: null,
  sunBrowGeo: null,
  sunBridgeGeo: null,
  sunTempleGeo: null,
};

function createSquircleHeadGeo(THREE) {
  // Smooth vinyl-toy squircle profile (fuller cheeks, gentle jaw, rounded crown)
  const pts = [
    new THREE.Vector2(0.0, -0.305),
    new THREE.Vector2(0.11, -0.295),
    new THREE.Vector2(0.215, -0.262),
    new THREE.Vector2(0.292, -0.20),
    new THREE.Vector2(0.335, -0.11),
    new THREE.Vector2(0.348, -0.015),
    new THREE.Vector2(0.344, 0.085),
    new THREE.Vector2(0.322, 0.175),
    new THREE.Vector2(0.278, 0.248),
    new THREE.Vector2(0.205, 0.302),
    new THREE.Vector2(0.105, 0.334),
    new THREE.Vector2(0.0, 0.344),
  ];
  return new THREE.LatheGeometry(pts, 24);
}

function ensureSharedCache(THREE) {
  if (sharedCache.ready) return sharedCache;
  sharedCache.ready = true;

  sharedCache.eyeMat = new THREE.MeshStandardMaterial({ color: 0x151b26, roughness: 0.08, metalness: 0.08 });
  sharedCache.whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28 });
  sharedCache.smileMat = new THREE.MeshStandardMaterial({ color: 0x5c2f24, roughness: 0.55 });
  sharedCache.soleMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.72 });
  sharedCache.glassesFrameMat = new THREE.MeshStandardMaterial({ color: 0x181d27, roughness: 0.26, metalness: 0.28 });
  sharedCache.classicLensMat = new THREE.MeshStandardMaterial({ color: 0xcbe8ff, transparent: true, opacity: 0.36, roughness: 0.06, metalness: 0.22 });
  sharedCache.sunglassLensMat = new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.06, metalness: 0.62 });
  sharedCache.headbandRedMat = new THREE.MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.68 });
  sharedCache.headbandWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
  sharedCache.glovePalmMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.58 });
  sharedCache.carriageMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.25, metalness: 0.45 });

  // Head & expressive face
  sharedCache.headGeo = createSquircleHeadGeo(THREE);
  sharedCache.earGeo = new THREE.SphereGeometry(0.088, 12, 10);
  sharedCache.innerEarGeo = new THREE.SphereGeometry(0.048, 8, 8);
  sharedCache.noseGeo = new THREE.SphereGeometry(0.046, 10, 8);
  sharedCache.eyeGeo = new THREE.SphereGeometry(0.066, 12, 10);
  sharedCache.glintGeo = new THREE.SphereGeometry(0.022, 8, 6);
  sharedCache.glintSmallGeo = new THREE.SphereGeometry(0.011, 6, 6);
  sharedCache.browGeo = new THREE.CapsuleGeometry(0.016, 0.072, 4, 8);
  sharedCache.smileGeo = new THREE.TorusGeometry(0.064, 0.012, 6, 12, Math.PI * 0.72);

  // Athletic body & limbs (shared across all players)
  sharedCache.neckGeo = new THREE.CylinderGeometry(0.105, 0.125, 0.15, 14);
  sharedCache.torsoGeo = new THREE.CylinderGeometry(0.325, 0.265, 0.52, 22);
  sharedCache.shoulderDomeGeo = new THREE.SphereGeometry(0.32, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  sharedCache.collarRingGeo = new THREE.TorusGeometry(0.155, 0.036, 8, 18);
  sharedCache.vNeckTabGeo = new THREE.BoxGeometry(0.038, 0.095, 0.032);
  sharedCache.shortsGeo = new THREE.CylinderGeometry(0.275, 0.295, 0.26, 20);
  sharedCache.shortsBandGeo = new THREE.TorusGeometry(0.272, 0.022, 6, 20);
  sharedCache.shortsCuffGeo = new THREE.CylinderGeometry(0.128, 0.132, 0.085, 14);

  sharedCache.shoulderJointGeo = new THREE.SphereGeometry(0.112, 12, 10);
  sharedCache.sleeveGeo = new THREE.CylinderGeometry(0.106, 0.096, 0.21, 12);
  sharedCache.sleeveCuffGeo = new THREE.CylinderGeometry(0.102, 0.102, 0.042, 12);
  sharedCache.forearmGeo = new THREE.CapsuleGeometry(0.064, 0.185, 6, 10);
  sharedCache.handGeo = new THREE.SphereGeometry(0.082, 10, 8);
  sharedCache.thumbGeo = new THREE.CapsuleGeometry(0.026, 0.042, 4, 6);
  sharedCache.gkWristGeo = new THREE.CylinderGeometry(0.086, 0.082, 0.078, 12);
  sharedCache.gkMittGeo = new THREE.SphereGeometry(0.132, 12, 10);
  sharedCache.gkPalmGeo = new THREE.SphereGeometry(0.095, 10, 8);

  sharedCache.thighGeo = new THREE.CapsuleGeometry(0.088, 0.11, 6, 10);
  sharedCache.kneeGeo = new THREE.SphereGeometry(0.068, 8, 8);
  sharedCache.sockGeo = new THREE.CylinderGeometry(0.094, 0.076, 0.275, 12);
  sharedCache.sockStripeWideGeo = new THREE.CylinderGeometry(0.097, 0.095, 0.036, 12);
  sharedCache.sockStripeThinGeo = new THREE.CylinderGeometry(0.092, 0.09, 0.022, 12);
  sharedCache.bootUpperGeo = new THREE.BoxGeometry(0.27, 0.098, 0.17);
  sharedCache.bootToeGeo = new THREE.SphereGeometry(0.092, 12, 10);
  sharedCache.bootHeelGeo = new THREE.CylinderGeometry(0.072, 0.078, 0.095, 10);
  sharedCache.bootSoleGeo = new THREE.BoxGeometry(0.32, 0.032, 0.185);
  sharedCache.bootStudGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.02, 6);
  sharedCache.laceGeo = new THREE.BoxGeometry(0.026, 0.016, 0.105);
  sharedCache.carriageGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12);
  sharedCache.shadowGeo = new THREE.PlaneGeometry(1.62, 1.62);

  // Sculpted hair & accessories
  sharedCache.hairCapShortGeo = new THREE.SphereGeometry(0.368, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54);
  sharedCache.hairCapFullGeo = new THREE.SphereGeometry(0.378, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.57);
  sharedCache.sideburnGeo = new THREE.CapsuleGeometry(0.044, 0.11, 4, 8);
  sharedCache.tuftGeo = new THREE.ConeGeometry(0.082, 0.21, 8);
  sharedCache.spikeGeo = new THREE.ConeGeometry(0.086, 0.26, 7);
  sharedCache.curlPuffGeo = new THREE.SphereGeometry(0.115, 10, 8);
  sharedCache.ponytailBandGeo = new THREE.TorusGeometry(0.086, 0.028, 8, 14);
  sharedCache.ponytailSeg1Geo = new THREE.CapsuleGeometry(0.092, 0.18, 6, 10);
  sharedCache.ponytailSeg2Geo = new THREE.CapsuleGeometry(0.074, 0.16, 6, 10);
  sharedCache.ponytailTipGeo = new THREE.ConeGeometry(0.072, 0.18, 8);
  sharedCache.headbandMainGeo = new THREE.TorusGeometry(0.342, 0.046, 10, 26);
  sharedCache.headbandStripeGeo = new THREE.TorusGeometry(0.348, 0.018, 8, 26);
  sharedCache.headbandKnotGeo = new THREE.SphereGeometry(0.056, 8, 6);
  sharedCache.headbandTailGeo = new THREE.CapsuleGeometry(0.024, 0.12, 4, 6);
  sharedCache.capDomeGeo = new THREE.SphereGeometry(0.366, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.50);
  sharedCache.capVisorGeo = new THREE.CylinderGeometry(0.295, 0.305, 0.036, 18, 1, false, -Math.PI * 0.38, Math.PI * 0.76);
  sharedCache.capFrontGeo = new THREE.SphereGeometry(0.105, 10, 8);
  sharedCache.capBtnGeo = new THREE.SphereGeometry(0.044, 8, 6);
  sharedCache.capStrapGeo = new THREE.BoxGeometry(0.06, 0.045, 0.18);
  sharedCache.capFringeSideGeo = new THREE.CapsuleGeometry(0.046, 0.09, 4, 8);
  sharedCache.capFringeBackGeo = new THREE.BoxGeometry(0.06, 0.085, 0.34);

  // Glasses (zero clipping across all hairstyles & cap)
  sharedCache.classicRimGeo = new THREE.TorusGeometry(0.094, 0.014, 8, 18);
  sharedCache.classicLensGeo = new THREE.CircleGeometry(0.086, 16);
  sharedCache.classicBridgeGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.072, 6);
  sharedCache.classicTempleGeo = new THREE.BoxGeometry(0.34, 0.016, 0.016);

  sharedCache.sunFrameGeo = new THREE.BoxGeometry(0.038, 0.124, 0.184);
  sharedCache.sunLensGeo = new THREE.BoxGeometry(0.044, 0.098, 0.158);
  sharedCache.sunBrowGeo = new THREE.BoxGeometry(0.042, 0.025, 0.42);
  sharedCache.sunBridgeGeo = new THREE.BoxGeometry(0.04, 0.022, 0.072);
  sharedCache.sunTempleGeo = new THREE.BoxGeometry(0.34, 0.024, 0.02);

  return sharedCache;
}

// ==================== 7 SCULPTED HAIRSTYLES & HEADWEAR (headPivot local space) ====================
function buildHairGroup(THREE, hairStyle, hairColor, isGk, teamAccentColor = '#d92b2b') {
  const g = new THREE.Group();
  if (!hairStyle || hairStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.62 });
  const hairDarkMat = new THREE.MeshStandardMaterial({
    color: deriveHarmonizedColor(hairColor, -0.10),
    roughness: 0.68,
  });
  const headY = 0.30; // Matches head center inside headPivot

  if (hairStyle === 'short') {
    const cap = new THREE.Mesh(sc.hairCapFullGeo, hairMat);
    cap.scale.set(1.01, 1.0, 1.07);
    cap.position.set(-0.015, headY + 0.055, 0);
    cap.rotation.z = 0.22;
    g.add(cap);

    // Back taper hug so rear crown reads lush from behind
    const back = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    back.scale.set(0.99, 1.0, 1.05);
    back.position.set(-0.05, headY + 0.0, 0);
    back.rotation.z = 0.85;
    g.add(back);

    // Neat sideburns framing ears (not covering ears or glasses temples)
    for (const sz of [-1, 1]) {
      const sb = new THREE.Mesh(sc.sideburnGeo, hairDarkMat);
      sb.position.set(0.065, headY - 0.02, sz * 0.34);
      sb.rotation.z = -0.1;
      g.add(sb);
    }

    // Smooth layered side-swept forehead bangs protruding cleanly off forehead (zero z-fighting!)
    const bangs = [
      [0.245, 0.225, -0.145, 0.28, -0.32, 0.88],
      [0.282, 0.245, -0.02, 0.22, -0.22, 1.0],
      [0.275, 0.235, 0.115, 0.14, -0.18, 0.96],
      [0.225, 0.215, 0.225, -0.12, -0.14, 0.82],
    ];
    for (const [ox, oy, oz, rx, rz, s] of bangs) {
      const tuft = new THREE.Mesh(sc.tuftGeo, hairMat);
      tuft.scale.set(s * 0.95, s * 0.82, s * 1.2);
      tuft.position.set(ox, headY + oy, oz);
      tuft.rotation.set(rx, 0, rz - 1.16);
      g.add(tuft);
    }
  } else if (hairStyle === 'spiky') {
    // Tapered undercut base hugging crown & back
    const base = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    base.scale.set(0.98, 0.98, 1.05);
    base.position.set(-0.025, headY + 0.04, 0);
    base.rotation.z = 0.22;
    g.add(base);

    const back = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    back.scale.set(0.94, 0.96, 1.02);
    back.position.set(-0.06, headY - 0.015, 0);
    back.rotation.z = 0.78;
    g.add(back);

    for (const sz of [-1, 1]) {
      const sb = new THREE.Mesh(sc.sideburnGeo, hairDarkMat);
      sb.position.set(0.06, headY - 0.015, sz * 0.332);
      sb.scale.setScalar(0.9);
      g.add(sb);
    }

    // Dynamic sculpted cluster of 9 angled upward-swept spikes
    const spikes = [
      [0.19, 0.34, 0.0, -0.52, 0.0, 1.12],
      [0.17, 0.32, -0.13, -0.44, -0.35, 0.98],
      [0.17, 0.32, 0.13, -0.44, 0.35, 0.98],
      [0.04, 0.38, 0.0, -0.18, 0.0, 1.18],
      [0.02, 0.36, -0.18, -0.14, -0.48, 1.02],
      [0.02, 0.36, 0.18, -0.14, 0.48, 1.02],
      [-0.12, 0.33, 0.0, 0.32, 0.0, 1.08],
      [-0.14, 0.29, -0.16, 0.42, -0.38, 0.92],
      [-0.14, 0.29, 0.16, 0.42, 0.38, 0.92],
    ];
    for (const [ox, oy, oz, rz, rx, s] of spikes) {
      const spk = new THREE.Mesh(sc.spikeGeo, hairMat);
      spk.scale.set(s, s, s * 0.95);
      spk.position.set(ox, headY + oy, oz);
      spk.rotation.set(rx, 0, rz);
      g.add(spk);
    }
  } else if (hairStyle === 'curly') {
    const under = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    under.scale.set(0.97, 1.0, 1.04);
    under.position.set(-0.02, headY + 0.04, 0);
    under.rotation.z = 0.22;
    g.add(under);

    // Rich fluffy halo of 16 overlapping curl puffs (ears & eyes cleanly unobstructed)
    const puffs = [
      [0.0, 0.36, 0.0, 1.18, false],
      [0.14, 0.31, 0.0, 1.02, false],
      [0.21, 0.24, -0.13, 0.88, false],
      [0.21, 0.24, 0.13, 0.88, false],
      [0.14, 0.28, -0.22, 0.92, true],
      [0.14, 0.28, 0.22, 0.92, true],
      [0.02, 0.31, -0.26, 0.98, false],
      [0.02, 0.31, 0.26, 0.98, false],
      [-0.12, 0.30, -0.22, 1.02, true],
      [-0.12, 0.30, 0.22, 1.02, true],
      [-0.14, 0.32, 0.0, 1.06, false],
      [-0.26, 0.21, 0.0, 1.06, true],
      [-0.25, 0.18, -0.19, 0.94, false],
      [-0.25, 0.18, 0.19, 0.94, false],
      [-0.28, 0.06, -0.12, 0.88, true],
      [-0.28, 0.06, 0.12, 0.88, true],
    ];
    for (const [ox, oy, oz, s, useDark] of puffs) {
      const puff = new THREE.Mesh(sc.curlPuffGeo, useDark ? hairDarkMat : hairMat);
      puff.scale.setScalar(s);
      puff.position.set(ox, headY + oy, oz);
      g.add(puff);
    }
  } else if (hairStyle === 'ponytail') {
    const cap = new THREE.Mesh(sc.hairCapFullGeo, hairMat);
    cap.scale.set(1.01, 1.0, 1.07);
    cap.position.set(-0.015, headY + 0.055, 0);
    cap.rotation.z = 0.20;
    g.add(cap);

    const back = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    back.scale.set(0.99, 1.0, 1.06);
    back.position.set(-0.055, headY + 0.0, 0);
    back.rotation.z = 0.82;
    g.add(back);

    // Soft side-parted temple strands framing face smoothly beside temples (below crown)
    for (const sz of [-1, 1]) {
      const sb = new THREE.Mesh(sc.sideburnGeo, hairMat);
      sb.scale.set(0.88, 1.05, 0.92);
      sb.position.set(0.14, headY + 0.04, sz * 0.322);
      sb.rotation.set(sz * 0.12, 0, -0.35);
      g.add(sb);
    }

    // Contrasting hair-tie ring at upper back
    const tieMat = new THREE.MeshStandardMaterial({ color: isGk ? '#ffeb66' : teamAccentColor, roughness: 0.52 });
    const band = new THREE.Mesh(sc.ponytailBandGeo, tieMat);
    band.position.set(-0.34, headY + 0.12, 0);
    band.rotation.y = Math.PI / 2;
    band.rotation.z = 0.25;
    g.add(band);

    // Sculpted 3-segment gracefully arcing high ponytail
    const seg1 = new THREE.Mesh(sc.ponytailSeg1Geo, hairMat);
    seg1.position.set(-0.44, headY + 0.08, 0);
    seg1.rotation.z = -1.12;
    g.add(seg1);

    const seg2 = new THREE.Mesh(sc.ponytailSeg2Geo, hairDarkMat);
    seg2.position.set(-0.54, headY - 0.07, 0);
    seg2.rotation.z = -0.35;
    g.add(seg2);

    const tip = new THREE.Mesh(sc.ponytailTipGeo, hairMat);
    tip.position.set(-0.57, headY - 0.22, 0);
    tip.rotation.z = 2.95;
    g.add(tip);
  } else if (hairStyle === 'headband') {
    // Neat side/back lower hair hugging head around ears
    const back = new THREE.Mesh(sc.hairCapShortGeo, hairDarkMat);
    back.scale.set(0.94, 0.96, 1.03);
    back.position.set(-0.06, headY + 0.02, 0);
    back.rotation.z = 0.72;
    g.add(back);

    for (const sz of [-1, 1]) {
      const sb = new THREE.Mesh(sc.sideburnGeo, hairDarkMat);
      sb.scale.set(0.88, 0.92, 0.88);
      sb.position.set(0.055, headY - 0.02, sz * 0.33);
      g.add(sb);
    }

    // Snug athletic cloth headband wrapping strictly above brows & glasses (y = headY + 0.17)
    const bandColorMat = isGk ? sc.carriageMat : sc.headbandRedMat;
    const band = new THREE.Mesh(sc.headbandMainGeo, bandColorMat);
    band.scale.set(0.98, 1.0, 1.06);
    band.rotation.x = Math.PI / 2;
    band.position.set(0.0, headY + 0.165, 0);
    g.add(band);

    const bandStripe = new THREE.Mesh(sc.headbandStripeGeo, sc.headbandWhiteMat);
    bandStripe.scale.set(0.98, 1.0, 1.06);
    bandStripe.rotation.x = Math.PI / 2;
    bandStripe.position.set(0.0, headY + 0.165, 0);
    g.add(bandStripe);

    // Back knot & athletic cloth tails
    const knot = new THREE.Mesh(sc.headbandKnotGeo, bandColorMat);
    knot.position.set(-0.355, headY + 0.16, 0);
    g.add(knot);
    for (const sz of [-1, 1]) {
      const tail = new THREE.Mesh(sc.headbandTailGeo, sz < 0 ? sc.headbandWhiteMat : bandColorMat);
      tail.position.set(-0.42, headY + 0.09, sz * 0.045);
      tail.rotation.set(sz * 0.35, 0, -0.55);
      g.add(tail);
    }

    // Lively layered spiky hair tufts emerging cleanly above the band
    const topCap = new THREE.Mesh(sc.hairCapShortGeo, hairMat);
    topCap.scale.set(0.94, 0.72, 1.01);
    topCap.position.set(-0.01, headY + 0.165, 0);
    g.add(topCap);

    const tufts = [
      [0.14, 0.35, 0.0, -0.45, 0.0, 1.05],
      [0.11, 0.33, -0.14, -0.35, -0.32, 0.92],
      [0.11, 0.33, 0.14, -0.35, 0.32, 0.92],
      [-0.02, 0.38, 0.0, -0.12, 0.0, 1.12],
      [-0.04, 0.35, -0.17, -0.1, -0.45, 0.96],
      [-0.04, 0.35, 0.17, -0.1, 0.45, 0.96],
      [-0.16, 0.32, 0.0, 0.32, 0.0, 0.95],
    ];
    for (const [ox, oy, oz, rz, rx, s] of tufts) {
      const spk = new THREE.Mesh(sc.spikeGeo, hairMat);
      spk.scale.set(s * 0.92, s * 0.92, s * 0.92);
      spk.position.set(ox, headY + oy, oz);
      spk.rotation.set(rx, 0, rz);
      g.add(spk);
    }
  } else if (hairStyle === 'cap') {
    const capTrimMat = new THREE.MeshStandardMaterial({
      color: deriveHarmonizedColor(hairColor, -0.16),
      roughness: 0.65,
    });
    const underHairMat = new THREE.MeshStandardMaterial({
      color: deriveHarmonizedColor(hairColor, -0.12),
      roughness: 0.68,
    });

    // Smooth fitted athletic cap dome (y >= headY + 0.14, strictly above brows & glasses)
    const dome = new THREE.Mesh(sc.capDomeGeo, hairMat);
    dome.scale.set(1.01, 0.98, 1.07);
    dome.position.set(-0.005, headY + 0.135, 0);
    g.add(dome);

    // Subtle front emblem/panel accent
    const frontAccent = new THREE.Mesh(sc.capFrontGeo, sc.whiteMat);
    frontAccent.scale.set(0.32, 0.62, 0.72);
    frontAccent.position.set(0.33, headY + 0.285, 0);
    frontAccent.rotation.z = 0.42;
    g.add(frontAccent);

    // Top button
    const topBtn = new THREE.Mesh(sc.capBtnGeo, capTrimMat);
    topBtn.position.set(-0.005, headY + 0.495, 0);
    g.add(topBtn);

    // Back strap
    const strap = new THREE.Mesh(sc.capStrapGeo, sc.whiteMat);
    strap.position.set(-0.36, headY + 0.155, 0);
    g.add(strap);

    // Curved sculpted front visor tilted slightly upward so it NEVER blocks eyes or clips glasses
    const visor = new THREE.Mesh(sc.capVisorGeo, capTrimMat);
    visor.rotation.y = Math.PI * 0.5;
    visor.position.set(0.285, headY + 0.185, 0);
    visor.rotation.z = 0.08;
    g.add(visor);

    // Neat small side & back hair fringes peeking out beneath cap rim
    for (const sz of [-1, 1]) {
      const sideHair = new THREE.Mesh(sc.capFringeSideGeo, underHairMat);
      sideHair.position.set(0.02, headY + 0.075, sz * 0.342);
      sideHair.rotation.z = 0.08;
      g.add(sideHair);
    }
    const backHair = new THREE.Mesh(sc.capFringeBackGeo, underHairMat);
    backHair.position.set(-0.335, headY + 0.085, 0);
    backHair.rotation.z = 0.22;
    g.add(backHair);
  }

  return g;
}

// ==================== UPGRADED GLASSES (ZERO CLIPPING WITH ANY HAIR OR CAP) ====================
function buildGlassesGroup(THREE, glassesStyle) {
  const g = new THREE.Group();
  if (!glassesStyle || glassesStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);
  const headY = 0.328; // Aligned precisely with eyes inside headPivot
  const gx = 0.326;    // Snug against nose bridge, cleanly below bangs/headband/visor

  if (glassesStyle === 'classic') {
    for (const sz of [-1, 1]) {
      const rim = new THREE.Mesh(sc.classicRimGeo, sc.glassesFrameMat);
      rim.rotation.y = Math.PI / 2 - sz * 0.14;
      rim.scale.set(1.06, 0.92, 1.0);
      rim.position.set(gx - 0.008, headY, sz * 0.13);
      g.add(rim);

      const lens = new THREE.Mesh(sc.classicLensGeo, sc.classicLensMat);
      lens.rotation.y = Math.PI / 2 - sz * 0.14;
      lens.scale.set(1.06, 0.92, 1.0);
      lens.position.set(gx - 0.006, headY, sz * 0.13);
      g.add(lens);

      // Slender temples resting snugly onto ears (z = +-0.35, y = 0.285)
      const temple = new THREE.Mesh(sc.classicTempleGeo, sc.glassesFrameMat);
      temple.position.set(gx - 0.172, headY - 0.012, sz * 0.305);
      temple.rotation.set(0, -sz * 0.26, -0.09);
      g.add(temple);
    }
    const bridge = new THREE.Mesh(sc.classicBridgeGeo, sc.glassesFrameMat);
    bridge.rotation.x = Math.PI / 2;
    bridge.position.set(gx + 0.004, headY + 0.01, 0);
    g.add(bridge);
  } else if (glassesStyle === 'sunglasses') {
    for (const sz of [-1, 1]) {
      const frame = new THREE.Mesh(sc.sunFrameGeo, sc.glassesFrameMat);
      frame.position.set(gx - 0.006, headY - 0.004, sz * 0.132);
      frame.rotation.y = -sz * 0.16;
      g.add(frame);

      const lens = new THREE.Mesh(sc.sunLensGeo, sc.sunglassLensMat);
      lens.position.set(gx - 0.002, headY - 0.004, sz * 0.132);
      lens.rotation.y = -sz * 0.16;
      g.add(lens);

      // Sculpted dark temples resting snugly onto ears
      const temple = new THREE.Mesh(sc.sunTempleGeo, sc.glassesFrameMat);
      temple.position.set(gx - 0.172, headY + 0.01, sz * 0.308);
      temple.rotation.set(0, -sz * 0.26, -0.1);
      g.add(temple);
    }
    const browBar = new THREE.Mesh(sc.sunBrowGeo, sc.glassesFrameMat);
    browBar.position.set(gx + 0.004, headY + 0.056, 0);
    g.add(browBar);

    const bridge = new THREE.Mesh(sc.sunBridgeGeo, sc.glassesFrameMat);
    bridge.position.set(gx + 0.006, headY + 0.01, 0);
    g.add(bridge);
  }

  return g;
}

// ==================== SHARED 3D CHARACTER BUILDER (ORIGINAL STYLIZED ANATOMY) ====================
export function buildToyCharacterMesh(THREE, opts = {}) {
  const {
    team = 'blue',
    role = 'outfield',
    kitId = DEFAULT_TEAM_KITS[team] || 'turquoise_gold',
    gkPalette = null,
    appearance = DEFAULT_APPEARANCE,
    shadowTex = null,
  } = opts;

  const sc = ensureSharedCache(THREE);
  const isGk = role === 'gk';
  const app = sanitizeAppearance(appearance);
  const resolvedKit = isGk
    ? {
        id: (gkPalette && gkPalette.id) || 'gk_emerald',
        pattern: 'solid_shoulder_trim',
        primary: (gkPalette && gkPalette.primary) || '#16c47f',
        secondary: (gkPalette && gkPalette.secondary) || '#ffeb66',
        collar: (gkPalette && gkPalette.secondary) || '#ffeb66',
        sleeve: (gkPalette && gkPalette.primary) || '#16c47f',
        cuff: '#18181B',
        shorts: '#1c2430',
        shortsTrim: (gkPalette && gkPalette.secondary) || '#ffeb66',
        socks: '#1c2430',
        sockStripe: (gkPalette && gkPalette.primary) || '#16c47f',
        numColor: (gkPalette && gkPalette.numColor) || '#ffffff',
        numOutline: (gkPalette && gkPalette.numOutline) || '#0b5d3b',
        crest: null,
      }
    : TEAM_KITS[sanitizeKitId(kitId)];

  const group = new THREE.Group();

  if (shadowTex) {
    const sh = new THREE.Mesh(
      sc.shadowGeo,
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.022;
    group.add(sh);
  }

  const rig = new THREE.Group();
  const scale = isGk ? 1.08 : 1.0;
  rig.scale.setScalar(scale);
  group.add(rig);

  // Materials (matte-satin stylized vinyl-toy shading, zero shadows)
  const skinMat = new THREE.MeshStandardMaterial({ color: app.skinColor, roughness: 0.46 });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: deriveHarmonizedColor(app.skinColor, -0.10),
    roughness: 0.56,
  });
  const browMat = new THREE.MeshStandardMaterial({
    color: getEyebrowColor(app.hairColor),
    roughness: 0.62,
  });
  const primaryMat = new THREE.MeshStandardMaterial({ color: resolvedKit.primary, roughness: 0.40 });
  const collarMat = new THREE.MeshStandardMaterial({ color: resolvedKit.collar, roughness: 0.36 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: resolvedKit.sleeve, roughness: 0.38 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: resolvedKit.cuff, roughness: 0.38 });
  const shortsTrimMat = new THREE.MeshStandardMaterial({ color: resolvedKit.shortsTrim, roughness: 0.42 });
  const sockMat = new THREE.MeshStandardMaterial({ color: resolvedKit.socks, roughness: 0.48 });
  const sockStripeMat = new THREE.MeshStandardMaterial({ color: resolvedKit.sockStripe, roughness: 0.44 });
  const bootMat = new THREE.MeshStandardMaterial({ color: app.bootColor, roughness: 0.32, metalness: 0.08 });

  // ========== TORSO GROUP (Shorts + Athletic V-Tapered Jersey + Neck) ==========
  const torsoGroup = new THREE.Group();
  rig.add(torsoGroup);

  // Rounded athletic shorts pelvis with side trim & front shorts number
  const shorts = new THREE.Mesh(
    sc.shortsGeo,
    new THREE.MeshStandardMaterial({
      map: getShortsTexture(THREE, resolvedKit, app.jerseyNumber),
      roughness: 0.44,
    })
  );
  shorts.scale.set(0.84, 1.0, 1.06);
  shorts.position.y = 0.57;
  torsoGroup.add(shorts);

  const waistBand = new THREE.Mesh(sc.shortsBandGeo, shortsTrimMat);
  waistBand.scale.set(0.84, 1.06, 1.0);
  waistBand.rotation.x = Math.PI / 2;
  waistBand.position.y = 0.695;
  torsoGroup.add(waistBand);

  for (const sz of [-1, 1]) {
    const legCuff = new THREE.Mesh(sc.shortsCuffGeo, shortsTrimMat);
    legCuff.position.set(0, 0.455, sz * 0.155);
    torsoGroup.add(legCuff);
  }

  // Athletic V-tapered jersey torso (front +X, bold jersey number on back -X)
  const torso = new THREE.Mesh(
    sc.torsoGeo,
    new THREE.MeshStandardMaterial({
      map: getTorsoTexture(THREE, resolvedKit, app.jerseyNumber),
      roughness: 0.38,
      metalness: 0.03,
    })
  );
  torso.scale.set(0.80, 1.0, 1.06);
  torso.position.y = 0.93;
  torsoGroup.add(torso);

  // Broad rounded shoulder dome & sporty V-neck collar
  const shoulderCap = new THREE.Mesh(sc.shoulderDomeGeo, primaryMat);
  shoulderCap.scale.set(0.79, 0.34, 1.05);
  shoulderCap.position.y = 1.185;
  torsoGroup.add(shoulderCap);

  const collar = new THREE.Mesh(sc.collarRingGeo, collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.24;
  torsoGroup.add(collar);

  for (const sz of [-1, 1]) {
    const vTab = new THREE.Mesh(sc.vNeckTabGeo, collarMat);
    vTab.position.set(0.228, 1.168, sz * 0.025);
    vTab.rotation.set(sz * 0.48, 0, -0.34);
    torsoGroup.add(vTab);
  }

  // Athletic neck connecting cleanly to head
  const neck = new THREE.Mesh(sc.neckGeo, skinMat);
  neck.position.y = 1.26;
  torsoGroup.add(neck);

  // ========== HEAD PIVOT (Squircle head + Ears + Nose + Eyes + Brows + Smile + Hair + Glasses) ==========
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.30, 0);
  torsoGroup.add(headPivot);

  const headY = 0.30;
  const head = new THREE.Mesh(sc.headGeo, skinMat);
  head.scale.set(0.98, 1.0, 1.06);
  head.position.y = headY;
  headPivot.add(head);

  // Rounded ears with subtle inner concavity
  for (const sz of [-1, 1]) {
    const ear = new THREE.Mesh(sc.earGeo, skinMat);
    ear.scale.set(0.72, 1.05, 0.65);
    ear.position.set(-0.02, headY - 0.015, sz * 0.355);
    headPivot.add(ear);

    const innerEar = new THREE.Mesh(sc.innerEarGeo, innerEarMat);
    innerEar.scale.set(0.55, 0.92, 0.42);
    innerEar.position.set(-0.004, headY - 0.015, sz * 0.382);
    headPivot.add(innerEar);
  }

  // Subtle rounded nose bump
  const nose = new THREE.Mesh(sc.noseGeo, innerEarMat);
  nose.scale.set(0.92, 0.78, 0.95);
  nose.position.set(0.33, headY - 0.035, 0);
  headPivot.add(nose);

  // Glossy round eyes with dual white specular catchlights
  for (const sz of [-1, 1]) {
    const eye = new THREE.Mesh(sc.eyeGeo, sc.eyeMat);
    eye.scale.set(0.75, 1.06, 0.96);
    eye.position.set(0.288, headY + 0.028, sz * 0.125);
    headPivot.add(eye);

    const glint = new THREE.Mesh(sc.glintGeo, sc.whiteMat);
    glint.position.set(0.333, headY + 0.056, sz * 0.11);
    headPivot.add(glint);

    const glint2 = new THREE.Mesh(sc.glintSmallGeo, sc.whiteMat);
    glint2.position.set(0.336, headY + 0.008, sz * 0.14);
    headPivot.add(glint2);

    // Expressive arched eyebrow harmonized with hairColor
    const brow = new THREE.Mesh(sc.browGeo, browMat);
    brow.position.set(0.305, headY + 0.122, sz * 0.126);
    brow.rotation.set(Math.PI / 2 - sz * 0.16, 0, 0.12);
    headPivot.add(brow);
  }

  // Subtle confident smile arc (TorusGeometry rotated in XYZ: Rz=-0.86*PI cups downward, Ry=+PI/2 faces +X)
  const smile = new THREE.Mesh(sc.smileGeo, sc.smileMat);
  smile.position.set(0.302, headY - 0.085, 0);
  smile.rotation.set(0, Math.PI / 2, -Math.PI * 0.86);
  headPivot.add(smile);

  // Upgraded sculpted hair / headwear
  const hairGroup = buildHairGroup(THREE, app.hairStyle, app.hairColor, isGk, resolvedKit.primary);
  headPivot.add(hairGroup);

  // Independent zero-clipping glasses layer
  const glassesGroup = buildGlassesGroup(THREE, app.glasses);
  headPivot.add(glassesGroup);

  // ========== ARTICULATED ARMS (Shoulder + Short Sleeve + Forearm + Hand / GK Gloves) ==========
  const makeArm = (sz) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(0.0, 1.12, sz * 0.35);
    armPivot.rotation.x = sz < 0 ? 0.22 : -0.22; // Flare outward cleanly from torso

    const joint = new THREE.Mesh(sc.shoulderJointGeo, sleeveMat);
    armPivot.add(joint);

    const sleeve = new THREE.Mesh(sc.sleeveGeo, sleeveMat);
    sleeve.position.y = -0.10;
    armPivot.add(sleeve);

    const cuff = new THREE.Mesh(sc.sleeveCuffGeo, cuffMat);
    cuff.position.y = -0.205;
    armPivot.add(cuff);

    const forearm = new THREE.Mesh(sc.forearmGeo, skinMat);
    forearm.position.set(0.015, -0.31, 0);
    forearm.rotation.z = 0.08;
    armPivot.add(forearm);

    if (isGk) {
      const wrist = new THREE.Mesh(sc.gkWristGeo, cuffMat);
      wrist.position.set(0.025, -0.40, 0);
      armPivot.add(wrist);

      const mitt = new THREE.Mesh(sc.gkMittGeo, sc.whiteMat);
      mitt.scale.set(1.12, 1.18, 0.72);
      mitt.position.set(0.045, -0.49, sz * 0.015);
      armPivot.add(mitt);

      const palm = new THREE.Mesh(sc.gkPalmGeo, sc.glovePalmMat);
      palm.scale.set(0.55, 1.02, 0.78);
      palm.position.set(0.11, -0.49, sz * 0.015);
      armPivot.add(palm);

      const thumb = new THREE.Mesh(sc.thumbGeo, sc.whiteMat);
      thumb.scale.setScalar(1.3);
      thumb.position.set(0.085, -0.455, -sz * 0.065);
      thumb.rotation.x = -sz * 0.5;
      armPivot.add(thumb);
    } else {
      const hand = new THREE.Mesh(sc.handGeo, skinMat);
      hand.position.set(0.028, -0.448, 0);
      armPivot.add(hand);

      const thumb = new THREE.Mesh(sc.thumbGeo, skinMat);
      thumb.position.set(0.065, -0.43, -sz * 0.042);
      thumb.rotation.x = -sz * 0.52;
      armPivot.add(thumb);
    }
    return armPivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torsoGroup.add(leftArm, rightArm);

  // Sliding rail carriage collar under GK
  if (isGk) {
    const carriage = new THREE.Mesh(sc.carriageGeo, sc.carriageMat);
    carriage.position.y = 0.14;
    group.add(carriage);
  }

  // ========== ARTICULATED LEGS (Hip Pivot -> Bare Knee -> Striped Sock -> Chunky Cleat + Studs) ==========
  const makeLeg = (sz) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(0, 0.56, sz * 0.155);

    const thigh = new THREE.Mesh(sc.thighGeo, skinMat);
    thigh.position.y = -0.105;
    legPivot.add(thigh);

    const knee = new THREE.Mesh(sc.kneeGeo, skinMat);
    knee.position.set(0.042, -0.175, 0);
    legPivot.add(knee);

    const sock = new THREE.Mesh(sc.sockGeo, sockMat);
    sock.position.y = -0.32;
    legPivot.add(sock);

    const stripeWide = new THREE.Mesh(sc.sockStripeWideGeo, sockStripeMat);
    stripeWide.position.y = -0.225;
    legPivot.add(stripeWide);

    const stripeThin = new THREE.Mesh(sc.sockStripeThinGeo, sockStripeMat);
    stripeThin.position.y = -0.27;
    legPivot.add(stripeThin);

    // Chunky stylized football cleat resting cleanly on y = -0.56 (world y = 0)
    const heel = new THREE.Mesh(sc.bootHeelGeo, bootMat);
    heel.position.set(-0.072, -0.478, 0);
    legPivot.add(heel);

    const upper = new THREE.Mesh(sc.bootUpperGeo, bootMat);
    upper.position.set(0.04, -0.49, 0);
    legPivot.add(upper);

    const toe = new THREE.Mesh(sc.bootToeGeo, bootMat);
    toe.scale.set(1.06, 0.62, 0.92);
    toe.position.set(0.165, -0.492, 0);
    legPivot.add(toe);

    const sole = new THREE.Mesh(sc.bootSoleGeo, sc.soleMat);
    sole.position.set(0.055, -0.542, 0);
    legPivot.add(sole);

    // 4 tiny molded studs touching ground cleanly
    for (const sx of [-0.06, 0.14]) {
      for (const ssz of [-0.055, 0.055]) {
        const stud = new THREE.Mesh(sc.bootStudGeo, sc.whiteMat);
        stud.position.set(sx, -0.556, ssz);
        legPivot.add(stud);
      }
    }

    // 2 crisp white lace bars across instep
    for (let li = 0; li < 2; li++) {
      const lace = new THREE.Mesh(sc.laceGeo, sc.whiteMat);
      lace.position.set(0.05 + li * 0.055, -0.436, 0);
      legPivot.add(lace);
    }

    return legPivot;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  rig.add(leftLeg, rightLeg);

  const meshKey = appearanceKey(app, isGk ? resolvedKit.id : kitId, role, team);
  group.userData = {
    rig,
    torsoGroup,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftFoot: leftLeg,
    rightFoot: rightLeg,
    isGk,
    team,
    meshKey,
  };
  return {
    group,
    rig,
    torsoGroup,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftFoot: leftLeg,
    rightFoot: rightLeg,
    meshKey,
  };
}

// ==================== MINI 2D KIT THUMBNAIL FOR 3x2 VOTING GRID ====================
export function drawKitThumbnail(canvas, kitId) {
  if (!canvas) return;
  const kit = TEAM_KITS[sanitizeKitId(kitId)];
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle green turf backdrop matching formalar.jpeg cards
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#5ec24e');
  bg.addColorStop(1, '#3ea33a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.92, w * 0.36, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Draw mini jersey silhouette with pattern
  const jx = w * 0.27;
  const jy = h * 0.14;
  const jw = w * 0.46;
  const jh = h * 0.48;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(jx + jw * 0.18, jy);
  ctx.lineTo(jx + jw * 0.82, jy);
  ctx.lineTo(jx + jw * 1.18, jy + jh * 0.34);
  ctx.lineTo(jx + jw * 1.0, jy + jh * 0.56);
  ctx.lineTo(jx + jw * 0.84, jy + jh * 0.42);
  ctx.lineTo(jx + jw * 0.84, jy + jh);
  ctx.lineTo(jx + jw * 0.16, jy + jh);
  ctx.lineTo(jx + jw * 0.16, jy + jh * 0.42);
  ctx.lineTo(jx, jy + jh * 0.56);
  ctx.lineTo(jx - jw * 0.18, jy + jh * 0.34);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = kit.primary;
  ctx.fillRect(jx - 20, jy - 4, jw + 40, jh + 8);

  if (kit.pattern === 'vertical_stripes') {
    ctx.fillStyle = kit.secondary;
    const sw = jw / 7;
    for (let i = 0; i < 9; i += 2) {
      ctx.fillRect(jx + (i - 1) * sw, jy, sw, jh);
    }
    ctx.fillStyle = kit.sleeve;
    ctx.fillRect(jx - 20, jy, 20 + jw * 0.16, jh);
    ctx.fillRect(jx + jw * 0.84, jy, 20 + jw * 0.16, jh);
  } else if (kit.pattern === 'horizontal_hoops') {
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(jx - 20, jy + jh * 0.24, jw + 40, jh * 0.14);
    ctx.fillRect(jx - 20, jy + jh * 0.50, jw + 40, jh * 0.14);
    ctx.fillRect(jx - 20, jy + jh * 0.76, jw + 40, jh * 0.14);
  } else if (kit.pattern === 'solid_shoulder_trim') {
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(jx - 20, jy, jw + 40, jh * 0.16);
    ctx.fillRect(jx + jw * 0.54, jy + jh * 0.30, jw * 0.14, jh * 0.18);
  } else if (kit.pattern === 'side_panels') {
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(jx + jw * 0.14, jy, jw * 0.10, jh);
    ctx.fillRect(jx + jw * 0.76, jy, jw * 0.10, jh);
    ctx.fillRect(jx - 20, jy, jw + 40, jh * 0.12);
  } else if (kit.pattern === 'angled_gold_trim') {
    ctx.strokeStyle = kit.secondary;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(jx + jw * 0.16, jy + jh * 0.25);
    ctx.lineTo(jx + jw * 0.45, jy + jh * 0.92);
    ctx.moveTo(jx + jw * 0.84, jy + jh * 0.25);
    ctx.lineTo(jx + jw * 0.55, jy + jh * 0.92);
    ctx.stroke();
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(jx - 20, jy, jw + 40, jh * 0.12);
  } else if (kit.pattern === 'piping_gold') {
    ctx.fillStyle = kit.secondary;
    ctx.fillRect(jx + jw * 0.16, jy, jw * 0.08, jh);
    ctx.fillRect(jx + jw * 0.76, jy, jw * 0.08, jh);
    ctx.fillRect(jx - 20, jy, jw + 40, jh * 0.12);
  }
  ctx.restore();

  // Jersey outline
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(jx + jw * 0.18, jy);
  ctx.lineTo(jx + jw * 0.82, jy);
  ctx.lineTo(jx + jw * 1.18, jy + jh * 0.34);
  ctx.lineTo(jx + jw * 1.0, jy + jh * 0.56);
  ctx.lineTo(jx + jw * 0.84, jy + jh * 0.42);
  ctx.lineTo(jx + jw * 0.84, jy + jh);
  ctx.lineTo(jx + jw * 0.16, jy + jh);
  ctx.lineTo(jx + jw * 0.16, jy + jh * 0.42);
  ctx.lineTo(jx, jy + jh * 0.56);
  ctx.lineTo(jx - jw * 0.18, jy + jh * 0.34);
  ctx.closePath();
  ctx.stroke();

  // Mini shorts
  const sx = jx + jw * 0.16;
  const sy = jy + jh + 3;
  const sw = jw * 0.68;
  const sh = h * 0.24;
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.fillStyle = kit.shortsTrim;
  ctx.fillRect(sx, sy + sh - 4, sw, 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.strokeRect(sx, sy, sw, sh);

  // Sample number
  drawOutlinedNumber(ctx, '10', w * 0.5, jy + jh * 0.54, Math.round(h * 0.22), kit.numColor, kit.numOutline);
}
