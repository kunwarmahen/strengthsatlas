import { questions, themes, domains } from './data.js';
import { pairs } from './paired-data.js';
import { scoreAssessment } from './scoring.js';
import { scorePairedAssessment, pairedMethod } from './paired-scoring.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => value ? new Date(value).toLocaleString() : 'Not recorded';
export function createAdminExperience({main, api}) {
  let version = 0, search = '', page = 1;
  const leave = () => { version++; };
  function ranking(result, paired = false) {
    return `<p class="muted">Independent, unvalidated reflection scores. Tied ranks share position; the display order within ties is alphabetical.</p>${result.tiedAtFifth ? '<p class="notice">There is a tie at the fifth displayed theme.</p>' : ''}<div class="admin-table-wrap"><table class="admin-table"><caption>All 34 theme scores</caption><thead><tr><th>Rank</th><th>Theme</th><th>Domain</th><th>Score</th>${paired ? '<th>Coverage</th>' : ''}</tr></thead><tbody>${result.ranked.map(theme=>`<tr><td>${theme.rank ?? '—'}</td><td>${theme.name}</td><td>${domains[theme.domain].name}</td><td>${theme.score === null ? 'Unranked' : theme.score + '/100'}</td>${paired ? `<td>${theme.observations}/${theme.exposures}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  async function show(id = '') {
    const current = ++version;
    main.innerHTML = '<section class="section narrow"><p role="status">Loading profiles…</p></section>';
    try {
      const session = await api('/api/admin/session');
      if (current !== version) return;
      if (!session.authenticated) {
        main.innerHTML = `<section class="section narrow account-page"><div class="eyebrow">ADMINISTRATION · TOKEN ACCESS</div><h1 class="page-title">Unlock the<br><em>admin dashboard.</em></h1><p class="muted">Enter the ADMIN_TOKEN stored in the server’s .env file. A regular account login does not grant admin access.</p>${session.configured ? '<form id="admin-token-form"><label for="admin-token">Admin token</label><input id="admin-token" name="admin-token" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="512"><p id="admin-token-error" role="alert"></p><button class="button" type="submit">Unlock admin →</button></form>' : '<p class="notice">Admin access is disabled. Configure ADMIN_TOKEN in the server .env and restart the app.</p>'}<a class="text-link" href="#home">Back to home</a></section>`;
        const form = document.querySelector('#admin-token-form');
        if (form) form.onsubmit = async event => {
          event.preventDefault();const field=document.querySelector('#admin-token'),button=form.querySelector('button');button.disabled=true;
          const secret=field.value;field.value='';
          try { await api('/api/admin/login','POST',{token:secret}); if(current===version) show(id); }
          catch(error) { if(current===version) { document.querySelector('#admin-token-error').textContent=error.message;button.disabled=false;field.focus(); } }
        };
        main.focus();return;
      }
      if (id) {
        const record = await api('/api/admin/profiles/' + encodeURIComponent(id));
        if (current !== version) return;
        const original = record.original, paired = record.paired, progress = record.progress;
        main.innerHTML = `<section class="section admin-page"><a class="text-link" href="#admin">← All profiles</a><div class="eyebrow">ADMINISTRATION · READ-ONLY PROFILE</div><h1 class="page-title">${esc(record.user.name)}</h1><p class="muted">${esc(record.user.email)} · ${record.user.provider === 'google' ? 'Google account' : 'Local account · email not verified'}</p><p class="small-note">Account ID: ${esc(record.user.id)}</p><div class="notice">This view shows saved data only. Opening a profile does not change its answers, timer, or results. Guest data stored only in a browser is not available here.</div><section class="admin-assessment"><h2>102-statement reflection</h2><p><strong>${progress.original.answered}/102 answered</strong> · ${progress.original.complete ? 'Complete' : progress.original.answered ? 'In progress' : 'Not started'}</p><p class="muted">Last saved page: ${original.page + 1} of 17 · Completed: ${esc(date(original.finishedAt))}</p><h3>Reflection note</h3><pre class="admin-note">${esc(original.note || 'No note saved.')}</pre>${progress.original.complete ? ranking(scoreAssessment(original.answers)) : '<p class="muted">A ranked report is available only after all 102 statements are answered.</p>'}<details class="admin-responses"><summary>Saved original responses (${progress.original.answered})</summary>${questions.filter(q=>Object.hasOwn(original.answers,q.id)).map(q=>`<article><strong>${esc(q.id)} · ${themes[q.themeId].name} · ${original.answers[q.id]}/5</strong><p>${esc(q.text)}</p></article>`).join('') || '<p>No responses saved.</p>'}</details></section><section class="admin-assessment"><h2>200-pair reflection</h2><p><strong>${progress.paired.processed}/200 processed</strong> · ${progress.paired.answered} answered · ${progress.paired.skipped} timed out · ${progress.paired.complete ? 'Complete' : paired.started ? 'In progress' : 'Not started'}</p><p class="muted">Completed: ${esc(date(paired.finishedAt))} · ${paired.deadline ? 'An active deadline was saved; it may have elapsed while the person was away.' : `Paused budget: ${Math.ceil(paired.remainingMs/1000)} seconds.`}</p><h3>Paired reflection note</h3><pre class="admin-note">${esc(paired.note || 'No note saved.')}</pre>${progress.paired.complete ? ranking(scorePairedAssessment(paired.answers),true) : '<p class="muted">A ranked report is available only after all 200 pairs are processed.</p>'}<details class="admin-responses"><summary>Saved paired responses (${progress.paired.processed})</summary>${pairs.filter(p=>Object.hasOwn(paired.answers,p.id)).map(p=>`<article><strong>${p.id} · ${paired.answers[p.id] === 0 ? 'Timed out / skipped' : ['','Much more like A','Somewhat more like A','Both equally','Somewhat more like B','Much more like B'][paired.answers[p.id]]}</strong><p>A · ${themes[p.left.themeId].name}: ${esc(p.left.text)}</p><p>B · ${themes[p.right.themeId].name}: ${esc(p.right.text)}</p></article>`).join('') || '<p>No responses saved.</p>'}</details><details class="admin-responses"><summary>Paired scoring method</summary><p>${pairedMethod}</p></details></section><div class="paired-actions"><a class="button secondary" href="#admin">Back to all profiles</a><button class="button secondary" id="admin-export">Download profile JSON</button></div></section>`;
        document.querySelector('#admin-export').onclick=()=>{
          const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='strengths-profile-'+record.user.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        };
      } else {
        const data = await api('/api/admin/profiles?'+new URLSearchParams({search,page:String(page)}));
        if (current !== version) return;
        page = data.page;
        main.innerHTML = `<section class="section admin-page"><div class="eyebrow">ADMINISTRATION · READ-ONLY</div><h1 class="page-title">People & profiles.</h1><p class="muted">Browse saved account details, assessment responses, results, and reflection notes. ${data.totalAccounts} accounts on this server.</p><form class="admin-search" id="admin-search-form"><label for="admin-search">Search name, email, or sign-in provider<input type="search" id="admin-search" maxlength="200" value="${esc(search)}" placeholder="Find a person…"></label><button class="button" type="submit">Search</button><button class="button secondary" id="admin-refresh" type="button">Refresh</button></form><p role="status">${data.total} matching profiles · Page ${page} of ${data.pageCount}</p><div class="admin-table-wrap"><table class="admin-table"><caption>Saved profiles</caption><thead><tr><th>Person</th><th>Sign-in</th><th>102 statements</th><th>200 pairs</th><th>Details</th></tr></thead><tbody>${data.profiles.map(({user: person,progress:p})=>`<tr><td><strong>${esc(person.name)}</strong><br><span>${esc(person.email)}</span></td><td>${person.provider === 'google' ? 'Google' : 'Local'}</td><td>${p.original.answered}/102<br>${p.original.complete ? 'Complete' : p.original.answered ? 'In progress' : 'Not started'}</td><td>${p.paired.processed}/200<br>${p.paired.complete ? 'Complete' : p.paired.processed ? 'In progress' : 'Not started'}<br><span class="small-note">${p.paired.skipped} timeouts</span></td><td><a class="text-link" href="#admin/${encodeURIComponent(person.id)}" aria-label="Review ${esc(person.name)}">Review profile →</a></td></tr>`).join('') || '<tr><td colspan="5">No matching profiles.</td></tr>'}</tbody></table></div><div class="admin-pagination"><button class="button secondary" id="admin-previous" ${page<=1?'disabled':''}>← Previous</button><button class="button secondary" id="admin-next" ${page>=data.pageCount?'disabled':''}>Next →</button></div><p class="small-note">Guest-only browser data is not stored on the server and cannot be reviewed here.</p></section>`;
        document.querySelector('#admin-search-form').onsubmit=event=>{event.preventDefault();search=document.querySelector('#admin-search').value.trim();page=1;show();};
        document.querySelector('#admin-refresh').onclick=()=>show();
        document.querySelector('#admin-previous').onclick=()=>{page--;show();};
        document.querySelector('#admin-next').onclick=()=>{page++;show();};
      }
      const lock=document.createElement('button');lock.type='button';lock.className='button secondary admin-lock';lock.textContent='Lock admin dashboard';
      lock.onclick=async()=>{try{await api('/api/admin/logout','POST',{});show();}catch(error){lock.textContent='Could not lock. Retry';}};
      main.querySelector('.admin-page').prepend(lock);
      main.focus();
    } catch(error) {
      if(current!==version) return;
      main.innerHTML='<section class="section narrow"><h1 class="page-title">Unable to open admin profiles.</h1><p id="admin-error" role="alert"></p><a href="#account">Back to account</a></section>';
      document.querySelector('#admin-error').textContent=error.message;
    }
  }
  return {show,leave};
}
