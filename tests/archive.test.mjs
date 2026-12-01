import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {validateArchive,combineArchives,mergeArchive} from '../integration/archive.mjs';
import {requestBody} from '../integration/request-body.mjs';
test('a newer exported daily summary extends the snapshot through its recorded end time',()=>{
 const snapshot={generatedAt:'2026-02-03T10:00:00Z',dataThrough:'2026-01-31T22:00:00Z',metrics:{},history:[],activities:[],coverage:{}};
 const archive={schemaVersion:1,source:'garmin-export',days:[{date:'2026-02-01',steps:2500,observedAt:'2026-02-01T02:45:00.000Z'}],activities:[]};
 const merged=mergeArchive(snapshot,archive);
 assert.equal(merged.dataThrough,'2026-02-01T02:45:00.000Z');
 assert.equal(merged.history[0].steps,2500);
});
const archive={schemaVersion:1,source:'garmin-export',importedAt:'2026-01-02T12:00:00Z',fitFiles:2,days:[{date:'2026-01-01',sleepMinutes:460,readiness:70,readinessObservedAt:'2026-01-01T12:00:00Z',sleepTimeline:[{start:'2026-01-01T01:00:00Z',end:'2026-01-01T01:30:00Z',stage:'deep'}]}],activities:[{id:'a',date:'2026-01-01T15:00:00Z',heartRateSamples:[{timestamp:'2026-01-01T15:01:00Z',bpm:120}]}]};
test('history imports are idempotent and strip unrelated account fields',()=>{const one=validateArchive({...archive,email:'private@example.invalid'});const twice=combineArchives(one,archive);assert.equal(twice.days.length,1);assert.equal(twice.activities.length,1);assert.equal(twice.email,undefined);});
test('archive details augment live records without replacing updated summaries',()=>{const s={generatedAt:'2026-01-03T00:00:00Z',dataThrough:'2026-01-02T00:00:00Z',metrics:{},history:[{date:'2026-01-01',sleepMinutes:480,readiness:null}],activities:[{id:'a',date:'2026-01-01T15:00:00Z',avgHr:130}],coverage:{}};mergeArchive(s,archive);mergeArchive(s,archive);assert.equal(s.activities.length,1);assert.equal(s.activities[0].avgHr,130);assert.equal(s.activities[0].heartRateSamples.length,1);assert.equal(s.history[0].sleepMinutes,480);assert.equal(s.history[0].readiness,70);assert.equal(s.metrics.readiness.source,'garmin-export');assert.equal(s.history[0].sleepTimeline[0].stage,'deep');});
test('server reads both parsed platform bodies and raw request streams',async()=>{assert.deepEqual(await requestBody({body:{version:2}}),{version:2});assert.deepEqual(await requestBody(Readable.from([Buffer.from('{"version":'),Buffer.from('2}')])),{version:2});await assert.rejects(requestBody(Readable.from([Buffer.from('123456')]),5),/too large/);});
