import { themes, questions, domains } from './data.js';
export function validAnswers(answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return {};
  return Object.fromEntries(questions.filter(q => Number.isInteger(answers[q.id]) && answers[q.id] >= 1 && answers[q.id] <= 5).map(q => [q.id, answers[q.id]]));
}
export function scoreAssessment(input) {
  const answers = validAnswers(input);
  if (Object.keys(answers).length !== questions.length) throw new Error('Answer all 102 statements before viewing results.');
  const ranked = themes.map(theme => {
    const total = questions.filter(q => q.themeId === theme.id).reduce((sum, q) => sum + answers[q.id], 0);
    return { ...theme, total, average: total / 3, score: Math.round((total - 3) / 12 * 100) };
  }).sort((a,b) => b.total - a.total || a.name.localeCompare(b.name));
  let previous = null, rank = 0;
  ranked.forEach((theme, index) => { if (theme.total !== previous) rank = index + 1; theme.rank = rank; previous = theme.total; });
  const domainScores = domains.map((domain, id) => {
    const members = ranked.filter(theme => theme.domain === id);
    return { ...domain, score: Math.round(members.reduce((sum, theme) => sum + theme.total - 3, 0) / (members.length * 12) * 100) };
  });
  return { ranked, domainScores, tiedAtFifth: ranked[4].total === ranked[5].total, uniform: new Set(Object.values(answers)).size === 1 };
}
export function reportText(result, date) {
  return `STRENGTHS ATLAS — PERSONAL REFLECTION\n${date}\n\nIndependent, unvalidated reflection tool. Not the official CliftonStrengths assessment or a prediction of Gallup results.\n\nTOP THEMES\n${result.ranked.slice(0,5).map(t => `${t.rank}. ${t.name} (${t.score}/100)\n${t.description}\nTry: ${t.action}\nWatch for: ${t.caution}`).join('\n\n')}\n\n${result.tiedAtFifth ? 'The fifth displayed theme is tied with others. Display order within ties is alphabetical.\n\n' : ''}ALL THEMES\n${result.ranked.map(t => `${t.rank}. ${t.name}: ${t.score}/100`).join('\n')}\n\nDOMAIN AVERAGES\n${result.domainScores.map(d => `${d.name}: ${d.score}/100`).join('\n')}\n\nMETHOD\nThree original statements per theme, each rated 1–5. Score = (sum - 3) / 12 × 100, rounded. Ties share ranks; alphabetical order is for display only. Domain scores average the unrounded theme scores, so domains with more themes do not receive extra weight. These are self-ratings, not percentiles or measures of ability. Lower scores do not establish weaknesses.\n`;
}
