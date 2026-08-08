import { mkdir, readFile, writeFile, access, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { z } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CACHE_DIR = join(ROOT, "cache");
const OUTPUT_DIR = join(ROOT, "output");
const BOOKS_PATH = join(OUTPUT_DIR, "books.json");
const ERRORS_PATH = join(OUTPUT_DIR, "errors.json");

const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const MAX_CATALOGUE_PAGES = 3;
const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/killeresis/the_polite_scraper)";
const FETCH_TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 500;

const httpsUrl = z
  .url()
  .refine((value) => value.startsWith("https://"), {
    message: "URL must start with https://",
  });

/** Finished record shape — validated before anything is stored. */
export const BookRecordSchema = z.object({
  title: z.string().min(1),
  product_url: httpsUrl,
  price_text: z.string().min(1),
  price_gbp: z.number().finite().nonnegative(),
  availability_text: z.string().min(1),
  rating_text: z.string().min(1),
  description: z.string().min(1).nullable(),
  source_page: httpsUrl,
  fetched_at: z.iso.datetime(),
});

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
async function getCachedHtml(url, cacheFileName, { log = true } = {}) {
  const cachePath = join(CACHE_DIR, cacheFileName);

  if (await fileExists(cachePath)) {
    const html = await readFile(cachePath, "utf8");
    const { mtime } = await stat(cachePath);
    const size = Buffer.byteLength(html, "utf8");
    if (log) console.log(`CACHE HIT  ${cacheFileName}  size=${size} bytes`);
    return { html, fromCache: true, fetchedAt: mtime.toISOString() };
  }

  const sinceLast = Date.now() - lastNetworkAt;
  if (lastNetworkAt > 0 && sinceLast < REQUEST_DELAY_MS) {
    await sleep(REQUEST_DELAY_MS - sinceLast);
  }

  if (log) console.log(`FETCH  ${url}`);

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
  const fetchedAt = new Date().toISOString();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cachePath, html, "utf8");

  const size = Buffer.byteLength(html, "utf8");
  if (log) console.log(`FETCH OK  saved ${cacheFileName}  size=${size} bytes`);
  return { html, fromCache: false, fetchedAt };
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

function bookCacheFileName(productUrl) {
  const parts = new URL(productUrl).pathname.split("/").filter(Boolean);
  const slug = parts.at(-2) ?? parts.at(-1) ?? "unknown";
  return `book-${slug}.html`;
}

function extractRatingText($product) {
  const classes = ($product.find("p.star-rating").attr("class") ?? "").split(/\s+/);
  return classes.find((c) => c && c !== "star-rating") ?? null;
}

/**
 * Raw record from a book detail page. Selectors scoped to the product area.
 * Missing description → null (never invented).
 */
function extractRawRecord(html, { productUrl, sourcePage, fetchedAt }) {
  const $ = cheerio.load(html);
  const product = $("div.product_main");

  const title = product.find("h1").first().text().trim() || null;
  const price_text = product.find("p.price_color").first().text().trim() || null;
  const availability_text =
    product.find("p.availability").first().text().replace(/\s+/g, " ").trim() ||
    null;
  const rating_text = extractRatingText(product);

  const descriptionHeader = $("#product_description");
  let description = null;
  if (descriptionHeader.length) {
    const text = descriptionHeader.next("p").text().trim();
    description = text || null;
  }

  return {
    title,
    product_url: productUrl,
    price_text,
    availability_text,
    rating_text,
    description,
    source_page: sourcePage,
    fetched_at: fetchedAt,
  };
}

/** "£51.77" → 51.77 (or null if unparseable). */
function parsePriceGbp(priceText) {
  if (typeof priceText !== "string") return null;
  const match = priceText.replace(",", "").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/** Raw strings → clean record (still unvalidated). */
function normalizeRecord(raw) {
  return {
    ...raw,
    price_gbp: parsePriceGbp(raw.price_text),
  };
}

/**
 * Walk the catalogue's own "next" links for 3 pages, collect unique book URLs
 * with the catalogue page they were found on (provenance).
 */
async function discoverBooks() {
  const byUrl = new Map();
  let pageUrl = START_URL;
  let cataloguePages = 0;
  let discovered = 0;

  for (let pageNum = 1; pageNum <= MAX_CATALOGUE_PAGES && pageUrl; pageNum++) {
    const cacheFileName = `catalogue-page-${pageNum}.html`;
    const { html } = await getCachedHtml(pageUrl, cacheFileName);
    cataloguePages += 1;

    for (const productUrl of extractBookUrls(html, pageUrl)) {
      discovered += 1;
      if (!byUrl.has(productUrl)) {
        byUrl.set(productUrl, { productUrl, sourcePage: pageUrl });
      }
    }

    if (pageNum >= MAX_CATALOGUE_PAGES) break;
    pageUrl = extractNextPageUrl(html, pageUrl);
  }

  const books = [...byUrl.values()];
  console.log(
    `catalogue_pages=${cataloguePages}  discovered=${discovered}  unique_urls=${books.length}`,
  );
  return books;
}

async function extractAllRawRecords(books) {
  const records = [];
  let fetched = 0;
  let cacheHits = 0;

  for (const book of books) {
    const cacheFileName = bookCacheFileName(book.productUrl);
    const { html, fromCache, fetchedAt } = await getCachedHtml(
      book.productUrl,
      cacheFileName,
      { log: false },
    );

    if (fromCache) cacheHits += 1;
    else {
      fetched += 1;
      console.log(`FETCH  ${book.productUrl}`);
    }

    records.push(
      extractRawRecord(html, {
        productUrl: book.productUrl,
        sourcePage: book.sourcePage,
        fetchedAt,
      }),
    );
  }

  return { records, fetched, cacheHits };
}

/**
 * Validate every record. Failures go to errors.json with a reason.
 * Identity = product_url (canonical) — duplicates overwrite, so a rerun stays at 60.
 */
function validateAndDedupe(rawRecords) {
  const validByUrl = new Map();
  const errors = [];

  for (const raw of rawRecords) {
    const candidate = normalizeRecord(raw);
    const result = BookRecordSchema.safeParse(candidate);

    if (!result.success) {
      errors.push({
        product_url: raw.product_url ?? null,
        reason: result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
        record: candidate,
      });
      continue;
    }

    validByUrl.set(result.data.product_url, result.data);
  }

  return { books: [...validByUrl.values()], errors };
}

async function writeOutput(books, errors) {
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(BOOKS_PATH, JSON.stringify(books, null, 2) + "\n", "utf8");
  await writeFile(ERRORS_PATH, JSON.stringify(errors, null, 2) + "\n", "utf8");
}

async function main() {
  const discovered = await discoverBooks();
  const { records, fetched, cacheHits } = await extractAllRawRecords(discovered);
  const { books, errors } = validateAndDedupe(records);
  await writeOutput(books, errors);

  const pricesAreNumbers = books.every((b) => typeof b.price_gbp === "number");
  const urlsAreHttps = books.every((b) => b.product_url.startsWith("https://"));

  console.log("\n--- sample normalized record ---");
  console.log(JSON.stringify(books[0], null, 2));
  console.log("---");
  console.log(
    `detail_pages=${records.length}  network_fetches=${fetched}  cache_hits=${cacheHits}`,
  );
  console.log(
    `valid=${books.length}  invalid=${errors.length}  price_gbp_numbers=${pricesAreNumbers}  https_urls=${urlsAreHttps}`,
  );
  console.log(`wrote ${BOOKS_PATH}`);
  console.log(`wrote ${ERRORS_PATH}`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
