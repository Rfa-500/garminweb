import test from 'node:test';
import assert from 'node:assert/strict';
import {stageIntervals,sleepBuckets} from '../dist/deep-views.js';
import {sleepValue} from '../dist/deep-analytics.js';
const at=(min)=>new Date(Date.UTC(2026,4,12,0,min)).toISOString();
const num=(min)=>Date.parse(at(min));
const interval=(a,b,stage)=>({start:at(a),end:at(b),stage});
test('stage chart clips to the actual sleep window and keeps conflicting or missing spans visibly separate',()=>{
  const source=[interval(-10,10,'awake'),interval(10,20,'light'),interval(15,22,'deep'),interval(30,40,'unmeasurable'),interval(40,80,'rem')];
  const result=stageIntervals(source,num(0),num(60));
  assert.deepEqual(result.map(s=>[(s.start-num(0))/60000,(s.end-num(0))/60000,s.stage]),[
    [0,10,'awake'],[10,15,'light'],[15,20,'unclassified'],[20,22,'deep'],[22,30,'missing'],[30,40,'unclassified'],[40,60,'rem']
  ]);
  assert.deepEqual(stageIntervals(source,num(60),num(0)),[]);
});
test('weekly sleep chart averages nights with readings, reporting coverage for partial groups',()=>{
  const rows=Array.from({length:9},(_,i)=>({date:at(i).slice(0,10),sleepMinutes:[420,480,null,450,null,null,null,300,600][i]}));
  const groups=sleepBuckets(rows,'sleepMinutes',90);
  assert.deepEqual(groups.map(g=>[g.value,g.count,g.days]),[[450,3,7],[450,2,2]]);
  assert.equal(sleepBuckets(rows,'sleepMinutes',7)[2].value,null);
});
test('efficiency uses positive sleep windows and leaves inconsistent totals unavailable',()=>{
  const night={sleepStart:at(0),sleepEnd:at(480),sleepMinutes:456};
  assert.equal(sleepValue(night,'efficiency'),95);
  for(const end of [null,at(0),at(-2),'unknown']){
    assert.equal(sleepValue({...night,sleepEnd:end},'efficiency'),null);
  }
  assert.equal(sleepValue({...night,sleepMinutes:520},'efficiency'),null);
  assert.equal(sleepValue({...night,sleepMinutes:480.5},'efficiency'),100);
  assert.equal(sleepValue({sleepStages:{rem:null,deep:60}},'deepRemMinutes'),null);
  assert.equal(sleepValue({sleepStages:{rem:80,deep:60}},'deepRemMinutes'),140);
});
