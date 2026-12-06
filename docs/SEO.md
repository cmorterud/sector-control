# Search visibility

- Page names, addresses, the description and structured data come from `tools/site.mjs`;
  `tools/seo-plugin.mjs` fills `{{site.*}}` placeholders and the `<!--seo:head-->` slot in
  `index.html` and `armory/index.html` at build time. A rebrand: set `BRAND_NAME` and
  `SITE_URL` for the build and for `npm run brand`.
- `index.html` carries a plain "about" article (h1, battlefields, weapons, requirements) that
  search engines read without running the game. The landing briefing shows the same text,
  folded, as its last section (`src/about-game.ts`). A new battlefield belongs in it
  (`src/about-game.test.ts` checks).
- Builds under `/pr-preview/` say `noindex`, so only the production site is listed.
- The build writes `sitemap.txt` (the Pages publisher serves `.txt`, not `.xml`).

## By hand (site owner)

1. Google Search Console: add the property `https://codymorterud.com/` (Domain, DNS TXT record)
   or the URL prefix `https://codymorterud.com/sector-control/`, then submit
   `https://codymorterud.com/sector-control/sitemap.txt`. Do the same in Bing Webmaster Tools
   (it can import from Search Console).
2. `robots.txt` only counts at the domain root, which this repository doesn't publish. If
   `codymorterud.com/robots.txt` exists, add `Sitemap: https://codymorterud.com/sector-control/sitemap.txt`.
3. Link to the game from the codymorterud.com home page and the repository's About box: links
   from other pages are what search engines rank on most.
