# App Store Launch Prep

> Concrete submission checklist and guide for getting **Tectonic** (working title)
> onto the Apple App Store. Pairs with [`docs/backlog.md`](backlog.md) Phase 5.
>
> **Status:** Pre-submission, but much further along than the first draft assumed.
> The iOS shell is scaffolded and **build 21 is on TestFlight**; the paywall is built
> and wired. What remains is Apple-account work, assets, and the privacy artifacts.
> Sections 3 onward are still plan, not record.
>
> **Last updated:** 2026-12-04

This guide is built from the App Store skills listed in §8. They used to live in this
repo under `.claude/skills/`; they were moved to `~/.claude/skills/` on 2026-06-05
(commit `6f5b8f5`) and are now available in every project, so the in-repo path no longer
exists. Read them for depth; this document is the project-specific application of them.

---

## 0. Where the app stands today (audit baseline)

*Re-audited 2026-08-23. The original 2026-05-16 baseline described a web-only app with
no backend and no native shell; all of that has since changed, so the whole section was
rewritten. Where a claim below contradicts an older paragraph further down this
document, this section wins.*

- **Platform:** Vite 8 + React 19 + TypeScript, wrapped by **Capacitor 8** (SPM-based,
  no CocoaPods). `ios/App/App.xcodeproj` exists, bundle id
  **`com.jhoglund.tectonic`**, marketing version **1.0**, build **21**, App Store
  Connect Apple ID **6772733743**. Build 21 was uploaded to TestFlight on 2027-01-02,
  with the redrawn hints: one meaning per colour, numbered steps and ruled-out numbers (ADR-0035). Upload path: `npm run sync:ios`, then `xcodebuild` archive and
  export with `ios/ExportOptions.plist`, then `xcrun altool --upload-app` with the App
  Store Connect API key, which does not expire the way the cached Xcode account does. Web also deploys to GitHub Pages on
  every push to `main`.
- **Backend:** a **Cloudflare Worker + KV** (`tectonic-sync`) syncing one player-profile
  blob ([ADR-0020](decisions/ADR-0020-sync-off-supabase-cloudflare-worker.md),
  [`docs/backend-sync.md`](backend-sync.md)). **This changes the privacy story, see
  §1.** Supabase, and the account/auth layer that briefly existed on it, are gone.
- **Accounts / auth:** none, and none surfaced. Identity is stubbed to one fixed local
  user; there is no sign-in screen, no login wall, and no demo account for a reviewer to
  need. Good for review, but *not* the same as "data never leaves the device".
- **Analytics:** Mimir, wired but dormant. The SDK `<script>` is injected by
  `vite.config.ts` *only* when `VITE_MIMIR_*` are all set. Unset in production today, so
  the shipped build carries zero analytics and no third-party scripts.
- **Monetization:** the paywall is **built and wired** (`PaywallProvider` mounts it
  app-wide). Two gates are live: contradiction-chain hints and the technique-mastery
  histogram. **StoreKit is not wired**: Continue currently funnels to the local voucher
  redeem flow ([`docs/vouchers.md`](vouchers.md)), which needs no Apple account. Real IAP
  is backlog item 17, blocked on Apple Developer enrolment.
  - **Guideline 3.1.1 note:** premium features are gated and the only unlock path is a
    voucher code, not an in-app purchase. That is acceptable *because* nothing is sold
    in-app today. The moment StoreKit lands, the description and the gating must agree.
- **Settings:** How to Play + About. The one-paragraph stub the first audit flagged as a
  guideline-2.1 dead end is gone.
- **Placeholder content:** `README.md` is project-specific, not the stock Vite template.
  The app name is **Tectonic Legend** ([ADR-0006](decisions/ADR-0006-app-name.md),
  Accepted); `<title>` and the in-app wordmark match.
- **Tests:** **85 passing** across 8 files (engine + progression + vouchers + sync).
  `npm run typecheck` and `npm run build` are clean.
- **Lint is currently failing** (58 errors in `src/`, more in `prototypes/`) after the
  house biome config tightened in June. Not a submission blocker, but see
  [`docs/backlog.md`](backlog.md) Now.
- **Not yet created:** `ios/App/App/PrivacyInfo.xcprivacy`. §1.2 below is still a
  template, not a checked-in file.

---

## 1. Privacy

The app's privacy posture is genuinely simple, which is an asset. Declare it
**honestly and minimally** — over-declaring triggers "your labels don't match
your behaviour" rejections just as under-declaring does.

### 1.1 What the app actually collects

| Data | When | Notes |
|------|------|-------|
| Puzzle play events (`puzzle_started`, `puzzle_solved`, `hint_used`, `puzzle_shared`, `tutorial_completed/skipped`, `stage_reached`) | Only if Mimir is configured for the production build | `src/lib/analytics.ts` |
| Pageviews + click/form autocapture | Same — Mimir SDK default | Mimir README "Autocapture" |
| `anonymous_id`, `session_id` (client-generated UUIDs) | Same | Not tied to a person |
| User-agent, language, viewport, device platform, app version | Same | Standard SDK context |
| Player profile, stats, settings, in-progress game | Always | Local-first in `localStorage`, **and mirrored off-device** to the Cloudflare Worker + KV when `VITE_SYNC_URL` / `VITE_SYNC_SECRET` are set in the build. **They are set in the shipped iOS build**, so this data does leave the device. See the note below. |

**Not collected, ever:** name, email, contacts, photos, location, IP-based
geolocation (Mimir does not store raw IPs), canvas/WebGL/font fingerprinting,
cross-site identifiers, advertising identifiers. The app does **not** call
`mimir.identify()`, so no `user_id` / "User ID" data type applies. Source:
Mimir README "Privacy posture" and "App Store nutrition labels" note.

### 1.1a Profile sync changes the answer (added 2026-08-23)

The original draft of this document declared that **all** gameplay data stays on the
device. Since [ADR-0020](decisions/ADR-0020-sync-off-supabase-cloudflare-worker.md) that
is no longer true, and the declaration has to change with it.

What actually leaves the device: the `PlayerProfile` blob: stage, technique-mastery
counters, solve history and times, streaks, settings, premium entitlement. It is `PUT`
to `https://tectonic-sync.jhoglund.workers.dev/profile` and stored under a single KV key.

What does **not** leave: nothing else. There is no name, no email, no account, no device
identifier in the blob. The Worker sees the bearer token and the blob, nothing more.

**How to declare it.** The honest App Store data type is **Other Data** (or **Usage
Data → Other Usage Data**), **not linked to identity**, **not used for tracking**,
purpose **App Functionality**. It is not "User Content" (nothing authored) and not
"Identifiers" (nothing identifying). Because the profile is stored under one fixed key
with no per-user identity, there is genuinely nothing tying it to a person.

**The simpler option, worth considering.** Sync is env-gated and fully graceful. Building
the submission IPA with `VITE_SYNC_URL` / `VITE_SYNC_SECRET` **unset** makes the app
local-only again and restores the "Data Not Collected" story end to end. Jonas loses
cross-device sync for his own play. Given that sync exists to serve exactly one user
today, shipping the store build without it is a defensible simplification, so **decide
this before the first submission**, because the labels must match the binary.

**Also affected:** ADR-0020 ships the bearer secret inside the client bundle. That is
fine for a single-user blob, but anyone who unpacks the IPA can read and overwrite the
profile. Not a review blocker; worth knowing before the app is public.

**Decision point for Jonas:** ship v1 with Mimir **on** or **off** in production.

- **Off** (no `VITE_MIMIR_*` set in the deploy): the simplest privacy story —
  "Data Not Collected" on every category. Mimir is local-only (`mimir.test`)
  today, so this is the *current* default until Mimir is publicly hosted
  (backlog item 20).
- **On:** requires hosting Mimir at a public HTTPS URL first, then the labels
  and manifest below. Recommended for soft launch since retention metrics are
  the whole point of the soft launch (`PRD.md` §10).

The rest of §1 assumes **Mimir on**. If shipping with it off, declare "Data Not
Collected" everywhere and skip the data-type entries in the manifest.

### 1.2 `PrivacyInfo.xcprivacy` (privacy manifest)

Capacitor produces a native iOS app, so a privacy manifest is required. Place it
in the iOS app target's resources (`ios/App/App/PrivacyInfo.xcprivacy`). Two
things go in it: declared data collection, and Required-Reason API usage.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <!-- The app does NOT track in the App Tracking Transparency sense:
         no cross-app/cross-site linking, no data broker sharing,
         no advertising identifiers. -->
    <key>NSPrivacyTracking</key>
    <false/>
    <key>NSPrivacyTrackingDomains</key>
    <array/>

    <!-- Data collected. Only include this block if Mimir is enabled
         in the production build. With Mimir off, leave the array empty. -->
    <key>NSPrivacyCollectedDataTypes</key>
    <array>
        <dict>
            <key>NSPrivacyCollectedDataType</key>
            <string>NSPrivacyCollectedDataTypeProductInteraction</string>
            <key>NSPrivacyCollectedDataTypeLinked</key>
            <false/>
            <key>NSPrivacyCollectedDataTypeTracking</key>
            <false/>
            <key>NSPrivacyCollectedDataTypePurposes</key>
            <array>
                <string>NSPrivacyCollectedDataTypePurposeAnalytics</string>
            </array>
        </dict>
    </array>

    <!-- Required-Reason APIs. Capacitor + WKWebView read UserDefaults
         for app state; the WebView's localStorage persistence touches
         file-timestamp APIs. Declare both with the standard reasons.
         Verify against the final Capacitor plugin set before submitting. -->
    <key>NSPrivacyAccessedAPITypes</key>
    <array>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>CA92.1</string></array>
        </dict>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>C617.1</string></array>
        </dict>
    </array>
</dict>
</plist>
```

Notes:

- `NSPrivacyCollectedDataTypeProductInteraction` is the App Store data type that
  matches Mimir's "Usage Data — Product Interaction" (confirmed by Mimir's own
  README note). It is **not linked** to identity and **not used for tracking** —
  the UUIDs are anonymous and never joined to a real person.
- Capacitor's own SDK and plugins ship their own privacy manifests. The iOS project
  now exists, so this is verifiable rather than hypothetical: build it and let Xcode's
  privacy report aggregate them, then reconcile the top-level manifest with what it
  shows. Do not hand-guess the Required-Reason list. The current plugin set is
  `@capacitor/core`, `@capacitor/ios` and `@capacitor/status-bar`.
- **Profile sync adds a collected data type, not a Required-Reason API** (§1.1a). A
  plain `fetch()` to the Worker needs no `NSPrivacyAccessedAPITypes` entry, but with
  sync enabled the manifest needs an `NSPrivacyCollectedDataTypeOtherDataTypes` entry,
  not linked, not tracking, purpose App Functionality.
- `NSPrivacyTracking` stays `false` and `NSPrivacyTrackingDomains` stays empty either
  way. The Worker is first-party and does no cross-app linking.
- With Mimir **off and sync off**, `NSPrivacyCollectedDataTypes` is an empty array,
  the simplest possible manifest, and still available if the submission build drops
  sync (§1.1a).
- **This file does not exist yet.** `ios/App/App/PrivacyInfo.xcprivacy` must be created
  and added to the app target's resources before submission.

### 1.3 App Store Connect privacy "nutrition labels"

In App Store Connect → App Privacy, answer the questionnaire to match §1.1.

**With Mimir on:**

| Question | Answer |
|----------|--------|
| Usage Data → Product Interaction — collected? | **Yes** |
| — Linked to the user's identity? | **No** |
| — Used for tracking? | **No** |
| — Purpose | **Analytics** |
| Other Data, collected? | **Yes**, if the build has sync enabled (§1.1a). Not linked, not tracking, purpose App Functionality |
| All other categories (Contact Info, Health, Financial, Location, Identifiers, Browsing, Diagnostics, etc.) | **Not Collected** |

Diagnostics/Crash Data: only declare it if you add a crash SDK (none today —
Apple's own Xcode Organizer crash collection does not need a label).

**With Mimir off:** every analytics category is **Data Not Collected**. This is the
current honest answer until Mimir is publicly hosted. **But it only reaches "Data Not
Collected" across the board if profile sync is also disabled in the submission build**
(§1.1a). With sync on and Mimir off, the single declaration is Other Data / App
Functionality.

### 1.4 Privacy policy URL (required regardless)

Apple requires a reachable privacy policy URL for **every** app, even one that
collects nothing. It must be a real public HTTPS page (not a Google Drive link,
not `localhost`).

- Host it on the brand domain once the name is picked (ADR-0006), e.g.
  `https://<brand>.app/privacy`.
- Content must state: whether usage analytics is collected and via what
  (self-hosted Mimir, anonymous, no third parties); **where gameplay/profile data
  lives**: on-device, plus the Cloudflare Worker + KV mirror if the shipped build has
  sync enabled (§1.1a); that no personal data, location, or contacts are taken; that
  there is no account; and a contact email. **Do not claim "nothing leaves your
  device" unless the submitted build genuinely has sync off**. That exact sentence was
  in this document's first draft and is now false for the TestFlight build.
- A short, plain-English page is fine — match the policy to the genuinely thin
  data practice. Do not paste a generic boilerplate that claims data practices
  the app does not have; mismatches get flagged under Guideline 5.1.

---

## 2. Metadata

App name is being decided separately (ADR-0006) — every name field below is a
**`<BRAND>` placeholder**. Fill them in once the brand is chosen.

### 2.1 Name, subtitle, category, rating

| Field | Value | Limit / notes |
|-------|-------|---------------|
| **App name** | `<BRAND>` | ≤ 30 chars, must be unique on the App Store. ADR-0006 favours a distinctive brand, not "Tectonic" (Keesing owns that search result). |
| **Subtitle** | `Tectonic & Suguru Puzzles` | ≤ 30 chars (this string is exactly 25). Carries the genre keywords for ASO without committing the brand. Per ADR-0006. |
| **Primary category** | **Games → Puzzle** | The natural home; this is where Sudoku-adjacent logic games rank. |
| **Secondary category** | **Games → Board** *or* **Education** | Board reinforces the logic-game shelf; Education leans on the "teaches you to solve" differentiator (`PRD.md` §1). Pick one; Board is the safer discovery bet. |
| **Age rating** | **4+** | No objectionable content; see §2.5. |
| **Price** | **Free** | Freemium — free download, IAP for premium (`PRD.md` §6). |

### 2.2 Promotional text (≤ 170 chars, updatable without review)

> Learn the logic, not just the levels. A guided journey from your first puzzle
> to contradiction chains — with a hint engine that teaches every move.

### 2.3 Description draft (≤ 4000 chars)

```
<BRAND> is a Tectonic puzzle game that teaches you to solve.

Most logic-puzzle apps just ship difficulty levels and leave you to sink
or swim. <BRAND> is built around a guided journey: you start with your
first cage and naked singles, and you earn your way up to forced moves,
pair eliminations, and full contradiction chains. The hint engine doesn't
just give answers — it explains the deduction, so the technique sticks.

Tectonic (also called Suguru) is a number-placement puzzle. Fill every
cage with 1 to N. No repeated value can touch — not in a cage, not even
diagonally. Simple rules, deep logic.

A JOURNEY, NOT A DIFFICULTY MENU
- Five stages, from Newcomer to Master — progress is a record of what
  you've learned, and every difficulty is always playable.
- Hand-built tutorial puzzles introduce each new technique.
- Celebration moments when a technique finally clicks.

A HINT ENGINE THAT TEACHES
- Every hint names the technique it used: naked single, hidden single,
  forced move, pair elimination, contradiction chain.
- Step through a contradiction chain one move at a time.
- Validate your grid on demand — no nagging red errors while you think.

TRACK YOUR GROWTH
- Best solve times and a solve-time distribution per difficulty.
- Technique mastery — see which techniques you've truly internalised.
- Gentle streaks: a break is never punished, just a "resume where you
  left off".

PLAYS YOUR WAY
- A fresh daily puzzle every day.
- Share a spoiler-free, colour-coded solve summary.
- Light and dark themes. Built mobile-first.
- No account, no sign-in required.

<BRAND> Premium unlocks Hard and Expert difficulty, unlimited advanced
hints, contradiction-chain hints, the technique-mastery stats, and the
daily-puzzle archive. Available as a subscription, with a free tier
that's a complete game on its own.
```

Tighten the closing paragraph once ADR-0007 (free/premium split) and ADR-0008
(subscription vs lifetime) are resolved — the description must describe the
*actual* shipped gating, or it fails Guideline 2.3.

### 2.4 Keyword string (≤ 100 chars, comma-separated, no spaces)

Do not repeat the app name (auto-indexed). Do not use competitor names
("Keesing", "Nikoli"). Singular forms — the store stems plurals. Draft:

```
tectonic,suguru,logic puzzle,number puzzle,brain,sudoku alternative,daily puzzle,cage,deduction
```

That is 96 characters. Run it through the ASO skill's `keyword_analyzer.py` and
`aso_scorer.py` once the brand is set; iterate after soft-launch search data.

### 2.5 Age-rating questionnaire

Answer the (post-January-2026 updated) questionnaire honestly. For a number
puzzle every content axis is **None** — no violence, no sexual content, no
profanity, no horror, no alcohol/drugs/tobacco references, **no simulated
gambling**, no contests. The IAP subscription does **not** count as gambling.
Result: **4+**.

Note: Apple required updated age-rating answers by 2026-01-31 to avoid
submission interruption — when the App Store Connect record is created, just
complete the current questionnaire in full.

### 2.6 Support & marketing URLs

- **Support URL** (required, must be live): `https://<brand>.app/support` — a
  page with a How-to-play primer, an FAQ, and a contact email. Can be a single
  static page.
- **Marketing URL** (optional): `https://<brand>.app` — the landing page.
- These plus the privacy URL all need to resolve before submission. A reviewer
  will click them.

---

## 3. Screenshots

Driven by the `app-store-screenshots` skill. **Core principle: screenshots are
advertisements, not UI documentation — each one sells a single idea.**

### 3.1 Required resolutions (2026)

Apple's current rule: upload **6.9" iPhone** screenshots and they propagate to
smaller iPhones automatically. iPad screenshots are required **only if the app
is offered on iPad** — decide that in App Store Connect (a Capacitor app can be
iPhone-only for v1, which is the simplest path).

| Device | Pixel size (portrait) | Required? |
|--------|----------------------|-----------|
| iPhone 6.9" (16 Pro Max class) | **1320 × 2868** | **Yes** — the one required set |
| iPhone 6.5" (older Pro Max) | 1242 × 2688 | Optional fallback |
| iPad 13" Pro | 2064 × 2752 | Only if the app supports iPad |

Count: **3–10 per set; 5–6 recommended.** PNG, no transparency, no device
frames baked in by Apple's requirement (the screenshot skill's mockup frame is a
*marketing* frame and is fine).

**Recommendation for v1:** ship **iPhone-only**. It removes the iPad screenshot
obligation and the iPad-layout QA pass. Add iPad later as an update.

### 3.2 Slide plan (6 slides, iPhone)

Per the screenshot skill's narrative arc. Capture real app screens (no mockup
data), then compose them with caption + background in the generator.

| # | Idea | Headline (draft) | Source screen |
|---|------|------------------|---------------|
| 1 | Hero / main benefit | Learn the logic, not the levels | Home with stage chip |
| 2 | Differentiator — the teaching hint | Every hint names the move | Solving screen + Hint menu |
| 3 | The journey | From first cage to contradiction chains | Stage-up card |
| 4 | Contradiction stepper | Follow the "what if" step by step | HintCard |
| 5 | Mastery & stats | See what you've truly mastered | Stats screen, mastery chips |
| 6 | Daily + share | A new puzzle every day | Home daily puzzle / share artifact |

Build process (screenshot skill, Steps 5–6): a single Next.js `page.tsx`
generator, `html-to-image` export at 1320×2868, zero-padded filenames
(`01-hero-...`, `02-...`). Open Design is the alternative composition tool
already in this project's workflow (backlog item 22) — either is fine; the skill
gives the resolution + copy rules regardless of tool.

### 3.3 App icon

- **1024 × 1024 PNG, no alpha, no rounded corners** (iOS rounds it). sRGB or
  Display P3, < 1 MB.
- **Done.** The icon is "F4 Numbered": cells 2, 4 and 1, with a tilted glass 3 dropping
  into place. All sizes are in `ios/App/App/Assets.xcassets/AppIcon.appiconset/`; the
  1024² master is `AppIcon-512@2x.png`.
- The editable artwork and the other options are on the design canvas:
  https://claude.ai/artifact/ATtrRDVtdGMa9bsVcE8H5F (private to Jonas).
- `public/favicon.svg` is a simpler cut of the same icon: only the 3 keeps its digit, so it
  reads at 16 px.
- The launch screen centres the same mark (240 pt, light and dark) on the app's `surface`
  colour, held in `LaunchGround.colorset`. Keep the image small: iOS refuses a launch
  screen over 25 MB in memory and shows black, which the old 2732 px image did. The
  simulator caches that failure until it restarts.

### 3.4 App preview video

Optional, recommended later. Not a v1 blocker — skip for the soft launch, add
once the UI is final.

---

## 4. Build & submit pipeline

The app is a web build today. The path to the App Store is: scaffold Capacitor →
archive in Xcode → TestFlight → submit. Reference: the `app-store-deployment`
and `release-spec` skills.

### 4.1 Scaffold Capacitor (backlog item 21 — not done)

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios
npm install @capacitor/status-bar @capacitor/splash-screen @capacitor/app
npx cap init "<BRAND>" "app.<brand>.tectonic" --web-dir=dist
npm run build           # produces dist/
npx cap add ios
npx cap sync ios
```

`webDir` must be `dist` (Vite's output). **Watch this:** `vite.config.ts` sets
`base: '/tectonic-legend/'` — that base path is for GitHub Pages and will
**break asset loading inside the Capacitor WebView**, which serves from the
bundle root. The native build needs `base: '/'` (or `'./'`). Handle it with a
build-mode switch (e.g. a `capacitor` mode, or an env flag) so the web deploy
and the iOS bundle each get the right base. This is a real bug-in-waiting —
verify the WebView loads assets before archiving.

After `cap add ios`: set the bundle identifier, display name, deployment target,
and add the **In-App Purchase** capability in the Xcode project. Add
`PrivacyInfo.xcprivacy` (§1.2) to the `App` target.

### 4.2 Versioning

- **Marketing version** `CFBundleShortVersionString`: start at `1.0.0`
  (MAJOR.MINOR.PATCH).
- **Build number** `CFBundleVersion`: monotonically increasing integer per
  upload (`1`, `2`, …). Every TestFlight/App Store upload needs a fresh, higher
  build number even at the same marketing version.
- Optionally feed the marketing version into `VITE_MIMIR_APP_VERSION` so
  analytics events are tagged with the release.

### 4.3 Code signing

- Enrol in the Apple Developer Program first (§6) — signing is impossible
  without it.
- Use **automatic signing** in Xcode (Signing & Capabilities → "Automatically
  manage signing", select the team). Xcode manages the App ID, distribution
  certificate, and provisioning profile. This is the right choice for a solo
  developer.
- Manual signing / `fastlane match` is only worth it later for CI; not for the
  first manual submission.

### 4.4 Archive & upload

iOS minimum requirement as of **April 28, 2026**: apps must be built with
**Xcode 26 / the iOS 26 SDK**. Build on Xcode 26+. The deployment target (lowest
iOS the app supports) can be lower — iOS 16 or 17 is a reasonable floor for a
WebView app; verify Capacitor's own minimum.

CLI archive (matches Jonas's "drive it from the CLI, stay out of Xcode" workflow
in his global iOS-build preference). Bump `CURRENT_PROJECT_VERSION` in
`ios/App/App.xcodeproj/project.pbxproj` first, in both the Debug and Release
blocks, then set `ASC_KEY_ID` and `ASC_ISSUER_ID` from the credential store and
run:

```bash
npm run sync:ios
xcodebuild -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -archivePath build/App.xcarchive \
  -allowProvisioningUpdates \
  archive
xcodebuild -exportArchive \
  -archivePath build/App.xcarchive \
  -exportOptionsPlist ios/ExportOptions.plist \
  -exportPath build/ \
  -allowProvisioningUpdates
xcrun altool --upload-app -f build/App.ipa -t ios \
  --apple-id 6772733743 \
  --apiKey "$ASC_KEY_ID" \
  --apiIssuer "$ASC_ISSUER_ID"
```

Three things that cost an hour on 2026-12-04, each the reason for a flag above:

- **`-project`, not `-workspace`.** This project is SPM-based with no CocoaPods, so
  `ios/App/App.xcworkspace` does not exist. `xcodebuild` says only
  `'ios/App/App.xcworkspace' does not exist`, which reads like a broken checkout.
- **Pass `--apple-id`.** Without it altool looks the app up by bundle id, and that
  lookup fails whenever the App Store Connect API refuses the account for any reason.
  It then reports `Unable to find Apple ID for Bundle ID ... Either create this app in
  App Store Connect first`, which is misleading: the app record was there all along.
- **Upload with the App Store Connect API key, not an Apple ID and app-specific
  password.** The key id, issuer id and the `.p8` path are recorded in the hybris
  credential store (`hybris/CREDENTIALS.md`), not here. `xcodebuild -exportArchive
  destination=upload` uses Xcode's cached account instead and expires.

`ExportOptions.plist` needs `method = app-store-connect` and the team ID; it is
committed at `ios/ExportOptions.plist`. `Transporter.app` is the GUI alternative.

### 4.4b When the upload is refused over an agreement

A 403 `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED` means an Apple agreement has
lapsed, and it blocks every upload until it is signed again. The **Free Apps Agreement**
is the one that gates uploads; it runs for a year and went stale on 2026-12-04, taking a
build with it. Sign it at <https://appstoreconnect.apple.com/business>, where it should
read Active.

The **Paid Apps Agreement** is a separate thing and does **not** gate uploads or a free
release. It needs a bank account and tax forms before it leaves `Pending User Info`, and
it is required only to submit in-app purchases for review, so it has to be Active before
the paywall ships. Bank verification and the Swedish tax form take days, so start that
weeks ahead rather than at submission.

Note that while an agreement is lapsed, the App Store Connect API hides every app, so
`altool --list-apps` reports "No applications found" and the bundle-id lookup fails.
Neither means the app record is gone.

### 4.5 TestFlight

After upload, the build appears in App Store Connect → TestFlight after
processing (10–30 min). Run a **2-week beta with 10–20 testers** (backlog
item 23) before the soft launch. Internal testers (up to 100, no review)
suffice; external testers trigger a lightweight beta review. Watch the
crash-free rate in Xcode Organizer.

### 4.6 Submit for review

In App Store Connect: attach the build to the 1.0 version, fill all metadata
(§2), upload screenshots (§3), complete the privacy questionnaire (§1.3) and age
rating (§2.5), fill App Review Information (contact details; **no demo account
needed** — there is no login), choose manual or automatic release. Soft launch
is **New Zealand + Canada only** for v1 (`docs/market-research.md` §4, backlog
item 24) — set availability accordingly.

---

## 5. Review-guideline compliance — prioritized risk register

From a reviewer-mindset audit of the current repo. Priorities:
**P0** = will reject / blocks submission · **P1** = common rejection trigger ·
**P2** = risky, fix before submit · **P3** = polish.

| # | Pri | Area | Finding | Guideline | Fix |
|---|-----|------|---------|-----------|-----|
| R1 | **P0** | Completeness | No iOS app exists — Capacitor not scaffolded (`ARCHITECTURE.md` §6). | 2.1 | Scaffold Capacitor (§4.1). Nothing else in this list matters until there is a build. |
| R2 | **P0** | Completeness / placeholders | `SettingsScreen.tsx` is a stub paragraph. A reviewer tapping the Settings tab sees a dead end. Restore Purchase, How to Play, About, and the privacy link are all missing. | 2.1, 3.1.1 | Build the real Settings surface (backlog item 19) **before submission**: How to Play, About, privacy-policy link, and — if IAP ships — Restore Purchase + Manage Subscription. |
| R3 | **P0** | IAP | Paywall + StoreKit are Phase 4, unbuilt. If the build ships premium-gated features with no working purchase/restore path, it is rejected. | 3.1.1 | Either (a) finish Phase 4 — StoreKit/RevenueCat with a working **Restore Purchases** button and a Manage Subscription link, paywall clearly stating price/recurrence/trial — **or** (b) ship v1 with *no* IAP and everything unlocked, add the paywall in 1.1. Decide deliberately; do not submit a half-wired paywall. |
| R4 | **P1** | IAP messaging | Paywall must show exact price, billing period, that subscriptions auto-renew, and link to Apple's subscription management. No "buy on our website" / external-payment links for digital unlocks. | 3.1.1, 3.1.2 | When building the paywall, include all subscription-disclosure copy and StoreKit-only purchase. ADR-0008's lifetime-vs-annual issue must be resolved first — a paywall where $6.99 lifetime dominates $24.99/yr annual is a UX/pricing flaw, not a rejection, but fix it before it ships. |
| R5 | **P1** | Privacy labels | App Store Connect privacy answers must exactly match runtime behaviour. Mimir's enabled/disabled state changes the truthful answer. | 5.1.1, 5.1.2 | Decide Mimir on/off for the production build (§1.1) and fill the labels (§1.3) to match. Add `PrivacyInfo.xcprivacy` (§1.2). |
| R6 | **P1** | Privacy policy | No privacy policy URL exists; one is required for every app. | 5.1.1 | Publish a privacy page on the brand domain (§1.4) before submitting. |
| R7 | **P1** | Metadata accuracy | `<title>` resolved to `Tectonic Legend` (rename PR, 2026-05-21); `README.md` is still the stock Vite template. The README does not block review but is hygiene. | 2.3, 2.1 | Replace the README. |
| R8 | **P1** | App name | Brand undecided (ADR-0006). The store record cannot be created without a final, unique name; "Tectonic" alone collides with Keesing. | 2.3, 5.2 | Resolve ADR-0006 and run a trademark search before creating the App Store Connect record. |
| R9 | **P2** | Completeness | No native crash review possible yet (no shell). WebView apps can white-screen on asset-path errors — see the `base: '/tectonic-legend/'` trap in §4.1. | 2.1 | After scaffolding, verify the WebView loads with `base: '/'`; test launch, offline, and a full solve on a real device. |
| R10 | **P2** | Min functionality | Capacitor apps get scrutinised under "is this just a website in a wrapper?" | 4.2 | Tectonic is a real offline game with a local engine, persistence, daily puzzles, and native chrome — it clears 4.2 comfortably. Make sure StatusBar/SafeArea/splash are configured so it feels native, not like a hosted page. |
| R11 | **P2** | Share / external content | The share artifact (backlog item 15) copies text/links. No UGC, no inbound content, no messaging — low risk. | 1.2 | No moderation needed. Just ensure shared URLs point to your own domain/app, not arbitrary user input. |
| R12 | **P3** | Accessibility / polish | Tutorial content is first-draft (backlog item 10 "needs a polish pass"); Dynamic Type / VoiceOver not yet verified. | 4.0 | Not a rejection blocker for a puzzle game, but polish the tutorial and do a Dynamic Type pass before paid acquisition. |

**The three that actually gate submission: R1, R2, R3.** There is no app, the
Settings tab dead-ends, and the monetization path is unbuilt. Everything else is
straightforward once those are resolved.

### Suggested App Review Notes (draft for App Store Connect)

> <BRAND> is a single-player Tectonic/Suguru logic-puzzle game. There is no
> account or login — all progress is stored locally on the device, so no demo
> credentials are needed.
>
> To see the core loop: launch the app, complete the short tutorial (or tap
> Skip), then start any puzzle from Home. Hints are available from the Hint
> button in the solving toolbar.
>
> [If IAP ships in v1:] Premium unlocks Hard/Expert difficulty and advanced
> hints. The paywall appears when tapping a locked difficulty or a
> contradiction-chain hint. To test purchases, use a Sandbox Apple ID; Restore
> Purchases is in Settings.
>
> The app works fully offline. Optional anonymous usage analytics is
> self-hosted and collects no personal data, no IP, and no identifiers tied to
> a person.

---

## 6. What Jonas must do himself (Apple-account work)

These need Jonas's Apple ID and a credit card / D-U-N-S — they cannot be done
from the codebase.

1. **Enrol in the Apple Developer Program** — $99/year, at
   developer.apple.com. As an individual, enrolment is usually same-day to a few
   days. Required before any signing, TestFlight, or App Store Connect app
   record. Do this first; it gates everything in §4.
2. **Decide the legal seller identity** — individual vs a registered company.
   A company needs a D-U-N-S number (free, can take ~2 weeks) and shows the
   company as the seller; an individual shows Jonas's legal name. Decide before
   enrolling — switching later is painful.
3. **Create the App Store Connect app record** — once ADR-0006 resolves the
   name: My Apps → New App → pick the bundle ID (must match Capacitor's
   `app.<brand>.tectonic`), set SKU, primary language.
4. **Register the App ID / bundle identifier** in the Developer portal (or let
   automatic signing create it) — must match the Capacitor `appId`.
5. **Generate certificates & provisioning** — automatic signing in Xcode does
   this, but it needs the active Developer Program membership and Jonas logged
   into his Apple ID in Xcode.
6. **Create an app-specific password** at appleid.apple.com — needed for
   `altool`/`notarytool`/Transporter uploads (`$APP_SPECIFIC_PASSWORD` in §4.4).
7. **Set up In-App Purchase products** (only if IAP ships in v1) — in App Store
   Connect, create the auto-renewable subscription group and SKUs per ADR-0008
   (monthly, annual, and possibly lifetime as a non-consumable). Each SKU needs
   a localized display name, price tier, and review screenshot. Sign the **Paid
   Applications agreement** and fill banking + tax info first — IAP will not
   function until that agreement is active. Create **Sandbox test accounts** for
   testing purchases.
8. **Resolve the open ADRs that block submission** — ADR-0006 (app name,
   blocks the store record), ADR-0007 (free/premium split, blocks the
   description and paywall), ADR-0008 (subscription vs lifetime, blocks IAP
   product setup). These are product decisions, not Apple-account tasks, but
   they gate the Apple-account steps above.
9. **Publish the privacy policy and support pages** on the brand domain (§1.4,
   §2.6) — acquire the domain (ADR-0006 calls for it) and put up the pages.
10. **Complete the age-rating questionnaire** in the App Store Connect record
    (§2.5) and the **App Privacy** section (§1.3).
11. **Recruit TestFlight testers** — 10–20 people for the 2-week beta
    (backlog item 23).

---

## 7. Pre-submission checklist

Condensed from the `release-spec` skill, scoped to this project.

**Build & technical**
- [ ] Capacitor scaffolded; `base` path fixed for the WebView (§4.1)
- [ ] Built with Xcode 26 / iOS 26 SDK (mandatory from 2026-04-28)
- [ ] App launches, solves a puzzle, and survives backgrounding on a real device
- [ ] Works fully offline
- [ ] `PrivacyInfo.xcprivacy` added and reconciled with Xcode's privacy report
- [ ] Real `<title>` in `index.html`; `1.0.0` / build `1` set
- [ ] StatusBar / SafeArea / splash screen configured

**Completeness (the P0s)**
- [ ] Settings tab is a real screen — How to Play, About, privacy link (R2)
- [ ] IAP decision made: full StoreKit path *or* no-IAP v1 (R3)
- [ ] If IAP ships: working Restore Purchases + Manage Subscription, compliant
      paywall copy (R3, R4)
- [ ] No placeholder/stub screens reachable by a reviewer

**Metadata & assets**
- [ ] App name finalized (ADR-0006), unique, ≤ 30 chars
- [ ] Subtitle, description, keywords, promo text entered
- [ ] 1024² app icon; 5–6 iPhone 6.9" screenshots (1320×2868)
- [ ] Support, marketing, and privacy URLs all live

**Privacy & legal**
- [ ] App Privacy questionnaire matches runtime (Mimir on/off decision made)
- [ ] Age rating completed → 4+
- [ ] Privacy policy reachable and accurate
- [ ] Trademark search done on the chosen name

**Process**
- [ ] Apple Developer Program active
- [ ] App Store Connect record created; bundle ID matches Capacitor
- [ ] Paid Applications agreement signed (if IAP)
- [ ] TestFlight beta run, crash-free rate healthy
- [ ] Soft-launch territories set (NZ + CA)

---

## 8. Skills reference

The reusable skills behind this guide. They are installed globally under
`~/.claude/skills/`, not in this repo, so invoke them by name from any session:

On 2026-11-30 three were removed as overlapping this guide or the global
`ios-capacitor-build` skill: `app-store-review` (use the reviewer below),
`release-spec` (this document is its output) and `app-store-deployment` (builds ship
with `ios-capacitor-build`). They sit in the Trash under `claude-skills-2026-11-29`.


| Skill | Use it for |
|-------|-----------|
| `christophacham-agent-skills-library-apple-appstore-reviewer` | Reviewer-mindset audit; the risk-register format in §5 |
| `ParthJadhav-app-store-screenshots` | Screenshot resolutions, the advertisement-not-documentation principle, the generator |
| `wsbs20-claude-code-aso-skill-app-store-optimization` | Keyword scoring, metadata optimization, competitor analysis (`*.py` helpers) |
```
