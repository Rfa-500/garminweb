import test from 'node:test';
import assert from 'node:assert/strict';
import {compareActivities,activityStats} from '../dist/analytics.js';
import {trainingMetrics,nextFocus,sessionObservation,createTrainingReview} from '../dist/training-review.js';
import {nearestReading} from '../dist/chart-touch.js';

const workout=(id,date,type,min,extra={})=>({id,date:date+'T15:00:00Z',type,durationSec:min*60,...extra});
const current=workout('c','2026-05-09','Soccer',60,{activityTrainingLoad:90,avgHr:140});
const previous=workout('p','2026-05-07','Soccer',30,{activityTrainingLoad:30,avgHr:130});
const snapshot={activities:[current,workout('run','2026-05-08','Run',60),previous,workout('future','2026-05-10','Soccer',60)]};
const goals={targetKind:'session-duration',targetMinutes:60};
const ui={icon:()=>'',esc:String,num:(v)=>Number.isFinite(v)?String(v):'—',signed:(n,s)=>n+s,dateLabel:d=>d.slice(0,10),shortTime:()=>'',sportIcon:()=>'',barsChart:()=>'',stats:activityStats};
test('review compares the previous soccer practice and explains duration and heart-rate differences',()=>{
  const c=compareActivities(snapshot,'c');
  const metrics=trainingMetrics(c);
  assert.equal(c.previous.id,'p');
  assert.equal(metrics.find(m=>m.key==='loadPer60').delta,50);
  assert.equal(metrics.some(m=>m.key==='highSharePct'),false);
  assert.match(sessionObservation(c,'loadPer60'),/10 bpm higher.*30 min longer/);
  assert.match(nextFocus(c,goals)[1],/30 min/);
  const review=createTrainingReview(ui);
  assert.match(review.goalProgress(c,goals,{}),/goal reached/);
  assert.match(review.compare(c,[previous],'avgHr').html,/Higher average heart rate/);
});
test('first session and zero baseline preserve gaps without assigning a percent',()=>{
  const first=compareActivities({activities:[current]},'c');
  const review=createTrainingReview(ui);
  assert.match(review.compare(first,[],'loadPer60').html,/First recorded soccer session/);
  assert.equal(nextFocus(first,goals)[0],'Build your baseline');
  const zero={...previous,activityTrainingLoad:0};
  const c=compareActivities({activities:[current,zero]},'c');
  assert.equal(trainingMetrics(c).find(m=>m.key==='loadPer60').delta,null);
  assert.doesNotMatch(review.compare(c,[zero],'loadPer60').html,/Infinity|NaN|\+100%/);
});
test('similar-length averages require three earlier readings of the chosen metric',()=>{
  const history=Array.from({length:4},(_,i)=>workout('h'+i,'2026-05-0'+(i+1),'Soccer',60,i<2?{avgHr:120}:{}));
  const review=createTrainingReview(ui);
  const html=()=>review.compare(compareActivities({activities:[current,...history]},'c'),history,'avgHr').html;
  assert.doesNotMatch(html(),/baseline-line/);
  history[2].avgHr=130;
  assert.match(html(),/average across 3 earlier soccer sessions/);
});
test('tap and drag use the closest recorded time, stage interval, trace, or schedule row',()=>{
  const points=[{left:5,right:5,y:10,circle:true},{left:11,right:11,y:90,circle:true}];
  assert.equal(nearestReading(points,10.5,12),1);
  assert.equal(nearestReading(points,5,88,'overlay'),1);
  assert.equal(nearestReading(points,11,11,'rows'),0);
  assert.equal(nearestReading([{left:0,right:60,y:10},{left:60,right:62,y:50}],59,50),0);
});
test('focus uses the athlete’s own workload baseline when three similar sessions have load readings',()=>{
  const history=Array.from({length:3},(_,i)=>workout('h'+i,'2026-05-0'+(i+1),'Soccer',60,{activityTrainingLoad:60}));
  const c=compareActivities({activities:[current,previous,...history]},'c');
  assert.match(nextFocus(c,goals)[1],/50% above your similar-length average/);
  assert.match(nextFocus(c,goals)[1],/sprint drill/);
});
