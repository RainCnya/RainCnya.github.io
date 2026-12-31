'use strict';
const {resolvePostSpace} = require('./post_spaces.cjs');
const sections = {
  '220_Library':['旧笔记','/algorithm/legacy/'], '230_Notes':['旧笔记','/algorithm/legacy/'],
  '250_Learning':['课堂与自习','/learning/'],
  '210_Atlas':['Atlas','/algorithm/atlas/'], '260_Records':['Records','/algorithm/records/'],
  '270_Solutions':['Solutions','/algorithm/solutions/'], '280_Study':['Study','/algorithm/study/'],
  '240_Math':['数学','/math/'], '290_Writings':['文字与创作','/writing/']
};
function readerInfo(post) {
  const space=resolvePostSpace(post);
  const literary=['here','writing'].includes(space);
  const dir=String(post.source || '').replaceAll('\\','/').split('/')[1];
  const [label,path]=sections[dir] || (literary ? ['此间','/here/'] : ['算法与训练','/algorithm/']);
  const art=literary && post.illustration;
  if (art && (typeof art!=='string' || !/^\/img\/[\w\u4e00-\u9fff./-]+$/u.test(art) || art.includes('..'))) {
    throw new Error(post.source + ' 的 illustration 应指向 /img/ 下的站内图片');
  }
  return {space,literary,label,path,art,collection:collectionTitle(post),
    edge:['rough','torn','plain'].includes(post.paper_edge)?post.paper_edge:'rough',
    mode:art && ['banner','paper','plain'].includes(post.reading_mode)?post.reading_mode:art?'banner':'plain'};
}
function collectionTitle(post) {
  return typeof post.collected_in === "string" ? post.collected_in.trim() : "";
}
function independent(post){
  return !collectionTitle(post) && /^_posts\/290_Writings\/\d{4}\/[^/]+\.(?:md|markdown)$/i.test(post.source.replaceAll('\\','/'));
}
module.exports={readerInfo,independent};
