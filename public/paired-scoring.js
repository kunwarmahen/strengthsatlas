import { themes, domains } from './data.js';
import { pairs, TIME_LIMIT_MS } from './paired-data.js';
export function validPairedAnswers(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  return Object.fromEntries(pairs.filter(pair => Number.isInteger(input[pair.id]) && input[pair.id] >= 0 && input[pair.id] <= 5).map(pair => [pair.id, input[pair.id]]));
}
export function normalizePairedState(input) {
  const answers = validPairedAnswers(input?.version === 1 ? input.answers : {});
  const cursor = pairs.findIndex(pair => !Object.hasOwn(answers, pair.id));
  const remainingMs = Number.isFinite(input?.remainingMs) ? Math.max(1, Math.min(TIME_LIMIT_MS, input.remainingMs)) : TIME_LIMIT_MS;
  return { version: 1, answers, started: input?.started === true || Object.keys(answers).length > 0,
    deadline: cursor !== -1 && Number.isFinite(input?.deadline) && input.deadline > 0 ? input.deadline : null,
    remainingMs, finishedAt: typeof input?.finishedAt === 'string' && !Number.isNaN(Date.parse(input.finishedAt)) ? input.finishedAt : null,
    note: typeof input?.note === 'string' ? input.note.slice(0, 5000) : '' };
}
export const nextPairIndex = state => pairs.findIndex(pair => !Object.hasOwn(state.answers, pair.id));
export function recordPair(state, value, now = Date.now()) {
  const index = nextPairIndex(state);
  if (index === -1 || state.deadline === null) return false;
  if (now >= state.deadline) value = 0;
  if (!Number.isInteger(value) || value < 0 || value > 5) return false;
  state.answers[pairs[index].id] = value;
  state.deadline = null; state.remainingMs = TIME_LIMIT_MS;
  if (nextPairIndex(state) === -1) state.finishedAt = new Date(now).toISOString();
  return true;
}
export function pausePair(state, now = Date.now()) {
  if (state.deadline === null) return;
  if (now >= state.deadline) { recordPair(state, 0, now); return; }
  state.remainingMs = Math.min(TIME_LIMIT_MS, state.deadline - now); state.deadline = null;
}
export function scorePairedAssessment(input) {
  const answers = validPairedAnswers(input);
  if (Object.keys(answers).length !== pairs.length) throw new Error('Finish all 200 pairs before viewing a report.');
  const scores = themes.map(theme => ({ ...theme, credits: 0, observations: 0, exposures: 0 }));
  let skipped = 0;
  for (const pair of pairs) {
    scores[pair.left.themeId].exposures++; scores[pair.right.themeId].exposures++;
    const value = answers[pair.id];
    if (value === 0) { skipped++; continue; }
    const left = (5 - value) / 4;
    for (const [side, credit] of [[pair.left, left], [pair.right, 1 - left]]) { scores[side.themeId].credits += credit; scores[side.themeId].observations++; }
  }
  const ranked = scores.map(theme => ({ ...theme, score: theme.observations ? Math.round(theme.credits / theme.observations * 100) : null })).sort((a, b) => {
    if (!a.observations || !b.observations) return Number(Boolean(b.observations)) - Number(Boolean(a.observations)) || a.name.localeCompare(b.name);
    return b.credits * a.observations - a.credits * b.observations || a.name.localeCompare(b.name);
  });
  let previous = null, rank = 0;
  ranked.forEach((theme, i) => {
    if (!theme.observations) { theme.rank = null; return; }
    if (!previous || theme.credits * previous.observations !== previous.credits * theme.observations) rank = i + 1;
    theme.rank = rank; previous = theme;
  });
  const domainScores = domains.map((domain, id) => {
    const measured = ranked.filter(t => t.domain === id && t.observations);
    return { ...domain, score: measured.length ? Math.round(measured.reduce((sum, t) => sum + t.credits / t.observations, 0) / measured.length * 100) : null };
  });
  return { ranked, domainScores, skipped, answered: pairs.length - skipped, missingThemes: ranked.filter(t => !t.observations).length,
    tiedAtFifth: Boolean(ranked[4]?.observations && ranked[5]?.rank === ranked[4].rank), uniform: new Set(Object.values(answers).filter(v => v !== 0)).size === 1 };
}
export const pairedMethod = 'For each answered pair, choices 1–5 give the left theme 1, 0.75, 0.5, 0.25, or 0 preference credit; the right theme receives the remainder. A theme score is its credits divided by its answered appearances × 100, rounded. Timeouts receive no credit and are excluded from averages. A theme with no answered appearances is unranked. Domain scores average the unrounded scores of measured themes. Ties use unrounded scores, share ranks, and display alphabetically. These are relative preferences between the presented statements, not ability scores, population percentiles, or official CliftonStrengths results. The modes use different questions and scoring; their scores are not interchangeable.';
export function pairedReportText(result, date) {
  return `STRENGTHS ATLAS — 200-PAIR REFLECTION\n${date}\n\nIndependent, unvalidated assessment with original statements. Not affiliated with Gallup and not the official CliftonStrengths assessment.\n\nAnswered: ${result.answered}/200; timed out: ${result.skipped}.\n${result.uniform ? 'The same scale position was used throughout answered pairs. A preference for one side can distort this profile.\n' : ''}${result.tiedAtFifth ? 'The fifth displayed theme is tied with themes below it.\n' : ''}\nALL THEMES\n${result.ranked.map(t => `${t.rank ?? '—'}. ${t.name}: ${t.score === null ? 'Not enough data' : t.score + '/100'} (${t.observations}/${t.exposures} answered appearances)\n${t.description}\nTry: ${t.action}\nWatch for: ${t.caution}`).join('\n\n')}\n\nDOMAIN SCORES\n${result.domainScores.map(d => `${d.name}: ${d.score ?? 'Unavailable'}`).join('\n')}\n\nMETHOD\n${pairedMethod}\nFewer answered appearances mean less coverage, not a weaker strength. Opponent selection also affects preference scores. Use examples from your life to reflect on these results.\n`;
}
