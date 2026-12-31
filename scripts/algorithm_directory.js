'use strict';

const { escapeHTML, url_for } = require('hexo-util');

const {buildDirectory}=require('../lib/atlas-directory.cjs');
const sections = [
  { directory: '210_Atlas', name: 'Atlas', label: '知识体系', path: 'algorithm/atlas/', description: '按专栏阅读算法笔记、模型与题型整理。' },
  { directory: '260_Records', name: 'Records', label: '训练记录', path: 'algorithm/records/', description: '按专题和时间回看做过的题。' },
  { directory: '270_Solutions', name: 'Solutions', label: '比赛题解', path: 'algorithm/solutions/', description: '比赛题解与赛后复盘。' },
  { directory: '280_Study', name: 'Study', label: '算法学习论', path: 'algorithm/study/', description: '关于算法能力、学习方法和知识体系的思考。' },
  { directory: '240_Math', name: 'Math', label: '数学', path: 'math/', description: '按领域阅读数学笔记。' }
];
const sourceDirectory = /^_posts\/([^/]+)\/.+\.(?:md|markdown)$/i;

function timestamp(value) {
  return value == null || value === '' ? NaN : new Date(value.valueOf()).getTime();
}

hexo.extend.filter.register('template_locals', function(locals) {
  const { page, site } = locals;
  if (page?.source !== 'algorithm/index.md') return locals;

  const legacy=buildDirectory('legacy',site.posts.toArray());
  const atlas = hexo.extend.helper.get('atlas_hub_data')(site.posts.toArray());
  const url = path => escapeHTML(url_for.call(locals, path));
  const date = hexo.extend.helper.get('date').bind(locals);
  const groups = new Map(sections.map(section => [section.directory, { section, posts: [] }]));
  for (const post of site.posts.toArray()) {
    const source = post.source.replace(/\\/g, '/');
    const group = groups.get(source.match(sourceDirectory)?.[1]);
    if (!group || post.status==='developing' || !post.path || post.hide || post.published === false) continue;
    if (group.section.directory !== '240_Math' && post.tags?.toArray().some(tag => tag.name === 'Meta/Guide')) continue;
    group.posts.push(post);
  }

  const matrix = `<ul class="algorithm-matrix">${[...groups.values()].map(({ section, posts }, index) =>
    `<li><a href="${url(section.path)}">
      <h3><span class="algorithm-number" aria-hidden="true">0${index + 1} · </span>${section.name} · ${section.label}</h3>
      <span class="algorithm-count">${index === 0 ? atlas.articleCount : posts.length} 篇</span>
      <p>${section.description}</p>
      <span class="algorithm-arrow" aria-hidden="true">↗</span>
    </a></li>`).join('\n')}</ul>`;

  const recent = [...groups.values()].flatMap(({ section, posts }) => posts.map(post => {
    const published = timestamp(post.date);
    return { post, name: section.name, when: Number.isFinite(published) ? published : timestamp(post.updated) };
  })).filter(entry => Number.isFinite(entry.when))
    .map(entry => ({ ...entry, day: date(new Date(entry.when), 'YYYY-MM-DD') }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.post.path.localeCompare(b.post.path, 'en'))
    .slice(0, 5);
  const withYear = new Set(recent.map(entry => entry.day.slice(0, 4))).size > 1;
  const list = recent.length ? `<ul class="algorithm-recent-list">${recent.map(({ post, name, day }) =>
    `<li><a href="${url(post.path)}">
      <time datetime="${day}">${(withYear ? day : day.slice(5)).replaceAll('-', '.')}</time>
      <span class="algorithm-recent-title">${escapeHTML(post.title)}</span>
      <span class="algorithm-recent-source">${name}</span>
    </a></li>`).join('\n')}</ul>` : '<p>暂无近期文章。</p>';

  locals.page = { ...page, content: page.content
    .replace('<!-- algorithm-subsystems -->', () => matrix)
    .replace('<!-- algorithm-legacy -->', () => legacy.count?'<a class="legacy-link" href="/algorithm/legacy/">旧笔记 <span>旧题库与专题笔记　→</span></a>':'')
    .replace('<!-- algorithm-recent -->', () => list) };
  return locals;
});
