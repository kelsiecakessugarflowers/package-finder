## Changing the wording

Every customer-facing sentence is in **`copy.json`**. Open it on GitHub, click the pencil, change the text between the quotes, and commit. The site updates in about a minute.

- Keep the quotes and the comma at the end of each line.
- Words in `{curly}` braces are filled in for you: `{event}` / `{Event}` become the occasion they pick (wedding, birthday, holiday party), `{price}`, `{size}`, `{cake}`, `{minPrice}` (your cheapest package), `{minWeeks}`, `{rushWeeks}`.
- A blank value (`""`) hides that line, e.g. the `hint...` notes under each question.
- Which "Your design will include" lines and add-ons show for whom (bakers only, over $2,000, ...) is in `data.json` > `includes` / `addons`.

## Two versions

- `main` is the live site (`inquiry.mode` = `"email"`): no inquiry form. The name + email box is the inquiry: it needs first name, last name, email and the event date, saves a Price Estimator Leads row, and the Airtable automation emails the estimate. Kelsie sends her questionnaire by hand. The bottom button scrolls to that box. Set `inquiry.mode` to `"fillout"` to send people to the Fillout form again.
- `replace-fillout` is the same site with the built-in inquiry form turned on (`data.json` > `inquiry.mode` = `"direct"`). Merge its pull request when you're ready to retire Fillout.

# Price Estimator (package-finder)

Public price estimator and packages embed for Sugar Flowers by Kelsie Cakes.
First page: occasion, role, date, cake size, style and budget, then the recommended package and estimate right away,
an optional "Email me this estimate" box, and the what's-included photos. The bottom bar goes on to the inquiry
(Fillout on `main`; the built-in form, on its own page, on the `replace-fillout` branch).
Budgets under $350 and dates under 3 weeks out are sent to the shop (shop.kelsiecakes.com) instead.

This repo is public. It only holds package names, starting prices, styles and palettes.
Flower costs and pricing formulas stay in the private quote builder (nevermore-build).

## Files

| File | What it is |
|---|---|
| `index.html` | Price Estimator (and the built-in inquiry form) |
| `worker.js`, `wrangler.jsonc` | The Cloudflare Worker: serves the site and handles `/api/inquiry` |
| `scripts/google-drive-bridge.gs` | Google Apps Script that creates lead folders in Drive |
| `logo-main.svg`, `logo-alt.svg` | Logos (alt in headers, main in the footer) |
| `packages.html` | Packages embed for the website (replaces the BlockBuilder block) |
| `copy.json` | Every customer-facing line on both pages. Edit it on GitHub. `{braces}` are filled in by the page. |
| `brand.css` | Shared brand colors and fonts. Other pages (quiz, quote builder) can load this too. |
| `data.json` | Packages, styles, palettes, pro discount, links |
| `scripts/sync-packages.mjs` | Pulls live packages from Airtable |
| `photos/` | One JPG per style (see below) |

## Style photos

Upload to `photos/` (GitHub: Add file > Upload files). JPG, portrait (2:3, like 800 x 1200), under 300 KB.
Names must match exactly:

| Style | File |
|---|---|
| Cascading | `cascading.jpg` |
| Scattered | `scattered.jpg` |
| Focal Point | `focal-point.jpg` |
| Bundles | `bundles.jpg` |
| Crown | `crown.jpg` |
| Minimal | `minimal.jpg` |
| Maximalist | `maximalist.jpg` |

A style with no photo shows a plain tile.

## Updating packages

Airtable's Packages table is the source of truth. After changing it, go to Actions > "Sync packages from Airtable" > Run workflow.
One-time setup: Settings > Secrets and variables > Actions > New secret `AIRTABLE_TOKEN` (the same token as the quote builder works).
Optional Airtable field "Website Description" (long text) replaces the "Suitable For" line on the packages embed.
The "Best for:" and "Vibe:" lines of each package's guide text, and its **Estimator Tags** (Budget Friendly, Venue Preferred, ...), show on the estimate.

## Flower example photos

Shown above "Your design will include…" on the estimate and in each package's "More details".
Upload to `photos/` with these exact names: `statement.jpg`, `supporting.jpg`, `filler.jpg`.
Portrait 5:7 (700 x 980, like the proposal cards), JPG, under 300 KB; the current ones have their label on the image.
Until a photo is there, it simply doesn't show. Optional captions under them: `example_statement`, `example_supporting`, `example_filler` in copy.json.

## Packages embed in Showit

Add an Embed Code element with this, using your live site address:

```html
<iframe id="kc-packages" src="https://estimator.kelsiecakes.com/packages.html" style="width:100%;border:0;height:1400px" loading="lazy" title="Sugar flower packages"></iframe>
<script>addEventListener('message',e=>{if(e.data&&e.data.kcEmbedHeight)document.getElementById('kc-packages').style.height=e.data.kcEmbedHeight+'px'})</script>
```

Add `?for=pro` to the iframe address on a trade page to show pro pricing. The finder accepts `?for=couple`, `?for=family`, `?for=baker` or `?for=vendor` to skip step 1.

## Settings (data.json)

| Setting | Meaning |
|---|---|
| `packages` | Filled by the sync. Don't edit by hand. |
| `packageImages` | Photo for each package on the embed, by package name |
| `proDiscount` | `0.30` = 30% off for professionals |
| `proRoundTo` | Pro price rounds to the nearest this (10 → $700 becomes $490) |
| `styleLean` | 0 = suggest the smallest package for the tier count, 1 = the largest |
| `roles` | Step 1 choices (from the quiz). `clientType` is sent to Fillout; `group` pro gets pro pricing |
| `filloutUrl` | Inquiry form link |
| `leadTime` | `shopUnderDays` (21: send to the shop), `minimumWeeks` (6), `rushWeeks` (8) |
| `budgets`, `shopBudget` | Budget dropdown; the `shopBudget` choice sends visitors to the shop |
| `shopUrl` | Retail shop link |
| `gtmId` | Google Tag Manager container |

## What gets sent to Fillout

| URL parameter | Example |
|---|---|
| `client_type` | Couple, Family/Friend, Baker/Cake Decorator or Wedding Vendor |
| `event_date` | 2027-05-22 |
| `tiers` | 3 tiers (matches Airtable Cake Size: 1 tier, 2 tiers ... 6+ tiers) |
| `style` | Cascading (matches Airtable Cake Style; blank if "Not sure yet") |
| `palette` | Vintage Glam (blank if skipped) |
| `budget` | $1,000-$1,500 |
| `package` | The Thaleia |
| `estimate` | 1000 (the starting price shown, pro price for pros) |
| `source` | estimator |

`utm_source`, `ck_subscriber_id`, `first_name`, `last_name`, `email`, `phone` and `event_date`
are passed along if the visitor arrived with them in the link (for example from a Kit email).

## data.json: what you can edit and what the sync replaces

| Part of data.json | Where it comes from | Edit it in |
|---|---|---|
| `packages` (names, prices, tiers, flower counts, tags: numbers only, no wording) | Airtable Packages table | **Airtable**: the sync overwrites edits made here |
| **All package wording** (Suitable For, Best for, Vibe, the 3 flower lines, Best fit for) | `package-wording.json` | **GitHub**: the only place for it. The estimator, packages page and quiz all read it; the sync never touches it, and Airtable's wording fields are no longer used |
| `flowers`, `flowerTiers` | Airtable Customer-Facing Flowers and Product Pricing | **Airtable**: the sync overwrites edits made here |
| Everything else (roles, budgets, occasions, lead times, includes, add-ons, `packageSlots`, `premiumExamples`, photos, links) | This file | **GitHub** (pencil icon) |

Customer-facing wording that isn't package or flower data lives in `copy.json`. `data.json` is public (the quiz reads it),
so nothing private goes in it: costs, formulas and the Premium/Luxe split live in the Worker's private storage (see **Private prices** below).

## Private prices (not in this repo)

This repo is public, so per-stem prices and the formula numbers are kept in Cloudflare, not on GitHub.
They're in Cloudflare > Storage & Databases > KV > the package-finder `SAVE_QUEUE` namespace > key `private:flower-prices`.
"Sync packages from Airtable" reads that key, updates the per-stem prices from Airtable and saves it back (through the
Worker's `/api/admin/prices`, which needs the sync password). To change a formula number (laborRate, markup, buildMinimum...),
edit the `config` part of that key in Cloudflare, then run the sync. Keep them in step with the quote builder's config.

One-time setup:

| # | Where | What |
|---|---|---|
| 1 | Anywhere | Make a long random password (32+ characters, e.g. from your password manager) |
| 2 | Cloudflare > Workers & Pages > package-finder > Settings > Variables and secrets | Add secret `PRICES_SYNC_KEY` = that password |
| 3 | GitHub > Settings > Secrets and variables > Actions | Add secret `PRICES_SYNC_KEY` = the same password |
| 4 | GitHub > Actions > "Sync packages from Airtable" > Run workflow | The first run copies the last prices that were in this repo into Cloudflare |

Until step 4 has run, "Build from scratch" can't show a total.

## Two ways to start: Select a package / Build from scratch

Turned on by `data.json` > `estimatorPaths: true`; while it's `false`, add `?paths=1` to the estimator link to try it (without it the estimator works as before: packages only, no flower pickers).
The first card asks how they'd like to start (`?path=package` or `?path=build` skips it; quiz links start on packages).

- **Select a package**: the usual questions and recommended package, then "Choose Your Flowers": exactly the package's
  statement, supporting and filler counts. The counts are the top of each range in the Packages text ("6–8 supporting
  blooms" = 8, "Dozens" = 24, "a touch" = 3). To set exact numbers, add them to `data.json` > `packageSlots`, e.g.
  `"The Aster": {"statement": 10, "supporting": 30, "filler": 20}`. Premium flowers add their per-stem
  upgrade (same as the quote builder; amounts in the private prices > `config.premiumUpgrades`). Public `data.json`
  only carries each flower's upgrade amount (`premium`), never the Premium/Luxe tier names.
- **Build from scratch**: no budget question; search all flowers and set quantities. The page shows a running total
  only. The Worker works it out (`/api/build-estimate`) from the private prices: per stem
  `((labor hours x laborRate) + material) x markup x customFee`, + insurance, rounded to $5, pro discount for bakers
  and vendors, never under the minimum order. The browser never sees per-flower prices.
- The flower list comes from the **Customer-Facing Flowers** table when you run "Sync packages from Airtable":
  every flower with "Show in Estimator" ticked whose Price Group is an Active Product Pricing row. Name, first example
  photo (copied into `photos/flowers/`, since Airtable photo links expire), Sort Order (lower first, then A–Z) and
  "Pairs Well With" (supporting/filler flowers linked to a chosen statement flower get a "✿ Recommended" tag and move
  to the top of the list). Role and Premium tier come from the Price Group. If no flower is ticked yet, the pricing
  rows' own names are used. Private per-stem prices are kept per Price Group. The formula numbers live in the
  private prices > `config`; keep them in step with the quote builder's config.
- Price Estimator Leads gets "Estimator Path" and "Flowers Chosen" (e.g. `3 x Anemone or Poppy (statement)`).

## Built-in inquiry form (replaces Fillout)

"Request final quote" can either open Fillout (`inquiry.mode: "fillout"`), use only the name + email box (`"email"`, the current setting) or send the
inquiry straight to Airtable (`"direct"`). Add `?direct=1` to the estimator link to try the built-in form
before switching. Fillout stays untouched until you flip the setting.

What happens on submit (`worker.js`):

| Step | Detail |
|---|---|
| Spam check | Cloudflare Turnstile (free) |
| Google Drive | Creates `First Last \| Month D, YYYY \| Sugar Flowers` in 💐 Current Leads (Shared Drive), sets anyone-with-link view, saves the photos and an inquiry summary Google Doc. The FL resale certificate never goes here (the folder is shared by link) |
| Airtable Projects | Creates the record: names, email, phone, pronouns, event date, referral source, budget, notes (vision plus the estimator summary), Cake Size, Cake Style, Requested Color Palette, Client Type, Preferred Package, Project Title, Data Origin "Price Estimator", Submission ID, Google Drive link, "Files sent to folder?" |
| Photos | Attached to Inspiration Photos |
| Resale certificate | Attached to the PDF/Docs field in Airtable only |
| After that | Airtable's "New Project - Add/Link Client + Quote" automation runs as it does for Fillout leads |

One-time setup:

| # | Where | What |
|---|---|---|
| 1 | Cloudflare > Turnstile | Add widget for `package-finder.kelsie-a54.workers.dev` (and your own domain if you add one). Put the **site key** in `data.json` > `inquiry.turnstileSiteKey`; the **secret key** becomes Worker secret `TURNSTILE_SECRET` |
| 2 | airtable.com/create/tokens | New token, scope `data.records:write`, base Custom Orders. Worker secret `AIRTABLE_TOKEN` |
| 3 | script.google.com | Follow the steps at the top of `scripts/google-drive-bridge.gs`. Worker secrets `DRIVE_SCRIPT_URL`, `DRIVE_SCRIPT_KEY` |
| 4 | Zapier "New lead" zap | Remove the steps that create the Drive folder, set its sharing, write the Drive link back to Airtable, and find/move the inquiry PDF and photos. Use Airtable's Google Drive field instead. Add "Price Estimator" wherever a filter checks where the lead came from |
| 5 | Test | Submit with `?direct=1`, check Airtable, Drive and the zap, then set `inquiry.mode` to `"direct"` |

Worker secrets live in Cloudflare > Workers & Pages > package-finder > Settings > Variables and secrets.

## Hosting

Cloudflare Pages: Create project > Connect to Git > `package-finder`, no build command, output folder `/`.
Do not put Cloudflare Access on this one. Every push to `main` goes live.

## Analytics (Google Tag Manager)

Anonymous events only: no names, emails or dates.

| Event | Sent when | Details |
|---|---|---|
| `estimator_view` | Estimator opens | |
| `estimator_change` | A choice changes | `field`, `value` (role, size, style, budget, palette, package) |
| `estimator_result` | A package shows | `package`, `price`, `route` (inquiry, budget, date), `pricing` (pro, standard) |
| `estimator_cta` | A button is clicked | `action` (inquiry, shop, inquiry_anyway) |
| `packages_cta` | Packages embed button | `action` (estimator, inquiry) |

Opened directly, the estimator loads GTM itself. Inside a Showit iframe it posts events to the parent page,
where the quiz's `gtm-iframe-bridge.js` passes them to the site's GTM. Add `https://package-finder.kelsie-a54.workers.dev`
to the bridge's trusted origins.

## If Airtable is down: the retry queue
Every save to Airtable (estimate leads, quiz leads) is tried 3 times right away. If it still fails (Airtable down or busy, a
renamed field, an expired token), the save waits in Cloudflare storage (KV namespace bound as `SAVE_QUEUE`, created
automatically on deploy) and a timer retries it every 10 minutes until it goes through. The visitor sees a normal
"sent" message, and the Airtable automation emails them when the record is finally created. To check on it:
Cloudflare > Workers > package-finder > Logs, search `SAVE QUEUED`, `QUEUED SAVE STILL FAILING` or `QUEUED SAVE WENT THROUGH`.

## Speed
Flower photos are saved as small 240px WebP files by the sync, and browsers keep them for a year (`_headers`).
A changed photo in Airtable gets a new file name, so the new one always shows.

## Popular flowers and the minimum
Tick **Popular** on a Customer-Facing Flowers row, then run the sync: the flower gets a "🌟 Popular" tag (copy key `tagPopular`)
and is listed near the top of the flower picker, after any recommended pairings.
`buildMinimum` in data.json (now $350) is the lowest a build-from-scratch estimate can be, and the "Custom designs start at" hint
uses it. The sync doesn't overwrite it.

## Inquiry form and booking
After someone emails themselves the estimate, a "Ready to book?" step opens the full inquiry form (prefilled with their
name, email and phone). It creates the Projects record, the Drive folder and links their lead, with the same retry queue
as leads if Airtable is down. Then they land on `book.html`, the "hold your date" page with the retainer button.
- Settings: data.json `booking` (`url` = Dubsado public proposal link, `retainer`, `minDays`). With no `url`, finished
  inquiries go to `thanksUrl` as before. Dates under `minDays` away get a "book a call" button instead of paying.
- Send it by hand: `https://estimator.kelsiecakes.com/book?name=Jess&date=2027-06-12&pkg=The Thaleia` (every part optional).
- Wording: copy.json keys starting with `book` and `ready`.

## Preview every step
`estimator.kelsiecakes.com/preview` shows the estimator and booking page at every step, side by side, with sample answers
(phone, tablet or desktop width). Each frame is the real page with `?demo=start|cake|package|build|sent|inquire`: nothing is
saved or emailed in preview mode, and analytics are off. Add or reorder frames in `preview.js`.

## The inquiry page (inquire.html)
`estimator.kelsiecakes.com/inquire` is its own page: `inquire.html` (the form), `inquire.js` (filling it in and sending it),
`estimator.css` (shared styles with the estimator). The estimator hands everything over in the visitor's browser tab when
they tap "Reach Out to Inquire": their answers ("About your design"), the flowers and estimate, and whatever they typed in
the "Email me this estimate" box (notes become their vision). Nothing is looked up in Airtable to fill the page. Opened on
its own, it sends people to the estimator with a short note. `inquire?demo=1` shows sample answers and sends nothing.

## Email Me My Estimate, saving as they go, and the Resume Link
- **"Email Me My Estimate"** (copy.json `quickButton`) sits under the two start cards. It opens the name + email box right there and emails the recommended package estimate. After it's sent, `quickAfter` points them back to the cards.
- **One Price Estimator Leads row per visit.** The email goes out when the row is created (automation "PRICE ESTIMATOR - Email a copy of the estimate"). A second visit makes a second row and a second email.
- **Updates as they go.** After the email is given, changes (package, flowers, estimate) update that same row a few seconds after they stop clicking (`/api/progress`). **Last Activity** shows when.
- **Resume Link** (Leads field) opens the estimator with their answers filled in, from **Saved Answers**. Add the Resume Link field to the estimate email if you want it there. Keep the field name "Resume Link": the estimator looks records up by it.
- Once their email is in, the Your Details box shows `leadSaved` instead of asking again.
- **Inquiry received email**: automation "PRICE ESTIMATOR - Inquiry received email (with retainer link)" sends when a Projects row arrives with Origin = Price Estimator. It's a draft with placeholder wording: rewrite it, then turn it on.
