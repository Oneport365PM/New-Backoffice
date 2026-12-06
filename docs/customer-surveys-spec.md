# Customer surveys v1 — engineering spec

> Jira epic: **V2-3803 Customer surveys v1** (stories V2-3804 → V2-3816).
> Clickable prototype: `modules/surveys.js` in `Oneport365PM/New-Backoffice` (reference behaviour only, not production code).
> Responses workbook template: `docs/Customer survey responses.xlsx`.
> This file is written so a coding agent can implement the feature. Everything here was agreed with the product owner — do not add behaviour that isn't listed; raise questions instead.

## 1. Goal

When a shipment is set to **Delivered**, automatically email the customer a short Microsoft Forms survey, chase it twice if unanswered, capture the response against the shipment, and notify the internal team. One survey per shipment. No new paid licences.

## 2. Tools (zero added cost)

| Need | Tool | Notes |
|---|---|---|
| Sending email | **Postmark** (existing account) | Templates by alias; Cc supported; bounce webhook |
| Survey form | **Microsoft Forms** (Microsoft 365) | Customer name + shipment reference pre-filled via the form's pre-filled link |
| Response storage | **Excel workbook linked to the form** (OneDrive/SharePoint) | Master record; columns in `docs/Customer survey responses.xlsx` |
| Reading responses | **Microsoft Graph** | Free Entra (Azure AD) app registration, admin-consented read access to the workbook |
| Scheduling | Backoffice scheduler | Reminders, close, response sync |

Not used: Power Automate (its HTTP trigger is a paid connector).

## 3. End-to-end flow

1. Ops changes a shipment status to **Delivered** → `onDelivered(shipment)`.
2. If a survey was already sent for this shipment → do nothing except log "Delivered again — survey already sent on {date}, not sent again". (V2-3805)
3. Resolve recipient and CC (section 5). If no contact or no email → status **Not sent**, store reason, notify CC recipients in-app. (V2-3812)
4. Otherwise send **Template 1** via Postmark, store the message ID, status **Sent**, schedule reminders. (V2-3804, V2-3807)
5. Customer opens the pre-filled Microsoft Form and submits; Forms appends a row to the linked workbook. (V2-3808)
6. Sync job (~every 15 min) reads new workbook rows via Graph, matches **Shipment reference** to a shipment, stores the response, status **Responded**. (V2-3809)
7. Send **Template 4** to the CC recipients + in-app notification linking to the shipment. (V2-3810)
8. If still unanswered: **day 3** → Template 2 (status **Reminded**); **day 7** → Template 3; **day 8** → status **Closed**, no more emails. Any response stops this. (V2-3811)

## 4. Survey state machine

```
             onDelivered
(none) ───────────────────────────► Sent ──day 3──► Reminded ──day 7──► (reminder 2 sent) ──day 8──► Closed
   │                                 │                  │                        │
   │ no contact / no email /         └──────── response received at any point ───┴──────────► Responded
   │ Postmark bounce
   ▼
 Not sent ── contact email now exists AND shipment is Delivered ──► (retry) ──► Sent
```

- Statuses: `Not sent`, `Sent`, `Reminded`, `Responded`, `Closed`.
- **Trigger once:** a survey that reached `Sent` is never sent again for that shipment, even if the shipment goes Delivered → Active/Pending → Delivered.
- **Retry:** only from `Not sent`. The scheduler retries automatically for Delivered shipments once a contact email exists — no status change needed. Every attempt (failed or sent) is kept.

## 5. Recipients (V2-3806)

- **To:** the **primary contact on the shipment's deal**. Find the deal from the shipment, else from its quote, else from its RFQ. Every deal has a contact email. Only a shipment with **no deal at all** falls back to the shipment's booking contact (the company's contact shown in Shipment Details).
- **CC:** the **Sales Executive who owns the deal** + the **Customer Success Officer**. With no deal, CC the customer's **account owner in CRM** instead of the Sales Executive.
- **From:** a configured generic sender (e.g. `admin@…`) — keep it in config.
- The same To and CC are used on Template 1, Template 2 and Template 3.
- Template 4 (survey filled) goes to the CC recipients only — never the customer.

## 6. Email templates (Postmark) — approved wording, use exactly (V2-3807)

Variables: `{{contact_first_name}}`, `{{shipment_id}}`, `{{origin}}`, `{{destination}}`, `{{delivery_date}}`, `{{close_date}}` (= sent date + 8 days), `{{survey_link}}` (pre-filled form URL). `[ Take the survey ]` is a button linking to `{{survey_link}}`.

### Template 1 — `survey` (on Delivered)
**Subject:** How did we do on shipment {{shipment_id}}?

```
Hi {{contact_first_name}},

Your shipment {{shipment_id}} ({{origin}} → {{destination}}) was delivered on {{delivery_date}}.

We'd value your feedback on how we handled it. It only takes a few minutes.

[ Take the survey ]

Your answers go straight to our Customer Success and Operations teams and help us serve you better.

Thank you for choosing OnePort 365.

Customer Success Team
OnePort 365
```

### Template 2 — `survey-reminder` (day 3)
**Subject:** Reminder: your feedback on shipment {{shipment_id}}

```
Hi {{contact_first_name}},

A few days ago we asked how we did on shipment {{shipment_id}}, delivered on {{delivery_date}}. If you have a few minutes, we'd still love to hear from you.

[ Take the survey ]

The survey closes on {{close_date}}.

Customer Success Team
OnePort 365
```

### Template 3 — `survey-reminder-final` (day 7)
**Subject:** Your feedback on shipment {{shipment_id}} would mean a lot

```
Hi {{contact_first_name}},

We're always looking for ways to make your shipments smoother, and your experience with shipment {{shipment_id}}, delivered on {{delivery_date}}, is the best guide we have.

If you can spare a few minutes, we'd really appreciate hearing what went well and what we could do better.

[ Take the survey ]

The survey is open until {{close_date}}.

Thank you for helping us improve.

Customer Success Team
OnePort 365
```

### Template 4 — `survey-response` (to CC recipients when filled)
Extra variables: `{{customer_name}}`, `{{contact_name}}`, `{{overall_score}}`, `{{timeliness}}`, `{{issue_resolution}}`, `{{cargo_safety}}`, `{{comments}}`, `{{shipment_link}}`.

**Subject:** Survey filled: {{shipment_id}} · {{customer_name}} · {{overall_score}}/5

```
Hi team,

{{contact_name}} from {{customer_name}} has filled the survey for shipment {{shipment_id}}.

Overall satisfaction: {{overall_score}}/5
Timeliness of Service: {{timeliness}}
Issue Resolution: {{issue_resolution}}
Cargo Safety: {{cargo_safety}}
Comments: {{comments}}

[ View in Backoffice ]   → {{shipment_link}}

OnePort 365 Backoffice
```

Postmark: send with `TemplateAlias` + `TemplateModel`, `From`, `To`, `Cc`; store the returned `MessageID`. Subscribe to the **bounce webhook**: a bounce on a survey email sets the survey to `Not sent` with the bounce reason.

## 7. Microsoft Form (V2-3808)

| # | Question | Type | Required |
|---|---|---|---|
| Q1 | Customer name | Text — **pre-filled** | — |
| Q2 | Shipment reference | Text — **pre-filled** (match key) | — |
| Q3 | Overall, how satisfied are you with your recent shipment experience with OnePort 365? | Rating 1–5 | Yes |
| Q4 | How would you rate OnePort 365 on different service aspects? | Likert — rows: Timeliness of Service, Issue Resolution, Cargo Safety; scale: Not Satisfied / Neutral / Satisfied / Extremely satisfied | Yes |
| Q5 | Any General Comments? | Long text | Yes |

- Build `{{survey_link}}` from the form's **pre-filled link**, substituting the customer name and shipment ID.
- Create the form so responses save to a linked **Excel workbook** in OneDrive/SharePoint.

## 8. Response sync (V2-3809, V2-3814)

- Scheduled job, ~every 15 minutes: read rows from the workbook's table via Microsoft Graph (Excel workbook API on the drive item), using the app registration.
- Columns (exact headers, in order) — see `docs/Customer survey responses.xlsx`, sheet **Column guide**:
  `ID`, `Start time`, `Completion time`, `Email`, `Name`, `Customer name`, `Shipment reference`, Q3, `{Q4}.Timeliness of Service`, `{Q4}.Issue Resolution`, `{Q4}.Cargo Safety`, Q5.
- Match each new row by **Shipment reference** = shipment ID.
- **One response per shipment:** store the first; ignore later rows for the same shipment.
- A row that matches no shipment: log it for review; don't fail the job.
- On store: survey status `Responded`, `respondedAt` = Completion time; trigger section 9.
- Track processed rows (e.g. by Forms `ID`) so each row is handled once.

## 9. Notifications (V2-3810, V2-3812)

| Event | Email | In-app (Backoffice bell) |
|---|---|---|
| Response received | Template 4 → CC recipients | → CC recipients, links to the shipment |
| Not sent | — | → CC recipients, with the reason |

No low-score alerts in v1.

## 10. Data to store per shipment

```
survey: {
  status: 'Not sent' | 'Sent' | 'Reminded' | 'Responded' | 'Closed',
  reason,                     // when Not sent
  contactId, to: { name, email },
  cc: [ { role, userId, name, email } ],
  from,
  dealId,                     // deal used to resolve recipients (nullable)
  sentAt, messageId,
  remindAt, remind2At, closesAt,     // sentAt + 3 / 7 / 8 days
  remindedAt, reminded2At, closedAt,
  respondedAt, responseId,
  attempts: [ { at, ok, messageId?, error? } ],
  log: [ { at, actor, text } ]       // audit trail (V2-3816)
}
response: {
  id, formsRowId, shipmentId, customer, email, name,
  startTime, completionTime,
  overall,                                   // 1–5
  aspects: { 'Timeliness of Service', 'Issue Resolution', 'Cargo Safety' },
  comments
}
```

Audit log entries (V2-3816): send, retry, skipped re-delivery, reminder 1, reminder 2, response, notification, close — each with time and actor (system or user).

## 11. UI

### Shipment → Overview: "Customer survey" card (V2-3813)
- Shown only once a survey exists (i.e. after the first Delivered).
- Title **Customer survey**, then a vertical **timeline** in time order, each with date + time:
  - **Not sent** (red, one per failed attempt) with an **ⓘ** button → modal "Why the survey wasn't sent": Reason · Who it goes to (deal's primary contact, else booking contact) · How to fix it (e.g. "Add an email address for {name} in CRM. The survey then sends automatically — no need to change the shipment status.") or, once fixed, "What happened next: Fixed — the survey was sent on {date} to {name} ({email})" · button **Open {customer} in CRM** (hidden once fixed).
  - **Sent**
  - **Reminded (1)** / **Reminded (2)** (only if sent)
  - **Responded** with a **View** button → modal with all five answers · or **Closed**
- No other fields on the card (no To/CC/dates list, no email buttons).

### Leadership View → job drawer → "Survey answered" step (V2-3815)
| Survey state | Indicator |
|---|---|
| Not sent yet, Not sent, or Closed with no response | **Not started** |
| Sent / Reminded (awaiting response) | **In progress** |
| Responded | **Done** |

### Out of scope for v1
- Low-score alerts.
- An in-app place to open the responses workbook (the workbook link is shared directly with the product owner).

## 12. Configuration

| Key | Value |
|---|---|
| `SURVEY_FROM` | generic sender address (to confirm in production) |
| `SURVEY_REMIND_1_DAYS` | 3 |
| `SURVEY_REMIND_2_DAYS` | 7 |
| `SURVEY_CLOSE_DAYS` | 8 |
| `SURVEY_SYNC_INTERVAL` | ~15 minutes |
| `SURVEY_FORM_PREFILL_URL` | from Microsoft Forms "pre-filled link" |
| `SURVEY_WORKBOOK` | drive/item (or site) ID + table name of the linked workbook |
| `CSO_USER_ID` | the Customer Success Officer user (to confirm) |
| Postmark template aliases | `survey`, `survey-reminder`, `survey-reminder-final`, `survey-response` |

## 13. Test checklist

- Delivered → Template 1 to the deal's primary contact, CC deal owner + CSO; status Sent; message ID stored.
- Delivered → Active → Delivered → no second email; log line written.
- Shipment with no deal → To booking contact, CC account owner.
- Contact without email → Not sent + reason + in-app notice; add the email → auto-retry sends; history shows both attempts.
- Postmark bounce → Not sent with bounce reason.
- No response: day 3 reminder 1, day 7 reminder 2, day 8 Closed; no emails after Closed.
- Response before day 3 → no reminders; status Responded; Template 4 to CC; in-app notice.
- Duplicate workbook row for same shipment → ignored. Unknown shipment reference → logged, job continues.
- Survey card timeline order and ⓘ / View behaviour as in section 11.
- Leadership indicator: Not started / In progress / Done per section 11.

## 14. Prototype-only behaviour (do NOT build)

The prototype simulates the customer so the flow can be demoed: reminder 1 at 30 s, reminder 2 at 45 s, an automatic random answer within 60 s, and responses kept in the prototype's own store with an .xlsx download. Production uses the real day 3 / day 7 / day 8 timings and the real Forms workbook.
