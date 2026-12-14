# Quote line items: enter the margin, sell price is calculated (in Jira: V2-3840, API sub-task V2-3841)

> Assignee: Micheal Olaniran. Sub-task **API Development** (no description): victor iwatannaye. No epic (backlog).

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

**Scope**
- Applies only to quotes created after this is deployed. There's no backfill: quotes created before then are not changed.
