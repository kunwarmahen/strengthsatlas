import { themes, domains } from './data.js';
import { pairs, TIME_LIMIT_MS } from './paired-data.js';
import { normalizePairedState, nextPairIndex, recordPair, pausePair, scorePairedAssessment, pairedMethod, pairedReportText } from './paired-scoring.js';
const storageKey = 'strengths-atlas-paired-v1';
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const labels = ['Much more like A', 'Somewhat more like A', 'Both equally', 'Somewhat more like B', 'Much more like B'];
export function createPairedExperience({ main, api, user, notify }) {
  let state, loading, interval, queue = Promise.resolve(), dirty = false, sequence = 0, viewVersion = 0;
  function stopTimer() { clearInterval(interval); interval = null; }
  async function load() {
    if (!loading) loading = (async () => {
      let saved;
      if (user) saved = await api('/api/paired-profile');
      else { try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch { saved = null; } }
      state = normalizePairedState(saved);
    })().catch(error => { loading = null; throw error; });
    await loading;
  }
  function save() {
    dirty = true;
    const id = ++sequence, snapshot = structuredClone({ ...state, ownerId: user?.id });
    document.querySelector('#save-status').textContent = 'Saving…';
    queue = queue.catch(() => {}).then(async () => {
      if (user) await api('/api/paired-profile', 'PUT', snapshot);
      else localStorage.setItem(storageKey, JSON.stringify(snapshot));
    });
    queue.then(() => { if (id === sequence) { dirty = false; document.querySelector('#save-status').textContent = user ? 'Saved to profile' : 'Saved in browser'; } }, error => {
      if (id === sequence) { document.querySelector('#save-status').textContent = 'Not saved'; notify(error.message + ' Keep this tab open. Use Retry save below.'); }
    });
    return queue;
  }
  function retryButton() {
    return '<button class="text-link" id="paired-retry">Retry save</button>';
  }
  function attachRetry() { const button = document.querySelector('#paired-retry'); if (button) button.onclick = () => { save(); }; }
  function leave() {
    viewVersion++;
    stopTimer();
    if (state?.deadline !== null && state?.deadline !== undefined) { pausePair(state); save(); }
  }
  function intro(message = '') {
    stopTimer();
    const attempted = Object.keys(state.answers).length, finished = nextPairIndex(state) === -1;
    main.innerHTML = `<section class="section narrow paired-intro"><div class="eyebrow">A DIFFERENT LENS ON YOUR STRENGTHS</div><h1 class="page-title">Two statements.<br><em>Your natural preference.</em></h1><p class="lead">200 original pairs. Five ways to express your preference. Across all 34 themes.</p><div class="notice"><strong>Independent and unvalidated.</strong> These are original reflection prompts and transparent preference scores, not Gallup’s questions, scoring, or official CliftonStrengths results. Your existing 102-statement assessment and results are kept separately.</div>${message ? `<p class="notice" role="status">${esc(message)}</p>` : ''}<div class="paired-instructions"><h2>How it works</h2><ul><li>Choose whether statement A or B is more like you, or select “Both equally.”</li><li>You have 20 seconds per pair. Select your preference, then confirm before the timer ends. Unconfirmed pairs time out and are excluded from scores.</li><li>Pause whenever you need. The current pair retains its remaining time. Reloading counts elapsed time; it does not reset a pair’s timer.</li><li>Confirmed and timed-out pairs are final for this attempt. You can review them in your report.</li><li>Allow around 30–45 minutes; using the full 20 seconds on every pair can take about 67 minutes, plus breaks.</li></ul></div><p><strong>${attempted} of 200 pairs completed</strong>${!finished && state.started ? ` · ${Math.ceil(state.remainingMs / 1000)} seconds remaining on the next pair` : ''}</p><div class="paired-actions">${finished ? '<a class="button" href="#paired-results">View paired results →</a>' : `<button class="button" id="paired-begin">${state.started ? 'Resume paired assessment' : 'Start 200-pair assessment'} →</button>`}<a class="button secondary" href="#${user ? 'account' : 'home'}">Back to ${user ? 'profile' : 'home'}</a>${retryButton()}</div><p class="small-note">${user ? 'Saved to a separate section of your profile on this server.' : 'Guest progress saves separately in this browser.'} No existing assessment data will be overwritten.</p></section>`;
    attachRetry();
    const begin = document.querySelector('#paired-begin'); if (begin) begin.onclick = () => { run(); };
  }
  function run() {
    stopTimer();
    const index = nextPairIndex(state);
    if (index === -1) { location.hash = 'paired-results'; return; }
    state.started = true;
    state.deadline = Date.now() + state.remainingMs;
    save();
    const pair = pairs[index];
    main.innerHTML = `<section class="section narrow paired-question"><div class="assessment-top"><button class="text-link" id="paired-pause">← Pause & save</button><span>PAIR ${index + 1} OF 200</span></div><progress value="${index}" max="200" aria-label="Paired assessment completion"></progress><div class="paired-timer"><span>Time to confirm</span><strong id="pair-seconds" role="timer" aria-live="off">${Math.ceil(state.remainingMs / 1000)} seconds</strong></div><div class="eyebrow">THINK ABOUT YOUR USUAL SELF</div><h1 class="page-title">Which is more<br><em>like you?</em></h1><div class="pair-statements"><article><span>A</span><p>${esc(pair.left.text)}</p></article><article><span>B</span><p>${esc(pair.right.text)}</p></article></div><form id="paired-form"><fieldset><legend>Choose your preference between statements A and B</legend><div class="choices paired-choices">${labels.map((label, i) => `<label><input type="radio" name="preference" value="${i + 1}" required><span>${i + 1}<small>${label}</small></span></label>`).join('')}</div></fieldset><div class="paired-actions"><button class="button" type="submit" id="paired-confirm">Confirm & ${index === 199 ? 'finish' : 'next'} →</button>${retryButton()}</div><p class="small-note">Neither side is better. Timeouts are recorded as skipped, not neutral. This is an independent reflection tool.</p></form></section>`;
    attachRetry();
    document.querySelector('#paired-pause').onclick = () => { pausePair(state); save(); intro('Paused. Your remaining time has been saved.'); main.focus(); };
    document.querySelector('#paired-form').onsubmit = event => {
      event.preventDefault();
      const selected = document.querySelector('[name="preference"]:checked');
      if (selected) advance(Number(selected.value));
    };
    const tick = () => {
      if (state.deadline === null) return;
      const remaining = state.deadline - Date.now();
      document.querySelector('#pair-seconds').textContent = `${Math.max(0, Math.ceil(remaining / 1000))} seconds`;
      document.querySelector('.paired-timer').classList.toggle('urgent', remaining <= 5000);
      if (remaining <= 0) advance(0);
    };
    function advance(value) {
      stopTimer();
      if (!recordPair(state, value)) return;
      save();
      if (nextPairIndex(state) === -1) { location.hash = 'paired-results'; }
      else if (document.hidden) intro('The current pair timed out while this tab was in the background. Resume when you are ready.');
      else { run(); if (value === 0) notify('The previous pair timed out and was recorded as skipped.'); }
      main.focus();
    }
    interval = setInterval(tick, 100);
    main.focus(); window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type })), link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function report() {
    stopTimer();
    if (nextPairIndex(state) !== -1) { intro('Finish all 200 pairs to see this mode’s report.'); return; }
    const result = scorePairedAssessment(state.answers), date = new Date(state.finishedAt || Date.now()).toLocaleDateString();
    const top = result.ranked.filter(t => t.observations).slice(0, 5);
    main.innerHTML = `<section class="section results paired-results"><div class="eyebrow">YOUR 200-PAIR REFLECTION · ${esc(date)}</div><div class="result-heading"><div><h1 class="page-title">Your preferences.<br><em>A starting point for growth.</em></h1><p class="lead">${result.answered} pairs answered · ${result.skipped} timed out. Scores reflect relative choices between the statements presented.</p></div><div class="report-actions"><button class="button" id="paired-download">Download paired report ↓</button><button class="button secondary" id="paired-print">Print / Save PDF</button></div></div><div class="notice">Independent, unvalidated results. These are not official CliftonStrengths results and cannot be compared numerically with your 102-statement scores. ${result.tiedAtFifth ? 'The fifth displayed theme is tied with themes below it. ' : ''}${result.uniform ? 'You used the same scale position throughout answered pairs; side preference can distort this profile. ' : ''}${result.skipped ? 'Skipped pairs reduce coverage. ' : ''}${result.missingThemes ? `${result.missingThemes} themes have no answered appearances and are unranked.` : ''}</div><h2>${top.length ? 'Your highest displayed themes' : 'No ranked profile available'}</h2>${!top.length ? '<p>No pairs were answered. Timeouts do not provide preference scores.</p>' : ''}<div class="top-themes">${top.map(t => `<article class="strength-card" style="--domain:${domains[t.domain].color}"><div class="strength-top"><span class="rank">${t.rank}</span><span class="badge">${domains[t.domain].name}</span><span class="score">${t.score}<small>/100</small></span></div><h3>${t.name}</h3><p>${t.description}</p><p>${t.observations}/${t.exposures} appearances answered.</p><div class="strength-advice"><strong>TRY THIS</strong><p>${t.action}</p><strong>WATCH FOR</strong><p>${t.caution}</p></div></article>`).join('')}</div><div class="results-columns"><section><h2>Domain preferences</h2><p class="muted">Average of the measured themes in each domain; these do not add to 100%.</p>${result.domainScores.map(d => `<div class="domain-bar" style="--domain:${d.color}"><div><strong>${d.name}</strong><span>${d.score === null ? 'Unavailable' : d.score + '/100'}</span></div>${d.score === null ? '' : `<progress max="100" value="${d.score}" aria-label="${d.name} preference"></progress>`}</div>`).join('')}<div class="reflection-box"><h3>Your next step</h3><label for="paired-note">A note for this assessment</label><textarea id="paired-note" maxlength="5000" rows="4"></textarea><p class="small-note">Saved separately for this mode; not included in downloads.</p></div></section><section><h2>All 34 themes</h2><p class="muted">Coverage is answered appearances / total appearances. Lower scores do not establish weaknesses.</p><div class="rank-list">${result.ranked.map(t => `<details><summary><span class="list-rank">${t.rank ?? '—'}</span><strong>${t.name}</strong><span>${t.score === null ? 'Unranked' : t.score + '/100'}</span></summary><div class="detail-body"><p>${t.description}</p><p>Coverage: ${t.observations}/${t.exposures}</p><p><strong>Try:</strong> ${t.action}</p><p><strong>Watch for:</strong> ${t.caution}</p></div></details>`).join('')}</div></section></div><section class="method"><h2>How these scores work</h2><p>${pairedMethod}</p><p>The 200 pairs use 400 original statement appearances. Each theme appears 11 or 12 times, with a different opposing theme on each appearance. Fewer answered appearances mean less coverage, not a weaker strength. Opponent selection also affects the scores.</p></section><details class="paired-review"><summary>Review all 200 responses</summary>${pairs.map((p, i) => `<div><strong>${i + 1}. ${state.answers[p.id] === 0 ? 'Timed out / skipped' : labels[state.answers[p.id] - 1]}</strong><p>A: ${esc(p.left.text)}</p><p>B: ${esc(p.right.text)}</p></div>`).join('')}</details><div class="report-bottom"><a class="button secondary" href="#${user ? 'account' : 'home'}">Back to ${user ? 'profile' : 'home'}</a><button class="text-link" id="paired-json">Export paired answers (JSON)</button>${retryButton()}</div></section>`;
    attachRetry();
    document.querySelector('#paired-note').value = state.note;
    document.querySelector('#paired-note').oninput = event => { state.note = event.target.value; save(); };
    document.querySelector('#paired-download').onclick = () => download('strengths-atlas-paired-report.txt', pairedReportText(result, date), 'text/plain');
    document.querySelector('#paired-print').onclick = () => window.print();
    document.querySelector('#paired-json').onclick = () => download('strengths-atlas-paired-answers.json', JSON.stringify({ version: 1, mode: 'paired-200', answers: state.answers, finishedAt: state.finishedAt, method: pairedMethod }, null, 2), 'application/json');
  }
  return { leave, flush: () => queue, isDirty: () => dirty, async show(results = false) {
    const view = ++viewVersion;
    try { await load(); if (view !== viewVersion) return; if (state.deadline !== null) { pausePair(state); save(); } if (results) report(); else intro(); }
    catch (error) { if (view !== viewVersion) return; main.innerHTML = '<section class="section narrow"><h1>Could not load the paired assessment.</h1><p id="paired-load-error"></p><a href="#home">Back to home</a></section>'; document.querySelector('#paired-load-error').textContent = error.message; }
  } };
}
