'use strict';
const {buildAtlas,buildDirectory}=require('../lib/atlas-directory.cjs');
const {escapeHTML:esc,url_for}=require('hexo-util');
const {extractExplicitSummary}=require('../lib/post_spaces.cjs');
hexo.extend.helper.register('atlas_hub_data',buildAtlas);
const paths={
  'math/index.md':'math','algorithm/atlas/index.md':'atlas','algorithm/records/index.md':'records',
  'algorithm/solutions/index.md':'solutions','algorithm/study/index.md':'study',
  'algorithm/legacy/index.md':'legacy','learning/index.md':'learning'
};
function count(g){
  return [g.count?g.count+' 篇':'',g.guides?g.guides+' 篇导览':''].filter(Boolean).join(' · ');
}
hexo.extend.filter.register('template_locals',function(locals){
  const source=locals.page?.source;
  const kind=paths[source];
  if(!kind)return locals;
  const tree=buildDirectory(kind,locals.site.posts.toArray());
  const url=path=>esc(url_for.call(locals,path));
  const dated=['records','solutions','study'].includes(kind);
  const date=hexo.extend.helper.get('date').bind(locals);
  function entries(list) {
    if(!list.length)return '';
    return '<ul class="index-pages">'+list.map(e=>{
      const summary=kind==='study'?extractExplicitSummary(e.post):'';
      const stamp=dated?'<time>'+date(e.post.date,'YYYY.MM.DD')+'</time>':'';
      const title=esc(e.title);
      return '<li><a href="'+url(e.path)+'">'+stamp+'<span>'+(e.guide?'<small>导览</small> ':'')+title+
        (summary?'<small class="study-description">'+esc(summary)+'</small>':'')+'</span></a></li>';
    }).join('')+'</ul>';
  }
  function render(group){
    return entries(group.entries)+group.groups.map(g=>{
      const id=g.id?' id="'+esc(g.id)+'"':'';
      const prefix=g.key.match(/^(\d+)[_-]/)?.[1];
      const title=(prefix&&kind!=='legacy'?'<span class="folder-number">'+prefix+'</span>':'')+esc(g.title);
      return '<details class="atlas-column"'+id+'>'+
        '<summary>'+title+'<small>'+count(g)+'</small></summary>'+render(g)+'</details>';
    }).join('');
  }
  const nav=kind==='records'?'<div class="index-views" hidden><button data-view="folders" aria-pressed="true">按目录</button><button data-view="time" aria-pressed="false">按时间</button></div>':'';
  const total=count(tree);
  const html='<div class="index-head"><p class="atlas-total">'+esc(total)+'</p>'+nav+'</div><div class="index-tree">'+
    (total?render(tree):'<p>这里暂时还是空的。</p>')+'</div>';
  locals.page={...locals.page,content:locals.page.content.replace('<!-- atlas-columns -->',()=>html)};
});
