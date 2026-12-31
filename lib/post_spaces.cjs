'use strict';

const { load } = require('cheerio');

const VALID_SPACES = new Set(['here', 'writing', 'algorithm', 'math', 'learning', 'legacy']);

const DIRECTORY_TO_SPACE = Object.freeze({
  '210_Atlas': 'algorithm',
  '220_Library': 'legacy',
  '230_Notes': 'legacy',
  '250_Learning': 'learning',
  '240_Math': 'math',
  '250_Here': 'here',
  '260_Records': 'algorithm',
  '270_Solutions': 'algorithm',
  '280_Study': 'algorithm',
  '290_Writings': 'writing',
  'here': 'here'
});

function normalizeSource(source) {
  return String(source || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

function isEligiblePublicPost(post) {
  if (!post) return false;
  const source = normalizeSource(post.source);
  if (!source || !post.path) return false;
  if (post.hide || post.published === false || post.draft === true) return false;
  if (source === '_posts/HomePage.md' || source.startsWith('_drafts/')) return false;
  return true;
}

function resolvePostSpace(post) {
  if (!post) return null;
  if (typeof post.space === 'string') {
    const explicit = post.space.trim().toLowerCase();
    if (VALID_SPACES.has(explicit)) return explicit;
  }
  const source = normalizeSource(post.source);
  const match = source.match(/^_posts\/([^/]+)\//);
  if (!match) return null;
  return DIRECTORY_TO_SPACE[match[1]] || null;
}

function compareSpacePosts(a, b) {
  const dateDiff = Number(b.date) - Number(a.date);
  if (Number.isFinite(dateDiff) && dateDiff !== 0) return dateDiff;
  return normalizeSource(a.source).localeCompare(normalizeSource(b.source), 'en');
}

function buildSpaceAdjacency(posts, logger) {
  const buckets = new Map();
  const unattributed = [];

  for (const post of posts || []) {
    if (!isEligiblePublicPost(post)) continue;
    const space = resolvePostSpace(post);
    if (!space) {
      unattributed.push(normalizeSource(post.source) || post.path);
      continue;
    }
    if (!buckets.has(space)) buckets.set(space, []);
    buckets.get(space).push(post);
  }

  if (unattributed.length > 0 && logger && typeof logger.warn === 'function') {
    logger.warn(
      `[Space PrevNext] Unattributed public posts skipped (${unattributed.length}): ${unattributed.join(', ')}`
    );
  }

  const bySource = new Map();
  for (const [space, list] of buckets.entries()) {
    list.sort(compareSpacePosts);
    for (let i = 0; i < list.length; i++) {
      const current = list[i];
      const key = normalizeSource(current.source);
      bySource.set(key, {
        space,
        prev: i > 0 ? list[i - 1] : null,
        next: i + 1 < list.length ? list[i + 1] : null
      });
    }
  }

  return { bySource, buckets, unattributed };
}

function extractExplicitSummary(post) {
  if (!post) return '';
  const description = String(post.description ?? '').trim();
  if (description) return description;

  const raw = String(post.raw ?? post._content ?? '');
  const hasExplicitMore = /<!--\s*more\s*-->/i.test(raw);
  if (hasExplicitMore && typeof post.excerpt === 'string' && post.excerpt.trim()) {
    const $ = load(post.excerpt, {}, false);
    return $.root().text().replace(/\s+/g, ' ').trim();
  }

  return '';
}

module.exports = {
  VALID_SPACES,
  DIRECTORY_TO_SPACE,
  normalizeSource,
  isEligiblePublicPost,
  resolvePostSpace,
  compareSpacePosts,
  buildSpaceAdjacency,
  extractExplicitSummary
};
