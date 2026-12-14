# Quotes: enter the margin or sell price; the other is calculated for each line item (in Jira: V2-3840, API sub-task V2-3841)

> Assignee: Micheal Olaniran. Sub-task **API Development** (no description): victor iwatannaye. No epic (backlog).

**As** a Commercial and Pricing Coordinator building a quote, **I want** to enter either the margin or the sell price for each line item and have the other calculated, **so that** I can price to a margin target or to a set price without working it out by hand.

## Acceptance criteria

**Entering margin or sell**
- Each line item (freight and other charges) has **Cost**, an editable **Margin %** and an editable **Sell**.
- Both Margin and Sell are **empty** on new lines until the user types in one of them. There's no default.
- **Typing a margin calculates sell:** Sell = Cost ÷ (1 − Margin), rounded to 2 decimal places. The margin is saved exactly as typed, up to 2 decimals. Examples: $600 at 20% gives $750.00; $600 at 33.33% gives $899.96.
- **Typing a sell price calculates the margin:** Margin = (Sell − Cost) ÷ Sell, rounded to 2 decimal places. The sell price is saved exactly as typed, up to 2 decimals. Example: $600 cost at $900 sell gives 33.33%.
- The calculated field updates as soon as the other is typed in. Clearing one clears the other.
- **Changing the cost keeps the margin and recalculates sell.**
- While cost, or both margin and sell, are missing, the line counts as unpriced.

**Validation**
- Margin must be **0% or more** and **below 100%**:
  - 0% is allowed (sell equals cost);
  - negative margins are not allowed: "Margin can't be negative";
  - 100% or more: "Margin must be below 100%".
- Sell can't be below cost: "Sell can't be below cost".
- **A line with a cost of 0 can't have a sell price above 0**, because that would be a 100% margin.
- Margin and Sell accept at most 2 decimal places.
- Cost must be 0 or more.
- A quote can't be saved or submitted while any line has no margin or sell price: "Set a margin or sell price for {section} · {line}", with the field highlighted.

**Scope**
- Applies only to quotes created after this is deployed. There's no backfill: quotes created before then are not changed.
