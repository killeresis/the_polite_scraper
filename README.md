# The polite scraper

FlyRank Internship · Backend Track · Week 5 · Assignment A9

A small, polite scraping pipeline for the [Books to Scrape](https://books.toscrape.com/) practice sandbox: fetch catalogue pages, extract book details, normalize and validate records, and report the run.

## Lane & install

- **Language:** Node.js 20+ (ES modules)
- **HTTP:** built-in `fetch`
- **HTML:** [Cheerio](https://cheerio.js.org/)
- **Schema:** [Zod](https://zod.dev/)

```bash
git clone https://github.com/killeresis/the_polite_scraper.git
cd the_polite_scraper
npm install
npm start
```

That one command (`npm start`) writes `output/books.json`, `output/errors.json`, and `output/run-report.json`. The first run downloads pages (with a ≥500 ms delay between real requests). Later runs mostly read from `cache/` and finish in a few seconds.

## Target classification

| Question | Answer |
| --- | --- |
| **Which site?** | [Books to Scrape](https://books.toscrape.com/) — listed on [toscrape.com](https://toscrape.com/) as a scraping sandbox |
| **Why this site?** | ToScrape describes it as *“a fictional bookstore that desperately wants to be scraped”* and *“a safe place for beginners learning web scraping.”* That sentence is permission to practise here. |
| **How much?** | The first **3 catalogue pages** only (~20 books per page → **60 books**). Not the whole catalogue. |
| **What data?** | Per book: title, product URL, price, availability, rating, description (or null), plus provenance (`source_page`, `fetched_at`). |
| **Why appropriate?** | The site exists so people can learn scraping; we take only what the assignment needs, identify ourselves, go slowly, and cache during development. |

### robots.txt check

Requested `https://books.toscrape.com/robots.txt` once (2026-08-08).

**Result: no robots file found** (HTTP 404). A missing file is not permission — it is just a missing file. Permission for this assignment comes from ToScrape’s own description of Books to Scrape as a practice sandbox.

### Commitment

I will not reuse this code on another site without checking its rules and terms first.

## Politeness rules

- **User-Agent:** `FlyRankInternship-A9/1.0 (+https://github.com/killeresis/the_polite_scraper)`
- **Timeout:** 10 seconds per request
- **Delay:** at least 500 ms between real network requests (cache hits skip the delay)
- **Status check:** only HTTP 200 is treated as a successful page
- **Cache:** HTML is saved under `cache/` (gitignored); development re-reads files instead of re-hitting the site
- **Retries:** one retry after timeout or 5xx; never retry 404 or 403

## Record schema (Zod)

Each stored book in `output/books.json`:

| Field | Type | Notes |
| --- | --- | --- |
| `title` | string | required |
| `product_url` | `https://` URL | canonical identity (dedupe key) |
| `price_text` | string | original scraped text, e.g. `£51.77` |
| `price_gbp` | number | parsed from `price_text` |
| `availability_text` | string | required |
| `rating_text` | string | e.g. `Three` |
| `description` | string \| null | optional; null when missing |
| `source_page` | `https://` URL | catalogue page provenance |
| `fetched_at` | ISO datetime | when the detail HTML was fetched |

Invalid records are written to `output/errors.json` with a reason — they never enter `books.json`. Reruns stay at 60 records (idempotent by `product_url`).

## Failure handling

- Each detail page is handled on its own — one failure is logged and skipped
- A deliberate fake book URL is injected so every run proves that 60 good records still survive when `failed_pages` is 1

## Sample run report

From a real run (mostly cache; one intentional 404):

```json
{
  "start_time": "2026-08-08T10:54:05.317Z",
  "end_time": "2026-08-08T10:54:06.158Z",
  "duration_ms": 841,
  "pages_fetched": 1,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 1,
  "failed_page_details": [
    {
      "url": "https://books.toscrape.com/catalogue/definitely-not-a-real-book-stage5_0/index.html",
      "reason": "HTTP 404 Not Found for https://books.toscrape.com/catalogue/definitely-not-a-real-book-stage5_0/index.html"
    }
  ]
}
```

## Why no browser?

This assignment needed no browser: the book data is already in the HTML the server sends, so a headless browser would only add cost (memory, time, and complexity) without changing what we can extract.

## Honest limitation

The scraper depends on CSS selectors (`div.product_main`, `article.product_pod`, `#product_description`, etc.). If Books to Scrape changes its markup, extraction can silently return empty fields that then fail Zod validation — the run report and `errors.json` will show the damage, but the selectors themselves are not self-healing.

## Ethics

Prefer an official API when one exists. Never bypass logins, paywalls, or access blocks. Collect only what you need, identify yourself, go slowly, and respect a site’s rules and terms — this project is for a public practice sandbox only.

## Status

- [x] Stage 0 — classify scraping target
- [x] Stage 1 — fetch and cache HTML
- [x] Stage 2 — discover three catalogue pages
- [x] Stage 3 — extract book details
- [x] Stage 4 — validate normalized records
- [x] Stage 5 — survive failures, report the run
- [x] Stage 6 — publish scraper evidence
