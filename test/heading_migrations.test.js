'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('cheerio');
const { finalizePostFields, validateLegacyRegistry } = require('../lib/framework_headings.cjs');
const registry = validateLegacyRegistry(require('../data/framework_legacy_fragments.json'));
const get = slug => Object.values(registry.documents).find(d => d.route === 'posts/' + slug + '/index.html');
const make = (record, rows) => {
  const tags = rows.map(({level, text}, i) =>
    `<h${level} id="auto-${i}" data-ff2-heading="${i}">${text}</h${level}>`);
  return { path: record.route, content: tags.join(''), excerpt: tags[0], more: tags.slice(1).join('') };
};

for (const [slug, oldCount, newCount] of [['d366874c', 35, 6], ['be7ca45e', 47, 28]]) {
  const record = get(slug);
  const rows = record.migratedHeadings;
  const old = record.headings.map(h => ({ level: h.level, text: h.normalizedText, id: h.oldCanonicalId }));

  test(slug + ' retains every historic fragment once and keeps current headings intact', () => {
    assert.equal(old.length, oldCount);
    assert.equal(rows.length, newCount);
    const post = finalizePostFields(make(record, rows), record);
    const $ = load(post.content, {}, false);
    assert.deepEqual($('h2,h3').map((_, el) => $(el).text()).get(), rows.map(h => h.text));
    const ids = $('[id]').map((_, el) => el.attribs.id).get();
    assert.equal(ids.length, new Set(ids).size);
    assert.deepEqual(ids.slice().sort(), [...old, ...rows].map(h => h.id).sort());
    assert.equal(post.excerpt + post.more, post.content);
    assert.ok(!post.content.includes('data-ff2-heading'));
    const copy = { ...post };
    assert.deepEqual(finalizePostFields(post, record), copy);
    assert.throws(() => finalizePostFields({ ...post, content: post.content.replace(/<span[^>]*><\/span>/, '') }, record), /missing finalized/);
  });

  test(slug + ' still renders the previous edition with its exact original IDs', () => {
    const post = finalizePostFields(make(record, old), record);
    const $ = load(post.content, {}, false);
    assert.deepEqual($('[id]').map((_, el) => el.attribs.id).get(), old.map(h => h.id));
  });

  test(slug + ' rejects unreviewed layouts, route changes and duplicate fragment IDs', () => {
    const input = make(record, rows);
    assert.throws(() => finalizePostFields({ ...input, path: 'posts/other/' }, record), /route mismatch/);
    assert.throws(() => finalizePostFields({ ...input, content: input.content.replace(rows[0].text, 'unexpected') }, record), /heading vector mismatch/);
    const collision = `<a id="${old[0].id}"></a>`;
    assert.throws(() => finalizePostFields({ ...input, content: input.content + collision }, record), /collision/);
    const validate = migratedHeadings => validateLegacyRegistry({
      schemaVersion: 1, baseline: registry.baseline,
      documents: { '_posts/example.md': { ...record, migratedHeadings } }
    });
    const missing = structuredClone(rows);
    missing[0].aliases.pop();
    assert.throws(() => validate(missing), /missing historical/);
    const duplicate = structuredClone(rows);
    duplicate[1].aliases.push(duplicate[0].aliases[0]);
    assert.throws(() => validate(duplicate), /duplicate historical/);
  });
}

test('live number theory links resolve to the corresponding sections of 关系', () => {
  const record = get('be7ca45e');
  const $ = load(finalizePostFields(make(record, record.migratedHeadings), record).content, {}, false);
  assert.equal($('[id="13-偏序关系"]').parent().text(), '6 偏序关系');
  assert.equal($('[id="11-等价关系与集合划分"]').parent().text(), '5.3 等价关系与集合划分');
});
