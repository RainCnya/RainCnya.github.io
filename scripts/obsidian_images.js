/**
 * Obsidian image embeds -> Hexo centralized post images or post assets
 *
 * Obsidian source:
 * ![[Post Name/diagram.png]]
 * ![[Post Name/diagram.png|Caption]]
 * ![[diagram.png|640]]
 *
 * Lookup order:
 * 1. If data.abbrlink exists and source/img/posts/<abbrlink>/<basename> exists:
 *    render <img src="/img/posts/<abbrlink>/<encoded_basename>" alt="..." [style="max-width:<W>px;width:100%;"]>
 * 2. Otherwise fallback to Hexo native {% asset_img "basename" "label" %}
 *    for full backward compatibility with post_asset_folder posts.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const IMAGE_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;
const FENCE_START = /^\s*(`{3,}|~{3,})/;
const SIZE_META = /^(\d+)(?:x\d+)?$/i;

function quoteTagArgument(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function escapeHtmlAttribute(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&#39;");
}

function hasCentralizedImage(abbrlink, filename) {
  if (!abbrlink) {
    return false;
  }

  const imagePath = path.join(
    hexo.source_dir,
    "img",
    "posts",
    String(abbrlink),
    filename
  );

  try {
    return fs.statSync(imagePath).isFile();
  } catch {
    return false;
  }
}

function transformEmbed(match, rawTarget, abbrlink) {
  const [rawPath, rawMeta] = rawTarget.split("|", 2);
  const normalizedPath = String(rawPath || "").trim().replace(/\\/g, "/");

  if (!IMAGE_EXTENSION.test(normalizedPath)) {
    return match;
  }

  const filename = path.posix.basename(normalizedPath);
  const fallbackLabel = filename.replace(IMAGE_EXTENSION, "");
  const requestedMeta = String(rawMeta || "").trim();
  const sizeMatch = requestedMeta.match(SIZE_META);

  if (hasCentralizedImage(abbrlink, filename)) {
    const src = `/img/posts/${encodeURIComponent(String(abbrlink))}/${encodeURIComponent(filename)}`;

    if (sizeMatch) {
      const width = sizeMatch[1];
      const alt = escapeHtmlAttribute(fallbackLabel);
      return `<img src="${src}" alt="${alt}" style="max-width:${width}px;width:100%;">`;
    }

    const alt = escapeHtmlAttribute(requestedMeta || fallbackLabel);
    return `<img src="${src}" alt="${alt}">`;
  }

  const label = requestedMeta && !sizeMatch ? requestedMeta : fallbackLabel;
  return `{% asset_img ${quoteTagArgument(filename)} ${quoteTagArgument(label)} %}`;
}

function transformObsidianImages(markdown, abbrlink) {
  if (typeof markdown !== "string" || !markdown.includes("![[")) {
    return markdown;
  }

  const lines = markdown.split(/\r?\n/);
  let activeFence = null;

  return lines.map((line) => {
    const fence = line.match(FENCE_START);

    if (fence) {
      const marker = fence[1];

      if (!activeFence) {
        activeFence = { character: marker[0], length: marker.length };
      } else if (
        marker[0] === activeFence.character &&
        marker.length >= activeFence.length
      ) {
        activeFence = null;
      }

      return line;
    }

    if (activeFence) {
      return line;
    }

    return line.replace(/!\[\[([^\]\r\n]+)\]\]/g, (match, rawTarget) =>
      transformEmbed(match, rawTarget, abbrlink)
    );
  }).join("\n");
}

hexo.extend.filter.register("before_post_render", function (data) {
  const abbrlink = data && data.abbrlink ? String(data.abbrlink).trim() : "";

  for (const field of ["content", "excerpt", "more"]) {
    if (typeof data[field] === "string") {
      data[field] = transformObsidianImages(data[field], abbrlink);
    }
  }

  return data;
}, 7);

