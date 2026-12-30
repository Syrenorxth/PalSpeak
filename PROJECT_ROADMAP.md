# PalSpeak implementation roadmap

Based on an audit of commit `79369e8`, before Phase 0. Line numbers in the phase descriptions refer to that commit.

**Goal:** turn PalSpeak into an AI-powered English speaking and interview practice platform that works for the academic demo first and for production later.

**Order of work:** safety net → bug fixes → trustworthy AI → speaking practice → real accounts → school features → pronunciation → launch.

## Progress (updated 27 December 2026)

| Phase | Status |
|---|---|
| 0: safety net | Done, merged in PR #1 (`7bdd66f`) |
| 1: bugs and security | Done, merged in PR #2 (`262ac64`); deployment steps below are still open |
| 2: trustworthy AI and scoring | Done, merged in PR #3 (`a6e3d46`); checked with real AI on 27 December; team ratings are still needed |
| 3: English speaking practice | Code complete; merged in PR #4; real-microphone checks BLOCKED (need a person and devices) |
| 4: real accounts and database | Code complete in PR #4; live Google and Cloudflare checks BLOCKED (need credentials) |
| 5: real school dashboard | Done in PR #4 |
| 6: pronunciation evaluation | Code complete in PR #4; real Azure scoring BLOCKED (needs a key and speakers) |
| 7: interface, performance, launch | Code complete in PR #4; launch checklist (section 5) still has items that need people or live services |

**Phase 2 acceptance**
- [x] Every question has exactly one result, or the user sees a retry option
- [x] Demo scoring: nonsense and off-topic samples score below 5; the app's own model answers score 8 or more
- [ ] PARTIAL: real AI scored the off-topic and nonsense samples below 5 (`npm run scoring -- --ai`, 27 December); the app's own model answers were not scored with it
- [ ] AI scores within 1.5 points of the human average on at least 80% of the 40 samples (needs a key and team ratings, see `scoring/README.md`)
- [ ] One full live interview per language (needs a key)

**Phase 3 acceptance**
- [x] PASS: each activity works from start to saved feedback by typing (browser tests); free conversation needs AI mode and was tested with the simulated AI
- [x] PASS: existing interview history opens unchanged, and speaking sessions change no interview score or point
- [x] PASS (simulated input only): voice flow with a scripted recogniser, and real recording from Chromium's fake microphone sent through the server
- [ ] BLOCKED: real microphone on Chrome, Edge and Android
- [ ] PARTIAL: Cloudflare speech and speaking feedback work with a real token; free conversation with real AI NOT TESTED

**Phase 4 acceptance**
- [x] PASS (simulated sign-in, SQLite, and local Cloudflare D1): one account shows the same history on two devices
- [x] PASS: tests prove a user cannot read or change another user's data, and that every account API refuses guests and cross-site requests
- [x] PASS: export and delete cover every table with a `user_id`; a test fails if a new table is forgotten
- [x] PASS (local D1 only): a backup was exported and restored into an empty database, and the contents matched
- [ ] BLOCKED: real Google sign-in and a restore on live Cloudflare D1 (need an OAuth client and a Cloudflare account)

Changes from the plan: `functions/_middleware.js` was not needed, because every account API goes through `account()` in `functions/_lib/users.js`. `wrangler.toml` is shipped as `wrangler.example.toml`, because a real file without the right database id would override the dashboard settings and break deployment. Two tables were added: `school_staff` (approved emails) and `ai_receipts` (hashes proving a score came from the server).

**Phase 5 acceptance**
- [x] PASS: a student joins with a code and appears in the right class only
- [x] PASS: cross-school access is refused, for reading and for changing classes
- [x] PASS: a new school sees an empty state, not invented figures

Decision to review: schools see each consenting student's name, session count and scores, because the dashboard's purpose is to find who needs help. The consent dialog says so. Survey results and pilot metrics are hidden below 5 students.

**Phase 6 acceptance**
- [ ] BLOCKED: clear and mispronounced samples ranked correctly with Vietnamese speakers (needs an Azure key and people)
- [x] PASS: audio and scores are never stored, and refusing consent or a service failure blocks nothing else
- [x] PASS (simulated scores): seconds per student are measured and capped. Defaults are 120 s a day per account and 570 s a day in total, which stays under the 5 free hours a month listed for Azure F0 on 25 December 2026. Confirm the current price before raising them.

Scope: shadowing only. Free answers can follow once real scores have been checked.

**Phase 7 acceptance**
- [x] PASS: a full interview by keyboard only, focus kept in dialogs, 320 px width, and no serious or critical axe issues in light and dark themes (automated; no test with a real screen reader)
- [ ] PARTIAL: the section 5 checklist. Open items need a live deployment, provider keys, real devices or people.

Notes: button text on orange changed from white to dark purple because white reached only 2.97:1 contrast. The start script went from 394 kB (at the audit) to 312 kB with the other pages loaded on demand. Content policy ships in report-only mode; browser tests run with it enforced. Payments were not added: the business plan does not require them yet.

**Pending from Phase 1**
- [ ] Cloudflare: set `AI_ACCESS_CODE` as a secret (AI mode stays off without it)
- [ ] Cloudflare: set `AI_MODEL` to a supported model (`gemini-3.5-flash-lite` or `gpt-6-luna`); `gpt-4o-mini` shuts down on 14 January 2027
- [ ] Set a spending cap with the AI provider
- [ ] Connect a D1 database named `DB` so rate limits are shared across servers
- [ ] Test with a real AI provider, a real microphone, Safari, Firefox and the live Cloudflare site

**Known limitations**
- School reports average only AI-scored sessions. Demo and simulated sessions are counted but not scored, so a pilot without an AI key shows activity but no scores.
- CV & JD sessions earn points only when real AI scores them. The question list still comes from the browser, so with AI a student could still write easy questions; a receipt from `/api/cv/analyze` for the plan would close this.
- Imported browser history is rescored with the demo rules and earns no time bonus. Sessions whose questions are no longer in the bank, and CV sessions, are kept for viewing but earn no points and unlock nothing.
- Points can still be earned by repeating the same topic; there is no daily cap or diminishing reward yet.
- A silent interview earns no points but still appears in history and may count towards badges
- Demo and simulated scores are estimates from rules. The rules see words, not meaning: an answer to a closely related question can still pass.
- Off-topic detection is weaker for Vietnamese questions generated from a CV
- The 40 sample answers were written by the developers, and the rules were tuned on them. On three new off-topic stories tried against every built-in question, 77 of 81 scored below 5; the other 4 scored about 7.
- With real AI, the server caps nonsense and manipulation. Off-topic answers rely on the AI's own judgement.
- Main questions are now asked word for word; the AI writes only the greeting, the short reactions and the follow-up questions

**First run with real services (27 December 2026)**
- [x] PASS: full interviews in English and Vietnamese, CV analysis and speaking feedback with `gpt-oss-120b` on Cloudflare Workers AI (`AI_PROVIDER=cloudflare`), including one interview through the real interface
- [x] PASS: off-topic, nonsense and score-begging answers scored below 2.5 out of 10. The 40 samples averaged 7.8 (strong), 6.4 (average) and 3.1 (weak). These labels are the authors' intent, not human ratings.
- [x] PASS: Cloudflare speech both ways, using one computer-generated English sentence
- Measured: replies usually 1 to 5 s (slowest 28 s), scoring 16 to 31 s, about 400 neurons per three-question interview, so roughly 20 a day on the free allowance
- Limitation: a CV sample answer added technical details that were not in the CV. Students should correct sample answers before using them.
- Still open: human ratings, real microphones, Vietnamese speech recognition, live deployment

**Next steps**
1. Collect team ratings in `scoring/ratings/` and test real microphones
2. Deploy to Cloudflare Pages and set a spending limit if the plan is paid
3. Finish the pending Phase 1 deployment items

## 1. What was real and what was simulated at the audit

**Real and working**
- React 18 + Vite 5 app, `#/` router, light/dark theme, phone layout
- Scripted interview flow, follow-ups, history, points, badges, CSV/JSON export
- Content: 25 questions plus 2 situation questions, lessons and model answers in English and Vietnamese (`src/data/content.js`)
- Question read-aloud and speech to text through the browser (`src/lib/speech.js`); not yet tested with a real microphone
- PDF, Word and text reading for CVs (code is present; not tested with real files)

**Real, but needs an API key and hardening**
- AI interviewer, AI scoring and AI CV/JD scan (`src/lib/aiEngine.js`, `src/lib/cvJd.js`), through `functions/api/chat.js`
- Tested only with simulated replies, never with a live provider

**Simulated**
- Accounts and login: stored in the browser (`src/services/auth.js`)
- Demo scoring: keyword and length rules, not AI (`src/lib/mockEngine.js`)
- School Overview, Students and Classes: generated students (`src/services/schoolData.js`)
- Class codes: accepted as text but linked to nothing
- School "Pilot metrics": real numbers, but only from accounts in the same browser
- The demo student's 4 past interviews (`src/services/demoSeed.js`)

**Does not exist**
- Database, server login, payments, pronunciation scoring, speaking practice outside interviews, automated tests, CI

## 2. Rules for every phase

- Bugs before features. Each bug gets a failing test first, then the fix.
- Keep React, Vite, plain JavaScript, the router, the CSS file and Cloudflare. No framework or TypeScript migration.
- Demo mode must always work with no network, no key and no server.
- Keep existing function names in `src/services/` so pages change as little as possible.
- One small pull request per item; `main` stays deployable.
- Anything simulated carries a visible "sample" or "demo" label.

## 3. Phases

### Phase 0: safety net

**Problems:** no tests, lockfile, linting or CI. Vite 5.4.10 has a critical advisory when the dev server is exposed with `--host`, which the README recommends.

**Files:** `package.json`, new `package-lock.json`, `vite.config.js`, `.gitignore`, `README.md`, new `tests/`, new `.github/workflows/ci.yml`

**Work**
- Commit a lockfile; upgrade Vite to 6.4.6 or a later 6.x, with a matching `@vitejs/plugin-react` (4.3.3 only accepts Vite 4 or 5)
- Add Vitest and Playwright as development-only tools, and ESLint with the React hooks rules
- Write tests that record today's working behaviour: demo interview, unlocking, history, all pages opening
- Ignore `.dev.vars`, `.wrangler` and `.env.*`, while keeping `.env.example` tracked
- Correct the README (`code` folder, version, course name if needed)

**Dependencies and risks:** none before this. The Vite upgrade could change the build, so compare the app before and after.

**Accepted when**
- A clean clone installs, builds and passes all tests in CI
- No critical or high advisories remain in the app's packages

### Phase 1: fix existing bugs and close security holes

**Problems and fixes**
- **App goes blank on an unexpected AI scoring reply** (`aiEngine.js:163`, `FeedbackScreen.jsx`): check and clean every field before use. Add `src/components/ErrorBoundary.jsx` in `App.jsx`.
- **Long AI interviews are cut off** (`MAX_TURNS`, `aiEngine.js:12`): base the limit on the number of questions. Today 6 questions with follow-ups lose the closing question, and 7–8 question plans can lose main questions.
- **AI failure throws away all answers** (`InterviewScreen.jsx:284`): add "Try again" from the failed step. "Switch to demo" keeps the plan and answers and continues.
- **"End" during scoring still saves and jumps to results** (`InterviewScreen.jsx:188`): cancel pending work on exit and ignore late replies, including late speech.
- **Refresh loses the interview:** save a draft per user and offer "Continue" or "Discard". Confirm before leaving a running interview.
- **Silence earns points** (`progress.js:58`, `mockEngine.js`): empty answers score the minimum and earn no points or time bonus.
- **"International" is read as Intern, and unknown skills give a 50% match** (`cvJd.js:104`, `:157`): match whole words, and show "not enough information" instead of a made-up percentage.
- **Smaller fixes:** keep company/topic after login (`App.jsx:50`), warn when browser storage is full, and report timed-out AI answers correctly.

**Security and privacy**
- `functions/api/chat.js`: ignore the caller's model; limit body size, message count and output length; add a timeout and clear errors when the provider is down
- Limit use before accounts exist: a pilot access code kept as a server secret, an origin check, a per-address limit, and a provider spending cap. An origin check alone does not stop scripts.
- `TermsPage.jsx`, `CvInterviewPage.jsx`: say that CV/JD text goes to the AI provider and that a summary is kept in history
- `cvJd.js`: replace the CDN readers with bundled, current `pdfjs-dist` and `mammoth`, loaded only when a file is opened
- `.env.example`: replace `gemini-2.0-flash`, which was listed for shutdown on 1 June 2026

**Dependencies and risks:** needs Phase 0. Cloudflare's rate-limit feature is documented for Workers, but I could not confirm it for Pages; test it on a preview, with a small D1 counter as the fallback. Newer PDF readers may behave differently, so test with sample CVs.

**Accepted when**
- Every bug above has a passing test, including malformed, slow and failing AI replies
- Requests that are oversized, over the limit or missing the access code are refused before reaching the provider
- Demo mode still works offline once the page is loaded

### Phase 2: trustworthy AI and scoring

**Problems:** the browser builds the prompts, so users can alter them. AI may score 1 of 6 questions and be accepted. CV text and answers can try to steer the score. Demo scoring gave keyword nonsense 10/10 and an off-topic story 7.8. The agenda and tips do not work in AI mode.

**Files:** `aiEngine.js`, `cvJd.js`, `mockEngine.js`, `InterviewScreen.jsx`, `FeedbackScreen.jsx`; new `functions/api/interview/reply.js`, `functions/api/interview/evaluate.js`, `functions/api/cv/analyze.js`, `functions/_lib/`

**Technical approach**
- Move prompts to the server, which reuses the existing `content.js`. The browser sends only settings and answers. Remove the general `/api/chat` route once nothing uses it.
- Ask for structured JSON with a question number per result. Check it, retry once, then show a clear error. Keep the student's original answers instead of the AI's copy.
- Let the server track the current question so the agenda and tips work in AI mode
- Mark CV, JD and answers as untrusted text in prompts, and test common manipulation attempts
- Demo scoring: match whole words, detect repeated keywords, and cap the total when an answer is off-topic. Label it "practice estimate".
- Share duplicated logic: one `useInterviewSession` hook for `PracticePage` and `CvInterviewPage`, and one text helper file
- Keep a set of about 40 answers rated by people, and compare AI and demo scores with it

**Dependencies and risks:** needs Phase 1 and a provider key. Providers differ in structured output, so keep the server check regardless. Scores will change, so store a scoring version with each session.

**Accepted when**
- Every question has exactly one result, or the user sees a retry option
- Nonsense and off-topic answers score below 5; the app's own model answers score 8 or more
- AI scores are within 1.5 points of the human average on at least 80% of the set
- One full live interview per language succeeds

### Phase 3: English speaking practice

**Problem:** PalSpeak trains interviews only, and voice answers are treated as plain text.

**Files:** `App.jsx`, `Layout.jsx`, `speech.js`, `progress.js`, `achievements.js`, `DashboardPage.jsx`, `HistoryPage.jsx`; new `src/pages/SpeakingPage.jsx`, `src/data/speaking.js`, `src/lib/fluency.js`, `functions/api/speaking/`

**Features**
- Daily topic, workplace role-play, shadowing (listen and repeat), and free conversation
- Three levels, with a small offline version of each activity except free conversation
- Feedback on grammar, vocabulary, speaking pace and filler words
- Speaking history kept separate from interview scores

**Technical approach**
- Reuse the interview room's voice, timer and transcript parts
- Measure pace from speaking time and word count; compare shadowing with the target sentence
- Improve dictation: restart after silence, choose a voice once voices load, and show a clear typing fallback
- Do not call any of this "pronunciation"; a transcript cannot measure it

**Dependencies and risks:** needs Phase 2. Browser recognition may drop filler words or silently correct mistakes, so show these results as estimates.

**Accepted when**
- Each activity works from start to saved feedback by voice and by typing
- Existing interview history opens unchanged
- Real microphone checks pass on Chrome, Edge and Android

**Milestone: ready for the academic demo.**

### Phase 4: real accounts and database

**Problems:** accounts live in one browser, passwords use a weak hash, anyone can register as a school, and data cannot move between devices.

**Files:** `auth.js`, `storage.js`, `progress.js`, `AppContext.jsx`, `AuthPage.jsx`, `ProfilePage.jsx`, `OnboardingPage.jsx`; new `wrangler.toml`, `migrations/`, `functions/api/auth/`, `functions/api/me/`, `functions/api/sessions/`, `functions/_middleware.js`

**Technical approach**
- Cloudflare D1, as the README already proposes, with plain SQL migrations and parameterised queries
- Tables: `users`, `auth_sessions`, `schools`, `classes`, `class_members`, `practice_sessions`, `answers`, `consents`, `ai_usage`
- Google sign-in first: no password storage or reset emails. Add email and password only if needed.
- Sessions in secure, HTTP-only cookies, with protection against cross-site requests
- The server calculates points and unlocks. The browser's values are not trusted.
- Offer a one-time import of browser history, marked as imported and excluded from school figures
- Per-user daily AI limits replace the pilot access code
- Demo accounts stay local, so offline presentations keep working

**Dependencies and risks:** needs Phases 1 and 2. Cloudflare's free plan allows 10 ms of processing per request, which may be too little for safe password hashing; this is another reason to start with Google. Pages expect instant data today, so loading and error states are needed. Legal review is needed for student data.

**Accepted when**
- One account shows the same history on two devices
- Tests prove a user cannot read or change another user's data
- Export and delete cover all server data
- A database backup has been restored successfully

### Phase 5: real school dashboard

**Problems:** school figures are generated, class codes do nothing, and only two of the sample sections are labelled.

**Files:** `SchoolPage.jsx`, `schoolData.js`, `OnboardingPage.jsx`, `ProfilePage.jsx`, `LandingPage.jsx`; new `functions/api/school/`

**Work**
- Schools are approved by the PalSpeak team; the sign-up form can no longer grant the school role
- Working class codes with expiry, a clear consent step, and leaving a class
- Real activity, score and class reports, and CSV export
- Schools see scores and activity, never answers, transcripts or CVs, as the terms promise
- Protect CSV files from spreadsheet formulas in names
- Sample data only in the demo school, labelled on every tab

**Dependencies and risks:** needs Phase 4. The main risk is showing one school's data to another, or identifying students in very small classes.

**Accepted when**
- A student joins with a code and appears in the right class only
- Cross-school access tests are refused
- A new school sees an empty state, not invented figures

### Phase 6: pronunciation evaluation

**Problem:** no audio is captured, so real pronunciation feedback is impossible today.

**Files:** `speech.js`, `SpeakingPage.jsx`, `FeedbackScreen.jsx`, `TermsPage.jsx`; new `src/lib/recorder.js`, `functions/api/speech/assess.js`

**Technical approach**
- Start with shadowing, where the correct sentence is known, then extend to free answers
- Trial Azure pronunciation assessment for US English: accuracy, fluency and word-level feedback. Hide it behind one server module so it can be replaced.
- Record short clips after explicit consent, send them through the server, and delete them after scoring
- Highlight weak words with "listen" and "try again"
- If the service is off or over budget, speaking practice continues without this score

**Dependencies and risks:** needs Phases 3 and 4. Risks are cost, audio formats on iPhone, and unfair scoring of Vietnamese accents. Confirm current prices and limits before committing.

**Accepted when**
- Clear and deliberately mispronounced samples are ranked correctly in a test with Vietnamese speakers
- No audio remains after scoring, and refusing consent blocks nothing else
- Cost per student is measured and capped

### Phase 7: interface, performance and launch

**Files:** `styles.css`, `Layout.jsx`, `Feedback.jsx`, `Charts.jsx`, `App.jsx`, `index.html`, new `public/_headers`

**Work**
- Accessibility: keyboard use, focus kept inside dialogs, screen-reader announcements, contrast in both themes
- Consistent loading, empty, error and offline states; simpler first interview for new users
- Load pages on demand; the app is one 394 kB script today (131 kB compressed)
- Security headers and a content policy
- Error monitoring without answers or CV text in logs, plus cost and uptime alerts
- Make landing page claims match what exists; payments only if the business plan requires them

**Dependencies and risks:** final pass after Phases 4 and 5; small interface fixes can happen earlier. A strict content policy can block fonts or speech, so test in report-only mode first.

**Accepted when**
- Main flows work by keyboard and at 320 px width, with no serious automated accessibility issues
- The production checklist below is complete

## 4. Testing and deployment

- **Every pull request:** lint, unit, API and browser tests run in parallel, then build
- **AI in CI:** simulated replies only. Run live checks by hand before each release.
- **Manual before release:** microphone on Chrome, Edge and Android; typing fallback on Safari; sample CV files
- **Environments:** local, preview and production, each with its own secrets and database
- **Release:** preview → smoke test → database migration → production → smoke test
- **Rollback:** redeploy the previous build; migrations must work with the previous version
- **Demo day:** rehearse offline demo mode, and keep a recorded backup

## 5. Production-readiness checklist

**Reliability**
- [x] No known critical or high bugs; all automated tests pass
- [x] AI, speech and database outages show a useful message and lose no answers (simulated outages)
- [ ] PARTIAL: backup restore rehearsed on local D1 only; live restore and rollback BLOCKED until deployed

**Security**
- [ ] PARTIAL: no open AI route and app limits tested; provider spending cap must be set by the team
- [ ] PARTIAL: tested with simulated sign-in; real Google sign-in BLOCKED (needs an OAuth client)
- [x] Secrets only on the server; no package advisories on 25 December 2026
- [ ] PARTIAL: active on the local Cloudflare runtime; check the live site, then enforce the content policy

**Privacy**
- [x] Terms match actual data use and name the AI and speech providers
- [x] Consent, export, deletion and retention periods work
- [ ] BLOCKED: legal review for student data (needs a qualified person)
- [x] Logs contain no answers, CVs or audio

**Quality**
- [ ] BLOCKED: Phase 2 scoring target (needs team ratings and a provider key). Scores are described as practice feedback.
- [x] No sample data outside demo accounts
- [ ] PARTIAL: automated checks pass in Chromium; real phones, Edge, Safari and Firefox NOT TESTED

**Operations**
- [ ] PARTIAL: health check, error counts and steps are ready; the team must connect alerts and name an owner
- [x] AI and speech model shutdown dates reviewed (December 2026)
- [x] Setup and incident steps documented (`docs/VAN-HANH.md`)

## 6. Decisions needed before starting

1. **Backend:** stay on Cloudflare with D1? Recommended: yes. Needed by Phase 4.
2. **First milestone:** Phases 0–3 for the academic demo? Recommended: yes. If the demo needs accounts across devices, Phase 4 moves before Phase 3.
3. **Sign-in:** Google first? Recommended: yes. Needed by Phase 4.
4. **Interface language:** Vietnamese only for now? Recommended: yes, since English would touch every page.

## Sources

- [Vite advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), [mammoth advisory](https://github.com/advisories/GHSA-fp33-4hh4-xjj5)
- [Gemini deprecations](https://ai.google.dev/gemini-api/docs/deprecations)
- [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Azure pronunciation assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment)
