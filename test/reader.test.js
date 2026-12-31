'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readerInfo,independent}=require('../lib/reader.cjs');
const letter={source:'_posts/290_Writings/2025/letter.md'};
test('仅作者明确标注收录，标题重合不影响独立文字目录',()=>{
  assert.ok(independent({...letter,title:'细线'}));
  for (const value of [' ',null,true,[]]) assert.ok(independent({...letter,collected_in:value}));
  assert.equal(readerInfo({...letter,collected_in:' 风迹 '}).collection,'风迹');
  assert.ok(!independent({...letter,collected_in:'风迹'}));
  assert.ok(!independent({source:'_posts/290_Writings/WritingsGuide.md'}));
});
test('无图、异常参数、非文学文章均能保持可读',()=>{
  assert.equal(readerInfo({...letter,reading_mode:'paper'}).mode,'plain');
  const art={...letter,illustration:'/img/boat.webp'};
  assert.equal(readerInfo(art).mode,'banner');
  assert.equal(readerInfo({...art,reading_mode:'paper',paper_edge:'torn'}).edge,'torn');
  assert.equal(readerInfo({...art,source:'_posts/210_Atlas/Test.md'}).mode,'plain');
  assert.throws(()=>readerInfo({...letter,illustration:'/img/../x'}));
});
test('数学文章返回物理目录',()=>{
  assert.equal(readerInfo({source:'_posts/240_Math/01.md'}).path,'/math/');
});
test('Atlas 按有实际文章的专栏分组，导览不占用正篇数量',()=>{
  const {buildAtlas}=require('../lib/atlas-directory.cjs');
  const entry={source:'_posts/210_Atlas/60_字符串/z.md',title:'Z 函数理论',path:'posts/z/'};
  const atlas=buildAtlas([entry,{...entry,hide:true},{...entry,source:'_posts/210_Atlas/50_计算几何/guide.md',tags:{toArray:()=>[{name:'Meta/Guide'}]}}]);
  assert.equal(atlas.articleCount,1);
  assert.deepEqual(atlas.groups.map(g=>g.title),['计算几何','字符串']);
  assert.equal(atlas.guides,1);
});
const {buildDirectory}=require('../lib/atlas-directory.cjs');
const sample=(name,extra={})=>({source:'_posts/'+name+'.md',path:'posts/'+name+'/',...extra});
test('按编号自然排序，保留二级目录、直接文稿和新增文件夹',()=>{
 const dir=buildDirectory('atlas',[
   sample('210_Atlas/60_字符串/a'),sample('210_Atlas/00_基础算法/b'),
   sample('210_Atlas/10_数据结构/11_树形结构/z'),sample('210_Atlas/10_数据结构/线段树'),
   sample('210_Atlas/2_测试/10_嵌套/01_更深/笔记'),sample('210_Atlas/根文章'),
   sample('210_Atlas/90_计划/草稿',{status:'developing'})]);
 assert.deepEqual(dir.groups.map(g=>g.title),['基础算法','测试','数据结构','字符串']);
 assert.equal(dir.entries.length,1);
 assert.equal(dir.groups[2].groups[0].title,'树形结构');
 assert.equal(dir.groups[1].groups[0].groups[0].entries.length,1);
 assert.equal(dir.articleCount,6);
});
test('分开学习、学习论与旧笔记，根目录比赛文章保持平铺',()=>{
 const entries=['250_Learning/物理/a','280_Study/b','220_Library/c','230_Notes/d','270_Solutions/2026_CCPC_Final','270_Solutions/新赛事'].map(n=>sample(n));
 assert.equal(buildDirectory('learning',entries).articleCount,1);
 assert.equal(buildDirectory('study',entries).entries.length,1);
 assert.equal(buildDirectory('legacy',entries).articleCount,2);
 assert.equal(buildDirectory('solutions',entries).groups.length,0);
 assert.equal(buildDirectory('solutions',entries).entries.length,2);
 assert.equal(readerInfo(entries[0]).path,'/learning/');
 assert.equal(readerInfo(entries[2]).space,'legacy');
});
test('只认真实目录，混合赛事不拆分，新目录无需登记',()=>{
 const paths=['CF2195','2026_校赛','2025_CCPC','ICPC','ABC/ABC100','HDS_NKS/HDSpring1','HDS_NKS/NKSummer1','Rookie/A/B'];
 const dir=buildDirectory('solutions',paths.map(n=>sample('270_Solutions/'+n)));
 assert.equal(dir.entries.length,4);
 assert.deepEqual(dir.groups.map(g=>g.key),['ABC','HDS_NKS','Rookie']);
 assert.equal(dir.groups[1].entries.length,2);
 assert.equal(dir.groups[1].groups.length,0);
 assert.equal(dir.groups[2].groups[0].key,'A');
});
test('数学领域、Atlas 数学与独立学习互不混入',()=>{
 const posts=['240_Math/MathGuide','240_Math/03_数论/02_同余','240_Math/01_数学语言与证明/01_集合','210_Atlas/40_数学/建模','250_Learning/00_大学物理/力学/振动','280_Study/算法学习'].map(n=>sample(n));
 const math=buildDirectory('math',posts);
 assert.equal(math.count,3);
 assert.equal(math.entries.length,1);
 assert.deepEqual(math.groups.map(g=>g.key),['01_数学语言与证明','03_数论']);
 assert.equal(buildDirectory('learning',posts).groups[0].groups[0].key,'力学');
 assert.equal(readerInfo(posts[4]).space,'learning');
});
test('比赛年份保留，层级标记只在 Atlas 隐去',()=>{
 for(const title of ['2025_CCPC_Chongqing','2022_CCPC_Final','123_校赛']) {
   const row=buildDirectory('solutions',[sample('270_Solutions/'+title,{title})]).entries[0];
   assert.equal(row.title,title);
 }
 const display=title=>buildDirectory('atlas',[sample('210_Atlas/demo',{title})]).entries[0].title;
 assert.equal(display('[L2] 00_基础算法'),'基础算法');
 assert.equal(display('2025_题目'),'2025_题目');
 assert.equal(readerInfo(sample('250_Learning/大学物理')).label,'课堂与自习');
});
