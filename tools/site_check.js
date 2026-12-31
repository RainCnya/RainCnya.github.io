#!/usr/bin/env node
"use strict";

/**
 * Hexo site validator
 *
 * Source checks:
 * - missing Front Matter
 * - missing title / date / abbrlink
 * - duplicate abbrlink
 * - missing local image files
 *
 * Generated-site checks:
 * - public/index.html and public/CNAME
 * - residual example.com
 * - unresolved ![[...]]
 * - generated links still pointing to .md
 * - missing local <img> resources
 * - leading duplicate H2 visual merge & unique preserved anchor id
 * - same-space prev/next consistency, bidirectionality, and no hidden/draft leaks
 * - short posts (< 3 headings) omit floating TOC and empty side column
 * - concise single-line HTTPS CC copyright (no legacy license-box)
 * - no auto-truncated excerpts for posts without explicit summary
 * - about page OC banner, avatar, semantic H1 preserved & image_zoom disabled
 *
 * Run after `hexo generate`.
 */

const cheerio = require("cheerio");
const fs = require("fs");
const path = require("path");
const { isTemporaryPostPath } = require("../lib/luogu_difficulty");
const {
  normalizeSource,
  isEligiblePublicPost,
  resolvePostSpace,
} = require("../lib/post_spaces.cjs");

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, "source");
const POSTS_DIR = path.join(SOURCE_DIR, "_posts");
const PUBLIC_DIR = path.join(ROOT, "public");

const DISALLOWED_LEADING_H2_DESCENDANTS =
  "img, svg, picture, video, audio, iframe, object, embed, canvas, table, form, input, button, script, style, math, .katex, .MathJax, a, br, hr, div, p, pre, blockquote, [id]";

const errors = [];
const warnings = [];

let postCount = 0;
let htmlCount = 0;
let checkedImageCount = 0;

const sourcePostsByRoute = new Map();

function relative(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

function addError(message) {
  errors.push(message);
}

function addWarning(message) {
  warnings.push(message);
}

function exists(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function walkFiles(dir, predicate = () => true) {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const result = [];
  const stack = [dir];

  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        if (!isTemporaryPostPath(relative(fullPath))) {
          stack.push(fullPath);
        }
      } else if (entry.isFile() && predicate(fullPath)) {
        result.push(fullPath);
      }
    }
  }

  return result.sort();
}

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function parseFrontMatter(markdown) {
  const match = markdown.match(
    /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
  );

  if (!match) {
    return null;
  }

  return match[1];
}

function stripFrontMatter(markdown) {
  return markdown.replace(
    /^(?:\uFEFF)?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/,
    ""
  );
}

function readFrontMatterScalar(frontMatter, key) {
  if (!frontMatter) {
    return "";
  }

  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedKey}:[ \\t]*(.*)$`, "m");
  const match = frontMatter.match(pattern);

  if (!match) {
    return "";
  }

  let value = match[1].trim();

  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1);
  } else {
    value = value.replace(/[ \t]+#.*$/, "").trim();
  }

  return value.trim();
}

function hasExplicitMoreMarker(body) {
  const withoutFences = String(body || "").replace(
    /^([ \t]*)(`{3,}|~{3,})[^\n]*\r?\n[\s\S]*?^\1\2[ \t]*$/gm,
    ""
  );
  return /<!--\s*more\s*-->/i.test(withoutFences);
}

function normalizeReference(rawReference) {
  if (!rawReference) {
    return "";
  }

  let reference = String(rawReference)
    .trim()
    .replace(/^<|>$/g, "")
    .replace(/&amp;/g, "&");

  reference = reference.split("#")[0].split("?")[0];

  try {
    reference = decodeURIComponent(reference);
  } catch {
    // Keep the original reference when it is not valid URI encoding.
  }

  return reference.replace(/\\/g, "/");
}

function isExternalReference(reference) {
  return (
    !reference ||
    reference.startsWith("#") ||
    reference.startsWith("//") ||
    /^[a-z][a-z0-9+.-]*:/i.test(reference)
  );
}

function extractSourceImageReferences(markdown, frontMatter) {
  const references = new Set();

  const markdownImagePattern =
    /!\[[^\]]*]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+["'][^"']*["'])?\s*\)/g;

  for (const match of markdown.matchAll(markdownImagePattern)) {
    references.add(match[1] || match[2]);
  }

  const htmlImagePattern =
    /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;

  for (const match of markdown.matchAll(htmlImagePattern)) {
    references.add(match[1]);
  }

  for (const key of ["banner_img", "index_img"]) {
    const value = readFrontMatterScalar(frontMatter, key);
    if (value) {
      references.add(value);
    }
  }

  return [...references];
}

function sourceImageExists(markdownFile, rawReference) {
  const reference = normalizeReference(rawReference);

  if (isExternalReference(reference)) {
    return true;
  }

  const cleanReference = reference.replace(/^\/+/, "");
  const candidates = [];

  if (reference.startsWith("/")) {
    candidates.push(path.join(PUBLIC_DIR, cleanReference));
    candidates.push(path.join(SOURCE_DIR, cleanReference));
  } else {
    candidates.push(path.resolve(path.dirname(markdownFile), reference));
    candidates.push(path.resolve(SOURCE_DIR, reference));
    candidates.push(path.resolve(PUBLIC_DIR, reference));
  }

  return candidates.some(exists);
}

function extractHtmlImageReferences(html) {
  const references = new Set();
  const pattern =
    /<img\b[^>]*?\b(?:src|data-src)\s*=\s*["']([^"']+)["'][^>]*>/gi;

  for (const match of html.matchAll(pattern)) {
    references.add(match[1]);
  }

  return [...references];
}

function publicImageExists(htmlFile, rawReference) {
  const reference = normalizeReference(rawReference);

  if (isExternalReference(reference)) {
    return true;
  }

  const cleanReference = reference.replace(/^\/+/, "");
  const candidates = [];

  if (reference.startsWith("/")) {
    candidates.push(path.join(PUBLIC_DIR, cleanReference));
  } else {
    candidates.push(path.resolve(path.dirname(htmlFile), reference));
    candidates.push(path.resolve(PUBLIC_DIR, reference));
  }

  return candidates.some(exists);
}

function normalizeRoute(href) {
  if (!href) return "";
  let clean = String(href).trim().split("#")[0].split("?")[0];
  if (!clean.startsWith("/")) clean = "/" + clean;
  if (!clean.endsWith("/")) clean += "/";
  return clean;
}

function checkSourcePosts() {
  if (!fs.existsSync(POSTS_DIR)) {
    addError("Missing source/_posts directory.");
    return;
  }

  const markdownFiles = walkFiles(
    POSTS_DIR,
    (filePath) => path.extname(filePath).toLowerCase() === ".md"
  );

  postCount = markdownFiles.length;
  const abbrlinks = new Map();

  for (const filePath of markdownFiles) {
    const markdown = readText(filePath);
    const frontMatter = parseFrontMatter(markdown);
    const displayPath = relative(filePath);

    if (!frontMatter) {
      addError(`${displayPath}: missing Front Matter.`);
      continue;
    }

    const title = readFrontMatterScalar(frontMatter, "title");
    const subtitle = readFrontMatterScalar(frontMatter, "subtitle");
    const date = readFrontMatterScalar(frontMatter, "date");
    const abbrlink = readFrontMatterScalar(frontMatter, "abbrlink");
    const description = readFrontMatterScalar(frontMatter, "description");
    const hide = readFrontMatterScalar(frontMatter, "hide").toLowerCase() === "true";
    const publishedRaw = readFrontMatterScalar(frontMatter, "published").toLowerCase();
    const published = publishedRaw !== "false";
    const copyrightRaw = readFrontMatterScalar(frontMatter, "copyright").toLowerCase();
    const tocRaw = readFrontMatterScalar(frontMatter, "toc").toLowerCase();
    const mergeLeadingH2Raw = readFrontMatterScalar(frontMatter, "merge_leading_h2").toLowerCase();
    const keepLeadingH2Raw = readFrontMatterScalar(frontMatter, "keep_leading_h2").toLowerCase();
    const categoryBarRaw = readFrontMatterScalar(frontMatter, "category_bar").toLowerCase();
    const spaceOverride = readFrontMatterScalar(frontMatter, "space");

    if (!title) {
      addError(`${displayPath}: missing title.`);
    }

    if (!date) {
      addError(`${displayPath}: missing date.`);
    }

    if (!abbrlink) {
      addError(`${displayPath}: missing abbrlink.`);
    } else {
      if (!abbrlinks.has(abbrlink)) {
        abbrlinks.set(abbrlink, []);
      }
      abbrlinks.get(abbrlink).push(displayPath);

      const source = normalizeSource(displayPath.replace(/^source\//, ""));
      const route = `/posts/${abbrlink}/`;
      const postObj = {
        source,
        path: `posts/${abbrlink}/`,
        abbrlink,
        title,
        subtitle,
        hide,
        published,
        space: spaceOverride || undefined,
      };
      sourcePostsByRoute.set(route, {
        ...postObj,
        route,
        eligible: isEligiblePublicPost(postObj),
        resolvedSpace: resolvePostSpace(postObj),
        copyrightDisabled: copyrightRaw === "false",
        tocDisabled: tocRaw === "false",
        hasCategoryBar: categoryBarRaw === "true",
        mergeLeadingH2Disabled:
          mergeLeadingH2Raw === "false" || keepLeadingH2Raw === "true",
        hasExplicitSummary:
          Boolean(description) || hasExplicitMoreMarker(stripFrontMatter(markdown)),
      });
    }

    for (const imageReference of extractSourceImageReferences(
      markdown,
      frontMatter
    )) {
      checkedImageCount++;

      if (!sourceImageExists(filePath, imageReference)) {
        addError(
          `${displayPath}: local image not found: ${imageReference}`
        );
      }
    }
  }

  for (const [abbrlink, files] of abbrlinks.entries()) {
    if (files.length > 1) {
      addError(
        `Duplicate abbrlink "${abbrlink}":\n    ${files.join("\n    ")}`
      );
    }
  }
}

function checkStylesheetsNoGrid() {
  const cssFiles = ["custom_v1.css", "space-pages.css", "banner_v1.css"];
  for (const name of cssFiles) {
    const full = path.join(SOURCE_DIR, "css", name);
    if (!exists(full)) continue;
    const css = readText(full);
    if (/background-size\s*:\s*24px\s+24px/i.test(css)) {
      addError(`source/css/${name}: residual 24px grid pattern detected.`);
    }
  }
}

function checkGeneratedSite() {
  if (!fs.existsSync(PUBLIC_DIR)) {
    addError("Missing public directory. Run Hexo generate first.");
    return;
  }

  for (const requiredFile of ["index.html", "CNAME"]) {
    const fullPath = path.join(PUBLIC_DIR, requiredFile);

    if (!exists(fullPath)) {
      addError(`Missing generated file: public/${requiredFile}`);
    }
  }

  checkStylesheetsNoGrid();
  const font = path.join(PUBLIC_DIR,'vendor/lxgw-wenkai-screen-webfont');
  if (!exists(path.join(font,'lxgwwenkaiscreen.css'))) addError('Missing bundled WenKai CSS');
  else for (const [, file] of readText(path.join(font,'lxgwwenkaiscreen.css')).matchAll(/url\('([^']+)'\)/g))
    if (!exists(path.join(font,file))) addError('Missing WenKai segment ' + file);
  if (readText(path.join(PUBLIC_DIR,'css/highlight.css')) === readText(path.join(PUBLIC_DIR,'css/highlight-dark.css')))
    addError('Reading themes unexpectedly share identical syntax colours');


  const htmlFiles = walkFiles(
    PUBLIC_DIR,
    (filePath) => path.extname(filePath).toLowerCase() === ".html"
  );

  htmlCount = htmlFiles.length;
  const renderedPrevNext = new Map();

  for (const filePath of htmlFiles) {
    const html = readText(filePath);
    const displayPath = relative(filePath);
    const normalizedPath = displayPath;

    const $raw = cheerio.load(html, { decodeEntities: false });

    // Check Fluid config for disabled image_zoom (avoid matching code samples in body).
    const fluidConfigText = $raw("head script#fluid-configs").text();
    // Visual contracts are checked against generated markup, not config alone.
    if (fluidConfigText) {
      if (!$raw('link[rel=stylesheet][href*="lxgwwenkaiscreen.css"]').length)
        addError(displayPath + ": missing local WenKai CSS");
      if ($raw('#navbar .navbar-brand').attr('href') !== '/here/')
        addError(displayPath + ": brand must lead to /here/");
      if ($raw('link[rel=stylesheet][href*="at.alicdn.com"]').length ||
          !$raw('link[rel=stylesheet][href$="/css/site-icons.css"]').length)
        addError(displayPath + ": missing self-hosted control icons");
      if (normalizedPath === 'public/index.html') {
        if ($raw('title').text().trim() !== '远方 - 米秋')
          addError('Cover title should identify 远方');
        if ($raw('h1').length !== 1 || $raw('.space-scroll').attr('href') !== '/here/' ||
            $raw('.space-entrances, .writing-entry, .index-card').length)
          addError(displayPath + ": cover must lead to 此间 without a second directory");
      }
      if (normalizedPath === 'public/posts/c290d52d/index.html' &&
          ($raw('h1').length !== 1 || !$raw('#z-函数理论').length))
        addError(displayPath + ": duplicate title or lost Z-function permalink");
      if ($raw('.reading-header').length && !$raw('.reading-header #seo-header').length)
        addError(displayPath + ": missing primary reading title");
      if ($raw('.story-art').length !== $raw('.reader-options').length)
        addError(displayPath + ": artwork and controls must be paired");
    }
    if (fluidConfigText && /"image_zoom"\s*:\s*\{\s*"enable"\s*:\s*true/i.test(fluidConfigText)) {
      addError(`${displayPath}: Fluid image_zoom is still enabled in #fluid-configs.`);
    }
    if ($raw('head link[href*="fancybox"]').length > 0) {
      addError(`${displayPath}: Fancybox stylesheet is still loaded.`);
    }

    const isPostPage =
      normalizedPath.startsWith("public/posts/") &&
      normalizedPath.endsWith("/index.html");

    if (isPostPage) {
      const abbrlink = normalizedPath.slice("public/posts/".length, -"/index.html".length);
      const route = `/posts/${abbrlink}/`;
      const meta = sourcePostsByRoute.get(route);

      if (meta && meta.eligible) {
        const $body = $raw(".markdown-body").first();

        // 1. Leading duplicate H2 check & anchor ID uniqueness
        const h1Title = $raw("#seo-header").text().trim();
        const effectiveNodes = $body
          .contents()
          .toArray()
          .filter((node) => {
            if (node.type === "comment") return false;
            if (node.type === "text" && !node.data.trim()) return false;
            return true;
          });
        const first = effectiveNodes[0];

        if (!meta.mergeLeadingH2Disabled && first && first.type === "tag" && ["h1","h2"].includes(first.name)) {
          const firstText = $raw(first).text().trim();
          const hasComplex = $raw(first).find(DISALLOWED_LEADING_H2_DESCENDANTS).length > 0;
          const firstId = String($raw(first).attr("id") || "").trim();
          if (h1Title && firstText === h1Title && !hasComplex && firstId) {
            addError(
              `${displayPath}: leading duplicate heading ("${firstText}") was not visually merged.`
            );
          }
        }

        if (first && first.type === "tag" && $raw(first).hasClass("reading-title-anchor")) {
          const anchorId = String($raw(first).attr("id") || "").trim();
          if (!anchorId) {
            addError(`${displayPath}: .reading-title-anchor is missing preserved id.`);
          } else {
            let idMatches = 0;
            $raw("[id]").each((_, node) => {
              if ($raw(node).attr("id") === anchorId) idMatches++;
            });
            if (idMatches !== 1) {
              addError(
                `${displayPath}: preserved anchor id "${anchorId}" appears ${idMatches} times (expected 1).`
              );
            }
          }
        }

        // 2. Collect same-space prev/next links
        const $prevNext = $raw(".post-prevnext");
        const prevHref = normalizeRoute($prevNext.find(".post-prev a").attr("href"));
        const nextHref = normalizeRoute($prevNext.find(".post-next a").attr("href"));
        const navSpace = ($prevNext.attr("data-space") || "").trim();

        if (!meta.resolvedSpace) {
          if ($prevNext.length > 0) {
            addError(`${displayPath}: unattributed post should not render .post-prevnext.`);
          }
        } else {
          renderedPrevNext.set(route, {
            displayPath,
            space: meta.resolvedSpace,
            navSpace,
            prevHref: prevHref || null,
            nextHref: nextHref || null,
          });
        }

        // 3. Short post (< 3 effective headings) omits TOC and empty side-col
        let effectiveHeadingCount = 0;
        $body.find("h1,h2,h3,h4,h5,h6").each((_, node) => {
          if ($raw(node).attr("id") === "seo-header") return;
          if ($raw(node).closest("pre, code, script, style").length > 0) return;
          effectiveHeadingCount++;
        });

        if (effectiveHeadingCount < 3) {
          if ($raw("#toc").length > 0) {
            addError(
              `${displayPath}: short post (${effectiveHeadingCount} headings) should not render #toc.`
            );
          }
          if (!meta.hasCategoryBar && $raw(".side-col").length > 0) {
            addError(
              `${displayPath}: short post (${effectiveHeadingCount} headings) still renders empty .side-col placeholder.`
            );
          }
        }

        // 4. Concise single-line HTTPS CC copyright
        if (!meta.copyrightDisabled) {
          if ($raw(".license-box").length > 0) {
            addError(`${displayPath}: legacy Fluid .license-box should not be rendered.`);
          }
          const $copyright = $raw(".post-copyright-line");
          if ($copyright.length !== 1) {
            addError(
              `${displayPath}: expected 1 concise .post-copyright-line, found ${$copyright.length}.`
            );
          } else {
            const links = $copyright.find("a[href]").toArray();
            if (links.length === 0) {
              addError(`${displayPath}: .post-copyright-line contains no links.`);
            }
            for (const link of links) {
              const href = String($raw(link).attr("href") || "").trim();
              if (!href.startsWith("https://")) {
                addError(
                  `${displayPath}: copyright link must use https:// (got "${href}").`
                );
              }
            }
          }
        }
      }
    }

    // 5. No auto-truncated excerpts in writing & recent lists
    if (normalizedPath === "public/writing/index.html") {
      $raw(".writing-entry").each((_, entry) => {
        const href = normalizeRoute($raw(entry).find("h4 a").attr("href"));
        const meta = sourcePostsByRoute.get(href);
        if (meta && !meta.hasExplicitSummary && $raw(entry).find("p").length > 0) {
          addError(
            `${displayPath}: writing entry "${href}" rendered auto-generated summary without explicit description/more.`
          );
        }
      });
    }

    if (
      normalizedPath === "public/recent/index.html" ||
      /^public\/recent\/page\/\d+\/index\.html$/.test(normalizedPath)
    ) {
      $raw(".index-card").each((_, card) => {
        const href = normalizeRoute($raw(card).find(".index-header a").attr("href"));
        const meta = sourcePostsByRoute.get(href);
        if (meta && !meta.hasExplicitSummary && $raw(card).find(".index-excerpt").length > 0) {
          addError(
            `${displayPath}: recent card "${href}" rendered auto-generated .index-excerpt without explicit description/more.`
          );
        }
      });
    }

    if (normalizedPath === 'public/here/index.html') {
      const labels=$raw('.here-contents > a > span').toArray().map(a=>$raw(a).text());
      if(labels.join('|')!=='文字与创作|算法与训练|课堂与自习' || $raw('.here-recent-count').length)
        addError('Unexpected 此间 directory or editorial counts');
    }
    if (normalizedPath === 'public/algorithm/index.html') {
      if($raw('main a[href="/posts/58ed0df4/"]').length)
        addError('Retired algorithm guide still promoted');
      const cols=$raw('.algorithm-matrix > li');
      if(cols.length !== 5 || decodeURI(cols.last().find('a').attr('href') || '')!=='/math/')
        addError('Algorithm directory needs a fifth Math entry using the folder index.');
    }
    if (normalizedPath === 'public/algorithm/atlas/index.html' &&
        (!$raw('.atlas-column a[href="/posts/c290d52d/"]').length || $raw('.atlas-column:not(:has(a))').length))
      addError('Atlas must include Z and no empty columns.');
    if (normalizedPath === 'public/algorithm/atlas/index.html') {
      const heads=$raw('.index-tree > details > summary .folder-number').toArray().map(el=>Number($raw(el).text()));
      if(!heads.length || heads[0]!==0 || heads.some((x,i)=>i&&x<heads[i-1]))
        addError('Atlas must start at 00 and follow source folder order.');
    }
    if ($raw('.index-tree details[open]').length)
      addError(displayPath + ': folders must be collapsed by default');
    if (normalizedPath === 'public/here/index.html' && !$raw('.here-contents a[href="/learning/"]').length)
      addError('Missing learning entry');
    if (normalizedPath === 'public/math/index.html' && !$raw('.index-tree').length)
      addError('Missing math directory');
    if (normalizedPath === 'public/algorithm/records/index.html' && !$raw('[data-view=time]').length)
      addError('Missing Records timeline control');
    if (normalizedPath === 'public/archives/index.html' && !$raw('.annual').length)
      addError('Annual overview missing');
    if ($raw('.reader-options').length && $raw('.reader-options [data-alpha]').length !== 3)
      addError(displayPath + ': missing paper presets');
    // 6. About page checks
    if (normalizedPath === "public/about/index.html") {
      if ($raw("#banner img[src='/img/banner_about_v2.webp']").length !== 1 ||
          $raw(".about-avatar img[srcset*='loading.gif']").length) {
        addError(`${displayPath}: about must show the original portrait and no loading placeholder.`);
      }
      if ($raw('.about-avatar img[src="/img/avatar.jpg"]').length !== 1) {
        addError(`${displayPath}: missing about avatar /img/avatar.jpg.`);
      }
      const h1Nodes = $raw("h1");
      if (h1Nodes.length !== 1 || !h1Nodes.first().text().trim()) {
        addError(`${displayPath}: expected 1 non-empty semantic <h1> on about page.`);
      }
      if ($raw("#banner .banner-text").length > 0) {
        addError(`${displayPath}: centered visible white text should be removed from about banner.`);
      }
      const maskStyle = String($raw("#banner .mask").attr("style") || "");
      if (/rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.[1-9]/i.test(maskStyle)) {
        addError(`${displayPath}: dark mask alpha should be removed from about banner.`);
      }
    }

    // Standard existing checks (strip script, style, pre, code to prevent code-sample false positives)
    const $ = cheerio.load(html, {
      decodeEntities: false,
    });

    $("script, style, pre, code").remove();

    const visibleText = $("body").text();
    const content = $.html();

    if (/https?:\/\/example\.com\b/i.test(content)) {
      addError(`${displayPath}: contains example.com.`);
    }

    if (isPostPage && /!\[\[[^\]]+]]/.test(visibleText)) {
      addWarning(
        `${displayPath}: contains retained ![[...]] fallback text; verify the embed visually.`
      );
    }

    const markdownHrefPattern =
      /\bhref\s*=\s*["']([^"']+\.md(?:[?#][^"']*)?)["']/gi;

    for (const match of content.matchAll(markdownHrefPattern)) {
      addError(
        `${displayPath}: generated link still points to Markdown: ${match[1]}`
      );
    }

    for (const imageReference of extractHtmlImageReferences(content)) {
      checkedImageCount++;

      if (!publicImageExists(filePath, imageReference)) {
        addError(
          `${displayPath}: generated image not found: ${imageReference}`
        );
      }
    }
  }

  // Cross-post validation for same-space prev/next graph
  const spaceStats = new Map();
  for (const [route, info] of renderedPrevNext.entries()) {
    if (!spaceStats.has(info.space)) {
      spaceStats.set(info.space, { count: 0, noPrev: 0, noNext: 0 });
    }
    const stat = spaceStats.get(info.space);
    stat.count++;
    if (!info.prevHref) stat.noPrev++;
    if (!info.nextHref) stat.noNext++;

    if (info.navSpace && info.navSpace !== info.space) {
      addError(
        `${info.displayPath}: prev/next data-space "${info.navSpace}" mismatches resolved space "${info.space}".`
      );
    }

    for (const [dir, targetHref] of [
      ["prev", info.prevHref],
      ["next", info.nextHref],
    ]) {
      if (!targetHref) continue;
      const targetMeta = sourcePostsByRoute.get(targetHref);
      if (!targetMeta || !targetMeta.eligible) {
        addError(
          `${info.displayPath}: ${dir} points to non-eligible/hidden/unknown target "${targetHref}".`
        );
        continue;
      }
      if (targetMeta.resolvedSpace !== info.space) {
        addError(
          `${info.displayPath}: ${dir} crosses space boundary (${info.space} -> ${targetMeta.resolvedSpace}: ${targetHref}).`
        );
        continue;
      }
      const targetNav = renderedPrevNext.get(targetHref);
      const inverseDir = dir === "prev" ? "nextHref" : "prevHref";
      if (!targetNav || targetNav[inverseDir] !== route) {
        addError(
          `${info.displayPath}: ${dir} link to "${targetHref}" is not bidirectionally reciprocal.`
        );
      }
    }
  }

  for (const [space, stat] of spaceStats.entries()) {
    if (stat.noPrev !== 1 || stat.noNext !== 1) {
      addError(
        `Space "${space}" prev/next chain boundary mismatch (count=${stat.count}, heads=${stat.noPrev}, tails=${stat.noNext}).`
      );
    }
  }
}

function printMessages(title, messages) {
  if (messages.length === 0) {
    return;
  }

  console.log(`\n${title}`);

  for (const message of messages) {
    console.log(`- ${message}`);
  }
}

function main() {
  console.log("Checking Hexo source and generated site...");

  checkSourcePosts();
  checkGeneratedSite();

  printMessages("Warnings", warnings);
  printMessages("Errors", errors);

  console.log("\nSummary");
  console.log(`- Posts checked: ${postCount}`);
  console.log(`- HTML files checked: ${htmlCount}`);
  console.log(`- Image references checked: ${checkedImageCount}`);
  console.log(`- Warnings: ${warnings.length}`);
  console.log(`- Errors: ${errors.length}`);

  if (errors.length > 0) {
    console.error("\nSite validation failed.");
    process.exitCode = 1;
    return;
  }

  console.log("\nSite validation passed.");
}

main();
