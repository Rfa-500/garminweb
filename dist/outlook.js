import {compareActivities,localDate} from './analytics.js';
import {nextFocus} from './training-review.js';

function shiftDate(date,days) {
  return new Date(Date.parse(date+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
}

function median(values) {
  return percentile(values,.5);
}

function percentile(values,fraction) {
  const sorted=[...values].sort((a,b)=>a-b);
  const index=(sorted.length-1)*fraction;
  const base=Math.floor(index);
  return sorted[base]+(sorted[Math.ceil(index)]-sorted[base])*(index-base);
}

function minutesText(minutes) {
  const rounded=Math.round(minutes), hours=Math.floor(rounded/60);
  return hours?`${hours}h ${String(rounded%60).padStart(2,'0')}m`:`${rounded} min`;
}

function dayDistance(from,to) {
  return Math.round((Date.parse(to)-Date.parse(from))/86400000);
}

function rowsThrough(snapshot,date) {
  const byDay=new Map();
  for (const row of snapshot.history||[]) {
    if (row.date<=date && /^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      byDay.set(row.date,{...byDay.get(row.date),...row});
    }
  }
  for (const key of ['hrv','restingHr','sleepMinutes']) {
    const reading=snapshot.metrics?.[key];
    if (reading?.status!=='available' || !Number.isFinite(reading.value)) continue;
    const day=localDate(reading.observedAt,snapshot.timezone);
    if (!day || day>date) continue;
    const row=byDay.get(day)||{date:day};
    if (!Number.isFinite(row[key])) byDay.set(day,{...row,[key]:reading.value});
  }
  return [...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date));
}

function metricsFor(rows,key) {
  return rows.map(row=>row[key]).filter(value=>Number.isFinite(value)&&value>0);
}

function signalAt(key,today,recent,prior,goals) {
  const values=metricsFor(recent,key);
  if (!Number.isFinite(today[key]) || today[key]<=0 || values.length<2) return undefined;
  if (key==='sleepMinutes') {
    if (!(goals.sleepHours>0)) return undefined;
    const target=goals.sleepHours*60;
    if (today[key]>=target || values.filter(v=>v<target).length<2) return null;
    const short=values.filter(v=>v<target).length;
    return {
      series:recent.filter(r=>r.sleepMinutes>0).map(r=>({date:r.date,value:minutesText(r.sleepMinutes)})),
      key:'sleep-short',category:'Sleep',icon:'moon',tone:'sleep',priority:1,
      title:'Sleep is running short',value:minutesText(today[key]),label:'Last night',
      comparison:`${minutesText(target)} goal`,evidence:`${short} of ${values.length} recorded nights fell below your ${goals.sleepHours}-hour target.`,
      action:`Set aside ${Math.ceil(target-today[key])} more minutes in tonight’s sleep window to match your target.`,
      method:'Compares sleep duration by wake-up date against your current goal. The story opens after two nights below target in three calendar days and closes when the latest night reaches the goal or the pattern clears.',
      link:{page:'sleep',label:'View sleep'}
    };
  }
  const baseline=metricsFor(prior,key);
  if (baseline.length<7) return undefined;
  const low=percentile(baseline,.2), high=percentile(baseline,.8);
  const up=today[key]>high && values.filter(v=>v>high).length>=2;
  const down=today[key]<low && values.filter(v=>v<low).length>=2;
  if (!up && !down) return null;
  const hrv=key==='hrv', unit=hrv?'ms':'bpm';
  const name=hrv?'Overnight HRV':'Resting heart rate';
  const typical=Math.round(median(baseline)*10)/10;
  const change=Math.round((today[key]-typical)*10)/10;
  const count=values.filter(v=>up?v>high:v<low).length;
  return {
    series:recent.filter(r=>r[key]>0).map(r=>({date:r.date,value:`${r[key]} ${unit}`})),
    key:`${key}-${up?'above':'below'}`, category:'Recovery',icon:hrv?'activity':'heart',
    tone:hrv?'hrv':'heart',priority:(hrv&&!up)||(!hrv&&up)?2:3,
    title:`${name} is ${up?'above':'below'} your usual range`,value:`${today[key]} ${unit}`,label:hrv?'Latest night':'Latest reading',
    comparison:`${change>0?'+':''}${change} ${unit} vs median`,
    evidence:`${count} of the last ${values.length} readings were ${up?'above':'below'} your usual band. Your earlier median was ${typical} ${unit}.`,
    action:hrv?'Use sleep and how you feel during warm-up to put this change in context.':'Compare this shift with recent training, sleep and how your warm-up feels.',
    method:`The band is the middle 60% of your ${baseline.length} readings in the preceding 28 days. The latest three calendar days are kept separate. Two readings beyond the same edge, including the latest, open a story. This is a personal trend calculated here.`,
    link:{metric:key,label:hrv?'View HRV':'View resting heart rate'}
  };
}

function wellbeing(rows,date,goals) {
  const open=new Map(), closed=[];
  let start=0, lastThree=0;
  function finish(key,day,observed) {
    const story=open.get(key);
    if (observed && dayDistance(day,date)<=7) closed.push({...story,status:'Ended',ended:day});
    open.delete(key);
  }
  for (let i=0;i<rows.length;i++) {
    const row=rows[i];
    while (start<i && dayDistance(rows[start].date,row.date)>30) start++;
    while (lastThree<i && dayDistance(rows[lastThree].date,row.date)>2) lastThree++;
    const recent=rows.slice(lastThree,i+1), prior=rows.slice(start,lastThree);
    for (const key of ['hrv','restingHr','sleepMinutes']) {
      const current=open.get(key);
      if (current && dayDistance(current.last,row.date)>3) finish(key,row.date,false);
      const reading=signalAt(key,row,recent,prior,goals);
      if (reading===undefined) continue;
      const before=open.get(key);
      if (before && before.key!==reading?.key) finish(key,row.date,true);
      if (!reading) continue;
      const continuing=before?.key===reading.key;
      const first=continuing?before.first:row.date;
      open.set(key,{...reading,id:`${reading.key}-${first}`,first,last:row.date,status:continuing?'Ongoing':'New'});
    }
  }
  const active=[...open.values()].filter(s=>dayDistance(s.last,date)<=2).sort((a,b)=>a.priority-b.priority || b.last.localeCompare(a.last));
  return {active,ended:closed.sort((a,b)=>b.ended.localeCompare(a.ended)).slice(0,4)};
}

function sessionStory(snapshot,activity,goals) {
  const comparison=compareActivities(snapshot,activity.id);
  const {currentStats:s,previousStats:p,previous,deltas:d}=comparison;
  const date=localDate(activity.date,snapshot.timezone);
  const gym=activity.type==='Strength';
  const name=gym?'Strength':activity.type;
  const dateOf=a=>localDate(a.date,snapshot.timezone);
  let evidence=Number.isFinite(s.durationMinutes)?`${minutesText(s.durationMinutes)} recorded.`:'The session is in your history.';
  if (Number.isFinite(s.avgHr)) evidence+=` Average heart rate was ${s.avgHr} bpm.`;
  let value=Number.isFinite(s.durationMinutes)?minutesText(s.durationMinutes):name, label='Session duration', against='';
  if (!gym && Number.isFinite(d.loadPer60Pct)) {
    value=`${d.loadPer60Pct>0?'+':''}${Math.round(d.loadPer60Pct)}%`;
    label='Change in load per hour';against=`${s.loadPer60} vs ${p.loadPer60} load/h`;
    evidence=Number.isFinite(d.durationMinutes)&&Math.abs(d.durationMinutes)>=1?`This practice was ${Math.round(Math.abs(d.durationMinutes))} min ${d.durationMinutes>0?'longer':'shorter'} than the previous ${name.toLowerCase()} session.`:`Average load per hour changed from ${p.loadPer60} to ${s.loadPer60}.`;
  } else if (previous && Number.isFinite(d.durationMinutes)) {
    against=`${minutesText(p.durationMinutes)} previously`;
    evidence=`Your previous ${name.toLowerCase()} session lasted ${minutesText(p.durationMinutes)}.${Number.isFinite(s.avgHr)?` This time you averaged ${s.avgHr} bpm.`:''}`;
  }
  const [,focusAction]=nextFocus(comparison,goals);
  const title=gym?'Your latest gym session':Number.isFinite(d.loadPer60Pct)
    ? d.loadPer60Pct===0?'Workload per hour held steady':`Workload per hour ${d.loadPer60Pct>0?'rose':'fell'}`
    :`Your latest ${name.toLowerCase()} session`;
  const action=gym?'Compare the weight and reps of one familiar lift next time.'
    : previous&&!comparison.comparableDuration?'Repeat a familiar practice block and compare effort over the same work interval.':focusAction;
  return {id:`workout-${activity.id}`,key:activity.type,first:date,last:date,status:'Workout',priority:4,
    category:name,icon:gym?'bolt':activity.type==='Soccer'?'soccer':'activity',tone:gym?'strength':'effort',
    title,value,label,comparison:against,evidence,action,
    method:previous?`Compared with the earlier ${name.toLowerCase()} workout on ${dateOf(previous)}. ${gym?'Duration and cardiovascular measures describe the session. Lift-by-lift progress needs exercise, weight and repetitions.':'Load per hour divides the recorded Garmin activity load by session hours.'}`:'This is the first recorded session in this sport.',
    link:{workout:activity.id,label:'Review workout'}
  };
}

export function buildOutlook(snapshot,goals,profile={},date) {
  date=date||localDate(snapshot?.dataThrough,snapshot?.timezone);
  if (!snapshot || !date) return {date,active:[],ended:[],workouts:[],night:null,week:null};
  const rows=rowsThrough(snapshot,date), conditions=wellbeing(rows,date,goals);
  const recentStart=shiftDate(date,-6);
  const activities=(snapshot.activities||[]).map(a=>({a,day:localDate(a.date,snapshot.timezone)}))
    .filter(entry=>entry.day && entry.day<=date && entry.day>=recentStart)
    .sort((a,b)=>Date.parse(b.a.date)-Date.parse(a.a.date));
  const featured=new Map();
  for (const {a} of activities) {
    if (!featured.has(a.type) && (a.type==='Soccer' || a.type==='Strength' || a.type===profile.preferredSport)) featured.set(a.type,a);
  }
  if (!featured.size && activities.length) featured.set(activities[0].a.type,activities[0].a);
  const workouts=[...featured.values()].slice(0,3).map(a=>sessionStory(snapshot,a,goals));
  const weekStart=shiftDate(date,-((new Date(`${date}T12:00:00Z`).getUTCDay()+6)%7));
  const weekActivities=activities.filter(a=>a.day>=weekStart);
  const target=goals.workoutsPerWeek;
  const week=weekActivities.length && target>0?{count:weekActivities.length,target,sports:[...new Set(weekActivities.map(a=>a.a.type))],weekStart}:null;
  const row=rows.at(-1);
  const night = row?.date===date && row.sleepMinutes>0?{date,duration:row.sleepMinutes,target:goals.sleepHours>0?goals.sleepHours*60:null}:null;
  return {date,...conditions,workouts,week,night};
}

export function createOutlook({state,ui}) {
  const {icon,esc,dateLabel,pageTitle,publishedRecommendations}=ui;
  let cached=null;
  function read() {
    const {snapshot,goals,profile,selectedDate}=state();
    if (!cached || cached.snapshot!==snapshot || cached.goals!==goals || cached.profile!==profile || cached.selectedDate!==selectedDate) {
      cached={snapshot,goals,profile,selectedDate,data:buildOutlook(snapshot,goals,profile,selectedDate)};
    }
    return cached.data;
  }
  function freshness(s,date) {
    if (s.status==='Workout') return dateLabel(s.last);
    if (s.last<date) return `Last reading ${dateLabel(s.last)}`;
    if (s.first===date) return 'New today';
    return `Tracking since ${dateLabel(s.first)}`;
  }
  function link(s) {
    const [type,value]=Object.entries(s.link).find(([key])=>key!=='label');
    return `<button class="outlook-link" data-${type}="${esc(value)}">${esc(s.link.label)}${icon('chevron')}</button>`;
  }
  function card(s,date) {
    const readings=(s.series||[]).map(p=>`<li><span>${dateLabel(p.date)}</span><b>${esc(p.value)}</b></li>`).join('');
    return `<article class="outlook-story outlook-${s.tone}">
      <div class="outlook-meta"><span>${icon(s.icon)}${esc(s.category)}</span><time datetime="${s.last}">${freshness(s,date)}</time></div>
      <h2>${esc(s.title)}</h2>
      <div class="outlook-numbers"><div><strong>${esc(s.value)}</strong><small>${esc(s.label)}</small></div>${s.comparison?`<span>${esc(s.comparison)}</span>`:''}</div>
      <p>${esc(s.evidence)}</p>
      <p class="outlook-action">${icon('target')}<span>${esc(s.action)}</span></p>
      <div class="outlook-bottom"><details><summary>Why this appears${icon('down')}</summary><p>${esc(s.method)}</p>${readings?`<ul class="outlook-readings" aria-label="Recent readings">${readings}</ul>`:''}</details>${link(s)}</div>
    </article>`;
  }
  function fallback(feed) {
    if (feed.night) {
      const night=feed.night;
      const gap=night.target==null?null:Math.round(night.duration-night.target);
      return {title:'Last night’s sleep',message:`${minutesText(night.duration)} asleep${gap===null?'':gap===0?' · sleep goal met':` · ${Math.abs(gap)} min ${gap>0?'above':'below'} your goal`}.`};
    }
    return {title:'Your daily outlook',message:'More recorded nights or a recent workout will give you a comparison here.'};
  }
  function preview() {
    const feed=read(), s=feed.active[0]||feed.workouts[0], summary=s?null:fallback(feed);
    return `<button data-page="insights" class="outlook-preview outlook-${s?.tone||'sleep'}"><span class="outlook-meta"><span>${icon('spark')}Daily Outlook</span>${icon('chevron')}</span>
      <strong>${esc(s?.title||summary.title)}</strong><span class="outlook-preview-copy">${esc(s?`${s.value}${s.comparison?' · '+s.comparison:''}`:summary.message)}</span></button>`;
  }
  function page() {
    const feed=read();
    const published=[...new Map((publishedRecommendations?.()||[]).map(item=>[item.id,item])).values()];
    const hasStories=feed.active.length||feed.workouts.length;
    const supply=hasStories?'':`<div class="outlook-note"><h2>${esc(fallback(feed).title)}</h2><p>${esc(fallback(feed).message)}</p>${feed.night?`<button class="outlook-link" data-page="sleep">View sleep${icon('chevron')}</button>`:''}</div>`;
    const week=feed.week;
    return `${pageTitle('DAILY OUTLOOK')}<div class="outlook-feed"><div class="outlook-date">${dateLabel(feed.date,{weekday:'long',month:'long',day:'numeric'})}</div>
      ${supply}${feed.active.map(s=>card(s,feed.date)).join('')}
      ${feed.workouts.length?`<h2 class="outlook-section">Recent training</h2>${feed.workouts.map(s=>card(s,feed.date)).join('')}`:''}
      ${week?`<button class="outlook-week" data-page="goals"><span>${icon('target')}Weekly workout goal</span><strong>${week.count}<small> / ${week.target}</small></strong><span class="outlook-week-track" aria-hidden="true"><i style="width:${Math.min(100,week.count/week.target*100)}%"></i></span><small>${esc(week.sports.join(' · '))}</small></button>`:''}
      ${published.length?`<section class="outlook-recs"><h2 class="outlook-section">From your coach</h2>${published.map(i=>`<details class="outlook-note"><summary>${icon('spark')}<span>${esc(i.title)}</span>${icon('down')}</summary><p>${esc(i.body)}</p>${i.action?`<p class="outlook-action">${icon('target')}${esc(i.action)}</p>`:''}</details>`).join('')}</section>`:''}
      ${feed.ended.length?`<details class="outlook-ended"><summary>Recently ended${icon('down')}</summary><ul>${feed.ended.map(s=>`<li><span>${esc(s.title)}</span><small>${dateLabel(s.first)} – ${dateLabel(s.ended)}</small></li>`).join('')}</ul></details>`:''}
    </div>`;
  }
  return {preview,page};
}
