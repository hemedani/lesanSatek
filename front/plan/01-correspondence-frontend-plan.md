# Correspondence Frontend — Phased Implementation Plan

**Goal:** ship the office-automation (correspondence) domain in the Next.js app:
inbox/outbox, a modern rich-text document workspace, compose/edit, the full
lifecycle, routing/signature tasks, templates/categories/rules, and reports.

**Scope:** `front/` only. The backend is complete on `main` and exposes the contract
documented in `front/backDocs/34-correspondence-backend-api.md`.

**Product direction:** a modern, document-like reading/compose surface — not a
formal letterhead. Implement the workflow first; capabilities and fixes come after.

---

## Decisions and constraints

| Topic | Decision |
|---|---|
| UI language | Persian only, RTL. The repo does not use `next-intl` message catalogs; strings are hard-coded Persian. Follow that. |
| Design system | Existing AuthKit "Midnight Blueprint" tokens + `front/src/components/ui/*`. No new theme. |
| Data layer | Server actions `front/src/app/actions/<model>/<act>.ts`, `AppApi` + cookies. |
| `activeRoleId` | Always from `satek_activeRoleId` cookie (server). Never from client state. |
| Types | `front/src/types/declarations/selectInp.ts` (`ReqType`). Regenerate backend declarations before starting (backend must be running with `deno task bc-dev`). |
| Editor | Custom `contentEditable` editor with RTL toolbar first. Tiptap/Lexical only with explicit approval. |
| Rich text storage | HTML string in `correspondence.content`. Must be sanitized at the boundary. |
| Feature gating | `FeatureGuard` / `useAuthStore().isFeatureEnabled()`; role panels via `PanelGuard`. |
| Testing | Playwright for e2e; lint + `tsc --noEmit` per phase; `pnpm build:strict` before merge. |

### Prerequisites

1. Backend on `main` running locally (`cd back && deno task bc-dev`).
2. `NEXT_PUBLIC_BACKEND_URL` points at the backend (`http://localhost:1370` by
   default in `front/src/lib/api.ts`; adjust to the actual port).
3. `ReqType` includes `correspondence`, `correspondenceRouting`,
   `correspondenceSignature`, `correspondenceTemplate`, `correspondenceCategory`,
   `correspondenceRule`, `correspondenceLink`, `correspondenceNotification`.
   If not, regenerate declarations and copy them into
   `front/src/types/declarations/selectInp.ts`.
4. At least one organization, unit, and user with a correspondence feature flag for
   manual testing.

---

## Phase 0 — Foundations (½–1 day)

**Why first:** every later phase needs consistent enum labels, lifecycle rules, error
mapping, and action wrappers.

Tasks:

- [x] `front/src/lib/correspondence-labels.ts` — enum arrays + Persian labels + tones.
- [x] `front/src/lib/correspondence-state.ts` — transition table, `canTransition`,
      `availableActions`, `isReadOnly`.
- [x] `front/src/lib/correspondence-errors.ts` — backend message → Persian message.
- [x] `front/src/components/correspondence/` badges + `letter-card.tsx` + empty state.
- [x] Server action files for all acts (backDocs §13), following the
      `organization/gets.ts` template.

Acceptance:

- Lint + typecheck pass.
- No UI routes.
- Unit-level sanity check: `canTransition("Draft","Cancelled") === true`,
  `canTransition("Archived","InProgress") === false`,
  `canTransition("Internal","Sent", "internal") === false`.

Verification:

```bash
cd front && pnpm lint && pnpm exec tsc --noEmit
```

---

## Phase 1 — Navigation, lists, notification bell (2–3 days)

**Why second:** gives a usable browsing surface and validates the read contract early.

Tasks:

- [x] Add "مکاتبات" sections to `front/src/lib/nav-config.ts` for `requests`,
      `unit-head`, `orghead`, `admin` (see prompts Phase 1 for exact items/gates).
- [x] Routes:
      `requests/correspondence`, `/outbox`, `/drafts`, `/tasks`;
      `unit-head/correspondence`; `orghead/correspondence`; `admin/correspondence`.
- [x] Inbox server page + client tabs (all/unread/overdue/pendingSignature/drafts).
- [x] Outbox server page + filters (status array, direction, type, priority, dates).
- [x] Drafts list.
- [x] `notification-bell.tsx` (count unread, popover, markRead, markAllRead).
- [x] Loading/error states per route.

Acceptance:

- Lists render real data; pagination works; filters survive refresh via URL params.
- Bell badge updates after markRead/markAllRead.
- Ordinary users see lists but no write affordances.
- `gets` vs `getInbox`/`getOutbox` response shapes handled correctly.

Verification: manual pass per role + lint/typecheck.

---

## Phase 2 — Document workspace, read-only (2–3 days)

**Why before actions:** the document page is the anchor for every later action and
for the editor.

Tasks:

- [x] Route `/<panel>/correspondence/[id]/page.tsx` (server) + client workspace.
- [x] Document sheet: header, meta grid, subject, sanitized body placeholder,
      attachments, tags.
- [x] Side panel: metadata card + timeline (`getTimeline`).
- [x] `markRead` on view.
- [x] AccessDenied on forbidden; Secret banner + hidden share/AI affordances.
- [x] Mobile tabs: متن / گردش کار / پیوست‌ها / اطلاعات.

Acceptance:

- First paint is server-rendered; no flicker.
- Timeline renders history/routings/signatures/links/notifications in a sensible
  order with Persian labels.
- Archived/Cancelled documents show a read-only state.

Verification: manual + lint/typecheck.

---

## Phase 3 — Lifecycle actions, compose, reply (4–6 days)

**Why now:** the lifecycle is the product's core; compose comes with it because a
draft is the entry point.

Tasks:

- [x] Compose route + form (react-hook-form + zod) with draft/register modes.
- [x] Sender/recipients repeatable editors (internal unit/user or external party).
- [x] Action bar driven by `availableActions` (status + direction + role/feature).
- [x] Dialogs: register, send, receive, refer (multi-row), assign, complete, cancel.
- [x] Reply composer + navigation to the created reply.
- [x] Bulk actions with partial-success reporting.
- [x] Unsaved-changes guard; double-submit protection.

Acceptance:

- Illegal transitions are impossible from the UI and server rejection is shown in
  Persian with a refresh.
- `reply` to an outgoing/internal original yields an internal draft; the UI explains
  it cannot be sent.
- `refer` is only offered on `Registered`.
- Manual number duplicate shows an inline field error.

Verification:

- Manual matrix: outgoing Draft → Registered → PendingSignature (via signatures) →
  Approved → Sent; incoming Draft → Registered → Received → Replied; internal never
  Sent.
- Lint/typecheck.

---

## Phase 4 — Editor, attachments, templates, AI assist (5–7 days)

**Why after the lifecycle:** the workflow must be usable even if the editor is plain.

Tasks:

- [x] `document-editor.tsx` (contentEditable, RTL toolbar, paste cleanup).
- [x] `front/src/lib/sanitize-html.ts` allowlist boundary; sanitize on save + render.
- [x] Attachment upload integration (metadata via `file.uploadFile`; binary path
      verified before implementation — see open questions).
- [x] Template picker + `renderPreview` + required variables.
- [x] AI: `classify` suggestion chips and `suggestRouting` → refer prefill.
- [x] Hide AI for Secret documents and when `canUseCorrespondenceAI` is absent.

Acceptance:

- Formatting round-trips after save/reload.
- XSS payloads are stripped.
- Persian IME works; toolbar keeps selection.
- AI never auto-applies without user acceptance; `applied:false` is respected.

Verification:

- Manual XSS checklist (`<script>`, `onerror`, `javascript:` href, `<iframe>`).
- Lint/typecheck; ask before adding any dependency.

---

## Phase 5 — Tasks center: routings + signatures (3–4 days)

Tasks:

- [x] `/<panel>/correspondence/tasks` using `getMyTasks`.
- [x] Grouping: overdue / today / this week / later; urgent/blocking badges.
- [x] `markRead`, `decide`, `complete` actions.
- [x] Signature panel inside the document workspace (`sign`, `reject`).
- [x] Refresh timeline + document after decisions.

Acceptance:

- Overdue tasks sort first and are visually distinct.
- Pending signature count matches the inbox `pendingSignature` tab.
- Only eligible users see sign/decide buttons.

Verification: manual per role + lint/typecheck.

---

## Phase 6 — Templates, categories, rules (4–6 days)

Tasks:

- [x] Templates list + form + variables editor + `renderPreview` live preview.
- [x] Categories list/tree + form.
- [x] Rules list + builder (trigger, ANDed conditions, ordered actions,
      stopOnMatch) + `test` + `activate`.
- [x] Feature-gated nav + AccessDenied on direct routes.
- [x] Delete confirmations and dependent-children error handling.

Acceptance:

- CRUD round-trips against the backend.
- UI cannot produce invalid enum values.
- Rule `test` shows matched/ruleId.

Verification: manual + lint/typecheck.

---

## Phase 7 — Reports and dashboards (2–3 days)

Tasks:

- [x] `/<panel>/correspondence/reports` with `getStats`, Persian date range,
      Recharts breakdowns, overdue and average resolution cards.
- [x] Dashboard stat cards on orghead/unit-head linking to filtered inbox.
- [x] Admin "اجرای خودکارسازی" with `runAutomation` + result summary.

Acceptance:

- Report totals match list pages for the same filters.
- Charts RTL, Persian labels.
- Secret counts respect API filtering.

Verification: manual + lint/typecheck.

---

## Phase 8 — Polish, accessibility, e2e (3–5 days)

Tasks:

- [x] Empty/loading/error states everywhere; skeletons match layout.
- [x] Keyboard shortcuts + command palette entries.
- [x] `aria-label`s, focus rings, dialog focus trap.
- [x] Help topics via `HelpLauncher`.
- [x] Playwright specs for main routes + role panels (`e2e/specs/correspondence.spec.ts`).
- [ ] Full lifecycle mutation specs (create → register → send, reply, refer → sign) — requires backend.
- [ ] `pnpm build:strict` (currently OOMs on repo-wide eslint; `pnpm exec next build` passes).

Acceptance:

- All e2e specs pass against a seeded backend.
- No console errors; no layout shift on RTL.
- Production build succeeds.

---

## Suggested PR slicing

| PR | Contents | Reviews focus |
|---|---|---|
| 1 | Phase 0 | enum/label correctness, action wrappers, error mapping |
| 2 | Phase 1 | read contract, list shapes, role gates |
| 3 | Phase 2 | document page, timeline, confidentiality UX |
| 4 | Phase 3 | lifecycle matrix, dialogs, reply semantics |
| 5 | Phase 4 | editor, sanitizer, uploads, AI gating |
| 6 | Phase 5 | task center, signatures |
| 7 | Phase 6 | admin catalog |
| 8 | Phase 7 + 8 | reports, e2e, polish |

Each PR should include the exact screenshots for RTL desktop and mobile, plus
lint/typecheck output.

---

## Risks and open questions

1. **Editor choice.** The product wants rich text, but no editor dependency exists.
   Start with the dependency-free editor; get explicit approval before installing
   Tiptap/Lexical. If approval is granted, isolate the editor behind
   `document-editor.tsx` so swapping is cheap.
2. **Sanitization.** There is no sanitizer dependency. A hand-written allowlist is
   acceptable as an interim boundary, but a battle-tested sanitizer is preferred
   before production. Ask for approval.
3. **Binary attachment upload.** Resolved: multipart `POST /lesan/file/uploadFile`
   with `lesan-body` + `file` (fallback `/file/uploadFile`), forwarded through the
   `uploadAttachment` server action.
4. **Organization selection.** Non-Manager users must not choose an arbitrary
   organization. Resolve it from the active role scope, then the user's first
   organization; ask if a unit-scoped role has no organization.
5. **Secret caching.** Never cache Secret documents or notification lists across
   roles. Invalidate client caches on `activeRoleId` change.
6. **`gets` vs paged endpoints.** Only `getInbox`/`getOutbox` are paged. Keep the
   response handling explicit to avoid `items`/array mix-ups.
7. **Feature flag rollout.** Existing users may not have correspondence features.
   Ship the nav gated and verify with a Manager (bypass) before enabling flags.
8. **Notification delivery.** `email`/`sms` may no-op; UI must not promise delivery
   beyond in-app status.

---

## Definition of done

- [ ] Every route has loading, empty, error, and access-denied states.
- [ ] All enum values display in Persian; all API values stay Latin.
- [ ] Lifecycle buttons match the state machine; server rejections are shown and the
      page refreshes.
- [ ] Rich text is sanitized on write and on render.
- [ ] Secret/Confidential UX matches the backend rules.
- [ ] `activeRoleId` never comes from client state.
- [ ] Nav is role/feature gated in all four panels.
- [ ] Playwright covers: create→register→send, reply-to-incoming, refer→sign→
      complete→archive, Ordinary read-only, feature-gated screens.
- [ ] `pnpm build:strict` passes.
- [ ] No new dependency without recorded approval.
