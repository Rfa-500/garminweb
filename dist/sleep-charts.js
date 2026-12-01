import {localDate} from './analytics.js';
import {durationText} from './sessions.js';

export const sleepStages={
  deep:{label:'Deep',color:'#2889df',description:'The deepest stage of non-REM sleep.'},
  light:{label:'Light',color:'#70b9ff',description:'Lighter non-REM sleep, including transitions between stages.'},
  rem:{label:'REM',color:'#dc62d2',description:'The rapid eye movement stage of sleep.'},
  awake:{label:'Awake',color:'#f8a3be',description:'Recorded awake time within the sleep window.'}
};
const measured=n=>Number.isFinite(n)&&n>=0;
const asleep=['deep','light','rem'];
const clock=mins=>{
  const t=((Math.round(mins)%1440)+1440)%1440,h=Math.floor(t/60);
  return (h%12||12)+':'+String(t%60).padStart(2,'0')+(h<12?'am':'pm');
};

export function stageWheel(row,selected){
  const stages=row.sleepStages||{},keys=Object.keys(sleepStages).filter(k=>measured(stages[k]));
  const total=keys.reduce((sum,k)=>sum+stages[k],0);
  if(!total)return '';
  const chosen=keys.includes(selected)?selected:null;
  let offset=0;
  const slices=keys.map(k=>{
    const share=stages[k]/total,angle=offset;offset+=share;
    if(share===0)return '';
    if(share===1)return `<circle cx="60" cy="60" r="53" fill="none" stroke="${sleepStages[k].color}" stroke-width="6"/><circle data-sleep-phase="${k}" cx="60" cy="60" r="53" fill="none" stroke="transparent" stroke-width="20"/>`;
    const pos=a=>[60+53*Math.sin(a*2*Math.PI),60-53*Math.cos(a*2*Math.PI)].map(v=>v.toFixed(3)).join(' ');
    const pad=Math.min(.002,share/5);
    const arc=`M${pos(angle+pad)} A53 53 0 ${share-pad*2>.5?1:0} 1 ${pos(offset-pad)}`;
    return `<path d="${arc}" fill="none" stroke="${sleepStages[k].color}" stroke-width="${chosen===k?8:5}" opacity="${chosen&&chosen!==k?.32:1}"/><path data-sleep-phase="${k}" d="${arc}" fill="none" stroke="transparent" stroke-width="20"/>`;
  });
  const totalLabel=measured(row.sleepMinutes)?'Total sleep':'Classified time';
  const value=chosen?stages[chosen]:row.sleepMinutes??total;
  return `<section class="card phase-card"><h2>Sleep stages</h2><div class="phase-wheel"><svg viewBox="0 0 120 120" aria-hidden="true">${slices.join('')}</svg><div><strong>${durationText(value)}</strong><span>${chosen?sleepStages[chosen].label:totalLabel}</span></div></div>
    <div class="phase-buttons">${keys.map(k=>`<button data-sleep-phase="${k}" aria-pressed="${chosen===k}" style="--phase:${sleepStages[k].color}"><span><i></i>${sleepStages[k].label}</span><b>${durationText(stages[k])}</b></button>`).join('')}</div>
    <p class="phase-note" aria-live="polite">${chosen?Math.round(100*stages[chosen]/total)+'% of classified time. '+sleepStages[chosen].description:'Tap a stage to see its share of the night.'}</p></section>`;
}

export function stageTrend(rows,period,dateLabel){
  const size=period>28?7:1, bars=[];
  for(let i=0;i<rows.length;i+=size){
    const block=rows.slice(i,i+size),usable=block.filter(r=>asleep.every(k=>measured(r.sleepStages?.[k])));
    const values=asleep.map(k=>usable.length?usable.reduce((n,r)=>n+r.sleepStages[k],0)/usable.length:null);
    bars.push({start:block[0].date,end:block.at(-1).date,values,count:usable.length,total:values.reduce((a,v)=>a+(v??0),0)});
  }
  if(!bars.some(p=>p.count))return '<p class="sn-empty">No complete stage breakdowns in this period.</p>';
  const ceiling=Math.max(120,Math.ceil(Math.max(...bars.map(b=>b.total))/120)*120),w=297/bars.length;
  const y=v=>142-v*106/ceiling;
  const chart=bars.map((b,i)=>{
    const x=38+i*w,when=dateLabel(b.start)+(size>1?'–'+dateLabel(b.end):'');
    let base=0;
    const segments=b.count?asleep.map((k,j)=>{
      const low=base;base+=b.values[j];return `<rect x="${x}" y="${y(base)}" width="${w*.74}" height="${y(low)-y(base)}" fill="${sleepStages[k].color}"/>`;
    }).join(''):'';
    const hint=b.count?asleep.map((k,j)=>sleepStages[k].label+' '+durationText(b.values[j])).join(' · ')+(size>1?' · '+b.count+' nights':''):'No stage record';
    return `<g data-chart-point="${when} · ${hint}" data-readout="sleep-mix"><rect x="${x}" y="${y(b.total)}" width="${w*.74}" height="${Math.max(1,142-y(b.total))}" fill="${b.count?'none':'transparent'}"/>${segments}</g>`;
  }).join('');
  return `<p class="plot-subtitle">${size>1?'Average per recorded night in each date range':'Time in each stage per night'}</p><div class="chart-wrap"><svg viewBox="0 0 360 176" role="img" aria-label="Deep, light and REM sleep time">${[0,ceiling/2,ceiling].map(v=>`<line class="chart-grid" x1="32" x2="342" y1="${y(v)}" y2="${y(v)}"/><text class="chart-label" x="1" y="${y(v)+4}">${v/60}h</text>`).join('')}${chart}${[...new Set([0,Math.floor(bars.length/2),bars.length-1])].map(i=>`<text class="chart-label" x="${38+i*w+w*.37}" y="166" text-anchor="${!i?'start':i===bars.length-1?'end':'middle'}">${dateLabel(bars[i].start)}</text>`).join('')}</svg></div>
    <div class="phase-legend">${asleep.map(k=>`<span style="--phase:${sleepStages[k].color}"><i></i>${sleepStages[k].label}</span>`).join('')}</div><div id="readout-sleep-mix" class="chart-readout"></div>`;
}

export function alignmentPanel(row,zone){
  const a=row.sleepAlignment;
  if(!a||!Number.isFinite(a.from)||!Number.isFinite(a.to)||a.to<=a.from||!(Date.parse(row.sleepEnd)>Date.parse(row.sleepStart)))return '';
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const mins=iso=>{
    const [h,m]=fmt.format(new Date(iso)).split(':').map(Number);
    return (Date.parse(localDate(iso,zone))-Date.parse(row.date))/60000+h*60+m;
  };
  const actual=[mins(row.sleepStart),mins(row.sleepEnd)],ideal=[a.from,a.to];
  if(actual[1]<=actual[0])return '';
  const lo=Math.floor(Math.min(...actual,...ideal)/60)*60,hi=Math.ceil(Math.max(...actual,...ideal)/60)*60;
  const x=v=>100*(v-lo)/(hi-lo);
  const track=(label,[from,to],mid,color)=>`<div class="align-label"><b>${label}</b><span>${clock(from)} – ${clock(to)}</span></div><div class="align-track"><i style="left:${x(from)}%;width:${x(to)-x(from)}%;background:${color}"></i>${Number.isFinite(mid)&&mid>=from&&mid<=to?`<em style="left:${x(mid)}%"></em>`:''}</div>`;
  const delta=Number.isFinite(a.actualMidpoint)&&Number.isFinite(a.midpoint)?Math.round(a.actualMidpoint-a.midpoint):null;
  return `<section class="card alignment-card"><h2>Sleep timing</h2><p>${delta===null?'Your night alongside Garmin’s sleep window.':delta===0?'Your sleep midpoint matched Garmin’s target.':'Your sleep midpoint was '+durationText(Math.abs(delta))+' '+(delta>0?'later':'earlier')+' than Garmin’s target.'}</p>
    ${track('Your sleep',actual,a.actualMidpoint,'#71baff')}${track('Garmin target',ideal,a.midpoint,'#a292f4')}<div class="align-axis"><span>${clock(lo)}</span><span>│ Midpoint</span><span>${clock(hi)}</span></div></section>`;
}
