# Customer surveys v1 — engineering spec

> Jira epic: **V2-3803 Customer surveys v1** (stories V2-3804 → V2-3816, plus US14 opt-out and retention).
> Clickable prototype: `modules/surveys.js` in `Oneport365PM/New-Backoffice` (reference behaviour only, not production code).
> Export columns: `docs/Customer survey responses.xlsx`.
> This file is written so a coding agent can implement the feature. Everything here was agreed with the product owner. Do not add behaviour that isn't listed; raise questions instead.

## 1. Goal

When a shipment is set to **Delivered**, automatically email the customer a link to a short **OnePort-hosted survey page**, chase it twice if unanswered, save the response against the shipment, and notify the internal team. One survey per shipment. No new paid licences. Follow the Nigeria Data Protection Act (NDPA) 2023: tell the customer how the data is used, let them stop survey emails, and delete responses after 24 months.

## 2. Tools (zero added cost)

| Need | Tool | Notes |
|---|---|---|
| Sending email | **Postmark** (existing account) | Templates by alias; Cc supported; bounce webhook |
| Survey form | **OnePort survey page** (built in-house) | Public page on `oneport.com/{path}`. Engineering chooses the path |
| Response storage | **Backoffice database** | Master record. No Microsoft Forms, Excel workbook or Microsoft Graph |
| Spreadsheet | **.xlsx export** from the Backoffice | Same columns as `docs/Customer survey responses.xlsx`. Where the button sits in the app is decided later (section 11) |
| Scheduling | Backoffice scheduler | Reminders, close, retention clean-up |

Not used: Microsoft Forms, Microsoft Graph, Power Automate.

## 3. End-to-end flow

1. Ops changes a shipment status to **Delivered** → `onDelivered(shipment)`.
2. If a survey was already sent for this shipment → do nothing except log "Delivered again — survey already sent on {date}, not sent again". (V2-3805)
3. Resolve recipient and CC (section 5). If no contact, no email, or the contact has **stopped feedback requests** → status **Not sent**, store reason. Notify CC recipients in-app (not for opt-outs, see section 9). (V2-3812, US14)
4. Otherwise create the survey **token**, send **Template 1** via Postmark, store the message ID, status **Sent**, schedule reminders. (V2-3804, V2-3807)
5. The customer opens `{{survey_link}}`, fills in the survey page and submits. The answers are saved straight to the Backoffice against the shipment, status **Responded**. (V2-3808, V2-3809)
6. Send **Template 4** to the CC recipients + in-app notification linking to the shipment. (V2-3810)
7. If still unanswered: **day 3** → Template 2 (status **Reminded**); **day 7** → Template 3; **day 8** → status **Closed**, no more emails, link stops working. A response or an opt-out stops this. (V2-3811, US14)
8. **24 months** after a response is submitted, it is deleted. (US14)

## 4. Survey state machine

```
             onDelivered
(none) ───────────────────────────► Sent ──day 3──► Reminded ──day 7──► (reminder 2 sent) ──day 8──► Closed
   │                                 │                  │                        │
   │ no contact / no email /         └──────── response received at any point ───┴──────────► Responded
   │ contact opted out / bounce                                                                  │
   ▼                                                                                   24 months │
 Not sent ── contact email now exists AND shipment is Delivered ──► (retry) ──► Sent       response deleted
             (never retried when the reason is an opt-out)
```

- Statuses: `Not sent`, `Sent`, `Reminded`, `Responded`, `Closed`.
- **Trigger once:** a survey that reached `Sent` is never sent again for that shipment, even if the shipment goes Delivered → Active/Pending → Delivered.
- **Retry:** only from `Not sent`, and never when the reason is an opt-out. The scheduler retries automatically for Delivered shipments once a contact email exists, with no status change needed. Every attempt (failed or sent) is kept.
- **Opt-out on an open survey:** the status stays as it is (`Sent`/`Reminded`), `optedOutAt` is set, and no more reminders go out. The link still works until day 8.

## 5. Recipients (V2-3806)

- **To:** the **primary contact on the shipment's deal**. Find the deal from the shipment, else from its quote, else from its RFQ. Every deal has a contact email. Only a shipment with **no deal at all** falls back to the shipment's booking contact (the company's contact shown in Shipment Details).
- **CC:** the **Sales Executive who owns the deal** + the **Customer Success Officer**. With no deal, CC the customer's **account owner in CRM** instead of the Sales Executive.
- **From:** a configured generic sender (e.g. `admin@…`). Keep it in config.
- The same To and CC are used on Template 1, Template 2 and Template 3.
- Template 4 (survey filled) goes to the CC recipients only, never the customer.
- A contact who has **stopped feedback requests** gets no survey emails at all (US14).

## 6. Email templates (Postmark): approved wording, use exactly (V2-3807)

Variables: `{{contact_first_name}}`, `{{shipment_id}}`, `{{origin}}`, `{{destination}}`, `{{delivery_date}}`, `{{close_date}}` (= sent date + 8 days), `{{survey_link}}` (the survey page with this survey's token), `{{stop_link}}` (the opt-out page with the same token), `{{privacy_policy_url}}` (OnePort's published privacy policy). `[ Take the survey ]` is a button linking to `{{survey_link}}`.

**Footer on Templates 1, 2 and 3** (after the signature):

```
You're receiving this because OnePort 365 handled your shipment. Stop feedback requests · Privacy Policy
```
"Stop feedback requests" links to `{{stop_link}}`; "Privacy Policy" links to `{{privacy_policy_url}}`.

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

[footer]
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

[footer]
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

[footer]
```

### Template 4 — `survey-response` (to CC recipients when filled)
Extra variables: `{{customer_name}}`, `{{contact_name}}` (the Full Name the respondent typed), `{{overall_score}}`, `{{timeliness}}`, `{{issue_resolution}}`, `{{cargo_safety}}`, `{{comments}}`, `{{shipment_link}}`.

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

## 7. Survey page (V2-3808)

A public page, no login. The token in `{{survey_link}}` identifies the shipment.

- **Token:** long, random and unguessable (at least 128 bits), created when the survey is sent, stored on the survey. One token per survey.
- **Address:** `oneport.com/{path}/{token}`. Engineering picks the path.
- **Layout** (see the prototype, `#survey--preview`):
  - top bar: OnePort 365 logo, "Customer feedback";
  - dark green header: **"Hello {customer name},"**, then **"How did we do?"**, then "Your shipment **{shipment ID}** ({origin} → {destination}) was delivered on {delivery date}. We'd value your feedback on how we handled it. It only takes a few minutes.";
  - the form;
  - **Submit** button;
  - privacy line (below);
  - footer "OnePort 365".
- **Questions:**

| # | Question | Type | Required |
|---|---|---|---|
| 1 | Full Name | Short text | Yes |
| 2 | Overall, how satisfied are you with your recent shipment experience with OnePort 365? | 1–5 buttons | Yes |
| 3 | How would you rate OnePort 365 on different service aspects? | Rows: Timeliness of Service, Issue Resolution, Cargo Safety; options per row: Not Satisfied / Neutral / Satisfied / Extremely satisfied | Yes, every row |
| 4 | Any General Comments? | Long text | Yes |

- The customer name and shipment reference are **not** asked. They come from the token and are stored with the response.
- Selected options (question 2 and every row of question 3) use the same style: dark green fill, white text.
- **Validation:** on Submit, show a message under each unanswered question and scroll to the first:
  - 1: "Enter your full name."
  - 2: "Choose a score from 1 to 5."
  - 3: "Rate {missing rows}."
  - 4: "Enter your comments."
- **Privacy line** (under Submit, exact wording):
  > OnePort 365 uses your answers to improve our service. Only our Customer Success, Operations and Sales teams see them, and we keep them for 24 months. Read our [Privacy Policy]({{privacy_policy_url}}) to see how we handle your data and your rights.
- **After submit:** "Thank you for your feedback". The line under it reads "Your answers go straight to our Customer Success and Operations teams and help us serve you better."
- **Other states of the link:**
  - already answered: "Thank you for your feedback. We've already received your answers for shipment {ID}."
  - closed (day 8): "This survey has closed. The survey for shipment {ID} closed on {date}."
  - unknown token: "This survey link isn't valid. Check that you opened the full link from our email, or contact your OnePort 365 account manager."
- Works on phones. On narrow screens the question 3 options wrap two per row.
- The first time the page is opened, log "Customer opened the survey link" (V2-3816).

## 8. Saving responses (V2-3809)

- `POST` from the survey page with the token and the four answers. The server checks again before saving:
  - the token exists;
  - the survey isn't Responded or Closed;
  - all answers are present and valid.
- **One response per survey:** the first submit is stored. A second submit (or a stale tab) gets the "already received" state.
- On store: survey status `Responded`, `respondedAt` = submit time; trigger section 9.
- Store `startTime` (first page open for this visit) and `completionTime` (submit).

## 9. Notifications (V2-3810, V2-3812, US14)

| Event | Email | In-app (Backoffice bell) |
|---|---|---|
| Response received | Template 4 → CC recipients | → CC recipients, links to the shipment |
| Not sent (no contact, no email, bounce) | — | → CC recipients, with the reason |
| Contact stopped feedback requests | — | → CC recipients, links to the shipment |

No low-score alerts in v1.

## 10. Opt-out and retention (US14, NDPA)

### Stop feedback requests
- `{{stop_link}}` opens a OnePort page (same top bar and footer as the survey page). It never opts out on load, because email security scanners open links. The person confirms:
  - Title **"Stop feedback requests?"**
  - "OnePort 365 will stop sending survey emails to **{email}**. You'll still get your shipment updates and other service emails."
  - Button **Stop feedback requests**
  - "Read our Privacy Policy to see how we handle your data and your rights."
- On confirm: set `contact.surveyOptOut = { at, shipmentId, email }`, then show **"Done. We won't send feedback requests to {email} any more."**
- Opening the link again shows "You won't get feedback requests. We stopped sending survey emails to {email} on {date}."
- Effects:
  - the open survey sends no more reminders (`survey.optedOutAt` set);
  - future Delivered shipments for this contact are `Not sent` with reason "{name} asked not to receive feedback requests ({date})", and are never retried;
  - log the opt-out on the shipment;
  - notify the CC recipients in-app.
- Opting back in is out of scope for v1.

### Retention
- A response is **deleted 24 months after its completion time**, by a daily scheduled job.
- The deletion covers the answers, Full Name and email on the response. The shipment keeps its survey status history (Responded and its date), with `responseDeletedAt` set.
- The survey card then shows "Responded (deleted after 24 months)" with no View button.
- Log "Response {id} deleted: 24-month retention period ended" on the shipment.

### Outside the code (for legal / compliance, not engineering)
- Sign Postmark's data processing agreement, including standard contractual clauses for transfer outside Nigeria.
- Write the Legitimate Interest Assessment.
- Confirm the NDPC registration is current.
- Confirm the privacy policy URL.

## 11. UI

### Shipment → Overview: "Customer survey" card (V2-3813)
- Shown only once a survey exists (i.e. after the first Delivered).
- Title **Customer survey**, then a vertical **timeline** in time order, each with date + time:
  - **Not sent** (red, one per failed attempt) with an **ⓘ** button. It opens the modal "Why the survey wasn't sent":
    - Reason;
    - Who it goes to (deal's primary contact, else booking contact);
    - How to fix it, e.g. "Add an email address for {name} in CRM. The survey then sends automatically — no need to change the shipment status." Once fixed, this becomes "What happened next: Fixed — the survey was sent on {date} to {name} ({email})";
    - a button **Open {customer} in CRM** (hidden once fixed).

    When the reason is an **opt-out**, the modal shows the Reason plus "What this means: they used 'Stop feedback requests' in an earlier survey email, so OnePort 365 doesn't send them surveys. This is their choice under the Nigeria Data Protection Act." It has no CRM button.
  - **Sent**, with a **Survey link** button that opens the customer's page, while the survey is open
  - **Reminded (1)** / **Reminded (2)** (only if sent)
  - **Opted out of feedback requests** (if the contact opted out during this survey)
  - **Responded** with a **View** button, which opens a modal with the Full Name, customer, shipment and all answers. After 24 months this becomes **Responded (deleted after 24 months)**, with no View button
  - **Closed**
- No other fields on the card (no To/CC/dates list, no email buttons).

### Leadership View → job drawer → "Survey answered" step (V2-3815)
| Survey state | Indicator |
|---|---|
| Not sent yet, Not sent, or Closed with no response | **Not started** |
| Sent / Reminded (awaiting response) | **In progress** |
| Responded | **Done** |

### Responses export (V2-3814)
- An **.xlsx export** of all stored responses, using the columns in section 12. Where the button sits in the app is decided later; build the export endpoint now.

### Out of scope for v1
- Low-score alerts.
- Where the export button appears in the app.
- Opting a contact back in to feedback requests.

## 12. Data to store

```
survey (per shipment): {
  status: 'Not sent' | 'Sent' | 'Reminded' | 'Responded' | 'Closed',
  reason,                     // when Not sent
  contactId, to: { name, email },
  cc: [ { role, userId, name, email } ],
  from,
  dealId,                     // deal used to resolve recipients (nullable)
  token,                      // survey page + opt-out page link
  sentAt, messageId,
  remindAt, remind2At, closesAt,     // sentAt + 3 / 7 / 8 days
  remindedAt, reminded2At, closedAt,
  openedAt,                   // first time the survey page was opened
  optedOutAt,                 // contact stopped feedback requests during this survey
  respondedAt, responseId, responseDeletedAt,
  attempts: [ { at, ok, messageId?, error?, optOut? } ],
  log: [ { at, actor, text } ]       // audit trail (V2-3816)
}
response: {
  id, n,                      // n = running number (export column ID)
  shipmentId, customer,       // from the token, not typed
  email,                      // the survey's To address
  name,                       // Full Name typed by the respondent
  startTime, completionTime,
  overall,                    // 1–5
  aspects: { 'Timeliness of Service', 'Issue Resolution', 'Cargo Safety' },
  comments
}
contact: {
  surveyOptOut: { at, shipmentId, email }   // set by the opt-out page (US14)
}
```

**Export columns** (exact headers, in order; see `docs/Customer survey responses.xlsx`, sheet **Column guide**): `ID`, `Start time`, `Completion time`, `Email`, `Name`, `Customer name`, `Shipment reference`, Q2 wording, `{Q3 wording}.Timeliness of Service`, `{Q3 wording}.Issue Resolution`, `{Q3 wording}.Cargo Safety`, Q4 wording.

Audit log entries (V2-3816), each with time and actor (system or user):
- send, retry, skipped re-delivery;
- survey link opened;
- reminder 1, reminder 2;
- response;
- notification;
- opt-out;
- close;
- 24-month deletion.

## 13. Configuration

| Key | Value |
|---|---|
| `SURVEY_FROM` | generic sender address (to confirm in production) |
| `SURVEY_REMIND_1_DAYS` | 3 |
| `SURVEY_REMIND_2_DAYS` | 7 |
| `SURVEY_CLOSE_DAYS` | 8 |
| `SURVEY_RETENTION_MONTHS` | 24 |
| `SURVEY_PAGE_BASE_URL` | `https://oneport.com/{path}` (engineering chooses the path) |
| `PRIVACY_POLICY_URL` | OnePort's published privacy policy (**to confirm**) |
| `CSO_USER_ID` | the Customer Success Officer user (to confirm) |
| Postmark template aliases | `survey`, `survey-reminder`, `survey-reminder-final`, `survey-response` |

## 14. Test checklist

- Delivered → Template 1 to the deal's primary contact, CC deal owner + CSO; status Sent; message ID and token stored; footer has both links.
- Delivered → Active → Delivered → no second email; log line written.
- Shipment with no deal → To booking contact, CC account owner.
- Contact without email → Not sent + reason + in-app notice; add the email → auto-retry sends; history shows both attempts.
- Postmark bounce → Not sent with bounce reason.
- No response: day 3 reminder 1, day 7 reminder 2, day 8 Closed; no emails after Closed; the link then shows "This survey has closed".
- Survey page: empty Submit flags all four questions; complete Submit stores the response (with Full Name), status Responded, Template 4 to CC, in-app notice; reopening the link shows "already received"; a second submit is refused; an unknown token shows "isn't valid".
- Response before day 3 → no reminders.
- Opt-out link: the page asks to confirm and nothing changes until it's confirmed; after confirming, no more reminders, CC notified, log written. The next Delivered shipment for that contact → Not sent (opt-out reason), never retried; ⓘ shows the opt-out explanation.
- Retention: a response with completion time older than 24 months is deleted by the daily job; the card shows "Responded (deleted after 24 months)" with no View.
- Survey card timeline order and ⓘ / View / Survey link behaviour as in section 11.
- Leadership indicator: Not started / In progress / Done per section 11.
- Export: .xlsx with the exact headers and one row per stored response.

## 15. Prototype-only behaviour (do NOT build)

The prototype simulates the customer so the flow can be demoed:
- reminder 1 at 30 s, reminder 2 at 45 s;
- an automatic random answer within 60 s, unless someone has the survey page open;
- the `#survey--preview` sample page;
- a placeholder page for the Privacy Policy link.

Production uses the real day 3 / day 7 / day 8 timings, the 24-month daily clean-up and the real privacy policy URL.
