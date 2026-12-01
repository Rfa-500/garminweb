import {localDate} from './analytics.js';

export function recoveryPatterns(snapshot,goals,date) {
  const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const start=shift(date,-89),rows=snapshot.history.filter(r=>r.date>=start&&r.date<=date&&Number.isFinite(r.hrv));
  const exercise=new Set(snapshot.activities.map(a=>localDate(a.date,snapshot.timezone)));
  const categories=[...new Set(snapshot.activities.map(a=>a.type))];
  const groups=[];
  function compare(label,test,detail){
    const withValues=[],without=[];
    for(const row of rows){
      const match=test(row);
      if(match===true)withValues.push(row.hrv);
      if(match===false)without.push(row.hrv);
    }
    if(withValues.length<3||without.length<3)return;
    const mean=values=>values.reduce((sum,n)=>sum+n,0)/values.length;
    groups.push({label,detail,yes:withValues.length,no:without.length,withMean:mean(withValues),withoutMean:mean(without),delta:mean(withValues)-mean(without)});
  }
  compare('Sleep goal met',r=>Number.isFinite(r.sleepMinutes)?r.sleepMinutes>=goals.sleepHours*60:null,`${goals.sleepHours}h or longer vs shorter recorded nights`);
  for(const sport of categories){
    const sportDates=new Set(snapshot.activities.filter(a=>a.type===sport).map(a=>localDate(a.date,snapshot.timezone)));
    compare('After '+sport,r=>{
      const preceding=shift(r.date,-1);
      if(sportDates.has(preceding))return true;
      return exercise.has(preceding)?null:false;
    },'Nights after this sport vs nights after a day with no recorded workout');
  }
  return groups.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
}

export function patternView({snapshot,goals,selectedDate},ui) {
  const {esc,num,pageTitle}=ui,groups=recoveryPatterns(snapshot,goals,selectedDate);
  const max=Math.max(1,...groups.map(g=>Math.abs(g.delta)));
  return `${pageTitle('RECOVERY PATTERNS','health')}<div class="patterns-screen"><h2>What tracks with your HRV?</h2><p>Overnight heart rate variability across the last 90 days. Tap a comparison to see the nights behind it.</p>
  <div class="pattern-scale"><span>Lower HRV</span><b>Difference in ms</b><span>Higher HRV</span></div>
  ${groups.map(g=>`<details class="pattern-item"><summary><div><strong>${esc(g.label)}</strong><b>${g.delta>=0?'+':''}${num(g.delta,1)} ms</b></div><div class="pattern-track"><i style="--size:${Math.abs(g.delta)/max*49}%;${g.delta<0?'right:50%;background:#f5ac49':'left:50%'}"></i></div></summary><p>${esc(g.detail)}. Group averages were ${num(g.withMean,1)} ms across ${g.yes} nights and ${num(g.withoutMean,1)} ms across ${g.no} nights.</p></details>`).join('')||'<p class="empty-note">A comparison needs at least three recorded nights in each group.</p>'}
  <p class="subtle-note">Differences describe associations in your recordings. Other factors can affect HRV on the same nights.</p></div>`;
}
