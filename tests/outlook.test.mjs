import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOutlook,createOutlook} from '../dist/outlook.js';
import {nextFocus} from '../dist/training-review.js';
import {compareActivities} from '../dist/analytics.js';

const date=n=>'2026-06-'+String(n).padStart(2,'0');
const day=(n,extra={})=>({date:date(n),hrv:60,restingHr:52,sleepMinutes:490,...extra});
const workout=(id,type,n,min,load)=>({id,type,date:date(n)+'T15:00:00Z',durationSec:min*60,activityTrainingLoad:load});
const snapshot=(rows,activities=[])=>({history:rows,activities,timezone:'America/Panama',dataThrough:'2026-06-28T20:00:00Z'});
const goals={sleepHours:8,workoutsPerWeek:4,targetKind:'session-duration',targetMinutes:60};
const background=()=>Array.from({length:16},(_,i)=>day(i+1));
const render=(rows,n=21)=>buildOutlook(snapshot(rows),goals,{},date(n));

test('an ongoing HRV shift keeps its identity, updates evidence, closes, then starts a distinct episode',()=>{
  const rows=[...background(),day(17,{hrv:75}),day(18,{hrv:77}),day(19,{hrv:81}),day(20),day(21,{hrv:79}),day(22,{hrv:80})];
  const initial=render(rows,18).active[0], next=render(rows,19).active[0];
  assert.equal(initial.status,'New');
  assert.equal(next.id,initial.id);
  assert.equal(next.value,'81 ms');
  assert.equal(next.status,'Ongoing');
  const closed=render(rows,20);
  assert.equal(closed.active.length,0);
  assert.equal(closed.ended[0].id,initial.id);
  assert.equal(closed.ended[0].ended,date(20));
  assert.notEqual(render(rows,22).active[0].id,initial.id);
});

test('missing readings keep the last measured date, then expire silently without claiming a recovery',()=>{
  const rows=[...background(),day(17,{hrv:76}),day(18,{hrv:80}),day(19,{hrv:null}),day(20,{hrv:null}),day(21,{hrv:null})];
  assert.deepEqual(render(rows,19).active.map(s=>s.last),[date(18)]);
  assert.equal(render(rows,20).active[0].value,'80 ms');
  assert.equal(render(rows,21).active.length,0);
  assert.equal(render(rows,21).ended.length,0);
});

test('identical refreshes do not duplicate stories and future observations cannot change past outlooks',()=>{
  const rows=[...background(),day(17,{hrv:76}),day(18,{hrv:80})];
  const source=snapshot(rows), earlier=buildOutlook(source,goals,{},date(18));
  const newer=snapshot([...rows,rows.at(-1),day(19,{hrv:200,sleepMinutes:50})],[workout('future','Soccer',19,90,200)]);
  newer.metrics={hrv:{observedAt:date(19)+'T12:00:00Z',value:160,status:'available'}};
  assert.deepEqual(buildOutlook(newer,goals,{},date(18)),earlier);
  assert.deepEqual(buildOutlook(source,goals,{},date(18)),earlier);
});

test('sleep story is calculated from the selected goal and recorded nights',()=>{
  const data=snapshot([day(1,{sleepMinutes:472}),day(2,{sleepMinutes:null}),day(3,{sleepMinutes:465})]);
  const story=buildOutlook(data,goals,{},date(3)).active[0];
  assert.equal(story.key,'sleep-short');
  assert.match(story.evidence,/2 of 2 recorded nights/);
  assert.equal(story.value,'7h 45m');
  assert.equal(buildOutlook(data,{...goals,sleepHours:7},{},date(3)).active.length,0);
  assert.equal(render([day(1,{hrv:90}),day(2,{hrv:100})],2).active.length,0);
});

test('training stories compare within the sport and keep session duration separate from gym performance',()=>{
  const data=snapshot([],[
    workout('old-soccer','Soccer',5,45,45),workout('latest-soccer','Soccer',18,60,120),
    workout('old-gym','Strength',10,30,30),workout('new-gym','Strength',19,45,50),
    workout('future-gym','Strength',21,40,200)
  ]);
  const result=buildOutlook(data,goals,{},date(19));
  assert.equal(result.workouts.length,2);
  assert.equal(result.workouts.find(s=>s.key==='Soccer').value,'+100%');
  assert.equal(result.workouts.find(s=>s.key==='Strength').link.workout,'new-gym');
  assert.equal(result.week.count,2);
  assert.match(nextFocus(compareActivities(data,'new-gym'),goals)[1],/weight and reps/);
  assert.match(nextFocus(compareActivities(data,'old-gym'),goals)[0],/lift log/);
});

test('feed and home summary use the same story, and published recommendation titles are escaped',()=>{
  const state={snapshot:snapshot([...background(),day(17,{hrv:76}),day(18,{hrv:80})]),goals,profile:{},selectedDate:date(18)};
  const ui={icon:()=>'',esc:s=>String(s).replaceAll('<','&lt;'),pageTitle:s=>s,dateLabel:s=>s,
    publishedRecommendations:()=>[{id:'example',title:'<script>',body:'evidence'}]};
  const feed=createOutlook({state:()=>state,ui});
  assert.match(feed.preview(),/Overnight HRV is above your usual range/);
  assert.match(feed.page(),/Overnight HRV is above your usual range/);
  assert.match(feed.page(),/Why this appears/);
  assert.doesNotMatch(feed.page(),/<script>/);
});
