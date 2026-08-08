import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CACHE_DIR = join(ROOT, "cache");

const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const MAX_CATALOGUE_PAGES = 3;
const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/killeresis/the_polite_scraper)";
const FETCH_TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 500;

let lastNetworkAt = 0;

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch once, cache once.
 * Real requests: identifying user-agent, timeout, status 200 only, ≥500ms between them.
 * Cache hits: no network, no delay.
 */
async function getCachedHtml(url, cacheFileName) {
  const cachePath = join(CACHE_DIR, cacheFileName);

  if (await fileExists(cachePath)) {
    const html = await readFile(cachePath, "utf8");
    const size = Buffer.byteLength(html, "utf8");
    console.log(`CACHE HIT  ${cacheFileName}  size=${size} bytes`);
    return { html, fromCache: true };
  }

  const sinceLast = Date.now() - lastNetworkAt;
  if (lastNetworkAt > 0 && sinceLast < REQUEST_DELAY_MS) {
    await sleep(REQUEST_DELAY_MS - sinceLast);
  }

  console.log(`FETCH  ${url}`);

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  lastNetworkAt = Date.now();

  if (response.status !== 200) {
    throw new Error(
      `Fetch failed for ${url}: expected status 200, got ${response.status} ${response.statusText}`,
    );
  }

  const html = await response.text();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cachePath, html, "utf8");

  const size = Buffer.byteLength(html, "utf8");
  console.log(`FETCH OK  saved ${cacheFileName}  size=${size} bytes`);
  return { html, fromCache: false };
}

function extractBookUrls(html, pageUrl) {
  const $ = cheerio.load(html);
  const urls = [];

  $("article.product_pod h3 a").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;
    urls.push(new URL(href, pageUrl).href);
  });

  return urls;
}

function extractNextPageUrl(html, pageUrl) {
  const $ = cheerio.load(html);
  const href = $("li.next a").attr("href");
  if (!href) return null;
  return new URL(href, pageUrl).href;
}

/**
 * Walk the catalogue's own "next" links for 3 pages, collect book detail URLs.
 */
async function discoverBookUrls() {
  const discovered = [];
  let pageUrl = START_URL;
  let cataloguePages = 0;

  for (let pageNum = 1; pageNum <= MAX_CATALOGUE_PAGES && pageUrl; pageNum++) {
    const cacheFileName = `catalogue-page-${pageNum}.html`;
    const { html } = await getCachedHtml(pageUrl, cacheFileName);
    cataloguePages += 1;

    discovered.push(...extractBookUrls(html, pageUrl));

    if (pageNum >= MAX_CATALOGUE_PAGES) break;
    pageUrl = extractNextPageUrl(html, pageUrl);
  }

  const uniqueUrls = [...new Set(discovered)];

  console.log(
    `catalogue_pages=${cataloguePages}  discovered=${discovered.length}  unique_urls=${uniqueUrls.length}`,
  );

  return uniqueUrls;
}

async function main() {
  await discoverBookUrls();
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
