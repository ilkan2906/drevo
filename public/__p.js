(function(){
  const out={errors:[]};
  window.addEventListener('error',e=>out.errors.push(String(e.message||e)));
  window.addEventListener('unhandledrejection',e=>out.errors.push('rej: '+(e.reason&&e.reason.message||e.reason)));
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  window.addEventListener('load',()=>setTimeout(async()=>{
    await wait(700);
    document.querySelector('[data-view="places"]').click();
    await wait(300);
    out.places={rows:document.querySelectorAll('.place-row').length, hasBtn:!!document.getElementById('placesMapBtn'), title:document.getElementById('viewTitle').textContent};
    // печать и SVG не должны падать
    let printOk=true;
    try { window.print=()=>{}; document.getElementById('btnPrint').click(); } catch(e){ printOk=false; }
    out.print=printOk;
    let svgOk=true;
    try { document.getElementById('btnSvg').click(); } catch(e){ svgOk=false; }
    out.svg=svgOk;
    document.querySelector('[data-view="tree"]').click();
    await wait(300);
    out.back={nodes:document.querySelectorAll('.node').length};
    const tag=document.createElement('script');tag.type='application/json';tag.id='diag';
    tag.textContent=JSON.stringify(out);document.body.appendChild(tag);
  },500));
})();