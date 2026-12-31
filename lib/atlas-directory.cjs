'use strict';
const {normalizeSource, isEligiblePublicPost}=require('./post_spaces.cjs');

// Keys are Publish-relative and never written back into article metadata.
const roots={
  atlas:['210_Atlas'],math:['240_Math'],records:['260_Records'],solutions:['270_Solutions'],
  study:['280_Study'],legacy:['220_Library','230_Notes'],learning:['250_Learning']
};
const labels={
  DS:'数据结构',DP:'动态规划',Graph:'图论',Flow:'网络流',Misc:'杂项',Archive:'存档',
  Problems:'例题',List:'题单','220_Library':'旧题库','230_Notes':'旧笔记'
};
const anchors={'00_基础算法':'basic','10_数据结构':'range-maintenance','20_图论':'graph',
  '30_动态规划':'dp','40_数学':'models','50_计算几何':'geometry','60_字符串':'strings','70_杂项专题':'other'};
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
const number=s=>Number(s.match(/^\d+(?=[_-])/)?.[0]??Number.MAX_SAFE_INTEGER);
function compare(a,b){
  return number(a)-number(b)||collator.compare(a,b)||a.localeCompare(b);
}
function node(key='',level=0){
  const clean=key.replace(/^\d+[_-]\s*/,'');
  return {key,level,title:labels[key]||clean||key,children:new Map(),entries:[],count:0,guides:0};
}
// Strip display metadata only where those prefixes are an established convention.
// In particular, a leading number in Solutions can be the competition year.
function entryTitle(kind,title) {
  const text=String(title);
  if(kind==='atlas')return text.replace(/^\[L\d+\]\s*/,'').replace(/^\d{2}_\s*/,'');
  if(kind==='legacy')return text.replace(/^\[Note\]\s*/,'');
  return text;
}
function buildDirectory(kind,posts) {
  const root=node();
  for(const post of posts){
    if(!isEligiblePublicPost(post)||post.status==='developing')continue;
    const [parent,base,...parts]=normalizeSource(post.source).split('/');
    if(parent!=='_posts'||!roots[kind].includes(base)||!parts.length)continue;
    const file=parts.pop();
    if(!/\.(?:md|markdown)$/i.test(file))continue;
    if(kind==='legacy')parts.unshift(base);
    const tags=post.tags?.toArray?.()||post.tags||[];
    const guide=kind==='atlas'&&Array.isArray(tags)&&tags.some(t=>(t.name||t)==='Meta/Guide');
    const type=guide?'guides':'count';
    let group=root;
    group[type]++;
    for(const folder of parts){
      if(!group.children.has(folder))group.children.set(folder,node(folder,group.level+1));
      group=group.children.get(folder);
      group[type]++;
    }
    group.entries.push({post,file,guide,path:post.path,
      title:entryTitle(kind,post.title||file.replace(/\.(?:md|markdown)$/i,''))});
  }
  function walk(group){
    group.groups=Array.from(group.children.values()).sort((a,b)=>compare(a.key,b.key));
    delete group.children;
    if(kind==='atlas'&&group.level===1)group.id='atlas-domain-'+(anchors[group.key]||group.key);
    group.entries.sort((a,b)=>Number(b.guide)-Number(a.guide)||
      (['records','solutions','study'].includes(kind)?Number(b.post.date)-Number(a.post.date):0)||compare(a.file,b.file));
    group.groups.forEach(walk);
  }
  walk(root);
  root.articleCount=root.count;
  return root;
}
const buildAtlas=posts=>buildDirectory('atlas',posts);
module.exports={buildDirectory,buildAtlas,roots};
