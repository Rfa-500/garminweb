import test from 'node:test';
import assert from 'node:assert/strict';
import {energyPoints,intensityCredit,intensityWeek} from '../dist/energy-data.js';
import {batteryReadings,mergeBatteryReports} from '../integration/energy-reports.mjs';
import {normalizeGarmin,liveDefaultGoals} from '../integration/normalize.mjs';
import {createEnergyViews} from '../dist/energy.js';
import {collectGarmin,mergeDailyReports} from '../integration/garmin.mjs';
import {sourceFingerprint,refreshState} from '../integration/state.mjs';

const date='2026-05-05',time=t=>Date.parse(date+'T'+t+':00Z');
const report=points=>({date,bodyBatteryValueDescriptorDTOList:[
 {bodyBatteryValueDescriptorIndex:0,bodyBatteryValueDescriptorKey:'bodyBatteryLevel'},
 {bodyBatteryValueDescriptorIndex:1,bodyBatteryValueDescriptorKey:'timestamp'}],bodyBatteryValuesArray:points});

test('credited minutes handle a zero day, an absent component and already-credited historical totals',()=>{
 assert.equal(intensityCredit(21,9),39);
 assert.equal(intensityCredit(0,0),0);
 assert.equal(intensityCredit(0,null),null);
 assert.equal(intensityCredit(null,null,130),130);
 assert.equal(intensityCredit(null,650,3000),null);
 assert.equal(intensityCredit(1440,100),null);
});
test('week-to-date uses distinct calendar dates, excludes later dates and keeps absent days empty',()=>{
 const w=intensityWeek([{date:'2026-05-03',intensityMinutes:99},
  {date:'2026-05-04',intensityMinutes:13},{date:'2026-05-04',intensityMinutes:15},
  {date:'2026-05-05',moderateIntensityMinutes:0,vigorousIntensityMinutes:0},
  {date:'2026-05-07',intensityMinutes:100}],'2026-05-06');
 assert.deepEqual([w.start,w.end,w.previousThrough],['2026-05-04','2026-05-10','2026-04-29']);
 assert.deepEqual([w.total,w.observed,w.elapsed,w.moderate],[15,2,3,null]);
 assert.equal(w.days[2].total,null);
 assert.equal(w.days[3].future,true);
});
test('energy samples survive partial/reordered reports and revisions; gaps and invalid levels remain empty',()=>{
 const [r]=mergeBatteryReports([report([[35,time('08:00')],[45,time('09:00')]])],
  [report([[46,time('09:00')],[2,time('10:00')],[50,time('11:00')]]),report([])]);
 assert.deepEqual(batteryReadings(r),[[time('08:00'),35],[time('09:00'),46],[time('11:00'),50]]);
});
test('energy entries extend freshness and the final weekly metric includes archived days just once',()=>{
 const row={calendarDate:date,intensityMinutes:{moderate:10,vigorous:8,goal:180},bodyBattery:{latestValue:75},wellnessChronology:{endTimestampGmt:date+'T08:15:00Z'}};
 const old={...row,intensityMinutes:{moderate:4,vigorous:1},wellnessChronology:{endTimestampGmt:date+'T08:00:00Z'}};
 const raw={startDate:'2026-05-04',endDate:date,daily:{data:[row,old]},bodyBatteryDays:[report([[70,time('09:00')],[100,time('21:00')]])],
  archive:{schemaVersion:1,source:'garmin-export',days:[{date:'2026-05-04',observedAt:'2026-05-04T19:00:00Z',intensityMinutes:20}],activities:[]}};
 const s=normalizeGarmin(raw,liveDefaultGoals,{now:date+'T12:00:00Z',timezone:'UTC'});
 assert.equal(s.dataThrough,date+'T09:00:00.000Z');
 assert.deepEqual([s.metrics.bodyBattery.value,s.history.at(-1).bodyBattery,s.bodyBatterySeries.length],[70,70,1]);
 assert.deepEqual([s.metrics.weeklyIntensityMinutes.value,s.metrics.weeklyIntensityMinutes.sampleDays,s.history.at(-1).garminWeeklyIntensityGoal],[46,2,180]);
});
test('intraday plot follows local day, breaks over missing intervals, and has no manufactured shape on summary-only days',()=>{
 const snapshot={timezone:'America/Panama',bodyBatterySeries:['04:59','05:01','05:10','08:00'].map((t,i)=>({timestamp:new Date(time(t)).toISOString(),value:40+i})),history:[]};
 assert.deepEqual(energyPoints(snapshot,date).map(p=>p.value),[41,42,43]);
 const state={snapshot,selectedDate:date,day:{day:{bodyBattery:52},activities:[]},goals:liveDefaultGoals};
 const view=createEnergyViews({state:()=>state,ui:{pageTitle:String,icon:()=>'',esc:String,num:n=>Number.isFinite(n)?String(n):'—',dateLabel:String,shortTime:t=>t.slice(11,16)}});
 assert.equal((view.energy().match(/<polyline /g)||[]).length,1);
 state.day.activities=[{date:'invalid',durationSec:100,bodyBatteryImpact:-4},null,{date:new Date(time('07:00')).toISOString(),durationSec:null}];
 assert.doesNotMatch(view.energy(),/class="en-band en-train"/);
 state.selectedDate='2026-05-06';
 assert.doesNotMatch(view.energy(),/data-chart-point/);
 assert.match(view.energy(),/daily level without a timestamped energy trace/);
});

test('a partial daily revision retains the two earned-minute components as a pair and keeps the date of the recorded value',()=>{
 const daily=(stamp,moderate,vigorous,goal,latestValue)=>({calendarDate:date,
  wellnessChronology:{endTimestampGmt:stamp},intensityMinutes:{moderate,vigorous,goal},bodyBattery:{latestValue}});
 const first=daily(date+'T08:00:00Z',10,7,200,54);
 const newer=daily(date+'T09:00:00Z',null,0,225,0);
 const [cached]=mergeDailyReports([first],[newer,first],date,date);
 assert.deepEqual(cached.intensityMinutes,{moderate:10,vigorous:7,goal:225});
 assert.equal(cached.intensityObservedAt,first.wellnessChronology.endTimestampGmt);
 assert.equal(cached.bodyBattery.latestValue,54);
 const raw={startDate:date,endDate:date,daily:{data:[cached]}};
 const s=normalizeGarmin(raw,liveDefaultGoals,{timezone:'UTC',now:date+'T12:00:00Z'});
 assert.equal(s.metrics.weeklyIntensityMinutes.observedAt,date+'T08:00:00.000Z');
 assert.equal(s.metrics.bodyBattery.observedAt,date+'T08:00:00.000Z');
 const zero=daily(date+'T11:00:00Z',0,0,180,50);
 const [corrected]=mergeDailyReports([cached],[zero],date,date);
 assert.equal(intensityCredit(corrected.intensityMinutes.moderate,corrected.intensityMinutes.vigorous),0);
 assert.equal(corrected.bodyBattery.latestValue,50);
});

test('empty, failing and partial seven-day energy responses preserve earlier dense samples and prior days',async()=>{
 const older={...report([[31,time('07:00')-8*86400000]]),date:'2026-04-27'};
 const old=report([[39,time('08:00')],[40,time('09:00')]]);
 const seed={historyBackfillComplete:true,bodyBatteryDays:[older,old],
  daily:{data:[{calendarDate:date,wellnessChronology:{endTimestampGmt:date+'T09:00:00Z'},intensityMinutes:{moderate:5,vigorous:7}}]}};
 for(const mode of ['empty','failure','partial']){
  let seen;
  const raw=await collectGarmin(date,{previous:seed,persist:false,request:async path=>{
    if(path.includes('/bodyBattery/')){
      seen=path;
      if(mode==='failure')throw Error('offline');
      return mode==='empty'?[report([])]:[report([[42,time('09:00')]])];
    }
    return null;
  }});
  assert.match(seen,/startDate=2026-04-29&endDate=2026-05-05&chunks=96/);
  assert.equal(raw.bodyBatteryDays.length,2);
  assert.deepEqual(batteryReadings(raw.bodyBatteryDays[1]),[[time('08:00'),39],[time('09:00'),mode==='partial'?42:40]]);
 }
});

test('opening offline retains a previous snapshot and a later collection window alone does not mark fresh observations',async()=>{
 const raw={startDate:'2026-04-01',endDate:'2026-05-04',daily:{data:[]}};
 const old={raw,snapshot:{coverage:{energyVersion:1,analysisVersion:2}}};
 const shifted={...raw,endDate:'2026-05-05'};
 assert.equal(sourceFingerprint(shifted),sourceFingerprint(raw));
 assert.equal((await refreshState(old,{request:async()=>shifted,reason:'open'})).snapshot,old.snapshot);
 assert.equal((await refreshState(old,{request:async()=>{throw Error('offline');},reason:'open'})).snapshot,old.snapshot);
});

test('Sunday evening uses the Garmin-local week even when UTC is Monday and goal changes stay date-bound',()=>{
 const days=[{calendarDate:'2026-05-03',intensityMinutes:{moderate:2,vigorous:8,goal:180},wellnessChronology:{endTimestampGmt:'2026-05-04T03:10:00Z'}}];
 const s=normalizeGarmin({startDate:'2026-05-03',endDate:'2026-05-04',daily:{data:days}},liveDefaultGoals,{now:'2026-05-04T03:30:00Z',timezone:'America/Panama'});
 assert.equal(s.metrics.weeklyIntensityMinutes.value,18);
 const later=[...s.history,{date:'2026-05-05',intensityMinutes:29,garminWeeklyIntensityGoal:240}];
 const monday=intensityWeek(later,'2026-05-04');assert.deepEqual([monday.total,monday.sourceGoal],[null,180]);
 assert.equal(intensityWeek(later,'2026-05-05').sourceGoal,240);
});

test('archive and live summaries cannot invent a split from two incomplete records',()=>{
 const base={startDate:date,endDate:date,daily:{data:[{calendarDate:date,intensityMinutes:{moderate:22},wellnessChronology:{endTimestampGmt:date+'T10:00:00Z'}}]},
  archive:{schemaVersion:1,source:'garmin-export',days:[{date,vigorousIntensityMinutes:8,intensityMinutes:23,observedAt:date+'T08:30:00Z'}],activities:[]}};
 const run=()=>normalizeGarmin(base,liveDefaultGoals,{now:date+'T12:00:00Z',timezone:'UTC'});
 const s=run();
 assert.equal(s.metrics.weeklyIntensityMinutes.value,23);
 assert.equal(s.metrics.weeklyIntensityMinutes.observedAt,date+'T08:30:00.000Z');
 assert.deepEqual([s.history[0].moderateIntensityMinutes,s.history[0].vigorousIntensityMinutes],[null,null]);
 delete base.archive.days[0].intensityMinutes;
 assert.equal(run().metrics.weeklyIntensityMinutes.value,null);
});

test('daily goals, heart-rate limits, resting energy and awakenings stay attached to their own source dates',()=>{
 const values={movement:{steps:{goal:7200}},heartRate:{minValue:45,maxValue:173},calories:{burnedResting:1500},hydration:{goalInMl:2100}};
 const raw={startDate:'2026-05-04',endDate:date,daily:{data:[
  {calendarDate:'2026-05-04',...values},{calendarDate:date,...values,wellnessChronology:{endTimestampGmt:date+'T12:00:00Z'}}]},
  sleepHistory:[{calendarDate:date,sleepEndTimestampGMT:time('08:00'),awakeCount:3}]};
 const s=normalizeGarmin(raw,liveDefaultGoals,{now:date+'T13:00:00Z',timezone:'UTC'});
 const keys=['stepsGoal','minHr','maxHr','restingCalories','hydrationGoalMl','awakeCount'];
 assert.deepEqual(keys.map(k=>s.history[0][k]),keys.map(()=>null));
 assert.deepEqual(keys.map(k=>s.history[1][k]),[7200,45,173,1500,2100,3]);
});
