# Lands n Lords

Verified houses and lands on a satellite map. Visitors browse pins for houses (rent, sale, lease, BnB stays) and plots (sale, lease), see photos and video, and contact the owner or Lands n Lords on WhatsApp. Owners sign up, post a property for free, and an admin approves it before it appears on the map.

**New to this? Follow [SETUP.md](SETUP.md), a step-by-step guide with no coding.**

The whole app is one static page (`index.html`), so it can be hosted anywhere that serves files, such as GitHub Pages or Netlify. Accounts, listings and photos live in [Supabase](https://supabase.com).

## Features

**Visitors**
- English, Telugu and Hindi (⚙ Settings), plus satellite or street map by default
- **Filters for every option**: price range per deal, BHK, house type, built-up size, furnishing, tenants, BnB guests, land type, land size, approval, facing, verified only, video tour only, recently listed; with an "alert me" when nothing matches
- Sort by nearest, newest or price, both ways
- **Book a site visit** on sale listings (day and time slot)
- **BnB like Airbnb**: "Available now" / "Occupied until (date, time)", a calendar with booked nights crossed out, nights × price total, "Request to book"; available stays first; filter by dates or "available now". Owners and admins mark occupied dates; confirming a request blocks the nights
- **Alert me**: buyers leave what they want and their number; you see them when a matching listing comes in
- **Share as a picture**: a ready-made image of any listing for WhatsApp status or Instagram
- Satellite or street map; nearby pins group into numbered bubbles when zoomed out
- Filters for Houses and Lands, and for Rent, Sale, Lease and BnB
- Place search with suggestions, and a "near me" view
- List view of listings in the current map area, nearest first
- Listing card with a **video tour** first: an **Instagram reel** you post from your own account (owners send you the video on WhatsApp), or a YouTube link; photos (full-screen viewer with swipe), price and details
- **Verified** badge on listings whose documents you have checked, and a "▶ Video tour" badge; the list view can show video tours only
- Rent and lease (houses and land): contact the owner directly by WhatsApp or call, with directions
- Sale and BnB: WhatsApp and Call go to your number, so enquiries (and your commission) come through you. The owner's number is never shown.
- BnB booking request with dates and guests, sent on WhatsApp
- Save listings with the heart (kept on the device); list view with Nearest, Newest and Saved
- "New" badge for listings posted in the last 7 days, and how long ago each was listed
- Sale and BnB pins sit about 200–350 m from the real spot, with an "approximate area" circle; the real location is hidden from visitors in the database and only owners and admins can read it
- **AI assistant ("Ask us")**: answers visitors instantly, day and night, in English, Telugu or Hindi. It searches live listings, explains details, shares owner contacts only for rent and lease, and for sale and BnB takes the visitor's name and number and saves an enquiry for you
- Commission guard: phone numbers, emails and WhatsApp links typed into sale or BnB listing text are refused when posting, flagged to the admin, and hidden from visitors
- Share links to any listing
- About page with how it works and a plain-language privacy note
- Installable on iPhone and Android (Add to Home screen), works offline for pages already seen, with home-screen shortcuts and a link-preview image for WhatsApp shares
- Star ratings and reviews on every listing, checked by the admin before they appear, with admin replies and a "Top rated" sort
- Owners can reply to reviews (no contact details allowed on sale and BnB listings)
- EMI calculator on sale listings; "What's nearby" (schools, hospitals, bus stops, stations, beaches) from OpenStreetMap
- Compare up to 3 listings side by side (price per sq ft / sq yd, size, facing, rating and more)
- Featured (paid) listings: shown first with a gold badge, set by the admin for 30 days
- Phone notifications for "Alert me" (Web Push), sent when the admin approves a matching listing
- Plot boundary drawn on the satellite map (shape and size only for sales; outline on the map for lease)
- Document checklist (sale deed, EC, passbook, FMB, LP, NALA...) with "checked by us" ticks from the admin; survey and LP numbers kept private for sales
- Area price guide (typical price per sq yd / sq ft / rent within 3 km), land units in sq yd, cents, guntas and acres
- Make an offer, and service requests: home loan help, advocate document check, rent agreement
- Deal tracker for the admin: stages, deal value, commission, notes; deals and commission on the dashboard
- Optional owner phone check by SMS code (OTP), "Phone verified" badge; recently viewed list
- Builder projects (builder, RERA project number, possession, units) with a "New projects only" filter
- More service requests: tenant police verification, packers and movers, property valuation, NRI help; video-call site visits
- Two-way ratings between tenants and owners after a rental arranged through the app: invite link, blind until both rate (or 14 days), admin approval, replies; owner summary on rent/lease listings, private shareable tenant profile
- Google-friendly page for every listing, a listing index and sitemap.xml, rebuilt every 6 hours by GitHub Actions (`scripts/build-pages.mjs`)
- Weekly encrypted database backup by GitHub Actions (`.github/workflows/backup.yml`)
- Admin "Post for an owner" with optional instant publishing; voice input for title and description
- Terms of use page; daily spam limits on enquiries, reviews and new listings
- "Getting there" on every listing: road distance and drive time from your location or a saved place (free OSRM routing), Google Earth 3D view, and Street View for rent and lease
- Admin **Setup & settings**: checklist with progress; Claude and Resend keys saved write-only from the app; business details (phone numbers, RERA, Instagram, featured price) override index.html; one-tap JSON backup; Google verification picked up by the listing pages job
- PG / hostel listings: boys, girls or co-living, price per bed per room type, vacant beds updated in one tap, food, AC and facilities; direct owner contact, no expiry; PG filters

**Owners**
- Structured details (type, BHK, size, facing, furnishing, approval...) and the price as a number; the app writes it out (₹14,000 / month, ₹78 Lakh)
- **Listings stay fresh**: house rent 15 days, house sale/lease 30 days, land sale/lease 60 days, BnB no limit; then the owner taps "Still available" or it leaves the map. "Mark as rented / sold" takes it off, and "Available again" puts it back
- View counts on each listing (views, contact taps, shares)
- Create an account, sign in, reset a forgotten password
- Post a property: details, location (GPS or tap on the map), up to 4 photos (resized automatically), and a **"Send your video on WhatsApp"** button for the video tour (with the listing ID filled in). A YouTube link also works.
- Optional (`videoUploads: true`): owners upload the video straight into Supabase storage instead (up to 1½ minutes and 50 MB, with upload progress)
- My listings: see status, read the reason if a listing was not approved, edit, delete

**Admin**
- **Dashboard**: visits per day, listing views, contact taps, chats, site visits, alerts, most viewed listings, top searches, listings by status
- Expiring and Closed tabs, with one-tap WhatsApp reminders to owners
- Site visits by day and alert requests in Enquiries; matching buyers shown on each new listing
- Review waiting listings with the owner's contact details, approve, or reject with a reason the owner sees
- Remove live listings from the map, and restore rejected ones
- Enquiries inbox: everyone who left their number with the assistant, with WhatsApp and Call buttons and a "handled" marker
- Paste the **Instagram reel** link into a listing from Review listings; it plays inside the listing for visitors
- Tick "Documents checked" when approving (or "Mark as Verified" later) to show the Verified badge
- A red count on **My account** shows how many listings and enquiries are waiting
- Optional **email alerts** for every new enquiry and every new or edited listing

## Setup

### 1. Settings in `index.html`
Open `index.html` and find the `CONFIG` block near the top of the script:

| Setting | What to put |
| --- | --- |
| `whatsappNumber` | Your business WhatsApp number, country code first, digits only, e.g. `919876543210`. **Required:** the main contact buttons do nothing without it. |
| `callNumber` | Number visitors call for sale and BnB listings. Falls back to `whatsappNumber` if empty. |
| `supabaseUrl`, `supabaseKey` | Your Supabase project URL and publishable (anon) key. Both are public by design. |
| `directContact` | Which listings show the owner's phone to visitors. Default: rent and lease (houses and land). |
| `instagramUrl` | Your Instagram profile link, shown as "Follow us on Instagram" on the About page. |
| `videoUploads` | `false` (default): owners WhatsApp you their video and you post it as a reel. `true`: owners upload the video into Supabase storage. |
| `reraNumber` | Your AP RERA agent registration number. Shown on sale and BnB listings and on the About page once filled in. |

### 2. Database (Supabase)
1. Supabase dashboard > **SQL Editor** > New query.
2. Paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It is safe to run again later.
3. Make yourself the admin (use the email you signed up with in the app):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com'
   on conflict do nothing;
   ```

What the SQL file enforces, whatever the app does:
- Sale and BnB listings show a map pin 200–350 m from the real spot. The real location is stored in hidden columns that only the owner and admins can read.
- Only admins can read enquiries; only the assistant (server side) can add them.
- Owner phone numbers are readable by visitors only for **live rent and lease** listings. Sale and BnB numbers are seen only by the owner and admins.
- Owners cannot approve their own listings. New listings and any owner edit go to "Waiting" until an admin approves.
- Owners can only edit or delete their own listings and photos.

The script removes all older access rules on the `listings`, `listing_contacts` and `admins` tables so that only these rules apply. If you previously added your own rules for the `photos` storage bucket, check them under **Storage > Policies**.

### 3. AI assistant
The assistant runs as a Supabase Edge Function (`supabase/functions/assistant/index.ts`) and uses Claude through the Anthropic API, so your API key stays on the server.

1. Get an API key at [console.anthropic.com](https://console.anthropic.com) (Settings > API keys) and add billing credit.
2. Supabase > **Edge Functions** > **Secrets**: add `ANTHROPIC_API_KEY` (your key) and `BUSINESS_PHONE` (e.g. `+917780602824`).
3. Supabase > **Edge Functions** > **Deploy a new function** > **Via Editor**. Name it `assistant`, paste the whole of `supabase/functions/assistant/index.ts`, and deploy.
4. Open the function's settings and turn **off** "Enforce JWT verification" (visitors are not signed in).
   - With the Supabase CLI instead: `supabase functions deploy assistant --no-verify-jwt` and `supabase secrets set ANTHROPIC_API_KEY=... BUSINESS_PHONE=...`.
5. Open the app and tap **Ask us**. Enquiries appear under **My account > Enquiries**.

Notes:
- If your Supabase project uses only the new publishable/secret keys, also add secrets `PUBLIC_KEY` (the publishable key) and `SECRET_KEY` (a secret key).
- Cost control: each visitor (by IP address) can send up to 80 messages a day (`DAILY_LIMIT` in the function). The model is set in `MODEL`; Claude Opus 5.5 is used by default with quick ("low effort") replies. If a safety check declines a reply, the API retries on a suitable model automatically.
- The assistant reads listings with the public key, so the database rules apply to it: it cannot see sale or BnB owner numbers or real locations even if a visitor tries to trick it.
- To switch the chat off, set `assistant: false` in `CONFIG`.
- **Email alerts (optional):** create a free account at [resend.com](https://resend.com), create an API key, and add secrets `RESEND_API_KEY` (the key), `ALERT_EMAIL` (the email you signed up to Resend with) and `APP_URL` (your app's address). Re-deploy the function after adding secrets.

### 4. Sign-in emails
In Supabase > **Authentication > URL Configuration**:
- Set **Site URL** to the address where the app is hosted.
- Add the same address under **Redirect URLs**, so password-reset and confirmation links come back to the app.

### 5. Host it
For GitHub Pages: repository **Settings > Pages**, deploy from the `main` branch, root folder. The app is then at `https://prasannakuma1.github.io/Lands-and-lords/`, which is already set in `og:image` and `og:url` for WhatsApp link previews. If you move to your own web address, update those two lines and the Supabase Site URL.

### Storage limits
Supabase's free plan allows 1 GB of storage in total, which is plenty for photos. Video tours are Instagram reels on your own account, so they use no storage. If you turn on `videoUploads`, each video can be up to 50 MB and the free plan holds roughly 20–30.

## Without Supabase
If `supabaseUrl` is empty, the app reads listings from a Google Sheet published as CSV (`sheetCsvUrl`), or shows sample listings when that is empty too. Owner accounts and posting need Supabase.

## Files
```
index.html              the page, styles and settings (CONFIG)
js/                     the app code; i18n-te.js and i18n-hi.js are the Telugu and Hindi texts
manifest.webmanifest    install-to-home-screen details
icons/                  app icons and the link-preview image
sw.js                   service worker (installable app, offline start)
supabase/schema.sql     database tables, access rules, photo and video storage, enquiries
SETUP.md                step-by-step setup guide
supabase/functions/assistant/index.ts   the AI assistant (Supabase Edge Function)
```
