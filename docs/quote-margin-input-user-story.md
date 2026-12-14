# Quote line items: enter the margin, sell price is calculated (DRAFT, not in Jira)

> Assignee: Micheal Olaniran. Sub-task **API Development** (no description): victor iwatannaye.
> Status: awaiting approval. Nothing is pushed to Jira until approved.

**As** a Commercial and Pricing Coordinator building a quote, **I want** to enter the margin for each line item and have the sell price calculated, **so that** I price to our margin targets without working out sell prices by hand.

## Acceptance criteria

**Entering the margin**
- Each line item (freight and other charges) has an editable **Margin %** field next to **Cost**.
- The margin field is **empty** on new lines until the user types a value. There's no default margin.
- Margin accepts up to **2 decimal places** (e.g. 33.33). The value saved is exactly what was typed.
- **Sell is read-only.** It can't be typed or overridden. It's calculated as **Sell = Cost ÷ (1 − Margin)**, rounded to 2 decimal places, in the line's currency. Examples: cost $600 at 20% margin → sell $750.00; cost $600 at 33.33% margin → sell $899.96.
- Sell updates as soon as the margin or cost changes. Changing the cost keeps the margin and recalculates sell.
- While margin or cost is missing, sell shows "—" and the line counts as unpriced.

**Validation**
- Margin must be **0% or more** and **below 100%**:
  - 0% is allowed (sell equals cost);
  - negative margins are not allowed: "Margin can't be negative";
  - 100% or more: "Margin must be below 100%".
- More than 2 decimal places isn't accepted.
- Cost must be 0 or more.
- A quote can't be saved or submitted while any line has no margin: "Set a margin for {section} · {line}", with the field highlighted.

**Totals and approval (unchanged)**
- The summary still shows total Cost, Sell, Profit and overall Margin, worked out from the calculated sell prices, after any discount.
- Approval rules stay the same: CEO exception approval only when the overall margin is **under 15%** or GP is **under $500**; otherwise the quote goes to the Head of Commercial.
- Changing a margin on an approved quote invalidates the approval, the same as changing a price does today.

**Charges from the rate card**
- Charges added from the rate card arrive with their cost and an empty margin, ready to be priced.

**Customer copy (unchanged)**
- The customer sees only the unit sell price and the line total. Cost and margin are never shown.

**Existing quotes**
- Quotes already created keep their saved sell prices. Each line's margin is worked out from its cost and sell, rounded to 2 decimal places, and shown in the margin field.
- A line's sell price is only recalculated when its margin or cost is edited. Until then the saved sell price stays as it is. (Recalculating straight away would shift some prices by cents: $600 cost and $900 sell gives 33.33%, which recalculates to $899.96.)
- Sent, accepted and declined quotes are never recalculated.
