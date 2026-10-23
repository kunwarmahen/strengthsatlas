import test from 'node:test';
import assert from 'node:assert/strict';
import { themes } from '../public/data.js';
import { pairs, TIME_LIMIT_MS } from '../public/paired-data.js';
import { normalizePairedState, nextPairIndex, recordPair, pausePair, validPairedAnswers, scorePairedAssessment, pairedReportText } from '../public/paired-scoring.js';
const fill = value => Object.fromEntries(pairs.map(p => [p.id, value]));
test('200 distinct balanced pairs use 400 unique original statement appearances',()=>{
 assert.equal(pairs.length,200);assert.equal(new Set(pairs.map(p=>p.id)).size,200);
 assert.equal(new Set(pairs.flatMap(p=>[p.left.text,p.right.text])).size,400);
 assert.equal(new Set(pairs.map(p=>[p.left.themeId,p.right.themeId].sort((a,b)=>a-b).join('-'))).size,200);
 for(const theme of themes){
  const left=pairs.filter(p=>p.left.themeId===theme.id).length,right=pairs.filter(p=>p.right.themeId===theme.id).length;
  assert.ok([11,12].includes(left+right));assert.ok(Math.abs(left-right)<=1);
 }
});
test('validation isolates paired IDs and rejects invalid scale values',()=>{
 assert.deepEqual(validPairedAnswers({'0-0':5,'pair-001':0,'pair-002':6,'pair-003':'3'}),{'pair-001':0});
 assert.throws(()=>scorePairedAssessment({}));
 assert.equal(nextPairIndex(normalizePairedState({version:1,answers:fill(0)})),-1);
});
test('timeouts are skipped; neutral responses give equal 50 scores',()=>{
 const neutral=scorePairedAssessment(fill(3));assert.ok(neutral.ranked.every(t=>t.score===50&&t.rank===1));assert.ok(neutral.domainScores.every(d=>d.score===50));assert.equal(neutral.tiedAtFifth,true);
 const skipped=scorePairedAssessment(fill(0));assert.equal(skipped.answered,0);assert.equal(skipped.skipped,200);assert.equal(skipped.missingThemes,34);assert.ok(skipped.ranked.every(t=>t.score===null&&t.rank===null));assert.ok(skipped.domainScores.every(d=>d.score===null));
 assert.match(pairedReportText(skipped,'today'),/Not enough data/);
});
test('preference scores normalize unequal theme appearances and exclude timeouts',()=>{
 const answers=fill(3), first=pairs[0];answers[first.id]=1;
 const result=scorePairedAssessment(answers);
 const left=result.ranked.find(t=>t.id===first.left.themeId),right=result.ranked.find(t=>t.id===first.right.themeId);
 assert.equal(left.score,Math.round((0.5+0.5/left.observations)*100));
 assert.equal(right.score,Math.round((0.5-0.5/right.observations)*100));
 answers[first.id]=0;const skipped=scorePairedAssessment(answers);assert.ok(skipped.ranked.every(t=>t.score===50));
 assert.equal(skipped.ranked.find(t=>t.id===left.id).observations,left.observations-1);
});
test('deadline enforcement, pause/resume budget, and final timeout are deterministic',()=>{
 const state=normalizePairedState();state.deadline=1000+TIME_LIMIT_MS;state.started=true;
 pausePair(state,6000);assert.equal(state.remainingMs,15000);assert.equal(state.deadline,null);
 state.deadline=10000+state.remainingMs;
 const restored=normalizePairedState(JSON.parse(JSON.stringify(state)));
 assert.equal(restored.deadline,25000);
 assert.equal(recordPair(restored,1,25000),true);assert.equal(restored.answers[pairs[0].id],0);assert.equal(restored.remainingMs,TIME_LIMIT_MS);
 restored.deadline=50000;recordPair(restored,5,40000);assert.equal(restored.answers[pairs[1].id],5);assert.equal(nextPairIndex(restored),2);
 const final=normalizePairedState({version:1,answers:fill(3)});delete final.answers[pairs[199].id];final.deadline=10000;recordPair(final,0,10000);assert.equal(nextPairIndex(final),-1);assert.ok(final.finishedAt);
});
test('pausing or confirming after expiry cannot turn a timeout into a response',()=>{
 const state=normalizePairedState();state.deadline=1000;pausePair(state,1001);assert.equal(state.answers[pairs[0].id],0);assert.equal(nextPairIndex(state),1);
 assert.equal(recordPair(state,5,1002),false);
});
