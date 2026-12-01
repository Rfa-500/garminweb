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
    guides.innerHTML = '<line/><circle r="4.3"/>';
    const [line,dot] = guides.children;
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
    panel.append(back,value,next);
    readout.replaceChildren(panel);
    const caption=document.createElement('span');
    caption.className='scrub-caption';
    caption.textContent=points.length===1?'One recorded reading':'Tap or slide to explore';
    readout.append(caption);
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
    back.addEventListener('click',()=>step(-1));next.addEventListener('click',()=>step(1));
    svg.addEventListener('keydown',event=>{
      const keys={ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,Home:-points.length,End:points.length};
      if (Object.hasOwn(keys,event.key)) {event.preventDefault();step(keys[event.key]);}
    });
    function inspect(event) {
      const ctm=svg.getScreenCTM();
      if (!ctm) return;
      const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
      select(nearestReading(points,p.x,p.y,id==='schedule'?'rows':id==='compare-hr'?'overlay':'time'));
    }
    let gesture=null;
    svg.addEventListener('pointerdown',event=>{
      if (!event.isPrimary || event.button!==0) return;
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY};
      svg.setPointerCapture(event.pointerId);
      if (event.pointerType==='mouse') inspect(event);
    });
    svg.addEventListener('pointermove',event=>{
      if (!event.isPrimary) return;
      if (event.pointerType==='mouse' || (gesture?.id===event.pointerId && Math.abs(event.clientX-gesture.x)>Math.abs(event.clientY-gesture.y))) inspect(event);
    });
    svg.addEventListener('pointerup',event=>{if(gesture?.id===event.pointerId){inspect(event);gesture=null;}});
    svg.addEventListener('lostpointercapture',()=>{gesture=null;});
  }
}
