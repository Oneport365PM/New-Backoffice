# CRM stage moves & deal page: user stories (DRAFT, for approval)

> Proposed Jira epic: **CRM stage moves and deal page v1** (project V2).
> Source: "CRM stage moves: dropdowns" doc (Simplified v3, 8 Dec 2026) plus the agreed changes.
> Prototype: main branch of New-Backoffice. Screens 01–26 are referenced as [S##].

**Shared rule for every question below:** one choice, shown as pill buttons. **Others** opens a text box that must be filled in. The confirm button stays disabled until there's a valid answer. The answer is saved on the deal and in its history.

---

## US1: Prospect → Contacted asks how contact was made
**As** Sales, **I want** to record how I reached the customer when I move a deal to Contacted, **so that** we know which channels work.

**Acceptance criteria**
- Moving a deal from Prospect to Contacted (by drag, or with the stage picker) opens the move modal with From → To chips [S07].
- Question **"How did we make contact?"**: Call answered · Email / WhatsApp reply · Meeting held · Customer contacted us · Referral · Others.
- Others needs text. **Move deal** stays disabled until there's an answer.
- History entry: "Moved deal from Prospect to Contacted", with the answer.

## US2: Sales sends a deal to Finance with a payment basis
**As** Sales, **I want** to send a customer to Finance with the payment basis I'm requesting, **so that** Finance can set the customer tier.

**Acceptance criteria**
- Opened from **Send to Finance** (the header button on Contacted deals), or by moving a deal that hasn't been through Finance to Qualified or beyond.
- **Step 1, Payment basis requested** [S08]: Trial · Basic · Prime · FreightSaver Finance. The selected option's description shows underneath:
  - Trial: "Pays at booking (proforma)."
  - Basic: "Pays on arrival, before documents release."
  - Prime: "Pays within 7 days of document release."
  - FreightSaver Finance: "Pays later through a financing partner."
- **Step 2, Documents** [S09]: the document list for the chosen basis, with documents already on file filled in. There's an optional note.
- **Success** [S10]: the OP ID above the company name, then "{Basis} requested".
- The deal card pill reads **Requested** while Finance has it.
- History entry: "Sent to Finance for review", with the payment basis and number of documents.
- **One request per deal:** once sent, Sales can't send again unless Finance asks for more information (US4).

## US3: Finance reviews the customer and sets the tier
**As** Finance, **I want** a review page with the customer, documents and checklist, **so that** I can set the right tier.

**Acceptance criteria**
- The **Finance review** tab and list are visible only to the Finance department [S11].
  - Tabs: Pending · Need more info · Cleared · Disqualified.
  - Columns: Deal ID, Company, Customer type, Payment basis, Product, Amount, Status.
- **Review page** [S12]:
  - header with company, OP ID and status;
  - a strip with Customer type · Company class · Product · Amount · Payment basis requested;
  - "View more details";
  - Documents with View.
- **A. Customer tier:** Trial · Basic · Prime · FreightSaver Finance.
  - The basis Sales requested is pre-selected and tagged **Requested**. Finance can pick a different tier.
  - The selected tier's description shows underneath.
  - There's no credit limit.
- **B. Onboarding requirements** and **C. Clearance** are unchanged.
- Opening the page logs "Finance opened the customer profile for review".

## US4: Finance decides: Approve, Need more info or Disqualify
**As** Finance, **I want** three clear decisions, **so that** Sales knows exactly what happens next.

**Acceptance criteria**
- **Approve: set tier** [S15]:
  - requires a tier and all applicable B and C items;
  - the confirm modal shows the tier (and the requested basis if different), with no note;
  - status becomes **Cleared**, the tier is saved on the deal and company, and Sales is notified;
  - history: "Finance approved: {Tier} tier".
- **Need more info** [S13]:
  - question "What's missing?": Company documents (CAC / TIN) · Shipment details · Others; no note;
  - status becomes **Need more info**, and Sales is notified;
  - history: "Finance needs more information", with the answer;
  - the latest such history entry shows **Resend to Finance**, which reopens US2 [S16].
- **Disqualify** [S14]:
  - question "Why?": Failed KYC · Poor credit history · Outstanding balance · Others; no note;
  - status becomes **Disqualified**;
  - history: "Finance disqualified the customer", with the reason.
- **Approve and Disqualify are final for the deal:**
  - an approved deal never needs Finance again, even after moving back;
  - a disqualified deal can't move to Qualified or beyond, and can't be resent ("Finance's decision is final for this deal").

## US5: Sales confirms Qualified
**As** Sales, **I want** to move an approved deal to Qualified, **so that** I can start pricing.

**Acceptance criteria**
- A deal can't reach Qualified or later until Finance approves it.
- The move modal shows "Finance approved: {customer type} · {Tier} tier" with an optional comment [S17]. There's no question.
- History: "Moved deal from Contacted to Qualified".

## US6: Qualified → Quote Issued needs an RFQ and asks the quote type
**As** Sales, **I want** the system to stop me issuing a quote stage without an RFQ, **so that** the pipeline reflects real pricing work.

**Acceptance criteria**
- **No RFQ on the deal** [S18]:
  - the modal says "No RFQ yet. This deal can move to Quote Issued once an RFQ is created for it.";
  - it offers **Request RFQ**, which opens the RFQ form linked to the deal; the deal doesn't move;
  - roles that can't create RFQs see "Ask someone who can".
- **With an RFQ** [S19]: question **"Quote type"**: New RFQ · Revised quote · Re-quote after rate change · Others.
- This applies to every forward move into Quote Issued.

## US7: Sending a quote moves the deal to Quote Issued
**As** Sales, **I want** sending a quote to move the deal automatically, **so that** I don't have to update CRM by hand.

**Acceptance criteria**
- **Send to customer** in Quotes asks **Quote type** (the same options as US6) before sending [S24]. **Send quote** stays disabled until it's answered.
- If the deal is before Quote Issued, the confirmation says "Deal {ID} moves to Quote Issued". After sending, the deal moves and the answer is saved on the quote and the deal.
- History: "Moved deal from Qualified to Quote Issued · Quote {ID} sent · Quote type {answer}".
- Moving the deal manually (US6) still works.

## US8: Closing a deal as Won or Lost asks why
**As** Sales, **I want** to record why we won or lost, **so that** leadership can see patterns.

**Acceptance criteria**
- **Close deal**, or moving to Closed, opens the modal with **Won · Lost** pills [S20, S21]. Closing is manual only.
- **Won** asks **"Why did we win?"**: Price · Transit time · Service scope · Existing relationship · Payment terms · Others.
- **Lost** asks **"Why did we lose this deal?"**: Price too high · Lost to a competitor · Shipment cancelled · No response / quote expired · Failed qualification · Can't serve route or cargo · Others. It can be used from any stage.
- Switching between Won and Lost swaps the question and keeps each answer. The Lost answer becomes the deal's lost reason.
- Choosing Won on a deal that hasn't been through Finance sends it to Finance first (US2).

## US9: Moving a deal back asks why
**As** Sales, **I want** to move a deal back a stage with a reason, **so that** reversals are explained.

**Acceptance criteria**
- Any move to an earlier stage asks **"Why is this deal moving back?"**: Requirements changed · Details incomplete · Moved by mistake · Others [S22]. This includes reopening a Won or Lost deal, which clears the outcome.
- Moving back is always allowed. The Finance and RFQ gates apply only to forward moves.

## US10: Deal page header with stage picker and stage-based actions
**As** anyone working a deal, **I want** the key facts and the next action at the top of the deal page.

**Acceptance criteria**
- **Title:** the OP ID, followed by the stage pill and the Finance pill when relevant.
- **Five fields:** Company name (link) · Contact (with job title) · Product · Deal amount · Class [S02].
- **The stage pill is a stage picker** [S06]:
  - it lists Prospect · Contacted · Qualified · Quote Issued · Closed (Won / Lost), with ✓ on the current stage and arrows for forward or back;
  - picking a stage runs the same flow as drag-and-drop (US1–US9);
  - roles without CRM edit rights see a plain pill.
- **Buttons by stage:**

| Stage | Buttons |
|---|---|
| Prospect | Close deal |
| Contacted | Send to Finance + Close deal |
| Qualified | Create RFQ + Close deal |
| Quote Issued | Close deal |
| Closed | ⋯ only |

- Send to Finance is disabled with a reason when it can't be used. Every stage has the ⋯ menu, which holds **Edit** (and Send to Finance where allowed).

## US11: Deal history and activities in one timeline
**As** anyone working a deal, **I want** one timeline of everything that happened.

**Acceptance criteria**
- Deal history and activities are merged, newest first [S03]. The filter is **All · History · Activities**. **Add activity** opens the activity modal.
- **Every stage move shows**, with its answer.
- **Every Finance step shows:** sent, opened, more info, approved, disqualified.
- **Owner changes show.**
- **Activities show:** type icon, date and time, product and status; clicking one opens it.

## US12: Change the sales owner
**As** a sales manager or the deal owner, **I want** to hand a deal to someone else.

**Acceptance criteria**
- The Sales owner card shows the avatar, name and title, with a **cycle** button that opens the reassign modal [S23].
- Only the current owner or a sales manager can use it; for others it's disabled, with a tooltip.

## US13: Linked records follow the deal's stage
**As** Sales, **I want** to see the records behind a deal at the right point in its life.

**Acceptance criteria**
- Each row shows: type icon · ID (link) · "Created {date and time}" · status.
- What shows depends on the stage:

| Stage | Linked records shown |
|---|---|
| Prospect / Contacted | none: "Linked records start once the deal is Qualified." |
| Qualified | RFQs ("No RFQ yet…" when there are none) |
| Quote Issued | RFQs + quotes |
| Won | RFQs + quotes + shipments [S05] |
| Lost | RFQs + quotes ("lost before an RFQ was raised" when there are none) |

## US14: Quote approval reasons and the margin floor
**As** the Head of Commercial or CEO, **I want** to give a reason when I send back or override a quote, **so that** pricing decisions are explained.

**Acceptance criteria**
- **Head of Commercial sending a quote back** asks "Why?": Margin too low · Rates out of date · Charges or VAT missing · Others [S25].
- **CEO approving below the floor** asks "Why?": Strategic account · First shipment · Volume commitment · Matching a competitor · Others [S26].
- The reason is saved on the quote's approval and shown in its banner and history.
- **CEO approval is only needed when the quote is *under* 15% margin or *under* $500 GP.** Quotes exactly at the floor go to the Head of Commercial.
- The CEO rejecting an exception keeps its free-text reason (unchanged).

---

### Out of scope for this epic
- Credit limits and the Finance credit check before Won.
- Showing stage-move answers on My Tasks (part of the Task Management work).
- Phase 2: logging downstream events (RFQ, quote, shipment, survey) on the deal.
