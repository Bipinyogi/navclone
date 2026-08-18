# UI/UX Rules — Same Day Courier Ops System

**Binding rules for all design and frontend work.**  
Derived from [Figma: Seven essential UI design principles](https://www.figma.com/resource-library/ui-design-principles/), adapted for an **internal operations tool** (not a marketing site). Ops, Accounts, and Admin must move fast under pressure; clarity beats decoration.

When these rules conflict with visual flourish, **usability wins**.

---

## Product context (read first)

- Audience: trained internal staff (Ops, Accounts, Admin), not the public.
- Primary jobs: create/edit jobs, assign drivers, capture POD, run invoices.
- Density is allowed when it reduces clicks; clutter is not.
- Safety-critical actions (post-Delivered edits, invoicing, locks) must be unmistakable.

---

## Principle 1: Hierarchy

Users must recognize what matters first without hunting.

### Rules
1. **One primary action per screen.** Examples: “Create job”, “Assign driver”, “Run invoice”. Secondary actions stay visually quieter.
2. **Page title = current task**, not a vague label. Prefer “Job SDC-20260810-0042” over “Details”.
3. **Status and money sit high in the visual order** on job views (status, quote, driver cost, account name) — these are what Ops glance for.
4. Use **size, weight, and spacing** — not extra color chrome — to show importance.
5. First viewport of a list/detail page: identity + status + primary CTA. Push secondary metadata below or behind progressive disclosure.

### Anti-patterns
- Equal-weight buttons competing for attention
- Dense metadata strips above the fold that bury the task
- Decorative hero layouts on ops screens

---

## Principle 2: Progressive disclosure

Show only what is needed for the current step; reveal the rest on demand.

### Rules
1. **Multi-step flows** (job create, invoice run): one clear step at a time, with “where I am / how many steps left”.
2. **Advanced / rare fields** (surcharges, CX fallback, admin overrides) stay collapsed or on secondary panels until needed.
3. **Edit notes** appear only when the rule requires them (e.g. post-Delivered edits) — then they are mandatory and obvious, not optional fine print.
4. **Master DB / Admin CRUD** can be denser; Ops daily screens stay lean.
5. Never dump every job field on create. Sequence: Account → Stops → Vehicle → Quote → Confirm.

### Anti-patterns
- Long single-page forms that cause abandonment
- Hiding required validation until submit without inline guidance
- Wizard steps with no progress indicator

---

## Principle 3: Consistency

Same thing, same place, same behavior — everywhere.

### Rules
1. **Shared components only** for buttons, inputs, selects, tables, status badges, dialogs, empty states, toasts.
2. **Status badges** use one vocabulary and color mapping across list, detail, and invoice screens (Booked → … → Invoiced).
3. **Navigation** structure stays stable: same top/side nav, same role-filtered items, same page chrome.
4. **Destructive / locking actions** always use the same confirmation pattern (wording + placement + confirm control).
5. Deviate from a pattern only with a documented reason (usually a safety rule from `claude.md`).

### Anti-patterns
- One-off button sizes/colors per page
- Different words for the same action (“Save” vs “Update” vs “Submit” for the same intent)
- Role-specific layouts that reinvent navigation instead of filtering it

---

## Principle 4: Contrast

Use contrast to direct attention and reduce mistakes.

### Rules
1. **Primary CTA** = highest contrast control on the screen.
2. **Destructive / irreversible** (delete, lock job, mark invoiced) = distinct warning treatment; never styled like a casual primary save.
3. **Secondary actions** (Cancel, Back) stay lower contrast so they don’t compete.
4. **Disabled / locked fields** must look disabled (and still explain *why* when possible — e.g. “Locked after invoicing”).
5. Text and interactive targets meet **WCAG AA** contrast minimums (see Accessibility).

### Anti-patterns
- Red used only for decoration
- Multiple high-contrast buttons in one action row
- Placeholder-gray text for important values (quote, status)

---

## Principle 5: Accessibility

Inclusive defaults are required, not optional polish.

### Rules
1. Meet **WCAG 2.2 AA** for contrast, focus, and keyboard access on all interactive flows.
2. Every interactive control is reachable and operable by **keyboard** (Tab / Enter / Escape / Arrow where lists require it).
3. Visible **focus rings** — never `outline: none` without a clear replacement.
4. Form fields have **visible labels** (not placeholder-only labels).
5. Errors are announced in text next to the field; don’t rely on color alone.
6. Status is not color-only: pair color with label/icon text (“Delivered”, “Invoiced”).
7. Hit targets ≥ **44×44px** on pointer UIs used by Ops under time pressure.
8. Prefer semantic HTML (`button`, `table`, `nav`, headings) before ARIA.

### Anti-patterns
- Icon-only controls with no accessible name
- Modals that trap focus incorrectly or don’t restore focus on close
- Tiny table action links that are hard to hit

---

## Principle 6: Proximity

Things that belong together stay together.

### Rules
1. Group by task: **Account + billing notes**, **Stops list**, **Pricing (quote / driver cost)**, **Driver + ETA**, **POD**, **Audit / edit log**.
2. Playback-style controls stay in one cluster; exit/cancel stays apart so it isn’t hit by accident (same idea as Figma’s streaming example).
3. Table row actions sit with the row; bulk actions sit in a dedicated bar.
4. Related validation messages sit next to the field they explain.
5. Money fields (`quote` vs `driver_cost`) are visually grouped but **clearly labeled as separate** — never look like one derived value.

### Anti-patterns
- Mixing POD fields into pricing blocks
- Putting “Mark Invoiced” next to “Save draft”
- Orphan labels far from their inputs

---

## Principle 7: Alignment

Clean alignment creates speed and trust.

### Rules
1. Use a **consistent grid / page shell** (content max width, shared gutters, aligned page header).
2. Forms align labels and fields to one vertical rhythm.
3. Tables: consistent column alignment (text left, numbers/money right, dates one format).
4. Stack pages so list → detail → edit feel like the same product, not three different apps.
5. Prefer fewer columns with clear scan lines over decorative asymmetry on ops screens.

### Anti-patterns
- Ragged left edges across a form
- Mixed date/number formats in one table
- Cards-for-everything layouts that break scanability (see Cards policy below)

---

## Ops-specific UX rules (beyond Figma’s seven)

### Navigation & findability
1. Global nav shows only what the **current role** can use (hide, don’t tease disabled dead-ends — except when teaching “ask Admin”).
2. Job list is the Ops home: fast filters (status, account, date, driver) and a clear path to create.
3. Detail pages always offer an obvious way **back to the list** without browser-back dependence.
4. Admin Master DB is clearly separated (labelled Admin) so Ops never land there by accident.

### Feedback & trust
1. Every successful write gets a short confirmation (toast or inline), especially for money and status changes.
2. Failed server rules (mandatory note, locked job, role denial) return **human-readable** errors in the UI — never silent failure.
3. Loading states replace the actionable region (button busy / table skeleton), not a blank page.
4. Empty states explain the next action (“No delivered jobs ready to invoice — check job status”).

### Safety & irreversible actions
1. Confirm before: invoicing, permanent locks, deletes, and Admin overrides of locked jobs.
2. Post-Delivered edit: note field is required and visually blocking before save.
3. Read-only for Accounts looks read-only (no edit chrome that 403s after click).

### Speed of use
1. Prefer **keyboard-friendly** create/edit (tab order matches reading order).
2. Default filters and sensible defaults beat empty screens.
3. Avoid unnecessary modals for routine edits; use them for confirms and focused capture (POD, mandatory note).
4. Don’t animate in ways that delay data visibility; motion is for orientation, not spectacle.

---

## Visual system constraints (frontend)

These keep the product coherent and avoid generic “AI dashboard” looks while staying ops-appropriate.

1. **One composition per view** — the screen has one job. No marketing hero, no stat-strip theatre on first load unless it is the actual task.
2. **Brand secondary to task** in the app chrome; product name can live in nav, not as a hero takeover.
3. **Typography**: purposeful, readable UI fonts (avoid Inter/Roboto/Arial defaults if the project sets a kit). Body text must stay highly legible at table density.
4. **Color**: define CSS variables for surface, text, border, primary, danger, warning, success, and each `JobStatus`. No purple-gradient clichés; no glow-heavy dark chrome unless explicitly chosen later.
5. **Cards**: default **no cards**. Use cards only when they contain a discrete interactive unit (e.g. a stop editor). Prefer layout, spacing, and dividers.
6. **Background**: subtle atmosphere is fine in shell; never sacrifice contrast or scan speed for decorative gradients on data screens.
7. **Motion**: 2–3 intentional uses max per major flow (e.g. panel enter, status change, toast). No constant motion on tables.
8. **Responsive**: usable on laptop-first ops widths; don’t break critical flows on tablet. Mobile is secondary but must not trap users on key actions if used.

---

## Screen checklist (use before shipping UI)

- [ ] Can a new Ops user tell the **primary action** in under 3 seconds?
- [ ] Is anything safety-critical (lock / invoice / post-delivered edit) visually distinct?
- [ ] Are role permissions reflected in the UI **and** enforced server-side (UI never the only gate)?
- [ ] Keyboard: can you complete the happy path without a mouse?
- [ ] Contrast and focus states checked?
- [ ] Errors and empty states explain the next step?
- [ ] `quote` and `driver_cost` never look interchangeable?
- [ ] Progressive disclosure: no unnecessary fields on the happy path?
- [ ] Alignment/proximity: related fields grouped; dangerous actions separated?
- [ ] Consistent components used (no one-off styles)?

---

## Pro tips (from Figma, applied here)

1. **Apply perspective** — place fields in the order Ops actually works (account → stops → vehicle → price → dispatch → POD → invoice).
2. **Make it effortless** — stable nav, clear feedback, search/filter where lists grow.
3. **Shortcuts** — add keyboard shortcuts only after core flows work; document them in UI.
4. **Conduct testing** — watch real Ops/Accounts complete Phase demo tasks; fix friction before adding features.

---

## Source

- Figma Resource Library: [7 Key UI Design Principles](https://www.figma.com/resource-library/ui-design-principles/)  
  Hierarchy · Progressive disclosure · Consistency · Contrast · Accessibility · Proximity · Alignment
- Product constraints: `claude.md` (roles, money fields, locking, phase order)

**Agent instruction:** For all design and frontend work in this repo, follow this file. If a visual idea conflicts with these rules, follow this file.
