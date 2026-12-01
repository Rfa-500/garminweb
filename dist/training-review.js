import {durationText} from './sessions.js';
import {ringGraphic} from './visuals.js';

export function sessionObservation(c, key) {
  if (!c.previous) return '';
  const d=c.deltas;
  const describe=(value,unit)=>Math.abs(value)<.05?'unchanged':`${Number(Math.abs(value).toFixed(1))}${unit} ${value>0?'higher':'lower'}`;
  if (key==='loadPer60' && Number.isFinite(d.avgHr))
    return `Average heart rate was ${describe(d.avgHr,' bpm')}${Number.isFinite(d.durationMinutes)&&Math.abs(d.durationMinutes)>=1?` in a session ${Math.round(Math.abs(d.durationMinutes))} min ${d.durationMinutes>0?'longer':'shorter'}`:''}.`;
  if (key==='highSharePct' && Number.isFinite(d.highMinutes))
    return `Time in zones 4–5 went from ${c.previousStats.highMinutes} to ${c.currentStats.highMinutes} min.`;
  if (Number.isFinite(d.loadPer60Pct))
    return `Workload per hour was ${describe(d.loadPer60Pct,'%')} across these two sessions.`;
  return '';
}

export function trainingMetrics(c) {
  const definitions = [
    ['loadPer60', 'Load / hour', 'load/h', 'bolt', '#0093E7', 'loadPer60Pct', '%'],
    ['avgHr', 'Average HR', 'bpm', 'heart', '#FF826C', 'avgHr', ' bpm'],
    ['highSharePct', 'Zones 4–5', '%', 'activity', '#FFB13A', 'highSharePp', ' pp'],
    ['distanceKm', 'Distance', 'km', 'trend', '#00F19F', 'distanceKm', ' km'],
    ['durationMinutes', 'Duration', 'min', 'clock', '#AABBD6', 'durationMinutes', ' min']
  ];
  return definitions.filter(([key]) => Number.isFinite(c.currentStats[key])).map(
    ([key, label, unit, icon, color, deltaKey, suffix]) => ({
      key, label, unit, icon, color, suffix, value: c.currentStats[key],
      previous: c.previousStats?.[key] ?? null, delta: c.deltas[deltaKey] ?? null
    })
  );
}

export function nextFocus(c, goals) {
  const {current, currentStats: s, matched} = c;
  const sport = current.type.toLowerCase();
  if (sport === 'strength') {
    if (!c.previous) return ['Start a lift log', 'For one lift, record the exercise, weight and reps. Compare that lift when it comes up again.'];
    const earlier=c.previousStats;
    const measured=Number.isFinite(s.durationMinutes)&&Number.isFinite(earlier?.durationMinutes)
      ? `You logged ${Math.round(s.durationMinutes)} min versus ${Math.round(earlier.durationMinutes)} min last time. `
      : '';
    return ['Compare one lift', measured+'Track weight and reps for the same exercise to see whether your strength is progressing.'];
  }
  if (!c.previous) return ['Build your baseline', `Record your next ${sport} session with the same activity profile so you can compare the two.`];
  if (Number.isFinite(s.paceSecondsPerKm) && goals.targetKind === '5k-time' && current.type === 'Run' && Math.abs(s.distanceKm - 5) <= .1) {
    return ['Track your 5K pace', `Your recorded pace was ${Math.floor(s.paceSecondsPerKm / 60)}:${String(Math.floor(s.paceSecondsPerKm % 60)).padStart(2,'0')}/km. Compare your next 5K on a similar route.`];
  }
  const usual = matched.averages.loadPer60;
  if (matched.sampleCounts.loadPer60 >= 3 && usual > 0 && Number.isFinite(s.loadPer60)) {
    const difference = Math.round((s.loadPer60 / usual - 1) * 100);
    if (difference >= 10) {
      const cue = sport === 'soccer' ? 'Note how hard your last sprint drill feels at the next similar practice.' : 'Note your effort in the final block of your next similar session.';
      return [sport === 'soccer' ? 'Track late-session effort' : 'Check your finishing effort', `Load per hour was ${difference}% above your similar-length average. ${cue}`];
    }
  }
  if (!c.comparableDuration && Number.isFinite(s.durationMinutes)) return ['Repeat one practice block', `Use the same drill and duration next time. These sessions differed by ${Math.round(Math.abs(c.deltas.durationMinutes))} min, making whole-session totals hard to compare.`];
  if (goals.targetKind === 'session-duration' && Number.isFinite(goals.targetMinutes)) {
    return ['Check your planned minutes', `Your session goal is ${goals.targetMinutes} min. Compare time in play and average heart rate after your next similar practice.`];
  }
  return ['Repeat a familiar drill', 'Use the same drill and work intervals next time. Compare average heart rate alongside how hard it felt.'];
}

export function createTrainingReview(ui) {
  const {icon, esc, num, signed, dateLabel, shortTime, sportIcon, barsChart, stats: activityStats} = ui;
  const finite = Number.isFinite;
  const format = (value, unit) => finite(value) ? `${num(value, unit === 'km' ? 2 : unit === 'bpm' ? 0 : 1)}${unit === '%' ? '' : ' '}${unit}` : '—';
  function headline(c, goals, open) {
    const a = c.current, s = c.currentStats;
    const effect = finite(s.aerobicEffect) && s.aerobicEffect >= 0 && s.aerobicEffect <= 5;
    const hasTarget = goals.targetKind === 'session-duration' && goals.targetMinutes > 0 && finite(s.durationMinutes);
    const filled = effect ? s.aerobicEffect / 5 : hasTarget ? s.durationMinutes / goals.targetMinutes : null;
    const val = effect ? num(s.aerobicEffect, 1) : num(s.durationMinutes);
    const label = effect ? 'Aerobic effect' : hasTarget ? 'Time goal' : 'Duration';
    const scale = effect ? ' / 5' : hasTarget ? ` / ${goals.targetMinutes}m` : ' min';
    const title = a.benefit && !['Not provided','UNKNOWN'].includes(a.benefit) ? a.benefit.replaceAll('_',' ').toLowerCase() : '';
    const facts = [
      ['heart','Avg HR',s.avgHr,'bpm','heart'],
      ['bolt','Garmin load',s.trainingLoad,'','load']
    ].filter(([, ,value]) => finite(value));
    return `<section class="session-hero"><div class="session-intro"><div class="sport-kicker">${icon(sportIcon(a.type))}${open?'LATEST SESSION':'SESSION REVIEW'}</div>
      <h1>${esc(a.type)}</h1><span class="session-duration">${durationText(s.durationMinutes)}</span><p>${dateLabel(a.date,{weekday:'short',month:'short',day:'numeric'})} · ${shortTime(a.date)}</p>
      ${title?`<span class="session-benefit">${icon('activity')}${esc(title)}</span>`:''}</div>
      <button type="button" class="effect-dial" data-session-scale="${esc(a.id)}" aria-label="Explain ${label.toLowerCase()} ${val}${scale}">${ringGraphic(filled===null?null:filled*100,'#0093E7')}<div><b>${val}</b><small>${scale.trim()}</small><span>${label}</span></div><i aria-hidden="true">i</i></button>
      <div class="session-facts">${facts.map(([symbol,name,value,unit,tone])=>`<div class="fact-${tone}"><span>${icon(symbol)}${name}</span><strong>${num(value)} <small>${unit}</small></strong></div>`).join('')}</div>
      ${open?`<button class="open-session" data-workout="${esc(a.id)}">Open session review ${icon('arrow')}</button>`:''}</section>`;
  }
  function action(c, goals) {
    const [title, message] = nextFocus(c, goals);
    return `<aside class="session-focus"><span class="focus-symbol">${icon('target')}</span><div><div class="review-kicker">NEXT SESSION</div><h3>${esc(title)}</h3><p>${esc(message)}</p></div></aside>`;
  }
  function chart(c, metric, options) {
    if (!metric) return '';
    const history = [c.current,...options].slice(0,8).reverse();
    const points = history.map(a => {
      const value = activityStats(a)[metric.key];
      return {label:dateLabel(a.date),value,tooltip:`${dateLabel(a.date)} · ${shortTime(a.date)} · ${finite(value)?format(value,metric.unit):'No reading'}`};
    });
    return `<section class="card trend-card review-trend" style="--chart-color:${metric.color}"><div class="card-head"><div><h2>${esc(c.current.type.toUpperCase())} TREND</h2><p>${metric.label} · ${history.length} ${history.length===1?'session':'sessions'} through ${dateLabel(c.current.date)}</p></div>${icon('trend')}</div>${barsChart(points,{color:metric.color,unit:metric.unit,id:'workout-history'})}</section>`;
  }
  function compare(c, options, selectedKey) {
    const metrics = trainingMetrics(c);
    const m = metrics.find(m => m.key === selectedKey) || metrics.find(m => finite(m.previous)) || metrics[0];
    if (!m) return {html:'', metric:null};
    const previous = c.previous;
    const labels = {loadPer60:'workload per hour',avgHr:'average heart rate',highSharePct:'time share in zones 4–5',distanceKm:'distance',durationMinutes:'session time'};
    const interpretation = {loadPer60:'Garmin activity load divided by recorded hours.',highSharePct:'Recorded zone 4 and 5 minutes divided by the full session time.',avgHr:'Average heart rate recorded during the workout.',durationMinutes:'Total recorded workout time.',distanceKm:'Distance recorded by Garmin during the workout.'};
    const scale = Math.max(m.value,m.previous??0,1);
    const bar = (name,val,earlier) => `<div class="review-bar ${earlier?'prior':''}"><div><span>${name}</span><b>${format(val,m.unit)}</b></div><div class="review-track"><i style="--length:${finite(val)?Math.min(100,val/scale*100):0}%"></i></div></div>`;
    const observation=sessionObservation(c,m.key);
    const direction = m.delta > 0 ? 'Higher' : m.delta < 0 ? 'Lower' : 'Same';
    const compareTitle = options[0]?.id === previous?.id?'Last session':'Earlier session';
    const wording = finite(m.delta) ? `${direction} ${labels[m.key]}` : `Recorded ${labels[m.key]}`;
    const count = c.matched.sampleCounts[m.key] || 0;
    const mean = c.matched.averages[m.key];
    const baseline = count >= 3 && finite(mean) ? `<div class="baseline-line">${icon('trend')}<span><b>${format(mean,m.unit)}</b> average across ${count} earlier ${esc(c.current.type.toLowerCase())} sessions within 20% of this duration.</span></div>` : '';
    const year = dateLabel(c.current.date, {year:'numeric'});
    const seen = new Map();
    const choices = options.map(session => {
      const date = dateLabel(session.date, dateLabel(session.date,{year:'numeric'}) === year
        ? {month:'short',day:'numeric'} : {month:'short',day:'numeric',year:'numeric'});
      const duration = finite(session.durationSec) ? ` · ${num(session.durationSec/60)}m` : '';
      const label = `${date} · ${shortTime(session.date)}${duration}`;
      const occurrence = (seen.get(label) || 0) + 1;
      seen.set(label, occurrence);
      return `<option value="${esc(session.id)}" ${session.id===previous?.id?'selected':''}>${esc(label)}${occurrence>1?` · #${occurrence}`:''}</option>`;
    }).join('');
    const html = `<section class="review-card" style="--chart-color:${m.color}"><div class="review-kicker">${icon('activity')}WHAT CHANGED</div>
    <div class="review-headline"><div class="change-number">${finite(m.delta)?signed(m.delta,m.suffix,m.suffix==='%'?0:1):format(m.value,m.unit)}</div><h2>${wording}</h2></div>
    ${choices?`<label class="compare-pick"><span>Compare with · ${compareTitle.toLowerCase()}</span><select aria-label="Compare with earlier ${esc(c.current.type)} session" id="compare-workout">${choices}</select></label>`:`<p class="comparison-info">First recorded ${esc(c.current.type.toLowerCase())} session.</p>`}
    <div class="review-metrics" aria-label="Comparison metric">${metrics.map(v=>`<button style="--metric:${v.color}" data-review-metric="${v.key}" aria-pressed="${m.key===v.key}">${icon(v.icon)}${v.label}</button>`).join('')}</div>
    ${bar(`This session · ${dateLabel(c.current.date)}`,m.value,false)}${previous?bar(`${compareTitle} · ${dateLabel(previous.date)}`,m.previous,true):''}
    ${observation?`<p class="session-observation">${icon('activity')}${esc(observation)}</p>`:''}${baseline}<details class="measure-help"><summary>How to read this</summary><p>${interpretation[m.key]} ${!c.comparableDuration&&previous?'These workouts differ in duration by over 20%. ':''}${m.key==='loadPer60'?'Higher values mean more workload in the same amount of time.':''}</p></details></section>`;
    return {html,metric:m};
  }
  function goalProgress(c, goals, week) {
    const sessionGoal = goals.targetKind === 'session-duration' && finite(c.currentStats.durationMinutes);
    const value = sessionGoal ? c.currentStats.durationMinutes : week.sessions;
    const target = sessionGoal ? goals.targetMinutes : week.sessionTarget;
    if (!finite(value) || !finite(target) || target <= 0) return '';

    const before = c.previousStats?.durationMinutes;
    return `<section class="session-goal-card"><div class="review-kicker">${icon('target')}GOAL PROGRESS</div><div class="goal-numbers"><h3>${sessionGoal?'Session duration':'Workouts this week'}</h3><span><b>${num(value)}</b> / ${num(target)} ${sessionGoal?'min':''}</span></div><div class="goal-track"><i style="width:${Math.min(100,100*value/target)}%"></i></div><p>${sessionGoal?finite(before)?`${num(before)} min in the comparison session · ${value>=target?'goal reached':`${num(target-value,1)} min below your goal`} this time.`:`Your target is ${num(target)} minutes per session.`:`All sports through ${dateLabel(c.current.date)}.`}</p></section>`;
  }
  return {headline, action, compare, chart, goalProgress};
}
