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
  // Hair & accessories (strictly separated concentric shells — zero coplanar overlap!)
  hairCapSingleGeo: null,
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
  unitSegCylGeo: null,
  unitSegBoxGeo: null,
  sunFrameGeo: null,
  sunLensGeo: null,
  sunBrowGeo: null,
};

// Shared squircle head profile (centered at headY = 0.30 in headPivot local space)
const HEAD_PROFILE_PTS = [
  [0.0, -0.305],
  [0.11, -0.295],
  [0.215, -0.262],
  [0.292, -0.20],
  [0.335, -0.11],
  [0.348, -0.015],
  [0.344, 0.085],
  [0.322, 0.175],
  [0.278, 0.248],
  [0.205, 0.302],
  [0.105, 0.334],
  [0.0, 0.344],
];

// Head landmarks in headPivot local space (scaled by head aspect 0.98, 1.0, 1.06)
const HEAD_SCALE_X = 0.98;
const HEAD_SCALE_Z = 1.06;
const HEAD_CENTER_Y = 0.30;
const FACE_FRONT_X = 0.348 * HEAD_SCALE_X;      // ~0.341
const HEAD_HALF_W_Z = 0.348 * HEAD_SCALE_Z;     // ~0.369
const EYE_Y = HEAD_CENTER_Y + 0.028;            // 0.328
const EYE_Z = 0.128;
const EAR_X = -0.02;
const EAR_Y = HEAD_CENTER_Y - 0.015;            // 0.285
const EAR_RADIUS_Y = 0.088 * 1.05;              // ~0.092

function createSquircleHeadGeo(THREE) {
  // Smooth vinyl-toy squircle profile (fuller cheeks, gentle jaw, rounded crown)
  const pts = HEAD_PROFILE_PTS.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, 24);
}

// Concentric squircle shell strictly outside the head profile to eliminate Z-fighting completely
function createSquircleShellGeo(THREE, radialScale = 1.068, yMin = 0.056, lipScale = 1.018, extraR = 0.016, extraY = 0.014) {
  let rAtMin = 0.32;
  for (let i = 0; i < HEAD_PROFILE_PTS.length - 1; i++) {
    const [r0, y0] = HEAD_PROFILE_PTS[i];
    const [r1, y1] = HEAD_PROFILE_PTS[i + 1];
    if (yMin >= y0 && yMin <= y1) {
      const t = (yMin - y0) / Math.max(1e-5, y1 - y0);
      rAtMin = r0 + (r1 - r0) * t;
      break;
    }
  }
  const pts = [];
  // Crisp solid rounded bottom hairline lip (strictly outside skin!)
  pts.push(new THREE.Vector2(rAtMin * lipScale + 0.004, yMin));
  pts.push(new THREE.Vector2(rAtMin * radialScale + extraR, yMin + 0.008));
  for (const [r, y] of HEAD_PROFILE_PTS) {
    if (y > yMin + 0.01) {
      const nr = r > 0.001 ? r * radialScale + extraR : 0.0;
      pts.push(new THREE.Vector2(nr, y * (1 + (radialScale - 1) * 0.85) + extraY));
    }
  }
  return new THREE.LatheGeometry(pts, 26);
}

// Mirror-symmetric bar connecting pStart -> pEnd strictly along local +Z via quaternion alignment
function addGlassesBar(THREE, group, pStart, pEnd, geo, mat, thickX = 1, thickY = 1) {
  const dir = new THREE.Vector3().subVectors(pEnd, pStart);
  const len = dir.length();
  if (len < 1e-4) return null;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(thickX, thickY, len);
  mesh.position.copy(pStart).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  group.add(mesh);
  return mesh;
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
  sharedCache.collarRingGeo = new THREE.TorusGeometry(0.130, 0.024, 10, 22);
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

  // Strictly layered single-shell squircle hair cap (+0.038 clearance) & outer headwear shells
  sharedCache.hairCapSingleGeo = createSquircleShellGeo(THREE, 1.070, 0.032, 1.018, 0.016, 0.014);
  sharedCache.sideburnGeo = new THREE.CapsuleGeometry(0.030, 0.085, 4, 8);
  sharedCache.tuftGeo = new THREE.ConeGeometry(0.082, 0.21, 8);
  sharedCache.spikeGeo = new THREE.ConeGeometry(0.086, 0.26, 7);
  sharedCache.curlPuffGeo = new THREE.SphereGeometry(0.115, 10, 8);
  sharedCache.ponytailBandGeo = new THREE.TorusGeometry(0.088, 0.028, 8, 14);
  sharedCache.ponytailSeg1Geo = new THREE.CapsuleGeometry(0.092, 0.18, 6, 10);
  sharedCache.ponytailSeg2Geo = new THREE.CapsuleGeometry(0.074, 0.16, 6, 10);
  sharedCache.ponytailTipGeo = new THREE.ConeGeometry(0.072, 0.18, 8);
  sharedCache.headbandMainGeo = new THREE.TorusGeometry(0.384, 0.038, 10, 28);
  sharedCache.headbandStripeGeo = new THREE.TorusGeometry(0.394, 0.015, 8, 28);
  sharedCache.headbandKnotGeo = new THREE.SphereGeometry(0.056, 8, 6);
  sharedCache.headbandTailGeo = new THREE.CapsuleGeometry(0.024, 0.12, 4, 6);
  sharedCache.capDomeGeo = createSquircleShellGeo(THREE, 1.098, 0.138, 1.022, 0.018, 0.016);
  sharedCache.capVisorGeo = new THREE.CylinderGeometry(0.285, 0.295, 0.034, 18, 1, false, -Math.PI * 0.32, Math.PI * 0.64);
  sharedCache.capFrontGeo = new THREE.SphereGeometry(0.105, 10, 8);
  sharedCache.capBtnGeo = new THREE.SphereGeometry(0.044, 8, 6);
  sharedCache.capStrapGeo = new THREE.BoxGeometry(0.06, 0.045, 0.18);
  sharedCache.capFringeSideGeo = new THREE.CapsuleGeometry(0.036, 0.07, 4, 8);
  sharedCache.capFringeBackGeo = new THREE.BoxGeometry(0.048, 0.065, 0.3);

  // Glasses (parametric unit segment helpers guarantee exact mirror symmetry & zero clipping)
  sharedCache.classicRimGeo = new THREE.TorusGeometry(0.092, 0.014, 8, 20);
  sharedCache.classicLensGeo = new THREE.CircleGeometry(0.085, 18);
  sharedCache.unitSegCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  sharedCache.unitSegBoxGeo = new THREE.BoxGeometry(1, 1, 1);

  sharedCache.sunFrameGeo = new THREE.BoxGeometry(0.032, 0.118, 0.184);
  sharedCache.sunLensGeo = new THREE.BoxGeometry(0.038, 0.092, 0.158);
  sharedCache.sunBrowGeo = new THREE.BoxGeometry(0.034, 0.024, 0.428);

  return sharedCache;
}

// ==================== 7 SCULPTED HAIRSTYLES & HEADWEAR (headPivot local space) ====================
function buildHairGroup(THREE, hairStyle, hairColor, isGk, teamAccentColor = '#d92b2b') {
  const g = new THREE.Group();
  if (!hairStyle || hairStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.62 });
  const hairShadeMat = new THREE.MeshStandardMaterial({
    color: deriveHarmonizedColor(hairColor, -0.04),
    roughness: 0.64,
  });
  const headY = 0.30; // Matches head center inside headPivot

  const addSingleHairCap = (mat) => {
    const cap = new THREE.Mesh(sc.hairCapSingleGeo, mat);
    cap.scale.set(HEAD_SCALE_X, 1.0, HEAD_SCALE_Z);
    cap.position.set(-0.004, headY + 0.004, 0);
    cap.rotation.z = 0.35; // Front clears eyebrows cleanly, back sweeps smoothly down toward nape!
    g.add(cap);
    return cap;
  };

  const addTuckedSideburns = (mat) => {
    for (const sz of [-1, 1]) {
      const sb = new THREE.Mesh(sc.sideburnGeo, mat);
      sb.position.set(0.042, headY - 0.048, sz * 0.346); // Strictly below glasses temple arm line
      sb.rotation.z = -0.08;
      g.add(sb);
    }
  };

  if (hairStyle === 'short') {
    addSingleHairCap(hairMat);
    addTuckedSideburns(hairMat);

    // Smooth layered side-swept forehead bangs firmly rooted in outer hair cap (zero z-fighting!)
    const bangs = [
      [0.258, 0.238, -0.15, 0.26, -0.32, 0.90],
      [0.298, 0.256, -0.02, 0.20, -0.22, 1.02],
      [0.290, 0.246, 0.12, 0.14, -0.18, 0.98],
      [0.240, 0.228, 0.23, -0.12, -0.14, 0.84],
    ];
    for (const [ox, oy, oz, rx, rz, s] of bangs) {
      const tuft = new THREE.Mesh(sc.tuftGeo, hairMat);
      tuft.scale.set(s * 0.95, s * 0.84, s * 1.2);
      tuft.position.set(ox, headY + oy, oz);
      tuft.rotation.set(rx, 0, rz - 1.16);
      g.add(tuft);
    }
  } else if (hairStyle === 'spiky') {
    addSingleHairCap(hairMat);
    addTuckedSideburns(hairMat);

    // Dynamic sculpted cluster of 9 angled upward-swept spikes rooted into outer single cap
    const spikes = [
      [0.20, 0.35, 0.0, -0.52, 0.0, 1.14],
      [0.18, 0.33, -0.14, -0.44, -0.35, 1.0],
      [0.18, 0.33, 0.14, -0.44, 0.35, 1.0],
      [0.04, 0.40, 0.0, -0.18, 0.0, 1.2],
      [0.02, 0.38, -0.19, -0.14, -0.48, 1.04],
      [0.02, 0.38, 0.19, -0.14, 0.48, 1.04],
      [-0.13, 0.35, 0.0, 0.32, 0.0, 1.1],
      [-0.15, 0.31, -0.17, 0.42, -0.38, 0.94],
      [-0.15, 0.31, 0.17, 0.42, 0.38, 0.94],
    ];
    for (const [ox, oy, oz, rz, rx, s] of spikes) {
      const spk = new THREE.Mesh(sc.spikeGeo, hairMat);
      spk.scale.set(s, s, s * 0.95);
      spk.position.set(ox, headY + oy, oz);
      spk.rotation.set(rx, 0, rz);
      g.add(spk);
    }
  } else if (hairStyle === 'curly') {
    addSingleHairCap(hairMat);

    // Rich fluffy halo of 16 overlapping curl puffs rooted firmly into outer single cap (ears & eyes clear)
    const puffs = [
      [0.0, 0.38, 0.0, 1.2, false],
      [0.15, 0.33, 0.0, 1.04, false],
      [0.22, 0.26, -0.14, 0.9, false],
      [0.22, 0.26, 0.14, 0.9, false],
      [0.15, 0.30, -0.23, 0.94, true],
      [0.15, 0.30, 0.23, 0.94, true],
      [0.02, 0.33, -0.28, 1.0, false],
      [0.02, 0.33, 0.28, 1.0, false],
      [-0.13, 0.32, -0.23, 1.04, true],
      [-0.13, 0.32, 0.23, 1.04, true],
      [-0.15, 0.34, 0.0, 1.08, false],
      [-0.27, 0.23, 0.0, 1.08, true],
      [-0.26, 0.20, -0.2, 0.96, false],
      [-0.26, 0.20, 0.2, 0.96, false],
      [-0.29, 0.08, -0.13, 0.9, true],
      [-0.29, 0.08, 0.13, 0.9, true],
    ];
    for (const [ox, oy, oz, s, useShade] of puffs) {
      const puff = new THREE.Mesh(sc.curlPuffGeo, useShade ? hairShadeMat : hairMat);
      puff.scale.setScalar(s);
      puff.position.set(ox, headY + oy, oz);
      g.add(puff);
    }
  } else if (hairStyle === 'ponytail') {
    addSingleHairCap(hairMat);
    addTuckedSideburns(hairMat);

    // Contrasting hair-tie ring firmly seated into single rear hair cap
    const tieMat = new THREE.MeshStandardMaterial({ color: isGk ? '#ffeb66' : teamAccentColor, roughness: 0.52 });
    const band = new THREE.Mesh(sc.ponytailBandGeo, tieMat);
    band.position.set(-0.375, headY + 0.125, 0);
    band.rotation.y = Math.PI / 2;
    band.rotation.z = 0.25;
    g.add(band);

    // Sculpted 3-segment gracefully arcing high ponytail — unified hairMat (zero dark middle patch!)
    const seg1 = new THREE.Mesh(sc.ponytailSeg1Geo, hairMat);
    seg1.position.set(-0.475, headY + 0.085, 0);
    seg1.rotation.z = -1.12;
    g.add(seg1);

    const seg2 = new THREE.Mesh(sc.ponytailSeg2Geo, hairMat);
    seg2.position.set(-0.575, headY - 0.065, 0);
    seg2.rotation.z = -0.35;
    g.add(seg2);

    const tip = new THREE.Mesh(sc.ponytailTipGeo, hairMat);
    tip.position.set(-0.605, headY - 0.215, 0);
    tip.rotation.z = 2.95;
    g.add(tip);
  } else if (hairStyle === 'headband') {
    // ONE single base hair cap in unified hairMat (zero overlapping second back/top dome!)
    addSingleHairCap(hairMat);
    addTuckedSideburns(hairMat);

    // Headband wrapped STRICTLY OUTSIDE the hair cap (R_band = R_hair + 0.018 — zero Z-fighting!)
    const bandColorMat = isGk ? sc.carriageMat : sc.headbandRedMat;
    const band = new THREE.Mesh(sc.headbandMainGeo, bandColorMat);
    band.scale.set(HEAD_SCALE_X, 1.0, HEAD_SCALE_Z);
    band.rotation.x = Math.PI / 2;
    band.position.set(0.0, headY + 0.175, 0);
    g.add(band);

    const bandStripe = new THREE.Mesh(sc.headbandStripeGeo, sc.headbandWhiteMat);
    bandStripe.scale.set(HEAD_SCALE_X, 1.0, HEAD_SCALE_Z);
    bandStripe.rotation.x = Math.PI / 2;
    bandStripe.position.set(0.0, headY + 0.175, 0);
    g.add(bandStripe);

    // Back knot & athletic cloth tails seated neatly outside headband
    const knot = new THREE.Mesh(sc.headbandKnotGeo, bandColorMat);
    knot.position.set(-0.395, headY + 0.17, 0);
    g.add(knot);
    for (const sz of [-1, 1]) {
      const tail = new THREE.Mesh(sc.headbandTailGeo, sz < 0 ? sc.headbandWhiteMat : bandColorMat);
      tail.position.set(-0.46, headY + 0.10, sz * 0.045);
      tail.rotation.set(sz * 0.35, 0, -0.55);
      g.add(tail);
    }

    // Lively layered spiky tufts emerging cleanly from the crown above the band
    const tufts = [
      [0.14, 0.37, 0.0, -0.45, 0.0, 1.06],
      [0.11, 0.35, -0.14, -0.35, -0.32, 0.94],
      [0.11, 0.35, 0.14, -0.35, 0.32, 0.94],
      [-0.02, 0.40, 0.0, -0.12, 0.0, 1.14],
      [-0.04, 0.37, -0.17, -0.1, -0.45, 0.98],
      [-0.04, 0.37, 0.17, -0.1, 0.45, 0.98],
      [-0.16, 0.34, 0.0, 0.32, 0.0, 0.96],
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

    // ONLY capDomeGeo outer shell (R_cap = R_head * 1.092 + 0.018 — zero full-size hair cap underneath!)
    const dome = new THREE.Mesh(sc.capDomeGeo, hairMat);
    dome.scale.set(HEAD_SCALE_X, 1.0, HEAD_SCALE_Z);
    dome.position.set(-0.002, headY + 0.006, 0);
    dome.rotation.z = 0.08;
    g.add(dome);

    // Subtle front emblem/panel accent
    const frontAccent = new THREE.Mesh(sc.capFrontGeo, sc.whiteMat);
    frontAccent.scale.set(0.32, 0.62, 0.72);
    frontAccent.position.set(0.356, headY + 0.288, 0);
    frontAccent.rotation.z = 0.42;
    g.add(frontAccent);

    // Top button seated squarely on outer cap crown
    const topBtn = new THREE.Mesh(sc.capBtnGeo, capTrimMat);
    topBtn.position.set(-0.004, headY + 0.398, 0);
    g.add(topBtn);

    // Back strap strictly outside rear cap rim
    const strap = new THREE.Mesh(sc.capStrapGeo, sc.whiteMat);
    strap.position.set(-0.382, headY + 0.14, 0);
    g.add(strap);

    // Curved sculpted front visor extending forward (+X), tilted slightly up above eyebrows/glasses
    const visor = new THREE.Mesh(sc.capVisorGeo, capTrimMat);
    visor.rotation.y = Math.PI * 0.5;
    visor.position.set(0.295, headY + 0.188, 0);
    visor.rotation.z = 0.08;
    g.add(visor);

    // Lower hair fringes strictly BELOW the cap rim (zero overlap / zero Z-fighting!)
    for (const sz of [-1, 1]) {
      const sideHair = new THREE.Mesh(sc.capFringeSideGeo, underHairMat);
      sideHair.position.set(0.02, headY + 0.025, sz * 0.348);
      sideHair.rotation.z = 0.08;
      g.add(sideHair);
    }
    const backHair = new THREE.Mesh(sc.capFringeBackGeo, underHairMat);
    backHair.position.set(-0.355, headY + 0.03, 0);
    backHair.rotation.z = 0.18;
    g.add(backHair);
  }

  return g;
}

// ==================== PARAMETRIC MIDPOINT-VECTOR GLASSES (ZERO PROTRUSION) ====================
function buildGlassesGroup(THREE, glassesStyle) {
  const g = new THREE.Group();
  if (!glassesStyle || glassesStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);

  // Local head space: forward = +X, up = +Y, left/right = +-Z
  const frontX = FACE_FRONT_X + 0.036;            // 0.377 — cleanly ahead of eye glints (0.355) & nose (0.372)
  const frameY = EYE_Y - 0.006;                   // 0.322 — centered on eyes, safely below eyebrows (0.406 bottom)
  const rimOuterZ = EYE_Z + 0.092;                // 0.220 — exact outer rim edge on both sides
  const cheekX = 0.225;
  const cheekY = frameY + 0.012;                  // 0.334
  const cheekZ = 0.364;                           // strictly outside cheek/temple ellipse
  const earTopX = EAR_X;                          // -0.020
  const earTopY = EAR_Y + EAR_RADIUS_Y * 0.6;     // 0.340 — resting cleanly atop ear
  const earTopZ = 0.404;                          // strictly > HEAD_HALF_W_Z * 1.09 (0.402) — zero hair/ear clipping!
  const hookX = -0.076;
  const hookY = 0.286;
  const hookZ = 0.398;

  const isClassic = glassesStyle === 'classic';
  const armThick = isClassic ? 0.013 : 0.019;
  const armHeight = isClassic ? 0.014 : 0.016;

  for (const sz of [-1, 1]) {
    if (isClassic) {
      const rim = new THREE.Mesh(sc.classicRimGeo, sc.glassesFrameMat);
      rim.rotation.y = Math.PI / 2 - sz * 0.1;
      rim.scale.set(1.0, 0.78, 1.0);
      rim.position.set(frontX - 0.008, frameY - 0.004, sz * EYE_Z);
      g.add(rim);

      const lens = new THREE.Mesh(sc.classicLensGeo, sc.classicLensMat);
      lens.rotation.y = Math.PI / 2 - sz * 0.1;
      lens.scale.set(1.0, 0.78, 1.0);
      lens.position.set(frontX - 0.006, frameY - 0.004, sz * EYE_Z);
      g.add(lens);
    } else if (glassesStyle === 'sunglasses') {
      const frame = new THREE.Mesh(sc.sunFrameGeo, sc.glassesFrameMat);
      frame.position.set(frontX - 0.006, frameY - 0.002, sz * EYE_Z);
      frame.rotation.y = -sz * 0.1;
      g.add(frame);

      const lens = new THREE.Mesh(sc.sunLensGeo, sc.sunglassLensMat);
      lens.position.set(frontX - 0.002, frameY - 0.002, sz * EYE_Z);
      lens.rotation.y = -sz * 0.1;
      g.add(lens);
    }

    // Explicit 2-endpoint vector bars strictly decreasing in X (zero vertices can protrude forward!)
    const pStart = new THREE.Vector3(frontX - 0.016, frameY + 0.008, sz * rimOuterZ);
    const pCheek = new THREE.Vector3(cheekX, cheekY, sz * cheekZ);
    const pEar = new THREE.Vector3(earTopX, earTopY, sz * earTopZ);
    const pHook = new THREE.Vector3(hookX, hookY, sz * hookZ);

    addGlassesBar(THREE, g, pStart, pCheek, sc.unitSegBoxGeo, sc.glassesFrameMat, armThick, armHeight);
    addGlassesBar(THREE, g, pCheek, pEar, sc.unitSegBoxGeo, sc.glassesFrameMat, armThick, armHeight);
    addGlassesBar(THREE, g, pEar, pHook, sc.unitSegBoxGeo, sc.glassesFrameMat, armThick * 0.9, armHeight * 0.9);
  }

  // Nose bridge cleanly ahead of nose bump
  const bridgeA = new THREE.Vector3(frontX + 0.002, frameY + 0.012, -0.042);
  const bridgeB = new THREE.Vector3(frontX + 0.002, frameY + 0.012, 0.042);
  addGlassesBar(THREE, g, bridgeA, bridgeB, sc.unitSegBoxGeo, sc.glassesFrameMat, 0.013, 0.013);

  if (glassesStyle === 'sunglasses') {
    const browBar = new THREE.Mesh(sc.sunBrowGeo, sc.glassesFrameMat);
    browBar.position.set(frontX + 0.002, frameY + 0.056, 0);
    g.add(browBar);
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

  // Snug raised neck collar strictly above shoulderCap all 360° (zero back-of-neck bleed!)
  const collar = new THREE.Mesh(sc.collarRingGeo, collarMat);
  collar.scale.set(0.94, 1.0, 1.04);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.298;
  torsoGroup.add(collar);

  for (const sz of [-1, 1]) {
    const vTab = new THREE.Mesh(sc.vNeckTabGeo, collarMat);
    vTab.position.set(0.242, 1.215, sz * 0.024);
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
