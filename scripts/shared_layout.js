'use strict';

const { readerInfo } = require('../lib/reader.cjs');
const { join } = require('node:path');
const { load } = require('cheerio');
const { readFileSync } = require('node:fs');
const {
  normalizeSource,
  buildSpaceAdjacency,
  extractExplicitSummary
} = require('../lib/post_spaces.cjs');

const DISALLOWED_LEADING_H2_DESCENDANTS =
  'img, svg, picture, video, audio, iframe, object, embed, canvas, table, form, input, button, script, style, math, .katex, .MathJax, a, br, hr, div, p, pre, blockquote, [id]';

const readingCache = new WeakMap();
let spaceAdjacency = { bySource: new Map(), buckets: new Map(), unattributed: [] };

function readingLayout(page) {
  return Boolean(page.__post && page.path !== 'index.html' && page.source !== '_posts/HomePage.md');
}

function getHeadingSelector(theme) {
  const configured = theme?.post?.toc?.headingSelector;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim();
  }
  return 'h1,h2,h3,h4,h5,h6';
}

function countEffectiveHeadings(html, headingSelector) {
  if (typeof html !== 'string' || !html) return 0;
  const $ = load(html, {}, false);
  let count = 0;
  $(headingSelector).each((_, node) => {
    if ($(node).attr('id') === 'seo-header') return;
    if ($(node).closest('pre, code, script, style').length > 0) return;
    count++;
  });
  return count;
}

function processReadingContent(page, headingSelector = 'h1,h2,h3,h4,h5,h6') {
  const rawHtml = typeof page?.content === 'string' ? page.content : '';
  if (!page || !rawHtml) {
    return { html: rawHtml, merged: false, headingCount: 0 };
  }

  let cached = readingCache.get(page);
  if (cached && cached.sourceHtml === rawHtml && cached.selector === headingSelector) {
    return cached.result;
  }

  let html = rawHtml;
  let merged = false;

  const allowMerge =
    readingLayout(page) &&
    page.__post &&
    page.merge_leading_h2 !== false &&
    page.keep_leading_h2 !== true;

  if (allowMerge) {
    const displayTitle = String(page.subtitle || page.title || '').trim();
    if (displayTitle) {
      const $ = load(rawHtml, { sourceCodeLocationInfo: true }, false);
      const effectiveNodes = $.root()
        .contents()
        .toArray()
        .filter((node) => {
          if (node.type === 'comment') return false;
          if (node.type === 'text' && !node.data.trim()) return false;
          return true;
        });

      const first = effectiveNodes[0];
      const location = first?.sourceCodeLocation;
      const idLoc = location?.attrs?.id;
      const idVal = first ? String($(first).attr('id') || '').trim() : '';

      const isStrictMatch =
        first &&
        first.type === 'tag' &&
        ['h1','h2'].includes(first.name) &&
        $(first).text().trim() === displayTitle &&
        $(first).find(DISALLOWED_LEADING_H2_DESCENDANTS).length === 0 &&
        Boolean(location && idLoc && idVal);

      if (isStrictMatch) {
        const edits = [];
        const anchorAttr = rawHtml.slice(idLoc.startOffset, idLoc.endOffset);
        edits.push({
          start: location.startOffset,
          end: location.endOffset,
          text: `<span ${anchorAttr} class="reading-title-anchor" tabindex="-1"></span>`
        });

        // Normalize remaining heading levels when the removed H2 was the sole top-level heading.
        const remainingHeadings = $('h1,h2,h3,h4,h5,h6')
          .toArray()
          .filter((node) => node !== first && $(node).closest('pre, code').length === 0);

        if (remainingHeadings.length > 0) {
          const minLevel = Math.min(
            ...remainingHeadings.map((node) => Number(node.name.slice(1)))
          );
          if (first.name === 'h2' && minLevel > 2) {
            const delta = minLevel - 2;
            for (const node of remainingHeadings) {
              const startTag = node.sourceCodeLocation?.startTag;
              const endTag = node.sourceCodeLocation?.endTag;
              if (!startTag || !endTag) continue;
              const level = Number(node.name.slice(1));
              const nextLevel = Math.max(2, level - delta);
              if (nextLevel === level) continue;
              const openHtml = rawHtml
                .slice(startTag.startOffset, startTag.endOffset)
                .replace(/^<h[1-6](?=[\s>])/i, `<h${nextLevel}`);
              const closeHtml = rawHtml
                .slice(endTag.startOffset, endTag.endOffset)
                .replace(/^<\/h[1-6](?=[\s>])/i, `</h${nextLevel}`);
              edits.push({ start: startTag.startOffset, end: startTag.endOffset, text: openHtml });
              edits.push({ start: endTag.startOffset, end: endTag.endOffset, text: closeHtml });
            }
          }
        }

        edits.sort((a, b) => b.start - a.start);
        for (const edit of edits) {
          html = html.slice(0, edit.start) + edit.text + html.slice(edit.end);
        }
        merged = true;
      }
    }
  }

  const result = {
    html,
    merged,
    headingCount: countEffectiveHeadings(html, headingSelector)
  };
  readingCache.set(page, { sourceHtml: rawHtml, selector: headingSelector, result });
  return result;
}

hexo.extend.helper.register('site_reader', readerInfo);
hexo.extend.helper.register('site_reading_layout', readingLayout);

const cover=readFileSync(join(hexo.base_dir,'lib/views/cover.html'),'utf8');
hexo.extend.helper.register('site_reading_content', function(page) {
  if(page.source==='_posts/HomePage.md')return cover;
  return processReadingContent(page, getHeadingSelector(this.theme)).html;
});

hexo.extend.helper.register('site_post_has_toc', function(page) {
  if (!this.theme?.post?.toc?.enable) return false;
  if (page && readerInfo(page).literary && page.toc !== true) return false;
  if (!page || page.toc === false || !page.__post || !readingLayout(page)) return false;
  return processReadingContent(page, getHeadingSelector(this.theme)).headingCount >= 3;
});

hexo.extend.helper.register('site_post_has_left_bar', function(page) {
  const bar = this.theme?.post?.category_bar;
  if (!bar || !bar.enable || bar.placement === 'right' || !page || page.hide) return false;
  return !bar.specific || Boolean(page.category_bar);
});

hexo.extend.helper.register('site_post_space', function(page) {
  if (!page?.source) return null;
  return spaceAdjacency.bySource.get(normalizeSource(page.source))?.space || null;
});

hexo.extend.helper.register('site_space_prev_post', function(page) {
  if (!page?.source) return null;
  return spaceAdjacency.bySource.get(normalizeSource(page.source))?.prev || null;
});

hexo.extend.helper.register('site_space_next_post', function(page) {
  if (!page?.source) return null;
  return spaceAdjacency.bySource.get(normalizeSource(page.source))?.next || null;
});

hexo.extend.helper.register('site_post_summary', function(post) {
  return extractExplicitSummary(post);
});

// Stage E: inject concise single-line HTTPS copyright via Fluid's postCopyright inject point.
hexo.extend.filter.register('theme_inject', function(injects) {
  injects.postCopyright.raw('site-copyright', `<% if (page.__post && page.copyright !== false && !page.hide && page.source !== '_posts/HomePage.md') { %>
  <%
    var rawLicense = theme.post.copyright.license || 'BY';
    if (typeof page.copyright === 'string' && page.copyright.trim()) {
      rawLicense = page.copyright.trim();
    } else if (typeof page.license === 'string' && page.license.trim()) {
      rawLicense = page.license.trim();
    }
    var licenseCode = rawLicense.toUpperCase();
    var ccTypes = ['BY', 'BY-SA', 'BY-ND', 'BY-NC', 'BY-NC-SA', 'BY-NC-ND'];
    var licenseUrl = '';
    var licenseLabel = rawLicense;
    if (ccTypes.indexOf(licenseCode) !== -1) {
      licenseUrl = 'https://creativecommons.org/licenses/' + licenseCode.toLowerCase() + '/4.0/';
      licenseLabel = 'CC ' + licenseCode + ' 4.0';
    } else if (licenseCode === 'ZERO') {
      licenseUrl = 'https://creativecommons.org/publicdomain/zero/1.0/';
      licenseLabel = 'CC0 1.0';
    }
    var permalink = decode_url(full_url_for(page.path)).replace(/^http:\\/\\//i, 'https://');
  %>
  <p class="post-copyright-line">
    <% if (licenseUrl) { %>
      本文采用 <a href="<%= licenseUrl %>" target="_blank" rel="license noopener noreferrer"><%= licenseLabel %></a> 许可协议
    <% } else { %>
      本文采用 <%= licenseLabel %> 许可协议
    <% } %>
    · 转载请注明出处：<a href="<%= permalink %>"><%= permalink %></a>
  </p>
<% } %>`);
});

// Build deterministic same-space adjacency after Fluid's post-filter (priority 10).
hexo.extend.filter.register('before_generate', function() {
  const posts = this.locals.get('posts')?.toArray() || [];
  spaceAdjacency = buildSpaceAdjacency(posts, this.log);
}, 50);

// Adapt the installed Fluid views in memory, leaving its dependency and inject points intact.
hexo.extend.filter.register('before_generate', function() {
  const theme = this.theme;
  function override(viewPath, replacements, target = viewPath) {
    let content = readFileSync(theme.getView(viewPath).source, 'utf8').replace(/\r\n/g, '\n');
    for (const [original, replacement] of replacements) {
      const found = typeof original === 'string' ? content.includes(original) : original.test(content);
      if (!found) throw new Error(`[Shared layout] Unexpected Fluid view: ${viewPath}`);
      content = content.replace(original, replacement);
    }
    theme.setView(target, content);
  }

  const view = name => readFileSync(join(hexo.base_dir,'lib/views',name+'.ejs'),'utf8');
  const readerHeader = view('reader');
  override('_partials/head.ejs', [
    ['var title = page.title ?', "var title = page.source === '_posts/HomePage.md' ? ['远方', config.title].join(separator) : page.title ?"],
    ['<%- open_graph(ogConfig) %>', "<%- open_graph(page.source === '_posts/HomePage.md' ? Object.assign({}, ogConfig, {title:'远方'}) : ogConfig) %>"]
  ]);
  // Ship local UI icons even when external font services are unreachable.
  override('_partials/css.ejs', [
    [/<%- css\('\/\/at\.alicdn\.com[^\n]+/, ''],
    ['<%- css(theme.static_prefix.iconfont || theme.iconfont) %>', '']
  ]);
  override('_partials/header/navigation.ejs', [
    ['href="<%= url_for() %>"', "href=\"<%= url_for('/here/') %>\""],
    ['<nav id="navbar"',`<% const siteMenu = page.source==='_posts/HomePage.md'
      ? [{key:'cover',name:'目录',submenu:theme.navbar.menu.flatMap(item=>item.submenu || [item])}]
      : theme.navbar.menu; %>
      <nav id="navbar"`],
    [/theme.navbar.menu \|\| \[\]/g, 'siteMenu']
  ]);
  override('_partials/archive-list.ejs', [
    ['<div class="list-group-item-title"><%= post.title %></div>',
      `<div class="list-group-item-title"><%= post.title %>
        <% if (params.key === 'category' && site_reader(post).label === 'Study' && site_post_summary(post)) { %>
          <small class="d-block"><%= site_post_summary(post) %></small>
        <% } %>
      </div>`]
  ]);
  override('links.ejs', [[/<div class="row links">[\s\S]*/, view('links')]]);
  override('archive.ejs', [[/<%- partial\([^\n]+/, `<% if (page.path === 'archives/index.html') { %>
    ${view('archive')}
    <% } else { %><%- partial('_partials/archive-list.ejs', { params: { key: page.layout, postTotal: site.posts.length } }) %><% } %>`]]);
  const title = '<h1 id="seo-header"><%= page.subtitle || page.title %></h1>';
  const postTopLayout = `<div class="container-fluid nopadding-x">
  <div class="row nomargin-x">
    <div class="side-col d-none d-lg-block col-lg-2">
      <%- inject_point('postLeft') %>
    </div>

    <div class="col-lg-8 nopadding-x-md">`;
  const postRightCol = `    <div class="side-col d-none d-lg-block col-lg-2">
      <%- inject_point('postRight') %>
    </div>`;
  const prevNextBlock = `              <% if (theme.post.prev_next.enable && !page.hide) { %>
                <div class="post-prevnext my-3">
                  <article class="post-prev col-6">
                    <% const prev = prev_post(page) %>
                    <% if (prev) { %>
                      <a href="<%= url_for(prev.path) %>" title="<%= prev.title %>">
                        <i class="iconfont icon-arrowleft"></i>
                        <span class="hidden-mobile"><%= prev.title %></span>
                        <span class="visible-mobile"><%- __('post.prev_post') %></span>
                      </a>
                    <% } %>
                  </article>
                  <article class="post-next col-6">
                    <% const next = next_post(page) %>
                    <% if (next) { %>
                      <a href="<%= url_for(next.path) %>" title="<%= next.title %>">
                        <span class="hidden-mobile"><%= next.title %></span>
                        <span class="visible-mobile"><%- __('post.next_post') %></span>
                        <i class="iconfont icon-arrowright"></i>
                      </a>
                    <% } %>
                  </article>
                </div>
              <% } %>`;

  override('post.ejs', [
    [postTopLayout, `<%
const __hasLeftBar = site_post_has_left_bar(page);
const __hasToc = site_post_has_toc(page);
const __layoutClass = __hasLeftBar
  ? 'post-layout--with-left'
  : (__hasToc ? 'post-layout--with-toc' : 'post-layout--no-toc');
const __mainColClass = __hasLeftBar
  ? 'col-lg-8 nopadding-x-md post-main-col'
  : (__hasToc ? 'col-lg-9 nopadding-x-md post-main-col' : 'col-12 nopadding-x-md post-main-col');
%>
<% const info=site_reader(page); %>
<div class="container-fluid nopadding-x post-layout <%= __layoutClass %>" data-type="<%= info.literary ? 'letter':'technical' %>" data-mode="<%= info.mode %>" data-edge="<%= info.edge %>">
  <% if(info.art){ %>
    <div class="story-art" aria-hidden="true"><img src="<%= url_for(info.art) %>" alt=""></div>
  <% } %>
  <div class="row nomargin-x post-layout-row">
    <% if (__hasLeftBar) { %>
    <div class="side-col d-none d-lg-block col-lg-2">
      <%- inject_point('postLeft') %>
    </div>
    <% } %>

    <div class="<%= __mainColClass %>">`],
    [title, `<% if (site_reading_layout(page)) { %>
              ${readerHeader}
            <% } else { %>
              <% if (page.source !== "_posts/HomePage.md") { %>${title}<% } %>
            <% } %>`],
    ['<%- page.content %>\n                <%- inject_point(\'postMarkdownEnd\') %>',
      "<%- site_reading_content(page) %>\n                <%- inject_point('postMarkdownEnd') %>"],
    [prevNextBlock, `              <% if (site_reading_layout(page)) { %><p class="reader-return"><a href="<%= url_for(info.path) %>">返回<%= info.label %> →</a></p><% } %>
              <% if (theme.post.prev_next.enable && !page.hide) { %>
                <% const prev = site_space_prev_post(page); const next = site_space_next_post(page); %>
                <% if (prev || next) { %>
                  <nav class="post-prevnext my-3" aria-label="同区上下篇" data-space="<%= site_post_space(page) || '' %>">
                    <article class="post-prev">
                      <% if (prev) { %>
                        <a href="<%= url_for(prev.path) %>" title="<%= prev.title %>">
                          <i class="iconfont icon-arrowleft" aria-hidden="true"></i>
                          <span class="post-prevnext-title"><%= prev.title %></span>
                        </a>
                      <% } %>
                    </article>
                    <article class="post-next">
                      <% if (next) { %>
                        <a href="<%= url_for(next.path) %>" title="<%= next.title %>">
                          <span class="post-prevnext-title"><%= next.title %></span>
                          <i class="iconfont icon-arrowright" aria-hidden="true"></i>
                        </a>
                      <% } %>
                    </article>
                  </nav>
                <% } %>
              <% } %>`],
    [postRightCol, `    <% if (__hasToc) { %>
    <div class="side-col d-none d-lg-block col-lg-2 post-toc-col">
      <%- inject_point('postRight') %>
    </div>
    <% } %>`]
  ]);

  // Stage C: About page removes visible centered white title and dark veil, preserving semantic H1.
  override('about.ejs', [
    ['<div class="text-center">', '<h1 class="sr-only"><%= page.subtitle || page.title %></h1>\n<div class="text-center">']
  ]);

  override('_partials/header/banner.ejs', [
    [
      '<div class="mask flex-center" style="background-color: rgba(0, 0, 0, <%= banner_mask_alpha %>)">',
      '<div class="mask flex-center" style="background-color: <%= page.layout === \'about\' ? \'transparent\' : \'rgba(0, 0, 0, \' + banner_mask_alpha + \')\' %>">'
    ],
    [
      `<div class="banner-text text-center fade-in-up">
        <div class="h2">
          <% if(theme.fun_features.typing.enable && in_scope(theme.fun_features.typing.scope)) { %>
            <span id="subtitle" data-typed-text="<%= subtitle %>"></span>
          <% } else { %>
            <span id="subtitle"><%- subtitle %></span>
          <% } %>
        </div>

        <% if (is_post()) { %>
          <%- inject_point('postMetaTop') %>
        <% } %>
      </div>`,
      `<% if (page.layout !== 'about') { %>
      <div class="banner-text text-center fade-in-up">
        <div class="h2">
          <% if(theme.fun_features.typing.enable && in_scope(theme.fun_features.typing.scope)) { %>
            <span id="subtitle" data-typed-text="<%= subtitle %>"></span>
          <% } else { %>
            <span id="subtitle"><%- subtitle %></span>
          <% } %>
        </div>

        <% if (is_post()) { %>
          <%- inject_point('postMetaTop') %>
        <% } %>
      </div>
      <% } %>`
    ]
  ]);

  // Stage D: index/recent list shows summary only when explicitly authored (no auto-truncated excerpt).
  override('index.ejs', [
    [
      `      <% var excerpt = post.description || post.excerpt || (theme.index.auto_excerpt.enable && !post.encrypt && post.content) %>
      <a class="index-excerpt <%= index_img ? '' : 'index-excerpt__noimg' %>" href="<%= post_url %>" target="<%- theme.index.post_url_target %>">
        <div>
          <%- strip_html(excerpt).substring(0, 200).trim().replace(/\\n/g, ' ') %>
        </div>
      </a>`,
      `      <% var summary = site_post_summary(post) %>
      <% if (summary) { %>
      <a class="index-excerpt <%= index_img ? '' : 'index-excerpt__noimg' %>" href="<%= post_url %>" target="<%- theme.index.post_url_target %>">
        <div><%= summary %></div>
      </a>
      <% } %>`
    ]
  ]);

  // Fluid copies this partial into its default header injection on generateBefore.
  override('_partials/header.ejs', [
    ['class="header-inner"', 'class="header-inner<%= site_reading_layout(page) ? \' reading-header-spacer\' : \'\' %>"'],
    ['<%= banner_img_height %>vh', "<%= site_reading_layout(page) ? '68px' : banner_img_height + 'vh' %>"],
    ["<%- partial('_partials/header/banner') %>", `<% if (page.layout === 'about') { %>
    <div id="banner" class="portrait-banner"><img src="<%= url_for(theme.about.banner_img) %>" alt="靠在窗边，望向远山的米秋" fetchpriority="high"></div>
  <% } else if (!site_reading_layout(page)) { %>
    <%- partial('_partials/header/banner') %>
  <% } %>`]
  ], 'inject/header/default.ejs');

  const search = / {4}<% if \(theme\.search\.enable\) \{ %>\s*<%- partial\('_partials\/search\.ejs'\) %>\s*<% } %>\r?\n/;
  override('layout.ejs', [
    [search, ''],
    ['</main>', `</main>

  <% if (theme.search.enable) { %>
    <%- partial('_partials/search.ejs') %>
  <% } %>`]
  ]);
  override('_partials/search.ejs', [
    ['modal-dialog modal-dialog-scrollable', 'modal-dialog modal-dialog-centered modal-dialog-scrollable'],
    ['class="modal-title', 'id="ModalLabel" class="modal-title']
  ]);
});
