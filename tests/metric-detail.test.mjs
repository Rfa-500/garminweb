import test from 'node:test';
import assert from 'node:assert/strict';
import {metricSeries,renderMetricDetail,renderMetricDirectory} from '../dist/metric-detail.js';

const names={steps:'Steps',stepsGoal:'Step goal',hrv:'Heart rate variability',trainingStatus:'Training status',vo2max:'VO₂ max',awakeCount:'Awakenings',workoutBenefit:'Workout benefit',heartRate:'Heart rate'};
const units={steps:'steps',stepsGoal:'steps',hrv:'ms',vo2max:'ml/kg/min',heartRate:'bpm'};
const snapshot={
  timezone:'America/Panama',dataThrough:'2026-04-20T16:00:00Z',metrics:{stepsGoal:{value:8000,status:'available',observedAt:'2026-04-20T15:00:00Z'}},
  history:[
    ...Array.from({length:8},(_,index)=>({date:'2026-04-'+String(index+10),steps:1000*(index+1),hrv:index+50})),
    {date:'2026-04-18',trainingStatus:'MAINTAINING',sleepAwakenings:2},
    {date:'2026-04-20',steps:0,trainingStatus:'PRODUCTIVE',sleepAwakenings:0},
    {date:'2026-04-21',steps:100000,hrv:333,trainingStatus:'FUTURE'}
  ],
  heartRateSeries:[{timestamp:'2026-04-20T02:30:00Z',bpm:55},{timestamp:'2026-04-20T04:30:00Z',bpm:58}],
  activities:[{date:'2026-04-19T18:00:00Z',benefit:'BASE',vo2max:49},{date:'2026-04-19T20:00:00Z',benefit:'SPEED',vo2max:50}]
};
const view=(key,date='2026-04-20',period=7)=>renderMetricDetail({snapshot,selectedDate:date,key,period,metricNames:names,units});
test('daily trends preserve calendar holes and zeroes and use strictly earlier 28-day observations',()=>{
  const series=metricSeries(snapshot,'steps','2026-04-20',7);
  assert.equal(series.value,0);
  assert.equal(series.history.length,7);
  assert.deepEqual(series.history.slice(-3).map(p=>p.value),[null,null,0]);
  assert.equal(series.baseline,4500);
  assert.equal(series.baselineCount,8);
  assert.equal(series.average,5200);
  assert.equal(series.previousAverage,2500);
  assert.equal(series.previousCount,4);
});
test('step detail uses only the dated Garmin goal, with selectable chart readings and a tabular alternative',()=>{
  const html=view('steps');
  assert.match(html,/8,000 steps remaining/);
  assert.match(html,/data-chart-point="/);
  assert.match(html,/Recorded days/);
  assert.doesNotMatch(view('steps','2026-04-17'),/Daily goal|8,000 steps remaining/);
  assert.doesNotMatch(html,/100,000/);
});
test('statuses use categories without fabricated scores and imported field aliases retain zero',()=>{
  const html=view('trainingStatus');
  assert.match(html,/Recorded statuses/);
  assert.match(html,/Maintaining/);
  assert.doesNotMatch(html,/class="md-plot|Future/);
  assert.equal(metricSeries(snapshot,'awakeCount','2026-04-20').value,0);
});
test('timestamped readings and workout observations honor the user timezone and latest actual observation',()=>{
  assert.equal(metricSeries(snapshot,'heartRate','2026-04-19').value,58);
  assert.equal(metricSeries(snapshot,'heartRate','2026-04-20').value,null);
  assert.equal(metricSeries(snapshot,'vo2max','2026-04-19').value,50);
  assert.equal(metricSeries(snapshot,'workoutBenefit','2026-04-19').value,'SPEED');
  assert.match(view('hrv'),/latest recorded value was 57 ms on Apr 17/);
});
test('longer ranges label averages and disclose coverage for each block',()=>{
  const html=view('steps','2026-04-20',180);
  assert.match(html,/7-day blocks · daily average/);
  assert.match(html,/daily average · \d+\/7 days/);
});
test('directory dates older observations and excludes future-only readings',()=>{
  const html=renderMetricDirectory({snapshot,selectedDate:'2026-04-19',metricNames:names,units});
  assert.match(html,/Last recorded Apr 17/);
  assert.doesNotMatch(html,/Future|100,000|8,000 steps<\/strong>.*Step goal/);
  assert.match(html,/data-back="more"/);
});
