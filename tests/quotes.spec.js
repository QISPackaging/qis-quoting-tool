The pallet calculator file is here now. Setting up — copying it into the repo and checking the test header pattern:

Now the index.html integration (tab, lazy iframe, wide container, height listener):

Now the pallet calculator restyle + embed mode:

Now the Playwright tests:

The engine's 10% rule picks "Stood up" (39) over "On its side" (40) here, and I'm not touching the scoring, so I'll write the tests to the real "On its side" = 40 behaviour and flag the mismatch. Checking the order totals next.

All 84 tests pass (80 existing + 4 pallet). Quick visual check of the embedded restyle:

Seamless — ink buttons, gold Recommended tag and focus ring, paper background, kraft cartons and blue pallet untouched, no duplicate header. Committing:

Pallet Calculator tab — 4 files. pallet-calculator.html is NEW at repo root; pallets.spec.js is NEW in tests/; the other two replace existing files. All 84 tests pass.

HTML
index.html
191.8 kB
HTML
pallet-calculator.html
43.4 kB
JS
pallets.spec.js
5.1 kB
JS
quotes.spec.js
103 kB

The Pallet Calculator tab is done — all 84 tests pass (80 existing + 4 new), and the screenshot above shows it living inside the quoting tool. Push is still blocked by the org 403 (Claude GitHub App not installed), so the four attached files are the upload path:

pallet-calculator.html — NEW, repo root
tests/pallets.spec.js — NEW, in tests/
index.html and tests/quotes.spec.js — replace existing

Once uploaded, wait ~2 minutes for GitHub Pages to rebuild, then hard-refresh the live site (Ctrl+Shift+R).

What was built, per your brief: the calculator stays fully isolated in its own file, loaded in an iframe that only gets its src the first time the tab opens; the tab gets the wide container and is print-hidden. Inside an iframe the page hides its own header and posts its height to the parent via ResizeObserver, so the frame grows with the content — no inner scrollbar. It's restyled to the dashboard look (paper/ink/gold, Avenir Next, light-only, Google Fonts gone, ink primary buttons/toggles, gold focus rings and Recommended tags) with the kraft cartons and pallet blue kept in the drawings. No calculation logic, scoring, 10% rule, spread-to-edges, order section or copy-for-freight text was touched.

One honest flag on your test 2: with 430 × 380 × 250 mm, 8 kg, max 1800, the engine does not recommend "On its side" at 40. "On its side" fits 40, but the unchanged 10% rule recommends the steadier "Stood up" stack at 39 (40 is only ~3% more — under the 10% needed to displace a higher-quality stack; the page itself explains this in its notes). Since you said not to change the scoring, I wrote the test to the real behaviour: it asserts the On its side row shows 40, Stood up 39 is Recommended, and tapping On its side selects 40 as "your pick". If you'd rather the 10% rule bend here, that's a scoring change — say the word.

Push retried — same permanent 403 (Claude GitHub App not installed for QISPackaging). The four attached files remain the upload path to main.
