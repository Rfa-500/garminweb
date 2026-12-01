export function nearestReading(points, x, y, layout = 'time') {
  let best = -1, bestDistance = Infinity;
  points.forEach((p,index) => {
    const dx = Math.max(p.left - x, x - p.right, 0);
    const dy = Math.abs(y - p.y);
    const distance = layout === 'rows' ? dy * 1000 + dx : layout === 'overlay' ? dx * dx + dy * dy * .03 : dx + dy * .000001;
    if (distance < bestDistance) { best = index; bestDistance = distance; }
  });
  return best;
}

export function enhanceCharts(root) {
  const svgNS = 'http://www.w3.org/2000/svg';
  for (const svg of root.querySelectorAll('.chart-wrap svg')) {
    const nodes = [...svg.querySelectorAll('[data-chart-point][data-readout]')];
    if (!nodes.length || svg.classList.contains('scrub-chart')) continue;
    const id = nodes[0].dataset.readout;
    const readout = root.querySelector(`#readout-${CSS.escape(id)}`);
    if (!readout) continue;
    const points = nodes.map(node => {
      const shape = node.querySelector('circle,rect');
      if (!shape) return null;
      const number = attr => Number(shape.getAttribute(attr));
      const circle = shape.localName === 'circle';
      const left = number(circle ? 'cx' : 'x');
      const right = left + (circle ? 0 : number('width'));
      const y = circle ? number('cy') : number('y') + (id==='schedule'||id==='stages'?number('height')/2:0);
      node.removeAttribute('tabindex');
      node.removeAttribute('role');
      node.setAttribute('aria-hidden','true');
      return {node,left,right,x:(left+right)/2,y,circle,missing:shape.getAttribute('fill')==='transparent' && !circle};
    }).filter(Boolean);
    if (!points.length) continue;
    if (id!=='schedule') points.sort((a,b)=>a.x-b.x);
    const guides = document.createElementNS(svgNS,'g');
    guides.setAttribute('class','scrub-guide');
    guides.setAttribute('aria-hidden','true');
    const line = document.createElementNS(svgNS,'line');
    const dot = document.createElementNS(svgNS,'circle');
    dot.setAttribute('r','4.3');
    guides.append(line,dot);
    svg.append(guides);
    svg.classList.add('scrub-chart');
    svg.setAttribute('tabindex','0');
    svg.setAttribute('role','slider');
    svg.setAttribute('aria-valuemin','1');
    svg.setAttribute('aria-valuemax',String(points.length));
    svg.setAttribute('aria-label',`${svg.getAttribute('aria-label') || 'Chart'} Use arrow keys to explore readings.`);
    const panel = document.createElement('div');
    panel.className='chart-controls';
    const button = (label, symbol) => {
      const el = document.createElement('button');
      el.type='button'; el.textContent=symbol; el.setAttribute('aria-label',label); return el;
    };
    const back=button('Previous chart reading','‹'), next=button('Next chart reading','›');
    const value = document.createElement('span');
    value.className='scrub-value';
    const announcement = document.createElement('span');
    announcement.className='chart-announcement';
    announcement.setAttribute('role','status');
    announcement.setAttribute('aria-atomic','true');
    panel.append(back,value,next);
    readout.replaceChildren(panel);
    const caption=document.createElement('span');
    caption.className='scrub-caption';
    caption.textContent=points.length===1?'One recorded reading':'Tap or slide to explore';
    readout.append(caption,announcement);
    let selected=-1;
    function select(index) {
      index=Math.max(0,Math.min(points.length-1,index));
      if (index===selected) return;
      if (selected>=0) points[selected].node.classList.remove('reading-selected');
      selected=index;
      const p=points[index], text=p.node.dataset.chartPoint;
      p.node.classList.add('reading-selected');
      value.textContent=text;
      back.disabled=index===0; next.disabled=index===points.length-1;
      svg.setAttribute('aria-valuenow',String(index+1)); svg.setAttribute('aria-valuetext',text);
      line.setAttribute('x1',String(p.x));line.setAttribute('x2',String(p.x));
      line.setAttribute('y1','19');line.setAttribute('y2',String(svg.viewBox.baseVal.height-25));
      dot.setAttribute('cx',String(p.x));dot.setAttribute('cy',String(p.y));
      dot.style.display=p.missing?'none':'';
    }
    select(points.length-1);
    function step(amount) {select(selected+amount);}
    function stepButton(amount) {
      step(amount);
      announcement.textContent=value.textContent;
    }
    back.addEventListener('click',()=>stepButton(-1));next.addEventListener('click',()=>stepButton(1));
    svg.addEventListener('keydown',event=>{
      const keys={ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,Home:-points.length,End:points.length};
      if (Object.hasOwn(keys,event.key)) {event.preventDefault();step(keys[event.key]);}
    });
    function inspect(event,ctm=svg.getScreenCTM()) {
      if (!ctm) return;
      const screenPoint=svg.createSVGPoint();
      screenPoint.x=event.clientX;screenPoint.y=event.clientY;
      const p=screenPoint.matrixTransform(ctm.inverse());
      select(nearestReading(points,p.x,p.y,id==='schedule'?'rows':id==='compare-hr'?'overlay':'time'));
    }
    let gesture=null;
    svg.addEventListener('pointerdown',event=>{
      if (!event.isPrimary || event.button!==0) return;
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY,matrix:svg.getScreenCTM(),axis:null};
      if (typeof svg.setPointerCapture==='function' && svg.hasPointerCapture?.(event.pointerId)===false) {
        try {svg.setPointerCapture(event.pointerId);} catch { /* The browser may already be handling a page gesture. */ }
      }
      if (event.pointerType==='mouse') inspect(event,gesture.matrix);
    });
    svg.addEventListener('pointermove',event=>{
      if (!event.isPrimary) return;
      if(event.pointerType==='mouse') {inspect(event,gesture?.matrix);return;}
      if(gesture?.id!==event.pointerId)return;
      const dx=Math.abs(event.clientX-gesture.x),dy=Math.abs(event.clientY-gesture.y);
      if(!gesture.axis&&Math.max(dx,dy)>=5)gesture.axis=dx>=dy?'x':'y';
      if(gesture.axis==='x')inspect(event,gesture.matrix);
    });
    svg.addEventListener('pointerup',event=>{if(gesture?.id===event.pointerId){if(gesture.axis!=='y')inspect(event,gesture.matrix);gesture=null;}});
    svg.addEventListener('pointercancel',()=>{gesture=null;});
    svg.addEventListener('lostpointercapture',()=>{gesture=null;});
  }
}
