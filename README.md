# The polite scraper

FlyRank Internship · Backend Track · Week 5 · Assignment A9

A small, polite scraping pipeline for the [Books to Scrape](https://books.toscrape.com/) practice sandbox: fetch catalogue pages, extract book details, normalize and validate records, and report the run.

## Lane

Node.js 20+ · built-in `fetch` · Cheerio · Zod (later stages)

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

## Run

```bash
npm install
npm start
```

## Politeness (Stage 1+)

- **User-Agent:** `FlyRankInternship-A9/1.0 (+https://github.com/killeresis/the_polite_scraper)`
- **Timeout:** 10 seconds per request
- **Status check:** only HTTP 200 is treated as a successful page
- **Cache:** HTML is saved under `cache/`; development re-reads the file instead of re-hitting the site

## Status

- [x] Stage 0 — classify scraping target
- [x] Stage 1 — fetch and cache HTML
- [ ] Stage 2 — discover three catalogue pages
- [ ] Stage 3 — extract book details
- [ ] Stage 4 — validate normalized records
- [ ] Stage 5 — survive failures, report the run
- [ ] Stage 6 — publish scraper evidence
