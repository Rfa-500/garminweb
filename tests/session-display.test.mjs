import assert from 'node:assert/strict';
import test from 'node:test';
import {groupSessions,sessionView,durationText} from '../dist/sessions.js';
import {dailyStrain} from '../dist/energy-data.js';
import {stageWheel,stageTrend,alignmentPanel} from '../dist/sleep-charts.js';
import {compareActivities} from '../dist/analytics.js';
const base=Date.parse('2026-04-05T12:00:00Z');
const stamp=m=>new Date(base+m*60000).toISOString();
const part=(id,start,length,extras={})=>({id,date:stamp(start),durationSec:length*60,type:'Soccer',sportKey:'soccer',avgHr:130,maxHr:160,activityTrainingLoad:25,...extras});
test('same-sport sessions include a one-hour break boundary, preserve originals and exclude inactive time',()=>{
  const raw=[part('new',90,60,{avgHr:160}),part('first',0,30),part('older',-1440,65)];
  const s=sessionView({activities:raw,timezone:'UTC'}),a=s.activities[0];
  assert.equal(s.activities.length,2);assert.equal(a.recordings.length,2);assert.equal(a.id,'first');
  assert.equal(a.durationSec,5400);assert.equal(a.elapsedDurationSec,9000);assert.equal(a.avgHr,150);assert.equal(a.activityTrainingLoad,50);
  assert.equal(a.aerobicTrainingEffect,undefined);assert.equal(a.distanceKm,null);assert.equal(compareActivities(s,a.id).previous.id,'older');
  assert.equal(raw.length,3);assert.equal(sessionView(s),s);
});
test('long gaps, different sports and different local start dates preserve separate sessions',()=>{
  for(const rows of [[part('a',0,30),part('b',90.01,15)],[part('a',0,30),part('b',32,35,{sportKey:'strength',type:'Gym'})],[part('a',710,10),part('b',725,20)]])
    assert.equal(groupSessions(rows,'UTC').length,2);
});
test('overlap uses the union of time, excludes ambiguous load, and counts an identical interval once',()=>{
  const first=part('a',0,40),a=groupSessions([first,part('b',30,30)],'UTC')[0];
  assert.equal(a.durationSec,3600);assert.equal(a.activityTrainingLoad,null);
  assert.equal(groupSessions([first,{...first,id:'copy'}],'UTC')[0].activityTrainingLoad,25);
  assert.equal(groupSessions([{...first,endAt:stamp(60)},part('b',30,30)],'UTC').length,2);
});
test('daily strain represents dated credited minutes with an independent goal marker; absent differs from zero',()=>{
  const h=[{date:'2026-05-04',moderateIntensityMinutes:5,vigorousIntensityMinutes:4},{date:'2026-05-05',intensityMinutes:0}];
  assert.equal(dailyStrain(h,'2026-05-04',140).value,13);assert.equal(dailyStrain(h,'2026-05-04',140).target,20);
  assert.equal(dailyStrain(h,'2026-05-05',140).value,0);assert.equal(dailyStrain(h,'2026-05-06',140).value,null);
});
test('sleep visuals keep clock times, durations, partial stage coverage, and Garmin targets distinct',()=>{
  assert.equal(durationText(96),'1h 36m');assert.equal(durationText(60),'1h');
  const row={date:'2026-05-04',sleepMinutes:456,sleepStages:{deep:59,light:247,rem:150,awake:0}};
  assert.match(stageWheel(row,null),/7h 36m/);assert.match(stageWheel(row,'rem'),/33% of classified/);
  assert.match(stageTrend([row],7,String),/Deep 59m · Light 4h 7m · REM 2h 30m/);
  assert.match(stageTrend([{...row,sleepStages:{deep:null}}],7,String),/No complete/);
  const timing={...row,sleepStart:'2026-05-03T22:42:00Z',sleepEnd:'2026-05-04T06:18:00Z',sleepAlignment:{from:-60,to:450,midpoint:195,actualMidpoint:150}};
  assert.match(alignmentPanel(timing,'UTC'),/45m earlier/);assert.equal(alignmentPanel(row,'UTC'),'');
});
