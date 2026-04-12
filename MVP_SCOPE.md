# MVP Scope and Acceptance Criteria

## One-line Goal
Ship a privacy-first, high-performance encrypted chat app with 1:1 E2EE messaging, 100 GB built-in cloud, client-side encrypted file sharing, and a baseline user-trainable AI assistant — delivered as a polished web + mobile prototype (MVP).

## Phase Plan (High Level)
- Discovery & Prep (Week 0) — finalize requirements, security/legal kickoff, hire or assign team.
- MVP Build — ship core features (accounts, 1:1 Signal E2EE, client-side encrypted files, basic AI assistant, 100 GB cloud stub, web + mobile clients).
- Closed Beta & Security Audit — test with 50–100 users; external pentest + crypto audit.
- Iterate & Polish — fix findings, performance tuning, add cross-device sync.
- Public Launch Prep (marketing, billing, legal) and Rollout ().
- Post-Launch (ongoing) — growth, advanced AI personalization, groups, calls, paid storage.

## Sprint Roadmap (Detailed — 4 Sprints)

### Sprint 0 — Week 0 (Discovery, hires, infra prep)
Deliverables:
- Finalized MVP scope & acceptance criteria (document).
- Architecture diagram.
- Hire/assign team.
- Provision dev accounts (GitHub, cloud, Sentry).
- Legal: DPO & initial privacy policy draft.
- Security checklist & threat model (STRIDE).

### Sprint 1 — (Accounts, key generation, web UI skeleton)
Tasks:
- Build backend auth (register/login), secure password storage, JWT sessions.
- Implement client-side identity keypair generation (JS) + upload prekeys endpoint.
- Web UI skeleton: login, onboarding, profile creation.
- Implement local encrypted avatar storage flow.
- Add unit tests for auth & keygen.
Acceptance:
- 100 test accounts created without failures (AC A).
- Private keys generated client-side and never sent in plaintext (AC A).

### Sprint 2 — (1:1 messaging with Signal + WebSockets)
Tasks:
- Integrate libsignal-protocol-js on client & server prekey store endpoints.
- WebSocket server for real-time message routing.
- Implement double ratchet sessions + message payload encryption on client.
- Persist encrypted message blobs (no plaintext) to MinIO.
- Implement chat list & chat window on web.
- Basic E2E tests for send/receive and ratchet rotation.
Acceptance:
- 500 automated message tests pass with 0% unencrypted fallback (AC B).
- Messages appear instantly in UI; ratchet works (AC B).

### Sprint 3 — (Client-side file encryption & cloud storage; basic AI)
Tasks:
- Implement client-side file encryption (libsodium / XChaCha20-Poly1305 or AES-GCM).
- Chunked resumable uploads to object store; signed download URLs.
- Storage quota stub: allocate 100 GB per test account (mock billing).
- Add file upload UI and download/decrypt flow.
- Integrate small server-side AI assistant endpoint (simple LLM or rule-based) and assistant chat UI.
- Performance optimizations: parallel upload, resumable chunks.
Acceptance:
- 50 files of various sizes uploaded & downloaded decrypted correctly (AC C).
- AI responds within 1s for simple prompt (AC D).

### Sprint 4 — (Cross-device key backup, CI, QA, staging)
Tasks:
- Implement encrypted key backup (passphrase) and restore flow.
- Cross-device login flow (import backup).
- Build CI pipeline: lint, unit tests, build, deploy to staging.
- Automated E2E tests (Cypress) for core flows.
- Privacy & security check: dependency scan, semgrep, log hygiene.
- Prepare docs for closed beta & NDA.
Acceptance:
- Encrypted backup/restore tested on 20 accounts (AC A).
- CI green and E2E tests pass; staging deployed successfully.
- All security checks green (AC F preliminary).

## Acceptance Criteria Mapping (Quick Reference)
- Accounts: 100 test accounts without failure.
- Messaging: 500 automated messages tests; 0 unencrypted fallback.
- Files: 50 file upload/download tests succeed.
- AI: 95% correct conversation flows in QA for simple tasks.
- UI: 50-user usability test, complaints <10%.
- Security: external audit green (post-beta).

## Minimal API Surface (MVP)
- POST /api/v1/register — create account
- POST /api/v1/login — login
- POST /api/v1/prekeys — upload prekey bundle
- GET /api/v1/prekeys/:userid — fetch prekeys
- WS /realtime — WebSocket for messaging (with auth)
- POST /upload/init — initiate resumable upload
- PUT /upload/chunk — upload chunk
- POST /download/:blobid — get signed URL (or direct GET)
- POST /backup/keys — upload encrypted key backup
- POST /ai/chat — assistant endpoint

## CI & Security Checklist (Must be in Place Before Closed Beta)
- GitHub Actions pipeline: lint → tests → build → staging deploy.
- Dependabot/Snyk enabled for dependency scanning.
- Semgrep for static security rules.
- Secrets scanning & removal from repo.
- No logging of plaintext messages or keys — enforce via linter rule.
- Threat model & penetration-test engagement.
- Privacy/DPO sign-off on data processing flows & TOS/Privacy draft.

## Testing Plan
- Unit tests: crypto flows, key wrapping, file encryption helpers.
- Integration tests: libsignal flows (prekey upload → session → send → receive).
- E2E tests: user signup → chat → upload → download → decrypt.
- Load tests: message throughput at expected concurrency with JMeter/K6.
- Security tests: static analysis, dependency scanning, dynamic pentest, crypto audit.
- Usability test: 50 users for UI/UX feedback.

## Closed Beta Plan
- Invite 50–100 testers. Provide NDA + feedback form.
- Test scenarios: offline/online transitions, key backup/restore, large file uploads, multi-device login, assistant conversation.
- Collect non-sensitive telemetry: latencies, error rates; no message contents.
- Run external pentest & cryptographic audit in parallel.
- Iterate on findings.

## Launch & Go-to-Market Essentials
- Billing integration (Stripe, Google/Apple in-app later).
- Marketing site & App Store / Play Store pages (privacy-forward messaging).
- Support channels (email, community forum).
- Onboarding tutorial & privacy education (gamified).
- Launch checklist: backups, monitoring, SLOs, incident response runbook.

## KPIs to Track (Initial)
- MAU, DAU
- Messages/day per user
- Median delivery latency
- Error rates / crash rates
- Storage used per user
- AI response time & quality score
- Retention

## Costs & Scaling Notes (Quick)
- Biggest early costs: storage & bandwidth, then AI GPU inference.
- Optimize: cold storage for infrequently accessed blobs, caching, model quantization, edge CDN.
- Monetization: freemium storage upgrades to offset storage cost.

## Top Risks & Mitigations
- Risk: Crypto implementation error → catastrophic.
  Mitigation: Use battle-tested libs (Signal, libsodium), external crypto audit early.
- Risk: Storage cost unsustainable.
  Mitigation: Soft limits, cold tier, convert inactive accounts to archive after consent.
- Risk: App performance under load.
  Mitigation: Load testing + autoscaling + WebSocket sharding.
- Risk: Legal/compliance issues (export of strong crypto).
  Mitigation: Legal counsel engaged in Discovery; DPO in place.
- Risk: AI hallucinations / unsafe behavior.
  Mitigation: Safety filters, disclaimers, limited assistant capabilities at launch.

## Deliverables by End of MVP
- Web client with login, profile, chat list, chat window, file upload, assistant chat.
- Backend services (auth, prekeys, WebSocket gateway, object store).
- Client-side E2EE messaging using Signal flows.
- Client-side file encryption + resumable upload to object store.
- Encrypted key backup/restore.
- CI pipeline, staging deployment, initial security & privacy docs.
- Closed beta onboarding package & pentest plan.

## Immediate Next Steps (Do These in the Next 48 Hours)
- Lock MVP scope & acceptance doc — copy the acceptance criteria above to a shared doc and sign off.
- Create skeleton repo & CI — bootstrap GitHub repo, add README, enable Dependabot, add initial GH Actions pipeline that runs tests (even if empty).
- Implement a quick prototype spike — two engineers: one implements client-side key generation + prekey upload endpoint; the other builds a minimal WebSocket echo server. This validates the crypto + realtime plumbing in a day or two.
