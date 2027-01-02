# Skating Analyzer — V2

**English** | [中文](./README.zh.md)

An evidence-first figure-skating analysis pipeline built with FastAPI, React, MediaPipe,
YOLO/ByteTrack and Docker. V2 runs **in shadow alongside** the stable `v5.2.x` pipeline:
the legacy pipeline remains the public authority, while V2 builds its own versioned,
rebuildable evidence artifacts and compares them against a frozen evaluation baseline.

[Contributing](./CONTRIBUTING.md) | [License](./LICENSE) | [Synology deployment guide](./SYNOLOGY_STEP_BY_STEP.md) | [Golden A/B runbook](./docs/golden-eval-ab-runbook.md)

---

## What this branch is

The `v2` branch contains the V2 analysis pipeline and its tooling. It does **not** replace
the `v5.2.x` product pipeline — both live in the same repository and share the same
database, models and Docker packaging.

| | Legacy (`v5.2.x`) | V2 |
|---|---|---|
| Public authority | yes — every user-visible report | no — `public_authority = "legacy"` |
| Writes user data | yes | no — `writes_user_data = false` |
| Output | reports, plans, archives | versioned JSON artifacts under an isolated runtime |
| Runtime | normal application runtime | isolated shadow runtime, bounded local queue |
| Purpose | shipped product | measurable pipeline that can be gated on evidence |

Switching pipelines is a configuration change, not a fork:

```env
SKATING_ANALYSIS_PIPELINE=legacy   # legacy | shadow | v2
```

## Design principles

These are enforced in code, not just documented.

- **Stage order is a contract.** A stage may only consume artifacts from stages to its
  left. Invalidating one stage invalidates every descendant, so a stale cache can never
  silently feed a downstream claim.
- **Nothing is mutated in place.** The completed legacy analysis is passed *into* a shadow
  run as an immutable input. A shadow run is a rebuildable, versioned JSON artifact.
- **Evidence before conclusions.** Reports are only allowed to explain claims that were
  already fused from cited evidence; a claim that cannot cite its inputs cannot be printed.
- **Refusal is a valid result.** Rotation, identity and moment estimators return an explicit
  refusal or an insufficiency flag instead of an unqualified number.
- **Fail closed.** Trial gates, runtime preflight and the contamination sentinel deny by
  default when their preconditions are not met.

## Pipeline

Stage order is defined once in `SHADOW_STAGE_ORDER` and is part of the contract:

```
timebase → observations → candidates → identity → pose → events → moments → rotation → path_reviews → claims
```

| Stage | What it establishes | Key modules |
|---|---|---|
| `timebase` | exact source PTS mapping between requested time, decoded frames and media | `timebase.py` |
| `observations` | bounded decoded observation stream, preserved holes and discontinuities | `detection.py`, `pose_observations.py` |
| `candidates` | person-track candidates with qualification and exclusion rules | `detection.py`, `tracking_states.py` |
| `identity` | identity timeline, conflict intervals, manual anchors and segment re-anchoring | `identity.py`, `evaluation/identity_anchor.py`, `services/segment_reanchor.py` |
| `pose` | identity-authorized pose samples with per-point quality | `pose_v2.py`, `services/pose_quality.py`, `services/pose_geometry.py` |
| `events` | profile-scoped event proposals and revisioned action-label facts | `event_proposals.py`, `event_label_facts.py`, `action_classification.py` |
| `moments` | revisioned, event-scoped takeoff / apex / landing proposals | `profile_moments.py`, `moment_selectors.py`, `event_moment_facts.py` |
| `rotation` | conservative multi-cue projected-turn estimates on exact source PTS | `rotation.py`, `rotation_facts.py`, `services/jump_rotation.py` |
| `path_reviews` | bounded semantic-review adapters over the legacy vision payloads | `path_review.py`, `fusion_inputs.py` |
| `claims` | deterministic claim fusion and the report boundary that explains it | `claim_fusion.py`, `claim_report.py`, `facts.py` |

Everything downstream of `claims` — presentation and the analysis experience — is a
consumer, not a producer: `presentation.py`, `fact_consumers.py`, `comparison.py`.

### Analysis experience (`analysis-experience.v2`)

The V2 user-facing surface is a structured, versioned payload rather than free-form prose:
a summary, a body of sections, a "more" area and a report view. It is served by
`GET /api/analysis/{analysis_id}/experience-v2` and rendered by the
`frontend/src/analysis-v2/` components. Capability discovery reports which experiences a
deployment supports, so the UI degrades instead of guessing.

### Family studio

`frontend/family-studio/` is a second, self-contained Vite app for reviewing training
clips at home. It reuses the player, session and report components from `frontend/src`
through the `@family` alias, and ships as an installable PWA with its own service worker
and offline page. It reads the same `/api` surface as the main app — a second shell, not a
second backend.

```bash
npm --prefix frontend ci
npm --prefix frontend/family-studio ci
npm --prefix frontend/family-studio run build   # → deliverables/family-studio/site
```

The launcher in `frontend/family-studio/launch/` starts a local container and opens
`http://127.0.0.1:27881/review`. The container name can be overridden with
`STUDIO_CONTAINER`. Sharing to phones and tablets is opt-in through Tailscale and never
opens a public port.

On a phone or tablet the top bar switches between three household views: child, grandparent
and parent. All three share one child profile and the saved clips. The child home only
watches, favourites and shows today's practice; the grandparent home adds picking and saving
a clip from the gallery or camera; the parent home keeps the full workbench. Choosing a view
never unlocks parent mode — adopting or correcting practice advice still needs the parent
PIN. A parent can publish the agreed practice as one sentence for the family (`发布给家人`)
and update or withdraw it. The short-text endpoint (`/api/skaters/{who}/practice-today`) is
implemented in the household deployment and was checked there with synthetic clips on a
separate data volume. This public repository still ships only the frontend and its synthetic
checks; the household backend, models and container image stay private.

A synthetic demo runs entirely on this machine:

```powershell
node frontend/family-studio/checks/synthetic.cjs    # or docs/ui-redesign/IceBuddy-Demo.cmd
node frontend/family-studio/checks/family.cjs       # Playwright walkthrough, needs Playwright
node frontend/family-studio/checks/collaboration.cjs
node frontend/family-studio/checks/consent.cjs
```

The design notes live in [docs/ui-redesign](./docs/ui-redesign/README.md): 05 covers the
three views and motion, 06 the first round of checks, 07 the second round, 08 the third
round with household service integration, PWA upgrade and the NAS handover, and 09 the
2026-12-31 navigation and settings refresh. Every person, clip and judgement in the demo is
synthetic.

The latest interface round gives the studio five primary tabs — 今日, 片库, 课次, 成长 and
设置 — and turns settings into a short grouped index: family profiles, parent PIN, API
settings, data management, analysis service, appearance and home-screen options, and
privacy, with advanced tools folded underneath. Preference and PIN screens share one
light/dark stylesheet with 44 px touch targets and reduced-motion support. The studio also
ships a sign-in screen; it stays hidden until a deployment enables server-side sessions.
The household LAN trial now uses it: an HTTPS entrance keeps the `__Host-` Secure cookie,
while plain LAN HTTP falls back to an HttpOnly same-site cookie. No credentials ship in this
repository. The jump storyboard adds preparation and exit frames next to the existing
stages, and the service worker retires every known older app cache whenever the shell
version changes.

The review tab is split into `studio-review.tsx`, `studio-coach.tsx` and
`studio-keyframes.tsx`, with shared styles in `review.css`. `frontend/src/selfuse/` now holds
the shared review model (`review-model.ts`), the coach types and the self-use copy that the
studio imports. The clip-review and coach-history endpoints are unchanged.

When the grandparent saves a clip, the other open family views refresh their albums on
returning to the foreground without interrupting playback, picking or saving. Old
comparison links are checked against both specified video IDs and the profile even when the
clips are not on the first page, and a missing or mismatched clip is never replaced by
another. The family PWA service worker uses a new cache version on upgrade and removes every
known older app cache.

The studio works from saved evidence, so nothing leaves the house until the exact material
is confirmed:

- **One clip per action.** A lesson can hold several jumps. Set the action range (start and
  end) or accept an auto-discovered interval. Every clip keeps its own saved answers, and
  switching clips or changing the range never rewrites earlier answers. The lesson history
  reopens a saved answer with the frames it was produced from.
- **Two review modes.** `看视频` sends the clip, `看顺序图` sends ordered frames, and both can
  be requested together (`同时请图片模型对照`); each mode uses one subscription. Video quotes
  carry their playback rate and link back to original frames, and the frames remain the
  evidence. A half-speed copy can be prepared for a video re-check (`准备半速视频复评`).
- **Practice advice.** `AI 练法` lists what was done, what looked good, what to watch next,
  a drill and how to check it. Every claim links to its source frames. A parent can mark
  one claim as wrong (`这句看错了`); adopting the advice as the next lesson's focus requires
  parent mode, and adopted AI advice stays labelled as AI until a human corrects it. A plan
  can also be built from the confirmed still images alone (`只用已确认的原画生成练法`),
  re-checking with the same images at most once. When the action cannot be identified yet,
  the panel says so and lists only what the frames support; the background-aligned
  before/after view shows the hips rising and falling without claiming skate contact.
- **Jump storyboard.** `跳跃逐帧对照` shows original frames, stage candidates and a hip
  midpoint projection. Each frame carries its basis label, and a non-jump clip can build a
  storyboard by hand once the reviewer confirms the chosen frames. The projection does not
  remove camera motion, so stages are only for finding frames.
- **Coach history** is scoped per clip, revision and range, so a second action never sees
  the first action's answers.
- **Review room.** The filmstrip previews up to twelve trusted timestamps and only seeks on
  release; timeline, speed, quality and the manual frame tools keep their existing
  controls. The growth view pairs original frames only when profile, action, revision and
  human-marked stage all match, and creating a new comparison asks for confirmation. The
  library loads 24 clips per page with lazy thumbnails, and search covers what is loaded.

Two read-only checks live in `scripts/`: `check_family_action_focus.py <base-url>
<course-id>` drives Chrome through Playwright with mocked coach-history reads, and
`check_coach_lesson_scope.py <base-url> <lesson-a> <lesson-b>` replays the history scope
against a running family server.

The clip-review endpoints these panels call (`/api/analysis/{analysis_id}/clip-review/…`)
are served by the household deployment; they are not part of this repository's backend.

#### Motion prototype

`frontend/family-studio/motion/` is a separate Vite prototype for motion review experiments.
It is not part of the default studio build; build or serve it on demand:

```bash
npm --prefix frontend/family-studio run build:motion   # → deliverables/family-studio/motion-prototype/site
npm --prefix frontend/family-studio run dev:motion
```

It draws a 3D reference figure and a phase timeline for an Axel with three.js 0.180.0. The
reference data comes from [Booca All Sports](https://github.com/marcohildebrandmh-ops/booca-all-sports)
at a fixed commit (data CC BY 4.0, upstream code Apache 2.0); attribution and per-file notes
ship in `motion/public/motion/reference/v1/ATTRIBUTION.md` and `licenses.json`. The prototype
media under `motion/public/` is synthetic. `tools/motion-review/` holds the conversion,
render, check and serve scripts plus the generated `out/axel.glb`; the plan is in
[docs/motion-review-plan.md](./docs/motion-review-plan.md).

## Repository layout

```
backend/app/analysis_v2/     V2 pipeline: contracts, stages, orchestration, presentation
backend/app/analysis_v2/evaluation/
                             golden store, gate policy, G2/G8/G9 evaluators, adapters
backend/app/services/        shared services, including V2 tracking / pose / jump helpers
backend/app/trial.py         fail-closed trial gates (see "Trial mode")
backend/app/routers/         analysis_v2.py, segment_reanchor.py, manual_pose_diagnostic.py
                             and the legacy routers
frontend/src/analysis-v2/    analysis experience, golden workspace, shadow workspace
frontend/src/components/     V2 panels: jump stage replay, rotation, segment re-anchor,
                             manual pose diagnostics, trial
frontend/src/selfuse/        shared review model, coach types and self-use copy
frontend/family-studio/      IceBuddy family studio: installable review app, motion prototype
                             and launcher
docker/allinone/             all-in-one images (standard, analysis, trial)
docs/                        architecture notes, evaluation runbook, plans and specs
scripts/                     release, verification, model-provenance and read-only UI checks
tools/motion-review/         motion reference conversion, render and prototype checks
```

## API surface

V2 routes are mounted on three prefixes: `/api/analysis` (analysis experience and
revisioned facts), `/api/shadow` (shadow orchestration runs) and `/api/golden/v2`
(golden evaluation). Runtime capabilities are reported by `/api/capabilities`.

All routes in this table are under `/api/analysis`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/{analysis_id}/experience-v2` | versioned analysis experience payload |
| GET | `/{analysis_id}/experience-v2/diagnostic` | diagnostic view of the same experience |
| POST | `/growth-admission` | decide whether an analysis may enter growth records |
| GET | `/{analysis_id}/event-proposals` | profile-scoped event proposals |
| POST | `/{analysis_id}/event-proposals/mutate` | revise an event proposal |
| GET/POST | `/{analysis_id}/events/{event_id}/label-facts` | read / propose action-label facts |
| POST | `/{analysis_id}/events/{event_id}/label-facts/{revision}/apply` | apply a label revision |
| POST | `/{analysis_id}/events/{event_id}/label-facts/{revision}/dismiss` | dismiss a label revision |
| GET/POST | `/{analysis_id}/events/{event_id}/moment-proposals` | read / propose T/A/L moments |
| POST | `/{analysis_id}/events/{event_id}/moment-proposals/{revision}/apply` | apply a moment revision |
| POST | `/{analysis_id}/events/{event_id}/moment-proposals/{revision}/dismiss` | dismiss a moment revision |
| GET | `/{analysis_id}/source-frames/{index}/image` | source frame image bound to an observation |
| GET | `/{analysis_id}/observations` | decoded observation stream |
| GET | `/{analysis_id}/identity` | identity timeline and conflict intervals |
| GET | `/{analysis_id}/pose-v2/detail` | pose samples with quality metadata |
| POST | `/{analysis_id}/identity/anchors/preview` | preview a manual identity anchor |
| POST | `/{analysis_id}/identity/anchors/confirm` | confirm an identity anchor |
| GET | `/pilot12-detection`, `/pilot12-event-proposals`, `/pilot14-action-classification` | frozen pilot evaluation inputs |

Manual segment re-anchoring is nested under the same prefix:

| Method | Path | Purpose |
|---|---|---|
| GET | `/{analysis_id}/identity/segments` | saved-evidence segment candidates |
| GET | `/{analysis_id}/identity/segments/images/{observation_index}` | candidate image |
| POST | `/{analysis_id}/identity/segments/preview` | preview a re-anchored segment |
| POST | `/{analysis_id}/identity/segments/confirm` | confirm a re-anchored segment |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}` | read a saved revision |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}/pose` | pose for that revision |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}/images/{filename}` | images for that revision |

Re-anchoring works from **saved evidence only**. It never re-runs the detector, never
restores deleted media and never fabricates a segment that the saved observations cannot
support. A single selected observation can be loaded on its own, so validating one frame
does not depend on the rest of the tracking window.

Manual single-frame pose diagnostics sit on top of those saved observations:

| Method | Path | Purpose |
|---|---|---|
| GET | `/{analysis_id}/identity/segments/pose-diagnostics` | saved diagnostics for this analysis |
| POST | `/{analysis_id}/identity/segments/pose-diagnostics/preview` | validate a hand-picked frame and return a preview digest |
| POST | `/{analysis_id}/identity/segments/pose-diagnostics/generate` | claim one static forward and store its result |
| GET | `/{analysis_id}/identity/segments/pose-diagnostics/{diagnostic_id}` | read one saved result |
| GET | `/{analysis_id}/identity/segments/pose-diagnostics/{diagnostic_id}/image` | the saved crop that the result was produced from |

The route is PIN-protected and saved-evidence only: it decodes exactly one stored JPEG and
never evaluates a tracking edge. Every result is labelled as a manual single-frame
diagnostic — `continuous_identity_verified = false`, `video_overlay_allowed = false` — so it
cannot be mistaken for the identity timeline. Model wiring is installed by trusted server
setup only; without an approved run the endpoint refuses instead of downloading weights or
initialising a model on demand, and a claimed run is never silently retried.

Shadow orchestration runs are exposed under `/api/shadow`, and the golden store,
evaluator status and G2 baseline under `/api/golden/v2`.

## Golden evaluation

V2 is only useful if it can be measured, so evaluation is a first-class subsystem rather
than a test fixture.

- **Frozen golden store** (`evaluation/golden_store.py`, `golden_schema.py`) — versioned
  labelled samples with source media identity and content hashes.
- **Gate policy** (`evaluation/gate_policy.py`) — `golden-gate-policy.v2` defines the
  thresholds and tolerances that a candidate must clear. Policies are versioned so a
  result can always be attributed to the policy that judged it.
- **Metric families** — `g2_baseline.py` (baseline regression), `g8_moments.py`
  (leakage-safe moment aggregation) and `g9_rotation.py` (convention-safe, refusal-aware
  rotation scoring).
- **Pilot evaluator** (`evaluation/pilot_evaluator.py`) with adapters that build proposals
  from source observations only, so the evaluator cannot see resolved labels.

The workflow is documented in [docs/golden-eval-ab-runbook.md](./docs/golden-eval-ab-runbook.md).

## Trial mode

`backend/app/trial.py` implements fail-closed gates for isolated trial deployments. A
profile can be baked into an image (`/etc/skating-trial-profile`) so it cannot be changed
at runtime by an environment variable:

| Profile | Behaviour |
|---|---|
| `off` | normal install; every feature available |
| `web-preview` | read-only preview; video upload and analysis are disabled |
| `legacy-analysis-preview` | existing legacy local analysis only; new diagnostics, shadow, controlled evaluation and external AI are all disabled |

`docker/allinone/Dockerfile.trial` builds the trial image with pinned, hash-locked
requirements (`requirements-trial-web.lock`, `requirements-trial-analysis.lock`), so a
trial install cannot silently resolve different dependency versions.

Trial deployments report `target_nas_verified=false` and `new_diagnostics=false` in their
capabilities payload until someone actually verifies them on the target hardware. The
system does not infer verification from a successful build.

## Deployment

### All-in-one Docker

```bash
docker run -d \
  --name skating-allinone \
  -p 8080:80 \
  -v /path/to/data:/data \
  -v /path/to/backups:/backups \
  -v /path/to/.env:/workspace/.env:ro \
  skating-analyzer-allinone:latest
```

### Docker Compose

```bash
docker compose up -d
```

`.env` needs at minimum:

```env
SECRET_KEY=your-random-secret
```

See [.env.example](./.env.example) for the full set and [.env.v2.example](./.env.v2.example)
for the isolated V2 development layout. Never point the V2 paths at production data.

The Synology step-by-step guide is [SYNOLOGY_STEP_BY_STEP.md](./SYNOLOGY_STEP_BY_STEP.md).

## Development

```bash
# Backend
cd backend
pip install -r requirements.txt
PYTHONPATH=backend uvicorn app.main:app --reload

# Frontend
cd frontend
npm install
npm run dev
```

To run V2 in isolation, copy `.env.v2.example` to `.env.v2.local`, point every path at a
separate runtime directory, and set `SKATING_ANALYSIS_PIPELINE=shadow`.

## Testing

```bash
# Backend — 193 test modules, 55 of them in tests/analysis_v2/
cd backend
pip install -r requirements-test.txt
python -m pytest tests -q -n 4 --dist loadfile

# Frontend — 78 test modules (Vitest)
cd frontend
npm test
```

## Privacy and data handling

- Uploaded videos, extracted frames, databases and backups are runtime data and are never
  committed. `.gitignore` excludes `data/`, `backups/`, `models/`, `deliverables/`, `*.pt`
  and image archives.
- API keys are stored encrypted at rest and are never written to logs in full.
- V2 shadow runs write only inside their own isolated runtime directory. The contamination
  sentinel (`contamination_inventory.py`) snapshots family state before and after a run so
  an unintended write is detected rather than assumed absent.
- Single-frame pose diagnostics store one hand-selected JPEG crop and its result, never a
  copy of the source video.
- The family studio is source only. Its launcher and handover notes carry no record IDs,
  no family member names and no deployment details from any real household.
- This repository contains no family media, no real training videos and no personal data.

## License

MIT License — see [LICENSE](./LICENSE).

The optional Animal Island-inspired interface is adapted from
[guokaigdg/animal-island-ui](https://github.com/guokaigdg/animal-island-ui) under
CC BY-NC 4.0, for personal non-commercial use, with attribution retained.

The family studio app uses [Lucide](https://lucide.dev) icons under the ISC license; the
license text ships with the app in `frontend/family-studio/public/lucide-LICENSE.txt`.

The motion prototype uses [three.js](https://threejs.org) 0.180.0 (MIT) and motion reference
data from [Booca All Sports](https://github.com/marcohildebrandmh-ops/booca-all-sports) at
commit `2936410d66c0` (data CC BY 4.0, upstream code Apache 2.0). Per-file attribution is in
`frontend/family-studio/motion/public/motion/reference/v1/licenses.json`.
