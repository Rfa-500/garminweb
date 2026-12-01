import test from 'node:test';
import assert from 'node:assert/strict';
import {collectGarmin} from '../integration/garmin.mjs';
import {refreshState} from '../integration/state.mjs';
import {recoveryPatterns} from '../dist/patterns.js';

const date='2026-05-06';
function night(score){
  return {calendarDate:date,sleepEndTimestampGMT:'2026-05-06T12:30:00Z',sleepScores:{overall:{value:score}}};
}
async function collect(detail,summary){
  const previous={historyBackfillComplete:true,sleep:night(70),sleepHistory:[night(70)],daily:{data:[{calendarDate:date}]}};
  return collectGarmin(date,{previous,persist:false,request:async path=>{
    if(path.includes('dailySleep?'))return detail;
    if(path.includes('dailySleepSummariesByDate'))return [summary];
    return null;
  }});
}
test('a revised same-night summary supersedes the cached detail when the detail endpoint is empty',async()=>{
  const result=await collect(null,night(91));
  assert.equal(result.sleep.sleepScores.overall.value,91);
  assert.deepEqual(result.sleep,result.sleepHistory[0]);
});
test('a fresh single-night score takes precedence, and an unscored detail can use the same-night summary',async()=>{
  assert.equal((await collect(night(92),night(91))).sleep.sleepScores.overall.value,92);
  assert.equal((await collect(night(null),night(91))).sleep.sleepScores.overall.value,91);
});
test('two opens in the same minute each request Garmin, while the periodic check is throttled',async()=>{
  let calls=0;
  const state={lastCheckedAt:new Date().toISOString(),raw:{},snapshot:{coverage:{analysisVersion:2},generatedAt:'2026-05-06T12:00:00Z'}};
  const request=async()=>{calls++;return {};};
  for(const reason of ['open','open','check'])assert.deepEqual((await refreshState(state,{reason,request})).snapshot,state.snapshot);
  assert.equal(calls,2);
});
test('HRV comparisons require three recorded nights in each group and exclude future nights',()=>{
  const history=[60,60,60,70,70,70,900].map((hrv,i)=>({date:'2026-05-0'+(i+1),hrv,sleepMinutes:i<3?420:490}));
  const snapshot={timezone:'UTC',activities:[],history};
  const [comparison]=recoveryPatterns(snapshot,{sleepHours:8},date);
  assert.deepEqual([comparison.yes,comparison.no,comparison.delta],[3,3,10]);
  assert.equal(recoveryPatterns(snapshot,{sleepHours:8},'2026-05-05').length,0);
});
