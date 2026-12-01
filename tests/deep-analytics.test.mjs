import test from 'node:test';
import assert from 'node:assert/strict';
import {periodComparison,sleepAfterSport,weeklyVolume,categorySummary} from '../dist/deep-analytics.js';

const workout=(type,date,durationSec=3600)=>({type,date:date+'T17:00:00Z',durationSec,zones:[]});
test('comparison uses recorded nights in consecutive periods and excludes future records',()=>{
 const snapshot={history:[{date:'2026-04-01',sleepMinutes:300},{date:'2026-04-08',sleepMinutes:420},{date:'2026-04-09'},{date:'2026-04-10',sleepMinutes:600}]};
 assert.deepEqual(periodComparison(snapshot,'2026-04-09',7,'sleepMinutes'),{now:420,previous:300,delta:120,count:1,previousCount:1});
});
test('sleep after sport uses the preceding local day, omits other sports, and counts each night once',()=>{
 const snapshot={timezone:'UTC',activities:[workout('Soccer','2026-04-02'),workout('Soccer','2026-04-02'),workout('Cycling','2026-04-03')],history:[
  {date:'2026-02-01',sleepMinutes:200},{date:'2026-04-03',sleepMinutes:440},{date:'2026-04-04',sleepMinutes:420},{date:'2026-04-05',sleepMinutes:460}]};
 assert.deepEqual(sleepAfterSport(snapshot,'Soccer','2026-04-05'),{after:440,without:460,afterCount:1,withoutCount:1,sufficient:false});
});
test('weekly and category totals cover the same 28 days and preserve absent heart rate',()=>{
 const snapshot={timezone:'UTC',activities:[workout('Soccer','2026-04-01'),workout('Cycling','2026-04-28',1800),workout('Soccer','2026-04-29')]};
 assert.deepEqual(weeklyVolume(snapshot,'2026-04-28').map(r=>r.minutes),[60,0,0,30]);
 assert.deepEqual(categorySummary(snapshot,'2026-04-28').map(r=>[r.type,r.minutes,r.averageHr]),[['Soccer',60,null],['Cycling',30,null]]);
});
