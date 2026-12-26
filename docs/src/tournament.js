// 16-Team Single-Elimination Knockout Tournament Engine ("Son 16")
import { DEFAULT_ARENA, sanitizeArenaId } from './constants.js?v=20261226_planball_v2';
import { TEAM_KITS, isKitClash, pickContrastingKit, sanitizeKitId } from './kits.js?v=20261226_planball_v2';

export const ROUND_KEYS = ['r16', 'qf', 'sf', 'final'];
export const ROUND_AI_DIFFICULTY = [0.95, 1.06, 1.16, 1.26];

export const TOURNAMENT_AI_CLUBS = [
  { id: 'ai_ispanya', name: 'İspanya FC', code: 'ISP', kitId: 'red_white', crestBg: '#D92B2B', crestAccent: '#F5C518', strength: 0.94 },
  { id: 'ai_kartal', name: 'Kara Kartal', code: 'KRK', kitId: 'yellow_black', crestBg: '#1C1C1E', crestAccent: '#F5C518', strength: 0.89 },
  { id: 'ai_portakal', name: 'Portakal SK', code: 'PRT', kitId: 'orange_navy', crestBg: '#F47A20', crestAccent: '#1B2B4B', strength: 0.87 },
  { id: 'ai_flamingo', name: 'Flamingo Utd', code: 'FLM', kitId: 'pink_black', crestBg: '#EC4899', crestAccent: '#18181B', strength: 0.81 },
  { id: 'ai_turkuaz', name: 'Turkuaz City', code: 'TRK', kitId: 'turquoise_gold', crestBg: '#17A5A8', crestAccent: '#E5B84B', strength: 0.88 },
  { id: 'ai_beyaz', name: 'Real Beyaz', code: 'RBY', kitId: 'white_gold', crestBg: '#F8FAFC', crestAccent: '#D9AD42', strength: 0.95 },
  { id: 'ai_panter', name: 'Sarı Panter', code: 'SRP', kitId: 'yellow_black', crestBg: '#F5C518', crestAccent: '#1C1C1E', strength: 0.84 },
  { id: 'ai_atlas', name: 'Atlas Gücü', code: 'ATL', kitId: 'orange_navy', crestBg: '#1B2B4B', crestAccent: '#F47A20', strength: 0.85 },
  { id: 'ai_kizil', name: 'Kızıl Yıldız', code: 'KZL', kitId: 'red_white', crestBg: '#B91C1C', crestAccent: '#FFFFFF', strength: 0.86 },
  { id: 'ai_pembe', name: 'Nova Pink', code: 'NVP', kitId: 'pink_black', crestBg: '#DB2777', crestAccent: '#FCE7F3', strength: 0.78 },
  { id: 'ai_ege', name: 'Ege Fırtına', code: 'EGE', kitId: 'turquoise_gold', crestBg: '#0E7490', crestAccent: '#FACC15', strength: 0.83 },
  { id: 'ai_kral', name: 'Altın Taç', code: 'ALT', kitId: 'white_gold', crestBg: '#D9AD42', crestAccent: '#1F2937', strength: 0.91 },
  { id: 'ai_bozkurt', name: 'Demir Spor', code: 'DMR', kitId: 'red_white', crestBg: '#991B1B', crestAccent: '#FDE68A', strength: 0.82 },
  { id: 'ai_ari', name: 'Arı Birliği', code: 'ARI', kitId: 'yellow_black', crestBg: '#EAB308', crestAccent: '#111827', strength: 0.80 },
  { id: 'ai_dalga', name: 'Mavi Dalga', code: 'DLG', kitId: 'turquoise_gold', crestBg: '#0284C7', crestAccent: '#E0F2FE', strength: 0.90 },
];

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function makeTeamCode(name) {
  const cleaned = String(name || 'FC')
    .replace(/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]/g, '')
    .toUpperCase();
  return (cleaned.slice(0, 3) || 'YOU').padEnd(2, 'X');
}

function buildRoundArenas(arenaMode) {
  if (arenaMode === 'random') {
    const base = shuffle(['sokak', 'halisaha', 'orman']);
    const fourth = ['sokak', 'halisaha', 'orman'][Math.floor(Math.random() * 3)];
    return [base[0], base[1], base[2], fourth];
  }
  const fixed = sanitizeArenaId(arenaMode || DEFAULT_ARENA);
  return [fixed, fixed, fixed, fixed];
}

export function createTournament({
  teamName = 'FC Striker',
  kitId = 'turquoise_gold',
  teamSize = 3,
  arenaMode = 'random',
  rulesMode = 'normal',
  isCoop = false,
} = {}) {
  const safeKit = sanitizeKitId(kitId);
  const kitMeta = TEAM_KITS[safeKit];
  const cleanName = String(teamName || 'FC Striker').trim().slice(0, 18) || 'FC Striker';
  const safeSize = Math.max(2, Math.min(5, Math.round(Number(teamSize) || 3)));
  const safeRulesMode = rulesMode === 'realistic' ? 'realistic' : 'normal';
  const safeArenaMode = safeRulesMode === 'realistic'
    ? 'gercekci'
    : (arenaMode === 'random' ? 'random' : sanitizeArenaId(arenaMode));

  const playerTeam = {
    id: 'player_club',
    name: cleanName,
    code: makeTeamCode(cleanName),
    kitId: safeKit,
    crestBg: kitMeta ? kitMeta.primary : '#17A5A8',
    crestAccent: kitMeta ? kitMeta.secondary : '#E5B84B',
    strength: 0.9,
    isPlayer: true,
  };

  const opponents = shuffle(TOURNAMENT_AI_CLUBS).map((c) => ({ ...c, isPlayer: false }));
  const teams = [playerTeam, ...opponents]; // Player anchored at Left Bracket slot 0

  const r16 = [];
  for (let i = 0; i < 8; i++) {
    r16.push({
      id: `r0_m${i}`,
      roundIndex: 0,
      matchIndex: i,
      teamA: teams[i * 2].id,
      teamB: teams[i * 2 + 1].id,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      goldenGoal: false,
      played: false,
    });
  }
  const makeEmptyRound = (roundIndex, count) =>
    Array.from({ length: count }, (_, i) => ({
      id: `r${roundIndex}_m${i}`,
      roundIndex,
      matchIndex: i,
      teamA: null,
      teamB: null,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      goldenGoal: false,
      played: false,
    }));

  const rounds = [r16, makeEmptyRound(1, 4), makeEmptyRound(2, 2), makeEmptyRound(3, 1)];

  return {
    id: `t_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
    config: {
      teamName: cleanName,
      kitId: safeKit,
      teamSize: safeSize,
      arenaMode: safeArenaMode,
      rulesMode: safeRulesMode,
      isCoop: Boolean(isCoop),
    },
    teams,
    rounds,
    roundArenas: safeRulesMode === 'realistic' ? ['gercekci', 'gercekci', 'gercekci', 'gercekci'] : buildRoundArenas(safeArenaMode),
    currentRound: 0,
    status: 'active', // 'active' | 'champion' | 'eliminated'
    eliminatedRound: null,
    playerTeamId: 'player_club',
  };
}

export function getTeamById(tourn, teamId) {
  if (!tourn || !teamId) return null;
  return tourn.teams.find((t) => t.id === teamId) || null;
}

export function getPlayerCurrentMatch(tourn) {
  if (!tourn || tourn.status !== 'active') return null;
  const round = tourn.rounds[tourn.currentRound];
  if (!round) return null;
  return round.find((m) => m.teamA === tourn.playerTeamId || m.teamB === tourn.playerTeamId) || null;
}

export function getMatchSetupForCurrentRound(tourn) {
  if (!tourn || tourn.status !== 'active') return null;
  const match = getPlayerCurrentMatch(tourn);
  if (!match) return null;
  const isPlayerA = match.teamA === tourn.playerTeamId;
  const playerTeam = getTeamById(tourn, isPlayerA ? match.teamA : match.teamB);
  const opponentTeam = getTeamById(tourn, isPlayerA ? match.teamB : match.teamA);
  if (!playerTeam || !opponentTeam) return null;

  const playerKit = sanitizeKitId(playerTeam.kitId);
  const oppKitRaw = sanitizeKitId(opponentTeam.kitId);
  const resolvedOppKit = isKitClash(playerKit, oppKitRaw) ? pickContrastingKit(playerKit) : oppKitRaw;
  const rIdx = tourn.currentRound;

  return {
    roundIndex: rIdx,
    roundKey: ROUND_KEYS[rIdx] || 'final',
    arena: tourn.roundArenas[rIdx] || DEFAULT_ARENA,
    realisticRules: tourn.config?.rulesMode === 'realistic',
    aiDifficulty: ROUND_AI_DIFFICULTY[rIdx] || 1.1,
    teamSize: tourn.config.teamSize,
    playerTeam,
    opponentTeam,
    teamKits: {
      blue: playerKit,
      red: resolvedOppKit,
    },
  };
}

function simulateAiMatchResult(teamA, teamB) {
  const sA = teamA ? teamA.strength : 0.82;
  const sB = teamB ? teamB.strength : 0.82;
  const diff = (sA - sB) * 1.4;
  const r = Math.random() + diff * 0.4;

  let scoreA = 0;
  let scoreB = 0;
  let goldenGoal = false;

  const templates = [
    [1, 0],
    [2, 1],
    [2, 0],
    [3, 1],
    [3, 2],
    [1, 1],
    [2, 2],
  ];
  const pick = templates[Math.floor(Math.random() * templates.length)];
  if (pick[0] === pick[1]) {
    // Tied at 90' -> Golden Goal sudden-death winner (no draws allowed!)
    scoreA = pick[0];
    scoreB = pick[1];
    goldenGoal = true;
    if (r >= 0.48) scoreA += 1;
    else scoreB += 1;
  } else if (r >= 0.48) {
    scoreA = pick[0];
    scoreB = pick[1];
  } else {
    scoreA = pick[1];
    scoreB = pick[0];
  }

  return {
    scoreA,
    scoreB,
    goldenGoal,
    winnerId: scoreA > scoreB ? teamA.id : teamB.id,
  };
}

export function recordPlayerMatchAndAdvance(tourn, { playerScore = 0, oppScore = 0, goldenGoal = false } = {}) {
  if (!tourn || tourn.status !== 'active') return null;
  const rIdx = tourn.currentRound;
  const round = tourn.rounds[rIdx];
  if (!round) return null;

  const pMatch = getPlayerCurrentMatch(tourn);
  if (!pMatch) return null;

  const isPlayerA = pMatch.teamA === tourn.playerTeamId;
  const safePlayerScore = Math.max(0, Math.round(Number(playerScore) || 0));
  const safeOppScore = Math.max(0, Math.round(Number(oppScore) || 0));

  // Knockout safety: break any unexpected equal score in favor of sudden-death Golden Goal
  let finalP = safePlayerScore;
  let finalO = safeOppScore;
  let usedGG = Boolean(goldenGoal);
  if (finalP === finalO) {
    finalP += 1;
    usedGG = true;
  }

  pMatch.scoreA = isPlayerA ? finalP : finalO;
  pMatch.scoreB = isPlayerA ? finalO : finalP;
  pMatch.goldenGoal = usedGG;
  pMatch.played = true;
  pMatch.winnerId = finalP > finalO ? tourn.playerTeamId : (isPlayerA ? pMatch.teamB : pMatch.teamA);

  const oppTeam = getTeamById(tourn, isPlayerA ? pMatch.teamB : pMatch.teamA);
  const playerWon = pMatch.winnerId === tourn.playerTeamId;

  // Simulate every other match in the same round with realistic scores (zero draws)
  for (const m of round) {
    if (m.played) continue;
    if (!m.teamA || !m.teamB) continue;
    const tA = getTeamById(tourn, m.teamA);
    const tB = getTeamById(tourn, m.teamB);
    const simRes = simulateAiMatchResult(tA, tB);
    m.scoreA = simRes.scoreA;
    m.scoreB = simRes.scoreB;
    m.goldenGoal = simRes.goldenGoal;
    m.winnerId = simRes.winnerId;
    m.played = true;
  }

  // Advance winners into next round bracket slots
  const nextRound = tourn.rounds[rIdx + 1];
  if (nextRound) {
    for (let i = 0; i < round.length; i++) {
      const nextMatch = nextRound[Math.floor(i / 2)];
      if (!nextMatch) continue;
      if (i % 2 === 0) nextMatch.teamA = round[i].winnerId;
      else nextMatch.teamB = round[i].winnerId;
    }
  }

  const isChampion = playerWon && rIdx === 3;
  const isEliminated = !playerWon;

  if (isChampion) {
    tourn.status = 'champion';
  } else if (isEliminated) {
    tourn.status = 'eliminated';
    tourn.eliminatedRound = rIdx;
  } else {
    tourn.currentRound = rIdx + 1;
  }

  return {
    advanced: playerWon && !isChampion,
    isChampion,
    isEliminated,
    roundPlayed: rIdx,
    roundKey: ROUND_KEYS[rIdx] || 'final',
    opponentName: oppTeam ? oppTeam.name : '',
    scoreText: `${finalP} - ${finalO}`,
    goldenGoal: usedGG,
  };
}
