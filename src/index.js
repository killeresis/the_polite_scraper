import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CACHE_DIR = join(ROOT, "cache");
const CACHE_FILE = join(CACHE_DIR, "catalogue-page-1.html");

const CATALOGUE_PAGE_1_URL = "https://books.toscrape.com/catalogue/page-1.html";
const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/killeresis/the_polite_scraper)";
const FETCH_TIMEOUT_MS = 10_000;

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetch once, cache once.
 * First run hits the network and writes cache/catalogue-page-1.html.
 * Later runs read the cache and never re-request the site for this page.
 */
async function getCataloguePage1() {
  if (await fileExists(CACHE_FILE)) {
    const html = await readFile(CACHE_FILE, "utf8");
    const size = Buffer.byteLength(html, "utf8");
    console.log(`CACHE HIT  ${CACHE_FILE}  size=${size} bytes`);
    return html;
  }

  console.log(`FETCH  ${CATALOGUE_PAGE_1_URL}`);

  const response = await fetch(CATALOGUE_PAGE_1_URL, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (response.status !== 200) {
    throw new Error(
      `Fetch failed: expected status 200, got ${response.status} ${response.statusText}`,
    );
  }

  const html = await response.text();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(CACHE_FILE, html, "utf8");

  const size = Buffer.byteLength(html, "utf8");
  console.log(`FETCH OK  saved ${CACHE_FILE}  size=${size} bytes`);
  return html;
}

async function main() {
  await getCataloguePage1();
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
