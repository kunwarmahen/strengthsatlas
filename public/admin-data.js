import { questions } from './data.js';
import { validAnswers } from './scoring.js';
import { normalizePairedState } from './paired-scoring.js';
import { pairs } from './paired-data.js';
export function adminProfileSummary(user) {
  const original = validAnswers(user.profile?.answers), paired = normalizePairedState(user.pairedProfile);
  const originalCount = Object.keys(original).length, pairedCount = Object.keys(paired.answers).length;
  const answered = Object.values(paired.answers).filter(value => value > 0).length;
  return { original: { answered: originalCount, total: questions.length, complete: originalCount === questions.length },
    paired: { processed: pairedCount, answered, skipped: pairedCount - answered, total: pairs.length, complete: pairedCount === pairs.length } };
}
export function adminProfileDetail(user, identity) {
  const answers = validAnswers(user.profile?.answers);
  return { user: identity, progress: adminProfileSummary(user), original: { version: 1, answers,
    page: Number.isInteger(user.profile?.page) ? Math.max(0, Math.min(16, user.profile.page)) : 0,
    completed: Object.keys(answers).length === questions.length,
    finishedAt: typeof user.profile?.finishedAt === 'string' && !Number.isNaN(Date.parse(user.profile.finishedAt)) ? user.profile.finishedAt : null,
    note: typeof user.profile?.note === 'string' ? user.profile.note.slice(0, 5000) : '' },
    paired: normalizePairedState(user.pairedProfile) };
}
