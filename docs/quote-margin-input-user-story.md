# Quotes: enter the margin or sell price; the other is calculated for each line item (in Jira: V2-3840, API sub-task V2-3841)

> Assignee: Micheal Olaniran. Sub-task **API Development** (no description): victor iwatannaye. No epic (backlog).
> This copy matches the Jira description as last edited on 14 Dec 2026.

**As** a Commercial and Pricing Coordinator building a quote, **I want** to enter either the margin or the sell price for each line item and have the other calculated, **so that** I can price to a margin target or to a set price without working it out by hand.

## Entering margin or sell
- Each line item has **Cost**, an editable **Margin %** and an editable **Sell**.
- Both Margin and Sell are **empty** on new lines until the user types in one of them. There's no default.
- **Typing a margin calculates sell**, rounded to 2 decimal places.
  - The margin is saved exactly as typed, up to 2 decimals.
- **Typing a sell price calculates the margin**, rounded to 2 decimal places.
  - The sell price is saved exactly as typed, up to 2 decimals.
- The calculated field updates as soon as the other is typed in. Clearing one clears the other.
- **Changing the cost keeps the margin and recalculates the sell price.**

## Validation
- Margin must be **0% or more** and **below 100%**:
  - 0% is allowed (sell equals cost);
  - negative margins are not allowed: "Margin can't be negative";
  - 100% or more typed in the Margin field: "Margin must be below 100%". A 100% margin is only possible with a cost of 0, so it is never typed: with a cost of 0, typing a sell price shows 100% as the calculated margin.
- Margin and Sell accept at most 2 decimal places.
- Cost must be 0 or more.
- A quote can't be saved or submitted while any line has no margin or sell price:
  - "Set a margin or sell price for {section} · {line}", with the field highlighted.

## Scope
- Applies only to quotes created after this is deployed. There's no backfill: quotes created before then are not changed.
