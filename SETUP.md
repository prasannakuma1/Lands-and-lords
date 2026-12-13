# Lands n Lords: setup guide

A step-by-step guide with no coding. Do the parts in order. Each part says roughly how long it takes.
Use a laptop or desktop if you can; these dashboards are hard to use on a phone.

Your app's address will be: **https://prasannakuma1.github.io/Lands-and-lords/**

> **Already set up?** Most remaining setup is now done inside the app: sign in, tap **My account → Setup & settings**. It has a checklist with a green tick for each step done: Claude API key (chat), backup download, business details (phone numbers, RERA, Instagram, featured price), Google verification, listings, email alerts and the SMS phone check. You only need the Supabase and GitHub dashboards for the first-time install below.

---

## Part A. Put the app online (5 minutes)

1. Open **github.com/prasannakuma1/Lands-and-lords** and sign in.
2. Click **Settings** (top row of tabs), then **Pages** (left menu).
3. Under **Build and deployment**: Source = **Deploy from a branch**, Branch = **main**, folder = **/(root)**. Click **Save**.
4. Wait 2–3 minutes and refresh. It shows "Your site is live at https://prasannakuma1.github.io/Lands-and-lords/".

✅ Open that address on your phone. You should see the map.

---

## Part B. Set up the database (10 minutes)

1. Open **github.com/prasannakuma1/Lands-and-lords/blob/main/supabase/schema.sql**.
2. Click the **copy icon** ("Copy raw file") at the top right of the file.
3. Go to **supabase.com/dashboard**, sign in, and open your project (its address contains `gnntittzeamfejbhtvdo`).
4. Left menu: **SQL Editor** → **New query**. Paste (Ctrl+V) and click **Run**.
5. You should see **"Success. No rows returned"**. If it warns about "destructive operations", click **Run** again: that is expected (it replaces old access rules).

> Run this file again whenever it is updated in future. It is safe to run more than once.

---

## Part C. Sign-in settings (3 minutes)

1. Supabase left menu: **Authentication** → **URL Configuration**.
2. **Site URL**: `https://prasannakuma1.github.io/Lands-and-lords/` → **Save**.
3. **Redirect URLs** → **Add URL** → paste the same address → **Save**.

This makes "confirm your email" and "reset password" links open your app.

---

## Part D. Make yourself the admin (5 minutes)

1. Open your app → tap **+ Post property** → **Create a new account**. Use your own email.
2. Open the confirmation email and tap the link.
   - No email after 10 minutes? Supabase → **Authentication** → **Sign In / Providers** → **Email** → turn **off** "Confirm email" → Save, then sign up again.
3. Supabase → **SQL Editor** → **New query**. Paste this, **put your email in place of you@example.com**, and click **Run**:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com'
   on conflict do nothing;
   ```
4. In the app: **My account** → **Sign out**, then sign in again.

✅ **My account** now shows **Review listings** and **Enquiries**.

---

## Part E. Switch on the AI assistant (20 minutes)

**E1. Get a Claude API key**
1. Go to **console.anthropic.com** and create an account.
2. **Settings** → **Billing**: add some credit (pay as you go; start small).
3. **Settings** → **API Keys** → **Create Key**, name it `lands-n-lords`.
4. Copy the key (starts with `sk-ant-`). It is shown only once.
   **Never** put this key in `index.html` or send it to anyone. It goes only into Supabase.

**E2. Give the key to Supabase**
1. Supabase → **Edge Functions** → **Secrets**.
2. Add: Name `ANTHROPIC_API_KEY`, Value = your key → **Save**.
3. Add: Name `BUSINESS_PHONE`, Value `+917780602824` → **Save**.
4. Add: Name `APP_URL`, Value `https://prasannakuma1.github.io/Lands-and-lords/` → **Save**.

**E3. Create the assistant**
1. Open **github.com/prasannakuma1/Lands-and-lords/blob/main/supabase/functions/assistant/index.ts** and click the **copy icon**.
2. Supabase → **Edge Functions** → **Functions** → **Deploy a new function** → **Via Editor**.
3. Delete the sample code, paste yours, set the name to exactly **`assistant`**, click **Deploy function**.
4. **Important:** open the `assistant` function, find **"Enforce JWT Verification"** (Details or Settings tab), switch it **off**, and save. Without this the chat does not work for visitors.

✅ In the app tap **Ask us** and type "Any houses for rent?". A reply should come in a few seconds.

---

## Part F. Email alerts for new leads and listings (10 minutes, recommended)

Without this you only see new enquiries when you open the app (the red number on **My account**).

1. Go to **resend.com** and create a free account **with the email where you want alerts**.
2. **API Keys** → **Create API Key** → copy it (starts with `re_`).
3. Supabase → **Edge Functions** → **Secrets**, add:
   - `RESEND_API_KEY` = the key
   - `ALERT_EMAIL` = the same email you signed up to Resend with
4. Supabase → **Edge Functions** → `assistant` → re-deploy it (open it, then **Deploy** again) so it picks up the new secrets.

✅ Test: in the chat, ask for a site visit and give a name and number. You should get an email titled "New enquiry".

---

## Part G. Test everything (10 minutes)

On your phone:
1. **Post** a test house **for sale**: fill the form, **record a short video**, add a photo, set the location, send.
2. **Approve it**: My account → Review listings → tick **Documents checked** → **Approve**.
3. Find it on the map: it has a dashed "approximate area" circle, **Verified** and **▶ Video tour** badges, and only *your* WhatsApp/Call buttons.
4. Tap **Chat now**, ask a question, then ask for a site visit with a name and number. Check **My account → Enquiries**.
5. Delete the test listing: My account → My listings → Delete (tap twice).

If anything fails, take a screenshot and share it.

---

## Part H. Your daily routine

**The red number on "My account"** = listings waiting for approval + new enquiries.

**Every day**
1. **Review listings → Waiting**: check details, photos, video. Tick **Documents checked** only after you have seen the documents. **Approve** or **Reject** with a reason. If a card shows "🔔 N people asked…", tap **WhatsApp** to tell those buyers straight away.
2. **Enquiries**: four tabs.
   - **New**: people who left their number in the chat.
   - **Site visits**: bookings grouped by day; call to confirm.
   - **Alerts**: buyers waiting for a property that matches.
   - **Handled**: done.
   Tap **Mark handled** when finished.
3. **Review listings → Expiring**: listings that leave the map within 3 days. Tap **Ask owner** to WhatsApp the owner, then **Still available** (keeps it live) or **Mark as rented/sold**.

**BnB stays (works like Airbnb)**
- Guests see **Available now** or **Occupied until (date, time)**, pick dates on a calendar (booked nights are crossed out) and tap **Request to book**. Check-in is from 2 PM, check-out by 11 AM.
- Requests appear in **Enquiries → BnB bookings**. Check with the host, then tap **Confirm & block dates**: those nights show as occupied straight away.
- Owners (and you) can also mark occupied dates themselves: **My listings → Availability** (or **Review listings → Live → Availability**).
- Free stays are shown first; occupied ones look faded on the map.

**Reviews** (the red number includes reviews waiting for you)
- Visitors give 1–5 stars and a comment from any listing. Nothing appears until you check it.
- **My account → Reviews → Waiting**: tap **Publish** or **Reject**. You can type a reply first (for example, "Sorry, the AC is now repaired"); it shows under the review as "Reply from Lands n Lords".
- Reject fake reviews, abuse and anything that shows a phone number or exact address. Tap **Call** to check a review with the person who wrote it (their number is visible only to you).
- Listings with good reviews show ★ on the map list and can be sorted by **Top rated**.

**Featured listings (extra income)**
- Owners tap **Get featured** in My listings; it opens a WhatsApp chat with you.
- After they pay, open **Review listings → Live** and tap **Feature for 30 days** on that listing. It shows first in lists, with a gold **★ Featured** badge and a gold ring on the map. It stops by itself after 30 days (or tap **Stop featuring**).
- To show your price on the owner's button, set `featuredPrice: "₹499"` in `index.html` (see "How to change a setting").

**Phone notifications**
- Visitors tap **Alert me** (bottom of the list) and keep **"Also send a notification to this phone"** ticked. On iPhone this works only after they install the app.
- When you **Approve** a listing, every phone with a matching alert gets a notification straight away. Nothing to set up: it uses the assistant function.
- People who also leave a name and number still appear in **Enquiries → Alerts** for a WhatsApp follow-up.

**Owners answer reviews**: owners see **Reviews (n)** in My listings and can post a reply under each published review. For sale and BnB listings the app refuses replies containing phone numbers, emails or links, so owners stay private.

**Talk to a person**: the chat has a **Talk to a person on WhatsApp** button. It opens WhatsApp to your business number with the listing and the visitor's questions already typed, so you can carry on from where the assistant stopped.

**Land listings: documents and plot outline**
- Owners tick which documents they have (sale deed, EC, pattadar passbook, FMB sketch, LP approval, NALA, tax receipts...) and can draw the plot's corners on the satellite map. They also give the survey number and LP number, which only you see for sales.
- In **Review listings**, tick each document only after you have seen the original, then **Save document checks**. Visitors see "✓ Checked by Lands n Lords" next to it. If the owner edits the listing, the ticks are cleared for you to check again.
- For sales, visitors see only the plot's shape and size, never where it is. For lease land, the outline shows on the map.

**Deal tracker (your income)**
- Every enquiry, offer, site visit and service request has **Track this deal**: move it through New lead → Contacted → Site visit done → Negotiating → Deal done (or Lost), with the deal value, your commission and notes.
- **Enquiries → Deals** shows deals in progress and your commission this month and in total; **Dashboard** shows deals done and commission earned for the period.
- **Offers** ("Make an offer" on sale listings) and **service requests** (home loan help, advocate document check, rent agreement) arrive in **Enquiries → New**. These services are leads for partners you choose (a bank or loan agent, an advocate, a stamp-paper vendor): agree a referral fee with them.

**Builder projects**: builders post like owners: House → For sale → tick **"This is a new project by a builder"** and give the builder name, RERA project number, possession date and units, with floor plans as photos. Visitors see a **🏗 New project** badge and can filter **New projects only**. Check the RERA number on rera.ap.gov.in before approving.

**More services (leads)**: tenant police verification, packers and movers, property valuation and NRI help also arrive in **Enquiries → New**. Site visits marked **video call** are for buyers living abroad or far away: do the visit on a WhatsApp video call.

**Ratings between tenants and owners (rent and lease)**
1. When a rental is done, open the lead in **Enquiries**, set **Track this deal → Deal done**, then tap **Set up ratings for this rental**.
2. Tap **WhatsApp the tenant** (sends them a one-time link) and **WhatsApp the owner**. The tenant creates a free account from the link; the owner rates from **My account → Ratings**.
3. Ratings arrive in **Reviews → Tenants & owners**. Publish fair ones; reject abuse or anything about private life. A rating shows only after both have rated, or 14 days after it was given.
4. Owners' ratings show on their rent and lease listings. Tenants' ratings are private: a tenant shares their profile link, and it is added automatically when they WhatsApp an owner from a rent listing.
5. If someone says a rating is wrong, check with both sides; you can reject it later in Supabase if needed.

**Posting for owners**: **My account → Post for an owner**. Put the owner's name and phone; tick **Publish straight away** if you have already checked it. The 🎤 button on the title and description lets you (or owners) speak instead of typing, in English, Telugu or Hindi (Chrome on Android works best).

**Terms of use**: the app has Terms of use (About → Terms of use; linked when people sign up and post). They are a draft written for you: **have your advocate read and adjust them**, especially section 3 on your fee.

**PGs and hostels**: owners post under Houses → **PG / Hostel**: boys, girls or co-living, price per bed for each room type, beds free, food, AC, facilities, gate time, deposit and notice. Visitors contact the owner directly (no commission). PG listings never expire; owners update **Beds free now** in My listings with one tap (no re-approval), and full PGs show "Full now" and move to the bottom. You can update beds too, from Review listings → Live.

**For visitors** (nothing for you to do): sale listings have an **EMI calculator**, every listing has **What's nearby** (schools, hospitals, bus stops, railway stations, beaches, from OpenStreetMap), and **Compare** puts up to 3 properties side by side.

**Every week**: open **Dashboard**. It shows visits, views, contact taps, the most viewed listings and **what people search for**. Areas people search where you have few listings are where to find new owners.

**How long listings stay live** (then the owner must tap "Still available"):
- House for rent: 15 days
- House for sale or lease: 30 days
- Land for sale or lease: 60 days
- BnB stays: no limit (they stay live until the owner taps "Stop listing")

When a sold or rented property becomes free again, the owner taps **Available again** in My listings and it goes straight back on the map.

**Video tours via your Instagram** (owners send you their video on WhatsApp; the app shows them a button for this):
1. Save the owner's video from WhatsApp and post it as a **reel** on your business Instagram. Your account must be **public** so the reel can play inside the app.
2. In the caption, write the listing ID (e.g. HS-48213) and "Ask us on the Lands n Lords app". For sale and BnB, don't show the house number, the owner's face or name boards.
3. On the reel, tap **⋯** (or the share arrow), then **Copy link**.
4. In the app: **My account** → **Review listings** → find the listing → paste into **Instagram reel** → **Save reel** (or just **Approve**; the reel is saved with it).

- **Red number on "My account"**: listings waiting for approval plus new enquiries.
- **Review listings**: check the details, video and photos. Tick **Documents checked** only after you have actually seen the documents (title deed, EC, layout approval). Approve, or Reject with a reason the owner will see.
- **Enquiries**: call or WhatsApp each person, then tap **Mark handled**.
- When an owner edits a listing, it comes back to **Waiting** for you to approve again.

---

## Part I. Before you announce the app publicly

**Legal and business**
- [ ] Register as an agent with **AP RERA** (rera.ap.gov.in → Agent registration).
- [ ] Put your RERA number in the app (see "How to change a setting" below): `reraNumber: "your number"`.
- [ ] Get an advocate to draft a **seller commission agreement** and a **site-visit register**.
- [ ] Load **30–50 real listings** before you advertise.

**Settings**
- [ ] Your Instagram profile link in `index.html`: `instagramUrl: "https://www.instagram.com/yourpage/"` (shows a "Follow us on Instagram" button on the About page).
- [ ] Replace the temporary number with the business number: in `index.html` change `whatsappNumber` (digits only, e.g. `919876543210`) and `callNumber` (e.g. `+919876543210`). Also update the `BUSINESS_PHONE` secret in Supabase.
- [ ] Sign-up emails for many owners: Supabase's built-in email sends only a few per hour. Connect a free email service (e.g. Brevo) in Supabase → **Authentication** → **Emails** → **SMTP settings**.
- [ ] Keep Supabase awake: free projects pause after about a week with no visits. Open the app regularly, or move to the Pro plan once you're live.
- [ ] Video tours live on your Instagram, so they use no Supabase storage. (If you ever set `videoUploads: true`, owners upload videos into Supabase instead; the free plan holds about 20–30.)
- [ ] Keep some credit in your Anthropic account for the assistant.

---

## How to change a setting (no coding)

1. Open **github.com/prasannakuma1/Lands-and-lords/blob/main/index.html**.
2. Click the **pencil icon** (Edit this file).
3. Press **Ctrl+F** and search for the setting name, e.g. `reraNumber`.
4. Change only the text between the quotes, e.g. `reraNumber: "A/VSP/2026/000123",`
5. Click **Commit changes…** → **Commit changes**. The live app updates in 2–3 minutes.

---

## Your own web address (optional, about ₹800 a year)

A name like **landsnlords.in** looks more trustworthy than github.io.

1. Buy the domain from a registrar (for example GoDaddy, Hostinger, Namecheap or BigRock).
2. In the registrar's **DNS settings**, add these records:
   - Four **A** records for `@` pointing to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`.
   - One **CNAME** record for `www` pointing to `prasannakuma1.github.io`.
3. GitHub → repository → **Settings → Pages → Custom domain**: type `landsnlords.in` → **Save**. After a few minutes tick **Enforce HTTPS**.
4. Supabase → **Authentication → URL Configuration**: change the Site URL and add a Redirect URL with the new address. Update the `APP_URL` secret.
5. Ask Claude to update the share-preview address (`og:image`, `og:url`) in `index.html`. Everything else (links, sharing, install, notifications) already works on any address.

> Before you buy, search the name on the registrar's site to check it is free. Short `.in` or `.com` names are best; avoid hyphens.

DNS changes can take up to a day to work everywhere.

## Phone app (iPhone and Android)

**Today, with no app store:** the app installs straight from the website.
- **Android (Chrome):** open the app → ⚙ → **Install app on this phone** → **Install**. Chrome also offers it automatically after a couple of visits.
- **iPhone (Safari):** open the app → Share button → **Add to Home Screen** → **Add**. (⚙ → Install app shows these steps.)
It then opens full screen with its own icon, loads fast and still opens without internet (live listings need internet).

**Later, in the Play Store (about ₹2,100 once):**
1. Buy your own web address first (section above); the Play Store link needs it.
2. Create a Google Play developer account (play.google.com/console, US$25 once).
3. Go to **pwabuilder.com**, type your web address, click **Package for stores → Android**. It makes the app file and a small `assetlinks.json` file.
4. Ask Claude to add `assetlinks.json` to the repository, then upload the app file in Play Console. Google reviews it in a few days.

**Later, in the Apple App Store (about ₹8,300 per year):**
1. Join the Apple Developer Program (developer.apple.com, US$99 a year).
2. On **pwabuilder.com** choose **iOS**; building needs a Mac with Xcode (or a paid cloud build service).
3. Apple is stricter: the app must feel like an app, not just a website. Reviews, BnB booking, alerts and offline support help.

Do the Play Store first: most of your users in Visakhapatnam will be on Android.

## Phone check for owners (optional, small cost per SMS)

Owners can confirm their phone number with a 6-digit SMS code before posting. Listings from them show a **📱 Phone verified** badge, and you see it in Review listings. It is off until you set it up:
1. Create an account with an SMS provider that Supabase supports, for example **Twilio** (Twilio Verify) or **MessageBird**. Sending SMS to Indian numbers needs DLT registration (sender ID and message template); the provider guides you. Expect roughly ₹0.25–1 per SMS.
2. Supabase → **Authentication** → **Sign In / Providers** → **Phone** → switch it on, choose the provider and paste its keys → **Save**.
3. In `index.html` set `phoneOtp: true` (see "How to change a setting").

## Get found on Google (15 minutes, once)

Every 6 hours GitHub automatically makes a simple page for each live listing (`p/HR-12345.html`), a list of all listings (`p/`) and a `sitemap.xml`. Phone numbers are never put on these pages. To tell Google about them:
1. Go to **search.google.com/search-console** and sign in with your Google account.
2. **Add property** → **URL prefix** → paste `https://prasannakuma1.github.io/Lands-and-lords/` → **Continue**.
3. Choose the **HTML tag** method, copy the `<meta name="google-site-verification" ...>` line and send it to Claude to add to `index.html` (or add it yourself just below `<meta charset="utf-8">`). Then click **Verify**.
4. Left menu **Sitemaps** → type `sitemap.xml` → **Submit**.

Google usually starts showing pages within 1–4 weeks. To refresh the pages straight away after approving listings: GitHub → **Actions** → **Listing pages for Google** → **Run workflow**.

## Weekly backup (10 minutes, once)

Every Sunday night GitHub saves an encrypted copy of your database (listings, owners' contacts, enquiries, reviews, ratings and accounts; not photos). It needs two secrets:
1. **The database address:** Supabase → **Connect** (top of the project) → **Session pooler** → copy the URI. Replace `[YOUR-PASSWORD]` with your database password (Supabase → Project Settings → Database → Reset database password if you don't know it).
2. **A backup passphrase:** make up a long phrase (e.g. four random words) and **write it down somewhere safe**. Without it the backups cannot be opened; nobody can recover it.
3. GitHub → repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**: name `SUPABASE_DB_URL` with the address, then `BACKUP_PASSPHRASE` with the passphrase.
4. Test it: **Actions** → **Weekly database backup** → **Run workflow**. After 2–3 minutes a green tick appears; the file is under that run → **Artifacts** (kept 90 days).

**To restore** (ask Claude or a developer to help): download the artifact, then `gpg -d landsnlords-backup-DATE.tar.gz.gpg | tar -xz`, and load `accounts-DATE.sql` then `public-DATE.sql` into a Supabase project with `psql`. A message "schema public already exists" is normal.

Supabase's paid plan (about US$25 a month) also keeps daily backups and photos; consider it once the business grows.

## Spam limits (automatic)

To stop anyone flooding you: at most 10 enquiries per phone number per day, one review per phone per listing (3 a day), and 10 new listings per owner account per day. Your own admin posting has no limit. The assistant's chat leads are not limited.

## Languages

The app works in **English, Telugu and Hindi**. Visitors switch with the ⚙ button at the top. The app also starts in Telugu or Hindi automatically when the phone is set to that language. The translations are in `js/i18n-te.js` and `js/i18n-hi.js`: have a native speaker read them once, and correct any line on GitHub (pencil icon) by changing only the text on the right.

## When there's an update from Claude

1. Open the pull request link you are given and click **Merge pull request** → **Confirm merge**.
2. If `supabase/schema.sql` changed: repeat **Part B**.
3. If `supabase/functions/assistant/index.ts` changed: repeat **Part E3** (paste the new code into the existing `assistant` function and deploy).

---

## If something goes wrong

| Problem | Fix |
| --- | --- |
| Chat says "Sorry, I can't answer right now" | Part E3 step 4 (JWT off); check secret names are spelled exactly; check Anthropic credit |
| "Could not load enquiries" or video upload fails | Run Part B again |
| Sign-up email never arrives | Part D step 2 tip, or set up SMTP (Part I) |
| Map shows no listings | Listings appear only after you approve them |
| A reel shows a blank box | Your Instagram account must be public, and the link must be a reel or post link (Copy link from the reel) |
