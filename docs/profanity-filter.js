// Zero-dependency Turkish & English anti-bypass profanity filter & username validator

const TURKISH_FOLD_MAP = {
  'İ': 'i',
  'I': 'i',
  'ı': 'i',
  'Ç': 'c',
  'ç': 'c',
  'Ğ': 'g',
  'ğ': 'g',
  'Ö': 'o',
  'ö': 'o',
  'Ş': 's',
  'ş': 's',
  'Ü': 'u',
  'ü': 'u',
};

const LEET_MAP = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

export function foldTurkish(str) {
  if (typeof str !== 'string') return '';
  let out = '';
  for (const ch of str) {
    out += TURKISH_FOLD_MAP[ch] !== undefined ? TURKISH_FOLD_MAP[ch] : ch;
  }
  return out.replace(/\u0307/g, '').toLowerCase();
}

function applyLeetspeak(str) {
  let out = '';
  for (const ch of str) {
    out += LEET_MAP[ch] !== undefined ? LEET_MAP[ch] : ch;
  }
  return out;
}

function collapseRepeats(str) {
  return str.replace(/(.)\1+/g, '$1');
}

export function normalizeForProfanity(str) {
  const preLeet = foldTurkish(str);
  const folded = applyLeetspeak(preLeet);
  const rawTokens = folded.split(/[._\-\s]+/).filter(Boolean);
  const preTokens = preLeet.split(/[._\-\s]+/).filter(Boolean);
  const tokens = [];
  for (const tok of rawTokens) {
    tokens.push(tok);
    const collapsed = collapseRepeats(tok);
    if (collapsed !== tok) tokens.push(collapsed);
  }
  for (const tok of preTokens) {
    const stripped = tok.replace(/\d+$/g, '');
    if (stripped) {
      tokens.push(stripped);
      const collapsed = collapseRepeats(stripped);
      if (collapsed !== stripped) tokens.push(collapsed);
    }
  }
  const squashedRaw = folded.replace(/[._\-\s]+/g, '');
  const squashedCollapsed = collapseRepeats(squashedRaw);
  return {
    tokens,
    squashedRaw,
    squashedCollapsed,
  };
}

// Short roots checked strictly on token/word boundaries to prevent false positives
// on normal Turkish words and football names (e.g., 'amel' / 'top' / 'mal' / 'it' are NOT blocked).
const RAW_EXACT_BANNED = [
  'am', 'amk', 'aq', 'amq', 'mk', 'sg', 'oc', 'pic', 'got', 'bok', 'sik',
  'skm', 'sktr', 'aqm', 'ibn', 'pst',
  'ass', 'cum', 'fuk', 'fck', 'wtf', 'stfu', 'hoe', 'tit', 'sex', 'fag',
  'kok', 'cok', 'dik', 'cnt', 'bch', 'kys',
];

// Unambiguous explicit Turkish & English profanity/slurs matched as substrings
// on normalized dot/underscore/space-stripped and repeat-collapsed text.
const RAW_SUBSTRING_BANNED = [
  // Turkish
  'siktir', 'sikim', 'sikeyim', 'sikerim', 'sikis', 'sikik', 'ziktir',
  'orospu', 'orosbu', 'amcik', 'yarak', 'yarrak', 'dalyarak',
  'tasak', 'tassak', 'dasak', 'gotten', 'gotveren', 'gotlek',
  'ibne', 'pezevenk', 'kahpe', 'kaltak', 'surtuk', 'fahise', 'kerhane',
  'yavsak', 'pust', 'gavat', 'serefsiz', 'namussuz', 'kodumun',
  'sokuk', 'sokayim', 'sokerim', 'ananisik', 'anasinisik', 'bacisik',
  'avradini', 'aminakoy', 'amkoy', 'koyayim', 'piclik', 'picoglu',
  'ocoglu', 'boktan', 'gerizekali', 'kevase', 'porno', 'tecavuz',
  'terorist', 'nazi', 'hitler',
  // English
  'fuck', 'fuker', 'fcker', 'motherfucker', 'shit', 'bitch', 'bastard',
  'asshole', 'dickhead', 'cocksucker', 'cunt', 'whore', 'slut',
  'nigger', 'nigga', 'niga', 'faggot', 'fagot', 'retard',
  'blowjob', 'handjob', 'porn', 'hentai', 'rapist', 'pedophile',
  'killyourself', 'killurself',
];

const EXACT_BANNED_SET = new Set();
for (const word of RAW_EXACT_BANNED) {
  const f = foldTurkish(word);
  EXACT_BANNED_SET.add(f);
  EXACT_BANNED_SET.add(collapseRepeats(f));
}

const SUBSTRING_BANNED_LIST = Array.from(
  new Set(
    RAW_SUBSTRING_BANNED.flatMap((word) => {
      const f = foldTurkish(word);
      const c = collapseRepeats(f);
      return c !== f ? [f, c] : [f];
    })
  )
);

export function containsProfanity(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const { tokens, squashedRaw, squashedCollapsed } = normalizeForProfanity(raw);

  for (const tok of tokens) {
    if (EXACT_BANNED_SET.has(tok)) return true;
    // Also strip trailing numeric suffix on short exact roots (e.g. "amk123", "sik_99")
    const strippedNum = tok.replace(/\d+$/g, '');
    if (strippedNum && EXACT_BANNED_SET.has(strippedNum)) return true;
  }

  // Handle common short root split by underscore/number around edges (e.g. "amk_pro", "pro_oc")
  for (const word of SUBSTRING_BANNED_LIST) {
    if (squashedRaw.includes(word) || squashedCollapsed.includes(word)) {
      return true;
    }
  }

  return false;
}

const USERNAME_ALLOWED_RE = /^[a-zA-Z0-9_çğıİöşüÇĞÖŞÜ]+$/u;

export function toUsernameLower(username) {
  return String(username || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/\u0307/g, '')
    .toLowerCase();
}

export function validateUsername(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Lütfen geçerli bir kullanıcı adı girin.' };
  }
  if (raw !== raw.trim()) {
    return { ok: false, error: 'Kullanıcı adının başında veya sonunda boşluk olamaz.' };
  }
  const username = raw;
  if (username.length < 3 || username.length > 16) {
    return { ok: false, error: 'Kullanıcı adı 3 ile 16 karakter arasında olmalıdır.' };
  }
  if (!USERNAME_ALLOWED_RE.test(username)) {
    return { ok: false, error: 'Sadece harf, rakam ve alt çizgi (_) kullanabilirsiniz.' };
  }
  if (containsProfanity(username)) {
    return { ok: false, error: 'Bu kullanıcı adı uygun değil, lütfen başka bir ad seçin.' };
  }
  return {
    ok: true,
    username,
    usernameLower: toUsernameLower(username),
  };
}
