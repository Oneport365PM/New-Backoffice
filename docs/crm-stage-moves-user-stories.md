# CRM stage moves & deal page: user stories (in Jira: epic V2-3818)

> Proposed Jira epic: **CRM stage moves and deal page v1** (project V2). Reporter: Fuad Tayo-Subair.
> Source: "CRM stage moves: dropdowns" doc (Simplified v3, 8 Dec 2026) plus the agreed changes.
> Design: Figma file **CRM Improvements v1.2** (Product team), screens referenced as [S##].
> Frontend work starts after design sign-off.
> Assignees: frontend stories go to Micheal Olaniran. Each story that needs backend work has a sub-task **API Development** (no description) assigned to Adebiyi Tope.

**Shared rule for every question below:** one choice, shown as pill buttons. **Others** opens a text box that must be filled in. The confirm button stays disabled until there's a valid answer. The answer is saved on the deal and in its history.

---

## Story 1: Pipeline stage transitions (V2-3819, API sub-task V2-3823)
**As** Sales, **I want** every stage move to ask the right question and follow the right rules, **so that** the pipeline reflects real progress and every move is explained.

*Sub-task: API Development (Adebiyi Tope)*

**How a move starts**
- By dragging a card on the board, or from the stage picker on the deal page [S06]. Both run the same flow.
- Every move opens a modal with **From → To** chips and the question for that move.

**Prospect → Contacted** [S07]
- Question **"How did we make contact?"**: Call answered · Email / WhatsApp reply · Meeting held · Customer contacted us · Referral · Others.
- History: "Moved deal from Prospect to Contacted", with the answer.

**Into Qualified (or any later stage) for the first time**
- A deal can't reach Qualified or later until Finance approves it.
- If the deal hasn't been sent to Finance, the move opens **Send to Finance** (Story 2) instead.
- If Finance has approved it, the modal shows "Finance approved: {customer type} · {Tier} tier" with an optional comment and no question [S17].
- If Finance disqualified it, the move is blocked: "Finance's decision is final for this deal".
- History: "Moved deal from Contacted to Qualified".

**Qualified → Quote Issued**
- **No RFQ on the deal** [S18]:
  - the modal says "No RFQ yet. This deal can move to Quote Issued once an RFQ is created for it.";
  - it offers **Request RFQ**, which opens the RFQ form linked to the deal; the deal doesn't move;
  - roles that can't create RFQs see "Ask someone who can".
- **With an RFQ** [S19]: question **"Quote type"**: New RFQ · Revised quote · Re-quote after rate change · Others.
- This applies to every forward move into Quote Issued.

**Closing a deal (Won or Lost)** [S20, S21]
- **Close deal**, or moving to Closed, opens the modal with **Won · Lost** pills. Closing is manual only.
- **Won** asks **"Why did we win?"**: Price · Transit time · Service scope · Existing relationship · Payment terms · Others.
- **Lost** asks **"Why did we lose this deal?"**: Price too high · Lost to a competitor · Shipment cancelled · No response / quote expired · Failed qualification · Can't serve route or cargo · Others. It can be used from any stage.
- Switching between Won and Lost swaps the question and keeps each answer. The Lost answer becomes the deal's lost reason.
- Choosing Won on a deal that hasn't been through Finance sends it to Finance first (Story 2).

**Moving back** [S22]
- Any move to an earlier stage asks **"Why is this deal moving back?"**: Requirements changed · Details incomplete · Moved by mistake · Others.
- This includes reopening a Won or Lost deal, which clears the outcome.
- Moving back is always allowed. The Finance and RFQ rules apply only to forward moves.
- A deal Finance already approved never needs Finance again, even after moving back.

---

## Story 2: Send a deal to Finance (V2-3820, API sub-task V2-3824)
**As** Sales, **I want** to send a customer to Finance with the payment basis I'm requesting and the documents needed, **so that** Finance can set the customer tier.

*Sub-task: API Development (Adebiyi Tope)*

- **Opened from:** the **Send to Finance** header button on Contacted deals, a forward move to Qualified or beyond on a deal that hasn't been through Finance (Story 1), or **Resend to Finance** after Finance asks for more information (Story 3).
- **Step 1, Payment basis requested** [S08]: Trial · Basic · Prime · FreightSaver Finance. The selected option's description shows underneath:
  - Trial: "Pays at booking (proforma)."
  - Basic: "Pays on arrival, before documents release."
  - Prime: "Pays within 7 days of document release."
  - FreightSaver Finance: "Pays later through a financing partner."
- **Step 2, Documents** [S09]: the document list for the chosen basis, with documents already on file filled in. There's an optional note.
- **Success** [S10]: the OP ID above the company name, then "{Basis} requested".
- The deal card pill reads **Requested** while Finance has it.
- History: "Sent to Finance for review", with the payment basis and number of documents.
- **One request per deal:** once sent, Sales can't send again unless Finance asks for more information. Send to Finance is disabled with a reason when it can't be used.

---

## Story 3: Finance review and decision (V2-3821, API sub-task V2-3825)
**As** Finance, **I want** a review page and three clear decisions, **so that** I can set the right tier and Sales knows exactly what happens next.

*Sub-task: API Development (Adebiyi Tope)*

**Review list** [S11]
- The **Finance review** tab is visible only to the Finance department.
- Tabs: Pending · Need more info · Cleared · Disqualified.
- Columns: Deal ID, Company, Customer type, Payment basis, Product, Amount, Status.

**Review page** [S12]
- Header with company, OP ID and status.
- A strip with Customer type · Company class · Product · Amount · Payment basis requested, plus "View more details".
- Documents with View.
- **A. Customer tier:** Trial · Basic · Prime · FreightSaver Finance. The basis Sales requested is pre-selected and tagged **Requested**; Finance can pick a different tier. The selected tier's description shows underneath. There's no credit limit.
- **B. Onboarding requirements** and **C. Clearance** are unchanged.
- Opening the page logs "Finance opened the customer profile for review".

**Approve: set tier** [S15]
- Requires a tier and all applicable B and C items.
- The confirm modal shows the tier (and the requested basis if different), with no note.
- Status becomes **Cleared**, the tier is saved on the deal and company, and Sales is notified.
- History: "Finance approved: {Tier} tier".

**Need more info** [S13]
- Question **"What's missing?"**: Company documents (CAC / TIN) · Shipment details · Others. No note.
- Status becomes **Need more info**, and Sales is notified.
- History: "Finance needs more information", with the answer.
- The latest such history entry shows **Resend to Finance**, which reopens Story 2 [S16].

**Disqualify** [S14]
- Question **"Why?"**: Failed KYC · Poor credit history · Outstanding balance · Others. No note.
- Status becomes **Disqualified**.
- History: "Finance disqualified the customer", with the reason.

**Approve and Disqualify are final for the deal**
- An approved deal never needs Finance again, even after moving back.
- A disqualified deal can't move to Qualified or beyond and can't be resent ("Finance's decision is final for this deal").

---

## Story 4: Deal details page (V2-3822, API sub-task V2-3826)
**As** anyone working a deal, **I want** the key facts, the next action, the full history and the linked records on one page.

*Sub-task: API Development (Adebiyi Tope)*

**Header** [S02]
- **Title:** the OP ID, followed by the stage pill and the Finance pill when relevant.
- **Five fields:** Company name (link) · Contact (with job title) · Product · Deal amount · Class.
- **The stage pill is a stage picker** [S06]:
  - it lists Prospect · Contacted · Qualified · Quote Issued · Closed (Won / Lost), with ✓ on the current stage and arrows for forward or back;
  - picking a stage runs the same flow as drag-and-drop (Story 1);
  - roles without CRM edit rights see a plain pill.
- **Buttons by stage:**

| Stage | Buttons |
|---|---|
| Prospect | Close deal |
| Contacted | Send to Finance + Close deal |
| Qualified | Create RFQ + Close deal |
| Quote Issued | Close deal |
| Closed | ⋯ only |

- Every stage has the ⋯ menu, which holds **Edit** (and Send to Finance where allowed).

**Deal history and activities in one timeline** [S03]
- History and activities are merged, newest first. The filter is **All · History · Activities**. **Add activity** opens the activity modal.
- Every stage move shows, with its answer.
- Every Finance step shows: sent, opened, more info, approved, disqualified.
- Owner changes show.
- Activities show the type icon, date and time, product and status; clicking one opens it.

**Sales owner** [S23]
- The card shows the avatar, name and title, with a **cycle** button that opens the reassign modal.
- Only the current owner or a sales manager can use it; for others it's disabled, with a tooltip.

**Linked records** [S04, S05]
- Each row shows: type icon · ID (link) · "Created {date and time}" · status.
- What shows depends on the stage:

| Stage | Linked records shown |
|---|---|
| Prospect / Contacted | none: "Linked records start once the deal is Qualified." |
| Qualified | RFQs ("No RFQ yet…" when there are none) |
| Quote Issued | RFQs + quotes |
| Won | RFQs + quotes + shipments |
| Lost | RFQs + quotes ("lost before an RFQ was raised" when there are none) |

---

## Story 5: OP ID on every deal (V2-3827, API sub-task V2-3828)
**As** anyone working a deal, **I want** every deal, new or old, to have a unique OP ID, **so that** deals can be referenced the same way everywhere.

*Sub-task: API Development (Adebiyi Tope)*

**Format**
- **OP-{YYMM}-{0000}**, e.g. **OP-2612-0001**. YYMM is the year and month the deal was created; 0000 is a 4-digit running number that never restarts.
- The ID is unique and immutable: it never changes (stage moves, moving back, reopening) and is never reused, even if the deal is deleted.

**New deals**
- Assigned automatically on creation, using the creation month and the next running number.
- The new-deal modal shows the ID the deal will get ("It starts in Prospect as OP-2612-0032").
- Shown on the pipeline card, deal page title, Finance review, history, and wherever a deal is linked (RFQs, quotes, shipments). Search finds a deal by its OP ID.

**Existing deals (one-time backfill)**
- Runs before the other stories in this epic go live.
- Every deal without an OP ID gets one, including closed deals. YYMM is the month each deal was created; running numbers follow creation date and time, oldest first, starting at 0001.
- New deals continue from the highest backfilled number.
- Any old reference is kept and stays searchable.
- Safe to re-run (deals with an OP ID are skipped). Produces a report: IDs given per month, and any deals it couldn't process.

---

## Mobile (Sales app) additions (added to V2-3819, V2-3820, V2-3821, V2-3822 in Jira on 14 Dec 2026)

Design: Figma file BackOffice 2.0 › Mobile page › section **CRM Mobile Improvements v1.2**, screens M01–M16. V2-3827 (OP ID) was not changed.

**V2-3819 Pipeline stage transitions (M01–M12, M14)**
- Moves start from the stage pill on a pipeline card [M02] or the deal details page [M14]: "MOVE DEAL TO" (1 Prospect · 2 Contacted · 3 Qualified · 4 Quote Issued, current greyed) and "CLOSE DEAL" (Mark as Won · Mark as Lost).
- Every move opens a bottom sheet: "Move To {stage}", "{company} · {amount}", From → To chips, and the same question as web as pill buttons (replaces the free-text comment). Others opens a required text box; Move Deal stays disabled until answered [M03, M04].
- Into Qualified: Finance approved → "Finance approved: {customer type} · {tier} tier" + optional comment [M06]. Not sent / needs more info → red "This action can only be completed through the back office." [M05]. Pending → red "{ID} is with Finance. It can move to Qualified once Finance clears it." Disqualified → red "Finance disqualified the customer on {ID}. This deal can't move to Qualified."
- Quote Issued: no RFQ → "No RFQ yet…" with Request RFQ; tapping shows red "RFQs can only be created from the back office." [M07, M08]. With an RFQ → "Quote type" [M09].
- Mark as Won / Mark as Lost sheets ask why; no Won/Lost pills [M10, M11]. Mark as Won on a deal Finance hasn't cleared → red back-office message.
- Moving back asks why [M12]. Red messages: red box, ✕ icon, one OK button; nothing changes.

**V2-3820 Send a deal to Finance (M01, M05)**
- Back office only: no Send to Finance or Resend to Finance on mobile. Moves that would need it show the red back-office message [M05].
- Cards show the Finance status (Requested · Cleared · More info · Disqualified) next to the stage pill [M01].

**V2-3821 Finance review and decision**
- Not on mobile. Its result shows on mobile cards.

**V2-3822 Deal details page (M13–M16)**
- Full page from a pipeline card. Header: Back to pipeline, OP ID + stage pill (stage picker) + Finance pill, company name.
- No action buttons, no ⋯ menu, no editing on mobile; every move, including closing, goes through the stage pill.
- Deal information: Company name · Contact (job title) · Product · Deal amount · Class · Sales owner · Date created. Linked records follow the web stage rules.
- Not on mobile: deal history and activities, Add activity, change sales owner, Create RFQ, Send to Finance, Edit.

---

### Out of scope for this epic
- Credit limits and the Finance credit check before Won.
- Showing stage-move answers on My Tasks (part of the Task Management work).
- Phase 2: logging downstream events (RFQ, quote, shipment, survey) on the deal.

---

## Backlog (not in Jira yet): Quote module

### B1: Sending a quote moves the deal to Quote Issued
**As** Sales, **I want** sending a quote to move the deal automatically, **so that** I don't have to update CRM by hand.
- **Send to customer** in Quotes asks **Quote type** (New RFQ · Revised quote · Re-quote after rate change · Others) before sending [S24]. **Send quote** stays disabled until it's answered.
- If the deal is before Quote Issued, the confirmation says "Deal {ID} moves to Quote Issued". After sending, the deal moves and the answer is saved on the quote and the deal.
- History: "Moved deal from Qualified to Quote Issued · Quote {ID} sent · Quote type {answer}".
- Moving the deal manually (Story 1) still works.

### B2: Quote approval reasons and the margin floor
**As** the Head of Commercial or CEO, **I want** to give a reason when I send back or override a quote, **so that** pricing decisions are explained.
- **Head of Commercial sending a quote back** asks "Why?": Margin too low · Rates out of date · Charges or VAT missing · Others [S25].
- **CEO approving below the floor** asks "Why?": Strategic account · First shipment · Volume commitment · Matching a competitor · Others [S26].
- The reason is saved on the quote's approval and shown in its banner and history.
- **CEO approval is only needed when the quote is *under* 15% margin or *under* $500 GP.** Quotes exactly at the floor go to the Head of Commercial.
- The CEO rejecting an exception keeps its free-text reason (unchanged).
