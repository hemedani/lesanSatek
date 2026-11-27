# Correspondence Frontend — Implementation Prompts

Use these prompts phase by phase. Each prompt is self-contained enough to hand to an
implementation agent. Read `front/backDocs/34-correspondence-backend-api.md` first —
it is the contract. Read `front/plan/01-correspondence-frontend-plan.md` for ordering
and verification.

---

## Global rules (apply to every prompt)

```
You are adding the Correspondence (office automation) domain to the existing
Next.js 16 App Router frontend in front/.

Non-negotiable conventions:
- All user-facing text is Persian and the layout is RTL. Set dir="rtl" on new
  interactive primitives; use logical CSS properties (ps/pe, ms/me, start/end).
- Reuse the existing design system: PageHeader, Card, Button, Badge, EmptyState,
  Pagination, FilterSelect, StatCard, HelpLauncher, sonner toasts, lucide-react
  icons. Follow the AuthKit "Midnight Blueprint" tokens already in globals.css.
  Do not invent a second theme.
- Data access only through server actions in front/src/app/actions/<model>/<act>.ts,
  mirroring the existing organization/gets.ts pattern. activeRoleId comes from the
  cookie via getActiveRoleId(); never from component state.
- Types come from front/src/types/declarations/selectInp.ts (ReqType). Do not
  hand-write response interfaces that duplicate the generated schema; use ReqType
  and small local view types only where necessary.
- Feature checks use useAuthStore().isFeatureEnabled() or FeatureGuard; role panels
  use PanelGuard. Manager/Admin/OrgHead bypass is already implemented.
- Never trust client-side role checks for security; they are UX only. Surface
  server errors instead of hiding them.
- No new dependencies without explicit approval. No emojis in code. No comments
  unless they explain a non-obvious invariant.
- RTL numbers: use Persian digits only for display; send Latin digits to the API.
- Dates: display with date-fns-jalali; send ISO strings to the backend.
- Keep files small and colocated: page.tsx (server), *-client.tsx (client),
  components under front/src/components/correspondence/.
- After each phase run: pnpm lint && pnpm exec tsc --noEmit
  (or pnpm build:strict when the phase is complete).
```

---

## Phase 0 — Foundations

```
Goal: create the shared vocabulary and contracts for correspondence so later phases
do not duplicate enum/label logic.

Deliverables:
1. front/src/lib/correspondence-labels.ts
   - Export DIRECTION, TYPE, STATUS, PRIORITY, CONFIDENTIALITY, ROUTING_ACTION,
     ROUTING_STATUS, SIGNATURE_ROLE, SIGNATURE_STATUS arrays exactly as in the
     backend reference.
   - Export label maps (fa) and tone maps for each enum.
   - Tone maps must resolve to existing badge classes (electric-iris, amber, emerald,
     rose, fog, sky). No new colors.
2. front/src/lib/correspondence-state.ts
   - Mirror the backend transition table and canTransition(from, to, direction).
   - Export availableActions(doc) returning named actions:
     register | send | receive | refer | reply | assign | complete | archive |
     cancel | sign, filtered by status + direction + role/feature flags passed in.
   - Export isReadOnly(doc) for Archived/Cancelled.
3. front/src/lib/correspondence-errors.ts
   - mapCorrespondenceError(message: string): string using the backend fragments
     documented in backDocs §11. Fallback: "خطا در انجام عملیات".
4. front/src/components/correspondence/
   - status-badge.tsx, direction-badge.tsx, priority-badge.tsx,
     confidentiality-badge.tsx (lock/shield icon for Confidential/Secret).
   - letter-card.tsx: compact list item showing number, subject, sender/owner unit,
     direction, status, priority, due date, unread dot, and confidentiality badge.
     Whole card is a link; no nested interactive elements.
   - empty-state wrappers using the existing EmptyState component.
5. Server action scaffolding for all correspondence model acts (see backDocs §13).
   Each file: credentials via getToken/getActiveRoleId, try/catch returning
   { success:false, body:{ message } }, sensible default `get` projection.

Acceptance:
- No page routes yet.
- pnpm lint and pnpm exec tsc --noEmit pass.
- Every label appears in Persian; no English enum value is rendered.
```

---

## Phase 1 — Navigation, inbox, outbox, notification bell

```
Goal: users can browse correspondence by box and see unread notifications.

Routes (add to the relevant panels):
- /requests/correspondence            inbox + tabs
- /requests/correspondence/outbox     outbox
- /requests/correspondence/drafts     drafts
- /unit-head/correspondence           inbox (UnitHead)
- /orghead/correspondence             inbox (OrgHead)
- /admin/correspondence               all (Manager/Admin)

Nav (front/src/lib/nav-config.ts):
- In the "requests" panel add a section "مکاتبات" with:
  صندوق ورودی /requests/correspondence, صندوق خروجی .../outbox,
  پیش‌نویس‌ها .../drafts, وظایف من .../tasks.
- In unit-head and orghead add "مکاتبات" → "صندوق ورودی" and "گزارش مکاتبات"
  (report item gated by canViewCorrespondenceReports).
- In admin add "مکاتبات" → "همه مکاتبات" and "تنظیمات مکاتبات" (templates/rules),
  gated by canManageCorrespondenceTemplates / canManageCorrespondenceRules.
- Use the Mail/MailOpen/Send/FileText lucide icons already available.

Pages:
1. Inbox page.tsx (server): read searchParams (filter, page). Call getInbox with
   filter and limit 12. For tab counts call getInbox once per filter with limit 1
   and read `total` (do NOT use correspondence.count for inbox semantics — count
   has different filters). Keep the calls parallel.
2. Client list with tabs: همه | خوانده‌نشده | دارای تأخیر | در انتظار امضا |
   پیش‌نویس‌ها. Tabs drive ?filter=. Show Pagination.
3. Outbox page.tsx: getOutbox with status as an array (e.g. Sent/Replied/Approved).
   Filters: direction, type, priority, date range. Remember: outbox status is an
   array; do not reuse the inbox filter state shape.
4. Notification bell: front/src/components/correspondence/notification-bell.tsx
   - count({ unread: true }) on mount and on route change (client).
   - Popover lists latest 10 via gets({ unread:true, limit:10 }).
   - "خواندن همه" calls markAllRead and refreshes the badge.
   - Clicking an item calls markRead then navigates to the letter.
   - Add the bell to PanelHeader (or the sidebar header) only once, not per page.
5. Loading/error files colocated for each route (copy the requests panel pattern).

Acceptance:
- Inbox, outbox, drafts render with real data and Persian labels.
- Empty, loading, and error states exist.
- No hard-coded organization or unit IDs.
- Ordinary users can read and mark read but see no create/register/send buttons.
```

---

## Phase 2 — Document workspace (read-only first)

```
Goal: the core reading experience: a modern rich-text document, not a formal
letterhead.

Route: /<panel>/correspondence/[id]/page.tsx (and the requests panel equivalent).

Layout (desktop):
- Left/main column: document sheet.
  - Header row: number chip + status badge + confidentiality badge + priority.
  - Subject as H1.
  - Meta grid: direction, type, sender (internal unit/user or external party),
    recipients (to/cc/bcc), registered date, due date, category, tags.
  - Body: render doc.content as HTML through a dedicated DocumentBody component.
    For now, render safely (see Phase 4 sanitizer note); if content is empty show
    a muted "بدون متن" placeholder.
  - Attachments list: file name, size, type icon, download/open link. Use the
    existing file URL conventions.
- Right column (sticky on xl):
  - Action bar (Phase 3 will wire it; render disabled placeholders now).
  - "اطلاعات" card: createdBy, ownerUnit, assignedTo, template, thread link.
  - Timeline card (getTimeline): history + routings + signatures + links sorted.
- Tabs under the sheet on mobile: متن | گردش کار | پیوست‌ها | اطلاعات.

Data:
- get({ _id }) with a projection covering all fields used above (including
  organization, createdBy, senderUnit, ownerUnit, assignedTo, category, template,
  attachments, tags, replyTo, readByUsers).
- getTimeline({ _id }) for the side panel.
- On mount call markRead({ _id }) (fire-and-forget, then router.refresh() optional).

Access:
- If the page errors with forbidden, render AccessDenied.
- Secret documents: hide external dispatch/share affordances and AI; show a "محرمانه"
  banner explaining limited visibility.

Acceptance:
- The document is readable and printable without the timeline.
- No raw HTML styling leaks from the editor (headings/lists/links/blockquote styled).
- Refresh keeps the page consistent; no client-only data dependency for first paint.
```

---

## Phase 3 — Lifecycle actions, compose, reply, refer, assign

```
Goal: users can create, register, send, receive, refer, assign, complete, archive,
cancel, and reply. Buttons must be computed from lifecycle + role/feature, and
server errors must be shown.

Compose route: /<panel>/correspondence/new (and /requests/correspondence/new for
Employee with canManageCorrespondence).

Compose form (react-hook-form + zod):
- direction (segmented: ورودی/خروجی/داخلی), type, priority, confidentiality.
- subject (required), summary, body (Phase 4 editor; textarea fallback now).
- sender: internal unit/user OR external party (name, organizationName, address,
  phone, email, referenceNumber).
- recipients: repeatable rows with kind to/cc/bcc, internal unit/user OR external.
- category, template (optional), tags, attachments.
- dueDate, referenceNumber, language (default fa).
- Two submit modes: "ذخیره پیش‌نویس" → add (registerNow false);
  "ثبت و شماره‌گذاری" → add with registerNow true (requires canManageCorrespondence).
- Organization: take from the active role scope when present; otherwise from the
  user's first organization. Do not expose a free-form organization field to
  non-Manager/Admin.

Action bar rules (use correspondence-state.ts):
- Draft: ثبت و شماره‌گذاری (register), ویرایش, حذف (Manager/Admin), لغو.
- Registered: دریافت (incoming only), ارجاع, تخصیص, تکمیل, بایگانی, لغو.
  (No send: send is outgoing-only and outgoing needs Approved first.)
- InProgress: دریافت (incoming only), ارجاع, تخصیص, تکمیل, رد, لغو.
- PendingSignature: تأیید/رد from the signature panel (Phase 5), لغو.
- Approved: ارسال (outgoing), تکمیل, لغو.
- Sent: پاسخ, تکمیل, بایگانی.
- Received: پاسخ, تکمیل, بایگانی.
- Replied: تکمیل, بایگانی.
- Completed: بایگانی.
- Rejected: بایگانی, لغو.
- Archived/Cancelled: read-only.

Dialogs (one component each, base-ui dialog primitives already used in the app):
- register-dialog: optional manual number + date; inline error for duplicate number.
- send-dialog: optional note; confirm.
- receive-dialog: optional note.
- refer-dialog: one or more routing rows (unit required, user optional, action,
  instruction, dueDate, urgent/blocking, cc). Block submit if a row has no unit.
- assign-dialog: ownerUnit and/or assignedTo.
- complete-dialog: optional comment. If the server rejects because blocking
  routings are open, show which routings are pending instead of retrying.
- cancel-dialog: reason required.
- reply-composer: opens compose prefilled from the original (subject "Re: ...",
  direction computed by the backend — do not send direction). Explain in helper
  text that replying to an outgoing/internal letter creates an internal draft that
  cannot be sent.

Reply flow:
- Call reply({ _id, subject, content, attachmentIds }).
- Navigate to the returned reply document.
- Do not assume the original is Replied; refetch it before showing that status.

Bulk actions (list pages):
- Selection mode on inbox/outbox with checkboxes.
- bulkAction({ _ids, action, payload }).
- Show succeeded count and a details list for failed items.

Acceptance:
- Illegal transitions are never offered; if the server rejects anyway, the toast
  shows the mapped Persian error and refreshes the document.
- Unsaved-changes guard on compose.
- Registering twice cannot happen (disable while pending).
```

---

## Phase 4 — Rich-text editor, attachments, template picker, AI assist

```
Goal: a Persian RTL rich-text writing surface that feels like a modern document
editor, plus attachment upload and AI suggestions.

Editor decision: the product wants a "modern rich-text document" reading/compose
surface, not a formal letterhead. The editor library is NOT yet chosen. Do not
install Tiptap/Lexical/Quill/etc. without explicit approval.

Step 4a — dependency-free usable editor:
- Build front/src/components/correspondence/editor/document-editor.tsx using
  contentEditable with a sticky toolbar: bold, italic, underline, H2/H3, bullet and
  numbered lists, blockquote, link, align start/center/end, undo/redo, clear format.
- dir="rtl", Persian labels, keyboard shortcuts. Emit HTML via onInput.
- Respect the document sheet typography (no inline font-family/size beyond the
  allowed tags).
- Toolbar buttons must not steal selection (preventDefault on mousedown).
- Paste: strip foreign styles, keep text + basic tags.

Step 4b — sanitization:
- Add one sanitizer boundary: front/src/lib/sanitize-html.ts with an explicit
  allowlist (p, br, strong, b, em, i, u, s, h2, h3, ul, ol, li, blockquote, a,
  span, div; href only http/https/mailto; no style attributes except text-align;
  no script/iframe/object/embed).
- Sanitize before saving and before rendering DocumentBody.
- If a robust sanitizer requires a new dependency, stop and ask for approval; do
  not ship a regex-only sanitizer as the final solution.

Step 4c — attachments:
- Use the existing file upload flow (front/src/app/actions/file/uploadFile.ts).
  The backend only stores metadata: upload the binary to the configured file
  storage/static path first, then call uploadFile with { name, mimeType, size, type }.
  If the repo has no binary upload endpoint, ask before inventing one.
- Attachment chip list with remove; upload progress; size limit messaging.

Step 4d — templates:
- gets({ organizationId, isActive: true, direction }) → template picker.
- Selecting a template calls renderPreview({ _id, values }) and fills subject/body.
- Show required variables from template.variables[]; block insert until required
  values are provided.

Step 4e — AI assist (canUseCorrespondenceAI only):
- "پیشنهاد طبقه‌بندی" calls classify({ _id, force }).
- Render confidence, keywords, entities, suggested category/type/priority/
  confidentiality as accept/reject chips. If applied is false, accepting means
  calling update with the chosen values.
- "پیشنهاد مسیر" calls suggestRouting({ _id }); show score + reason per unit and a
  button that opens the refer dialog prefilled. Never auto-refer.
- Hide all AI for Secret documents and when the feature is absent.

Acceptance:
- Content round-trips: save → reload → identical visible formatting.
- No XSS: script/iframe/onerror payloads are removed.
- Editor works with Persian keyboard/IME and RTL alignment.
- Lint/typecheck pass; no new dependency unless approved.
```

---

## Phase 5 — Tasks center: routings and signatures

```
Goal: UnitHead/Employee see what they must act on and can decide/sign/complete.

Routes:
- /<panel>/correspondence/tasks → getMyTasks({ status: pending/in_progress/overdue,
  action, dueBefore, page, limit }).
- Signature inbox: correspondenceSignature.gets({ status: ["pending"] }) joined with
  the correspondence subject (fetch correspondence by ids or use getTimeline).

Task list:
- Group by "دارای تأخیر" / "امروز" / "این هفته" / "بعداً" using dueDate.
- Each row: subject, from unit/user, action, instruction, dueDate, isUrgent,
  isBlocking. Link to the document.
- Actions: markRead, decide(approve/reject), complete(comment).

Signature panel (inside document workspace):
- List signatures ordered by order: role, user, status, comment, signedAt.
- For the current user's pending signature show امضا / رد with comment.
- After a decision, refetch getTimeline and the document.
- Advise the user that PendingSignature → Approved happens when the signature flow
  resolves; never set status client-side.

Acceptance:
- Overdue items are visually distinct and sorted first.
- Decide/complete errors are mapped to Persian and the list refreshes.
- No routing/signature mutation is offered to roles without permission.
```

---

## Phase 6 — Templates, categories, rules (admin/settings)

```
Goal: Manager/Admin/OrgHead/UnitHead (per feature) can manage the automation
catalog.

Screens (admin panel; orghead can reuse via a settings subroute):
- /admin/correspondence/templates: list + create/edit/duplicate/activate/remove.
  Form fields from backDocs §3.5. Variables editor (key/label/type/required/default/
  source). Live preview via renderPreview with sample values.
- /admin/correspondence/categories: list (tree via parentCategory), create/edit,
  keywords chips, default priority/confidentiality, default assignee unit.
- /admin/correspondence/rules: list sorted by priority; create/edit rule with
  trigger select, condition rows (field/operator/value/valueType), action rows
  (type/params JSON or structured inputs for common actions), stopOnMatch switch.
  "آزمایش" calls test({ _id, context }) and shows matched/ruleId.
  "فعال/غیرفعال" calls activate.

UX rules:
- Show the full trigger/condition/action vocabulary in Persian; keep the stored
  values Latin.
- Validate: at least one condition and one action before save.
- Rule priority is a number; explain lower number = earlier evaluation.
- Deleting a template/category/rule requires confirmation and must display the
  server error if children still reference it.

Acceptance:
- CRUD round-trips with real backend data.
- Invalid enum values cannot be produced by the UI.
- Feature gates hide the nav and show AccessDenied on direct navigation.
```

---

## Phase 7 — Reports and dashboard integration

```
Goal: give OrgHead/UnitHead/Manager a correspondence overview.

Deliverables:
1. /<panel>/correspondence/reports (gated by canViewCorrespondenceReports):
   - getStats({ organizationId, fromDate, toDate }) with a Persian date range picker
     (date-fns-jalali).
   - Cards: total, overdue, averageResolutionHours (format as "ساعت" with one
     decimal), unread (from notification count).
   - Recharts bars: byStatus, byDirection, byType, byPriority; a confidentiality
     breakdown that makes Secret counts visible only to authorized viewers.
   - Empty state when total = 0.
2. Dashboard cards:
   - Add "مکاتبات در انتظار" (getInbox pendingSignature total) and
     "دارای تأخیر" (getInbox overdue total) to the orghead/unit-head dashboard
     using the existing StatCard/NavCard components.
   - Link cards to the filtered inbox.
3. Admin: "اجرای خودکارسازی" button calling runAutomation({ organizationId })
   with a confirmation; render { dueSoon, overdue, unclassified, scheduledRules,
   notificationsCreated }.

Acceptance:
- Numbers match the list pages for the same filters.
- Charts have RTL legends and Persian tick labels.
- Reports never expose Secret totals to unauthorized roles (rely on the API).
```

---

## Phase 8 — Polish, accessibility, e2e

```
Goal: production-quality finish.

- Keyboard: command palette entries for "مکاتبه جدید", "صندوق ورودی", "وظایف من".
- Accessibility: focus rings, aria-labels on icon buttons, dialog focus trap, RTL
  screen-reader labels.
- Performance: server-render lists; client components only for interaction. Project
  only needed fields. Avoid fetching the full document for list rows.
- Empty/loading/error states for every route; skeletons mirror the real layout.
- Help: add HelpLauncher topics for inbox, compose, lifecycle, tasks, templates.
- E2E (Playwright, e2e/ folder): one spec per flow:
  create draft → register → send (outgoing) → reply (incoming original) →
  refer → sign → archive; plus permissions (Ordinary read-only, FeatureGuard).
  Use the existing seed script and base URL conventions.
- Final gate: pnpm build:strict.
```

---

## Anti-patterns to reject during review

- Rendering raw `doc.content` without sanitization.
- Duplicating enum arrays/labels in multiple components.
- Assuming every list endpoint returns `{ items, total }`.
- Using `gets` for outbox status as a string (it must be an array).
- Offering `send` for internal documents or for outgoing documents before `Approved`.
- Auto-referring from `suggestRouting`.
- Writing `status` through `update`.
- Passing `activeRoleId` from a client component.
- Hiding server errors behind a generic "خطا" without mapping known fragments.
- Adding an editor dependency without approval.
- Using `dangerouslySetInnerHTML` on server without the shared sanitizer.
