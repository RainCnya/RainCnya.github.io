(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const article = $('.post-layout[data-type]');
  const controls = $('.reader-options');
  if (controls) {
    const levels=all('.paper-control [data-alpha]');
    const key='miqiu:paper-opacity';
    let opacity=91;
    try {
      const saved=Number(localStorage.getItem(key));
      if(saved>=80 && saved<=100)opacity=saved<86?80:saved<96?91:100;
    } catch {}
    function paperOpacity() {
      article.style.setProperty('--paper-alpha',opacity/100);
      levels.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.alpha===opacity)));
    }
    levels.forEach(b=>b.onclick=()=>{
      opacity=+b.dataset.alpha;
      paperOpacity();
      try {localStorage.setItem(key,opacity)} catch {}
    });
    const buttons = all('.reader-options button[data-mode]');
    function switchMode(mode) {
      article.dataset.mode = mode;
      buttons.forEach(b => b.setAttribute('aria-pressed',String(b.dataset.mode === mode)));
    }
    buttons.forEach(b => b.onclick = () => {
      const y = controls.getBoundingClientRect().top;
      switchMode(b.dataset.mode);
      if (b.dataset.mode === "banner") window.scrollTo({top:0,behavior:"instant"});
      else window.scrollBy({top:controls.getBoundingClientRect().top-y,behavior:'instant'});
    });
    const art = $('.story-art img');
    function fallback() { switchMode('plain'); controls.hidden = true; }
    art.addEventListener('error',fallback);
    switchMode(article.dataset.mode);
    paperOpacity();
    controls.hidden = false;
    if (art.complete && !art.naturalWidth) fallback();
    // Only displace the paper silhouette. Never filter the text layer.
    document.body.insertAdjacentHTML('beforeend', `<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>
      <filter id="paper-grain"><feTurbulence baseFrequency=".36 .25" numOctaves="3" seed="9" result="grain"/>
      <feDisplacementMap in="SourceGraphic" in2="grain" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>
      <filter id="paper-tear"><feTurbulence baseFrequency=".065 .065" numOctaves="4" seed="2" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="28" xChannelSelector="R" yChannelSelector="G"/></filter>
    </defs></svg>`);
  }
  for (const code of all('figure.highlight')) {
    if (code.querySelectorAll('td.code .line').length < 12) code.classList.add('short-code');
  }
  // Fluid owns collapse in the full site. In the single-file edition we
  // restore the same action without pulling in Bootstrap or icon fonts.
  for(const title of all('.fold-title[aria-controls]')){
    const block=document.getElementById(title.getAttribute('aria-controls'));
    if(!block)continue;
    title.tabIndex=0;
    title.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();title.click()}
    });
    if(!window.jQuery?.fn?.collapse)title.addEventListener('click',()=>{
      const opened=block.classList.toggle('show');
      title.classList.toggle('collapsed',!opened);
      title.setAttribute('aria-expanded',String(opened));
    });
  }
  const toggle=$('[data-reader-toc]');
  if(toggle && $('#toc')) {
    const desktop = window.matchMedia('(min-width:992px)');
    const show = open => {
      article.classList.toggle('toc-hidden', !open);
      article.classList.toggle('toc-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    const close=document.createElement('button');
    close.type='button';
    close.className='toc-dismiss';
    close.textContent='收起';
    close.setAttribute('aria-label','收起目录');
    close.onclick=()=>{show(false);toggle.focus({preventScroll:true})};
    ($('#toc .toc-header') || $('#toc')).append(close);
    const reset=()=>show(desktop.matches);
    reset();
    desktop.addEventListener('change',reset);
    toggle.onclick=()=>show(toggle.getAttribute('aria-expanded')!=='true');
    document.addEventListener('keydown',e=>{if(e.key==='Escape')show(false)});
    document.addEventListener('click',e=>{
      if(!desktop.matches && !e.target.closest('[data-reader-toc]') && (!e.target.closest('#toc') || e.target.closest('#toc a')))show(false);
    });
  } else if(toggle) toggle.hidden=true;

  const viewBar=$('.index-views');
  if(viewBar) {
    const tree=$('.index-tree');
    const timeline=document.createElement('div');
    timeline.className='index-timeline';
    timeline.hidden=true;
    tree.after(timeline);
    const pages=all('.index-tree .index-pages li').map(li=>({
      li,day:li.querySelector('time').textContent
    })).sort((a,b)=>b.day.localeCompare(a.day));
    let month='',list;
    for(const {li,day} of pages){
      if(day.slice(0,7)!==month){
        month=day.slice(0,7);
        const h=document.createElement('h2');
        h.textContent=month.replace('.',' 年 ')+' 月';
        list=document.createElement('ul');
        list.className='index-pages';
        timeline.append(h,list);
      }
      list.append(li.cloneNode(true));
    }
    viewBar.hidden=false;
    for(const button of viewBar.querySelectorAll('button'))button.onclick=()=>{
      tree.hidden=button.dataset.view==='time';
      timeline.hidden=!tree.hidden;
      for(const b of viewBar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
    };
  }
  const chronicle=$('.chronicle');
  if (chronicle) {
    const filters=all('[data-filter]');
    const entries=all('.chronicle a[data-month]');
    const chart=$('.annual');
    const months=new Map();
    let selected='',group='all';
    const matches=a=>group==='all'||a.dataset.section===group;
    function filter(){
      let count=0;
      for(const a of entries){
        a.hidden=!matches(a)||(!!selected&&!a.dataset.month.startsWith(selected));
        if(!a.hidden)count++;
      }
      for(const y of all('.chronicle .year'))y.hidden=!y.querySelector('a:not([hidden])');
      for(const [period,b] of months)b.setAttribute('aria-pressed',String(period===selected));
      $('.archive-count').textContent=(selected?selected.replace('-',' 年 ')+(selected.includes('-')?' 月':' 年')+'　':'')+count+' 篇';
    }
    function cell(period,label,n,peak){
      const b=document.createElement('button');
      b.type='button';
      b.textContent=label;
      b.disabled=!n;
      b.title=period+' · '+n+' 篇';
      b.setAttribute('aria-label',b.title);
      b.onclick=()=>{selected=selected===period?'':period;filter()};
      if(period.length>4)b.style.setProperty('--density',n?(.055+.24*Math.sqrt(n/peak)):0);
      months.set(period,b);
      return b;
    }
    function select(key){
      group=key;selected='';
      filters.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===key)));
      const years=new Map();
      for(const a of entries.filter(matches)){
        const [y,m]=a.dataset.month.split('-');
        if(!years.has(y))years.set(y,Array(12).fill(0));
        years.get(y)[Number(m)-1]++;
      }
      chart.replaceChildren();months.clear();
      const peak=Math.max(1,...Array.from(years.values()).flat());
      for(const [y,counts] of years){
        const row=document.createElement('div');
        row.className='annual-row';
        const total=counts.reduce((a,b)=>a+b,0);
        const year=cell(y,y,total,peak);
        const sum=document.createElement('small');sum.textContent=total+' 篇';year.append(sum);
        row.append(year);
        counts.forEach((n,i)=>{
          const m=cell(y+'-'+String(i+1).padStart(2,'0'),n||'−',n,peak);
          const label=document.createElement('small');label.textContent=(i+1)+'月';
          m.prepend(label);row.append(m);
        });
        chart.append(row);
      }
      chart.hidden=!years.size;
      filter();
    }
    for(const b of filters) b.hidden=b.dataset.filter!=='all' && !entries.some(a=>a.dataset.section===b.dataset.filter);
    $('.chronicle nav').hidden=false;
    select('all');
    filters.forEach(b=>b.onclick=()=>select(b.dataset.filter));
  }
  if($('.friends')) {
    function tabs() {
      const group=location.hash==='#tools'?'tools':'friends';
      for(const section of all('.friends section'))section.hidden=section.id!==group;
      for(const a of all('.friends nav a'))a.setAttribute('aria-current',a.hash==='#'+group?'page':'false');
    }
    tabs();
    window.addEventListener('hashchange',tabs);
    all('.friends nav a').forEach(a=>a.onclick=e=>{
      e.preventDefault();
      history.pushState(null,'',a.hash);
      tabs();
    });
  }

  const line = document.createElement('div');
  line.id='site-line';
  document.body.append(line);
  function progress(){
    line.classList.remove('waiting');
    const length=document.documentElement.scrollHeight-innerHeight;
    line.style.width=article && length>innerHeight*1.5? Math.min(100,Math.max(0,100*scrollY/length))+'%':'0';
  }
  if (article) {
    window.addEventListener('scroll',progress,{passive:true});
    window.addEventListener('resize',progress);
  }
  window.addEventListener('pageshow',progress);
  if($('.here-hero') && (document.referrer===location.origin+'/' || document.body.dataset.fromCover)){
    document.body.classList.add('from-cover');
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href]');
    if(!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
       a.origin!==location.origin || a.pathname===location.pathname || a.target==='_blank' || a.hasAttribute('download'))return;
    setTimeout(()=>{line.style.removeProperty('width');line.classList.add('waiting')},180);
    setTimeout(progress,5000);
  });
})();
