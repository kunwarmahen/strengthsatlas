import test from 'node:test';
import assert from 'node:assert/strict';
import {themes, questions} from '../public/data.js';
import {validAnswers, scoreAssessment, reportText} from '../public/scoring.js';
const fill = value => Object.fromEntries(questions.map(q=>[q.id,value]));
test('34 themes each have three distinct interleaved questions',()=>{
 assert.equal(themes.length,34);assert.equal(questions.length,102);assert.equal(new Set(questions.map(q=>q.id)).size,102);
 assert.equal(new Set(questions.map(q=>q.text)).size,102);
 for(const t of themes) assert.equal(questions.filter(q=>q.themeId===t.id).length,3);
});
test('incomplete or malformed responses cannot produce results',()=>{
 for(const input of [{},null,[],{...fill(3),'0-0':6},{...fill(3),'0-0':'3'},{...fill(3),'0-0':1.5}]) assert.throws(()=>scoreAssessment(input));
 assert.deepEqual(validAnswers({'0-0':4,unknown:5}),{'0-0':4});
});
test('minimum, midpoint and maximum score scales are correct',()=>{
 for(const [answer,score] of [[1,0],[3,50],[5,100]]){
  const r=scoreAssessment(fill(answer));assert.ok(r.ranked.every(t=>t.score===score));assert.ok(r.domainScores.every(d=>d.score===score));assert.equal(r.uniform,true);assert.equal(r.tiedAtFifth,true);assert.ok(r.ranked.every(t=>t.rank===1));
 }
});
test('theme ranks and domain means use totals without domain size bias',()=>{
 const answers=fill(1); for(const q of questions.filter(q=>q.themeId===0)) answers[q.id]=5;
 const r=scoreAssessment(answers);assert.equal(r.ranked[0].name,'Achiever');assert.equal(r.ranked[0].score,100);assert.equal(r.domainScores[0].score,11);assert.ok(r.domainScores.slice(1).every(d=>d.score===0));assert.equal(r.ranked[1].rank,2);
});
test('ties use shared ranks and alphabetic display, report includes limitations',()=>{
 const r=scoreAssessment(fill(4));assert.equal(r.ranked[0].name,'Achiever');assert.equal(r.ranked[1].name,'Activator');
 const report=reportText(r,'October 20, 2026');assert.match(report,/not official|Not the official/i);assert.match(report,/tied with others/);assert.match(report,/Strategic: 75\/100/);
});
