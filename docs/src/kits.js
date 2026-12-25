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

// ==================== SHARED GEOMETRIES & MATERIALS (LOW DRAW/GC OVERHEAD) ====================
const sharedCache = {
  ready: false,
  eyeMat: null,
  whiteMat: null,
  glassesFrameMat: null,
  classicLensMat: null,
  sunglassLensMat: null,
  carriageMat: null,
  eyeGeo: null,
  glintGeo: null,
  headGeo: null,
  bootUpperGeo: null,
  toeGeo: null,
  soleGeo: null,
  laceGeo: null,
  shadowGeo: null,
};

function ensureSharedCache(THREE) {
  if (sharedCache.ready) return sharedCache;
  sharedCache.ready = true;
  sharedCache.eyeMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.1 });
  sharedCache.whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22 });
  sharedCache.glassesFrameMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.3, metalness: 0.2 });
  sharedCache.classicLensMat = new THREE.MeshStandardMaterial({ color: 0xcbe8ff, transparent: true, opacity: 0.42, roughness: 0.1, metalness: 0.2 });
  sharedCache.sunglassLensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.55 });
  sharedCache.carriageMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.25, metalness: 0.45 });
  sharedCache.eyeGeo = new THREE.SphereGeometry(0.082, 10, 8);
  sharedCache.glintGeo = new THREE.SphereGeometry(0.028, 6, 6);
  sharedCache.headGeo = new THREE.SphereGeometry(0.4, 16, 14);
  sharedCache.bootUpperGeo = new THREE.BoxGeometry(0.37, 0.12, 0.21);
  sharedCache.toeGeo = new THREE.SphereGeometry(0.102, 10, 8);
  sharedCache.soleGeo = new THREE.BoxGeometry(0.39, 0.036, 0.22);
  sharedCache.laceGeo = new THREE.BoxGeometry(0.035, 0.018, 0.13);
  sharedCache.shadowGeo = new THREE.PlaneGeometry(1.78, 1.78);
  return sharedCache;
}

// ==================== 7 GEOMETRIC HAIR/HEADWEAR STYLES (INCL. CAP) ====================
function buildHairGroup(THREE, hairStyle, hairColor, isGk) {
  const g = new THREE.Group();
  if (!hairStyle || hairStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.62 });
  const r = 0.4;
  const headY = 1.48;

  if (hairStyle === 'short') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.05, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    cap.position.set(-0.02, headY + 0.02, 0);
    cap.rotation.z = 0.14;
    g.add(cap);
  } else if (hairStyle === 'spiky') {
    const base = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.03, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.5),
      hairMat
    );
    base.position.set(-0.02, headY + 0.03, 0);
    g.add(base);
    const spikes = [
      [0.06, 0.46, 0, 0.32, 0.1],
      [-0.08, 0.44, 0, -0.35, 0],
      [0.02, 0.43, -0.18, 0.1, -0.45],
      [0.02, 0.43, 0.18, 0.1, 0.45],
      [-0.18, 0.34, 0.14, -0.55, 0.3],
      [-0.18, 0.34, -0.14, -0.55, -0.3],
    ];
    for (const [ox, oy, oz, rz, rx] of spikes) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), hairMat);
      cone.position.set(ox, headY + oy * 0.92, oz);
      cone.rotation.set(rx, 0, rz);
      g.add(cone);
    }
  } else if (hairStyle === 'curly') {
    const puffs = [
      [0.0, 0.38, 0.0, 0.19],
      [0.14, 0.30, 0.15, 0.15],
      [0.14, 0.30, -0.15, 0.15],
      [-0.14, 0.32, 0.17, 0.16],
      [-0.14, 0.32, -0.17, 0.16],
      [-0.26, 0.22, 0.0, 0.17],
      [0.0, 0.32, 0.25, 0.15],
      [0.0, 0.32, -0.25, 0.15],
      [-0.24, 0.14, 0.18, 0.14],
      [-0.24, 0.14, -0.18, 0.14],
    ];
    for (const [ox, oy, oz, rad] of puffs) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 9, 8), hairMat);
      s.position.set(ox, headY + oy, oz);
      g.add(s);
    }
  } else if (hairStyle === 'ponytail') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.04, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    cap.position.set(-0.02, headY + 0.02, 0);
    cap.rotation.z = 0.14;
    g.add(cap);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 10), sc.whiteMat);
    band.position.set(-0.4, headY + 0.14, 0);
    band.rotation.y = Math.PI / 2;
    g.add(band);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 6, 8), hairMat);
    tail.position.set(-0.56, headY - 0.02, 0);
    tail.rotation.z = -0.55;
    g.add(tail);
  } else if (hairStyle === 'headband') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.04, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    cap.position.set(-0.02, headY + 0.04, 0);
    g.add(cap);
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.03, 0.055, 8, 20),
      isGk ? sc.carriageMat : sc.whiteMat
    );
    band.rotation.x = Math.PI / 2;
    band.position.set(0, headY + 0.14, 0);
    g.add(band);
  } else if (hairStyle === 'cap') {
    // Stylized baseball cap (dome + forward visor brim + front panel accent + top button)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.07, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
      hairMat
    );
    dome.position.set(-0.01, headY + 0.06, 0);
    g.add(dome);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.055, 16, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      hairMat
    );
    brim.rotation.y = Math.PI * 0.5;
    brim.position.set(0.28, headY + 0.14, 0);
    brim.rotation.z = -0.1;
    g.add(brim);
    const frontAccent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.18), sc.whiteMat);
    frontAccent.position.set(0.38, headY + 0.25, 0);
    frontAccent.rotation.z = 0.24;
    g.add(frontAccent);
    const topBtn = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), sc.whiteMat);
    topBtn.position.set(0, headY + 0.48, 0);
    g.add(topBtn);
  }

  return g;
}

// ==================== GLASSES (COMBINES WITH ANY HAIR OR CAP) ====================
function buildGlassesGroup(THREE, glassesStyle) {
  const g = new THREE.Group();
  if (!glassesStyle || glassesStyle === 'none') return g;
  const sc = ensureSharedCache(THREE);
  const headY = 1.50;
  const gx = 0.36;

  if (glassesStyle === 'classic') {
    for (const sz of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 6, 16), sc.glassesFrameMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(gx, headY, sz * 0.148);
      g.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.105, 14), sc.classicLensMat);
      lens.rotation.y = Math.PI / 2;
      lens.position.set(gx + 0.002, headY, sz * 0.148);
      g.add(lens);

      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.022, 0.022), sc.glassesFrameMat);
      temple.position.set(gx - 0.18, headY + 0.02, sz * 0.29);
      g.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.10), sc.glassesFrameMat);
    bridge.position.set(gx + 0.01, headY + 0.02, 0);
    g.add(bridge);
  } else if (glassesStyle === 'sunglasses') {
    for (const sz of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.145, 0.21), sc.sunglassLensMat);
      lens.position.set(gx + 0.01, headY, sz * 0.145);
      g.add(lens);

      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.032, 0.024), sc.glassesFrameMat);
      temple.position.set(gx - 0.17, headY + 0.035, sz * 0.29);
      g.add(temple);
    }
    const browBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.50), sc.glassesFrameMat);
    browBar.position.set(gx + 0.015, headY + 0.072, 0);
    g.add(browBar);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.10), sc.glassesFrameMat);
    bridge.position.set(gx + 0.018, headY + 0.01, 0);
    g.add(bridge);
  }

  return g;
}

// ==================== SHARED 3D CHARACTER BUILDER (MATCH + PREVIEW) ====================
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
  group.add(rig);

  const scale = isGk ? 1.1 : 1.0;
  const skinMat = new THREE.MeshStandardMaterial({ color: app.skinColor, roughness: 0.45 });
  const collarMat = new THREE.MeshStandardMaterial({ color: resolvedKit.collar, roughness: 0.32 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: resolvedKit.sleeve, roughness: 0.34 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: resolvedKit.cuff, roughness: 0.34 });
  const sockMat = new THREE.MeshStandardMaterial({ color: resolvedKit.socks, roughness: 0.45 });
  const sockStripeMat = new THREE.MeshStandardMaterial({ color: resolvedKit.sockStripe, roughness: 0.42 });
  const bootMat = new THREE.MeshStandardMaterial({ color: app.bootColor, roughness: 0.32, metalness: 0.08 });

  // Torso (Jersey texture with front/back number!)
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.41 * scale, 0.47 * scale, 0.62 * scale, 20),
    new THREE.MeshStandardMaterial({
      map: getTorsoTexture(THREE, resolvedKit, app.jerseyNumber),
      roughness: 0.35,
      metalness: 0.04,
    })
  );
  torso.position.y = 0.80 * scale;
  rig.add(torso);

  // Rounded shoulder cap & collar ring
  const shoulderCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.41 * scale, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: resolvedKit.primary, roughness: 0.34 })
  );
  shoulderCap.scale.set(1, 0.35, 1);
  shoulderCap.position.y = 1.10 * scale;
  rig.add(shoulderCap);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24 * scale, 0.055 * scale, 8, 18), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.16 * scale;
  rig.add(collar);

  // Shorts cylinder with trim & shorts number
  const shorts = new THREE.Mesh(
    new THREE.CylinderGeometry(0.47 * scale, 0.43 * scale, 0.28 * scale, 18),
    new THREE.MeshStandardMaterial({
      map: getShortsTexture(THREE, resolvedKit, app.jerseyNumber),
      roughness: 0.42,
    })
  );
  shorts.position.y = 0.37 * scale;
  rig.add(shorts);

  // Head & expressive glossy eyes facing +X
  const head = new THREE.Mesh(sc.headGeo, skinMat);
  head.scale.setScalar(scale);
  head.position.y = 1.48 * scale;
  rig.add(head);

  for (const sz of [-1, 1]) {
    const eye = new THREE.Mesh(sc.eyeGeo, sc.eyeMat);
    eye.scale.setScalar(scale);
    eye.position.set(0.32 * scale, 1.50 * scale, sz * 0.145 * scale);
    rig.add(eye);
    const glint = new THREE.Mesh(sc.glintGeo, sc.whiteMat);
    glint.scale.setScalar(scale);
    glint.position.set(0.388 * scale, 1.53 * scale, sz * 0.13 * scale);
    rig.add(glint);
  }

  // Hair / Cap (preserved on both Outfield & GK!)
  const hairGroup = buildHairGroup(THREE, app.hairStyle, app.hairColor, isGk);
  hairGroup.scale.setScalar(scale);
  rig.add(hairGroup);

  // Glasses (independent layer: works with ANY hairstyle OR cap!)
  const glassesGroup = buildGlassesGroup(THREE, app.glasses);
  glassesGroup.scale.setScalar(scale);
  rig.add(glassesGroup);

  // Arms (sleeves + cuffs + skin hands; oversized goalie gloves for GK)
  for (const sz of [-1, 1]) {
    const armRoot = new THREE.Group();
    armRoot.position.set(0.02 * scale, 0.99 * scale, sz * 0.45 * scale);
    armRoot.rotation.x = sz * 0.42;

    const slv = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * scale, 0.105 * scale, 0.24 * scale, 8), sleeveMat);
    slv.position.y = -0.06 * scale;
    armRoot.add(slv);

    const cff = new THREE.Mesh(new THREE.CylinderGeometry(0.112 * scale, 0.112 * scale, 0.05 * scale, 8), cuffMat);
    cff.position.y = -0.18 * scale;
    armRoot.add(cff);

    if (isGk) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.19 * scale, 10, 8), sc.whiteMat);
      glove.position.set(0.12 * scale, -0.26 * scale, sz * 0.04 * scale);
      armRoot.add(glove);
    } else {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105 * scale, 8, 6), skinMat);
      hand.position.y = -0.26 * scale;
      armRoot.add(hand);
    }
    rig.add(armRoot);
  }

  // Sliding rail carriage collar under GK
  if (isGk) {
    const carriage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 10), sc.carriageMat);
    carriage.position.y = 0.18;
    group.add(carriage);
  }

  // Two legs with striped socks + sculpted 3D football boots (shared geometries!)
  const makeLegFoot = (sz) => {
    const footPivot = new THREE.Group();
    footPivot.position.set(0.0, 0.0, sz * 0.19 * scale);

    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * scale, 0.105 * scale, 0.20 * scale, 8), sockMat);
    sock.position.y = 0.18 * scale;
    footPivot.add(sock);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.12 * scale, 0.055 * scale, 8), sockStripeMat);
    stripe.position.y = 0.23 * scale;
    footPivot.add(stripe);

    const bootUpper = new THREE.Mesh(sc.bootUpperGeo, bootMat);
    bootUpper.scale.setScalar(scale);
    bootUpper.position.set(0.085 * scale, 0.085 * scale, 0);
    footPivot.add(bootUpper);

    const toe = new THREE.Mesh(sc.toeGeo, bootMat);
    toe.scale.set(1.05 * scale, 0.62 * scale, scale);
    toe.position.set(0.25 * scale, 0.08 * scale, 0);
    footPivot.add(toe);

    const sole = new THREE.Mesh(sc.soleGeo, sc.whiteMat);
    sole.scale.setScalar(scale);
    sole.position.set(0.095 * scale, 0.018 * scale, 0);
    footPivot.add(sole);

    for (let li = 0; li < 2; li++) {
      const lace = new THREE.Mesh(sc.laceGeo, sc.whiteMat);
      lace.scale.setScalar(scale);
      lace.position.set((0.12 + li * 0.065) * scale, 0.148 * scale, 0);
      footPivot.add(lace);
    }

    return footPivot;
  };

  const leftFoot = makeLegFoot(-1);
  const rightFoot = makeLegFoot(1);
  rig.add(leftFoot, rightFoot);

  const meshKey = appearanceKey(app, isGk ? resolvedKit.id : kitId, role, team);
  group.userData = { rig, leftFoot, rightFoot, isGk, team, meshKey };
  return { group, rig, leftFoot, rightFoot, meshKey };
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
