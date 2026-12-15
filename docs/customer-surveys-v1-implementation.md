# Customer surveys v1: implementation guide

> **Who this is for:** the engineers building the feature (backend and frontend).
> **Status:** approved for build. Everything here is decided. Build exactly this. If something isn't covered, use the "Engineering defaults" in section 15 before asking.
> **Jira:** epic **V2-3803 Customer surveys v1**, stories **V2-3804 → V2-3816** (section 2).
> **Final design:** Figma file **BackOffice 2.0** › Page 1 › section **Survey**: frame **"Signed"** (the survey page) and frame **"Send Document"** (the thank-you popup).
> **Reference prototype:** repo `Oneport365PM/New-Backoffice`, branch `main`, `modules/surveys.js` (behaviour reference only, not production code). Where the prototype and this document differ, **this document wins**.
> **Export layout:** `docs/Customer survey responses.xlsx` (sheet **Column guide**).
> This document replaces `docs/customer-surveys-spec.md`.

---

## 1. What we're building

When Operations sets a shipment's status to **Delivered**, the Backoffice automatically emails the customer a private link to a short, OnePort-branded **survey page**. If they don't answer, we remind them on day 3 and day 7, and close the survey on day 8. When they answer, the response is saved against the shipment, and the deal's Sales Executive and the Customer Success Officer are told by email and in-app notification. One survey per shipment.

**Constraints**
- No new paid tools or licences. Email goes through our existing **Postmark** account. The form is our own page, and responses are stored in the **Backoffice database**.
- Follow the Nigeria Data Protection Act (NDPA) 2023: tell the customer how their answers are used and link to OnePort's privacy policy (section 12).

**Not used:** Microsoft Forms, Microsoft Graph, Power Automate, Excel Online.

---

## 2. Stories and owners

| Key | Story | Owner | Built in |
|---|---|---|---|
| V2-3804 | US1: Send the survey automatically when a shipment is delivered | victor iwatannaye (backend) | §4, §5 |
| V2-3805 | US2: Only one survey per shipment | victor iwatannaye | §4 |
| V2-3806 | US3: Survey recipient, CC and sender | victor iwatannaye | §6 |
| V2-3807 | US4: Approved survey emails via Postmark | victor iwatannaye | §7 |
| V2-3808 | US5: OnePort survey page | Samuel Segun Adeyanju (frontend) | §8 |
| V2-3809 | US6: Save survey responses in the Backoffice | victor iwatannaye | §9 |
| V2-3810 | US7: Notify the CC recipients when a survey is filled | victor iwatannaye | §10 |
| V2-3811 | US8: Survey reminders and close | victor iwatannaye | §5 |
| V2-3812 | US9: Handle surveys that couldn't be sent | victor iwatannaye | §5, §10 |
| V2-3813 | US10: Customer survey card with timeline on the shipment | Samuel Segun Adeyanju | §11.1 |
| V2-3814 | US11: Survey responses export | victor iwatannaye | §11.3 |
| V2-3815 | US12: Leadership View survey indicator | Samuel Segun Adeyanju | §11.2 |
| V2-3816 | US13: Survey audit trail | victor iwatannaye | §13 |

The full acceptance criteria for every story are in **Appendix A**, copied from Jira.

---

## 3. End-to-end flow

1. Operations changes a shipment's status to **Delivered**. The backend runs `onDelivered(shipment)` (§4).
2. If this shipment already has a survey that reached **Sent**, nothing is sent. The log records "Delivered again — survey already sent on {date}, not sent again" (US2).
3. The backend resolves the recipient (To) and CC (§6).
   - No contact, or no email address: the survey's status becomes **Not sent**, the reason is stored and the CC recipients get an in-app notification (US9).
4. Otherwise it creates a **token**, sends **Template 1** through Postmark, stores the Postmark `MessageID`, sets the status to **Sent** and schedules the reminders and close (US1, US4).
5. The customer opens the link, fills in the page and submits. The answers are saved against the shipment and the status becomes **Responded** (US5, US6).
6. The backend sends **Template 4** to the CC recipients and an in-app notification linking to the shipment (US7).
7. With no response:
   - **day 3:** Template 2, and the status becomes **Reminded**;
   - **day 7:** Template 3;
   - **day 8:** the status becomes **Closed**, no more emails go out and the link shows "This survey has closed".
   - A response at any point cancels whatever is left (US8).

---

## 4. Survey statuses and rules

```
             onDelivered
(none) ───────────────────────────► Sent ──day 3──► Reminded ──day 7──► (reminder 2 sent) ──day 8──► Closed
   │                                 │                  │                        │
   │ no contact / no email /         └──────── response received at any point ───┴──────────► Responded
   │ Postmark bounce
   ▼
 Not sent ── contact email now exists AND shipment is Delivered ──► (retry) ──► Sent
```

| Status | Meaning |
|---|---|
| `Not sent` | We tried and couldn't send (no contact, no email, or Postmark bounce). The reason is stored |
| `Sent` | Template 1 delivered to Postmark. Waiting for a response |
| `Reminded` | Reminder 1 sent (and, after day 7, reminder 2). Still waiting |
| `Responded` | The customer submitted the survey. Final |
| `Closed` | Day 8 passed with no response. Final |

**Rules**
- **One survey per shipment.** Once a survey has reached `Sent`, it is never sent again for that shipment. That holds even if the shipment goes Delivered → Active (or Pending) → Delivered again.
- **Only `Not sent` retries.** A `Not sent` survey retries automatically once the problem is fixed and the shipment is still Delivered. That means a contact now exists with an email address, or the email has been corrected after a bounce. Nobody needs to change the shipment status.
- When does the retry check run? Both:
  - immediately when a contact's email is added or changed;
  - in a scheduler job every 15 minutes, as a safety net.
- **Every attempt is kept**, failed or sent, in `attempts[]` (§14).
- `Responded` and `Closed` are final. Nothing after them sends email.
- Only the change **to** `Delivered` triggers a send. No other status change does.

---

## 5. Timings and the scheduler

| Event | When | Action |
|---|---|---|
| Send | Immediately on Delivered | Template 1, status `Sent` |
| Reminder 1 | `sentAt` + 3 days | Template 2, status `Reminded` |
| Reminder 2 | `sentAt` + 7 days | Template 3 (status stays `Reminded`) |
| Close | `sentAt` + 8 days | Status `Closed`, link closed |

- "Day N" means exactly N × 24 hours after `sentAt` (the first successful send). For a survey that was `Not sent` and later retried, `sentAt` is the time the retry succeeded.
- Store `remindAt`, `remind2At` and `closesAt` when the survey is sent.
- The scheduler job runs **every 15 minutes**. It picks up every survey whose due time has passed and whose status allows the step:
  - Reminder 1: status `Sent`, no response.
  - Reminder 2: status `Reminded`, reminder 2 not sent yet, no response.
  - Close: status `Sent` or `Reminded`, no response.
- Each step must be **idempotent**: mark it done (`remindedAt`, `reminded2At`, `closedAt`) in the same transaction as queuing the email, so a re-run never sends twice.
- Any step that is overdue (for example after downtime) runs at most once, in order.
- If a response arrives at the same moment as a scheduled step, the response wins: check the status inside the transaction before sending.
- **Time zone for every date shown to customers or staff:** `Africa/Lagos` (WAT).

---

## 6. Recipients (US3)

**To:** the primary contact on the shipment's **deal**.
- Find the deal from the shipment. If the shipment has no deal link, look on the shipment's quote. If the quote has none, look on the quote's RFQ.
- Every deal has a contact with an email.
- Only a shipment with **no deal at all** falls back to the shipment's **booking contact** (the company contact shown in Shipment Details).

**CC:**
- the **Sales Executive who owns the deal**;
- the **Customer Success Officer**, the user set in `SURVEY_CSO_USER_ID` (§16).
- With no deal, CC the customer company's **account owner in CRM** instead of the Sales Executive.
- If two of these are the same person, include them once.

**From:** `SURVEY_FROM` (§16), a generic sender address.

**Same recipients on every customer email:** Templates 1, 2 and 3 use the same To and CC, resolved once at send time and stored on the survey. Reminders don't re-resolve them.

**Template 4** (survey filled) goes to the CC recipients only, as To, never to the customer.

**Not sent reasons**, stored in `reason` exactly as written:
- `No contact on the deal or shipment`
- `Contact {name} has no email address`
- `Email bounced: {Postmark bounce description}`

---

## 7. Emails (US4)

All four are **Postmark templates**, sent with `TemplateAlias` + `TemplateModel`, `From`, `To` and `Cc` (Template 4 has no Cc). Store the returned `MessageID` on the survey (Template 1) or on the attempt and log entry (the others).

**Variables**

| Variable | Value |
|---|---|
| `{{contact_first_name}}` | First word of the To contact's name |
| `{{shipment_id}}` | Shipment reference, e.g. `ZILOS26070003` |
| `{{origin}}` / `{{destination}}` | Shipment origin and destination as shown in the Backoffice |
| `{{delivery_date}}` | Date the shipment was set to Delivered, format `8 Sept 2026` |
| `{{close_date}}` | `closesAt`, same format |
| `{{survey_link}}` | `SURVEY_PAGE_BASE_URL` + `/` + token |
| `{{privacy_policy_url}}` | `PRIVACY_POLICY_URL` |

**[ Take the survey ]** is a button linking to `{{survey_link}}`. Style it like the page's Submit button: lime `#BFFB4F` with dark green `#023819` text.

**Footer on Templates 1, 2 and 3** (after the signature):

> You're receiving this because OnePort 365 handled your shipment. Privacy Policy

"Privacy Policy" links to `{{privacy_policy_url}}`.

**The wording below is approved. Use it exactly.**

### Template 1: `survey` (on Delivered)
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

### Template 2: `survey-reminder` (day 3)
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

### Template 3: `survey-reminder-final` (day 7)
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

### Template 4: `survey-response` (to the CC recipients when the survey is filled)
Extra variables:
- `{{customer_name}}`: the customer company;
- `{{contact_name}}`: the Full Name the respondent typed;
- `{{overall_score}}`: 1–5;
- `{{timeliness}}`, `{{issue_resolution}}`, `{{cargo_safety}}`: the option labels chosen;
- `{{comments}}`;
- `{{shipment_link}}`: a Backoffice deep link to the shipment's Overview.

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

**Bounces:** subscribe to Postmark's **bounce webhook**. Match bounces to surveys by `MessageID`.
- A hard bounce on Template 1 sets the survey to `Not sent`, with reason `Email bounced: {description}`. Cancel the pending reminders and close, notify the CC recipients in-app (§10) and log it.
- A bounce on a reminder is logged only. It doesn't change the status.
- Ignore soft bounces (Postmark retries them).

---

## 8. The survey page (US5): build to the final design

A public page with **no login**. Its address is `SURVEY_PAGE_BASE_URL/{token}`, for example `https://oneport.com/{path}/{token}`. Engineering chooses `{path}`.

**Token:** at least 128 bits of cryptographically random data, URL-safe (for example base64url, 22+ characters). It's created when Template 1 is sent and stored on the survey, one per survey. It is the only thing in the URL. Never put the shipment ID, the email or the customer's name in the URL.

**Page `<title>`:** `How did we do? · OnePort 365`. Add `<meta name="robots" content="noindex">`.

### 8.1 Design tokens (from Figma)

| Token | Value |
|---|---|
| Font | **Poppins** (Google Fonts), weights 400, 500, 600, 700 |
| Page background | `#FAF9F5` |
| Brand dark green (headings, labels, input text, borders of inputs) | `#023819` |
| Body / helper text | `#575F57` |
| Item text (route, row labels) | `#202822` |
| Card and option border, dividers | `#D5DED4` (1px) |
| Shipment details card background | `#EFF4EC` |
| White surfaces | `#FFFFFF` |
| Primary button | background `#BFFB4F`, text `#023819` |
| Thank-you popup body text and close icon | `#808080` |
| Overlay behind the popup | `#0A1A0C` at 42% opacity |
| Error text and error border (not in the design; use this) | `#D92D20` |

### 8.2 Layout at 1440px wide (frame "Signed")

All positions are from the frame's top-left, with the content centred.

**Top bar**
- White bar inset 32px from the top and sides (`32,32`), 1376 × 64px, radius 0, padding 8px 48px.
- Left: the OnePort 365 logo (the existing dark logo, about 108 × 40px).
- Right: "Customer feedback", Poppins Medium 13/19, `#023819`.

**Left column** (x 196, width 320)
- **"How did we do?"**: Poppins SemiBold 40/59, `#023819`, top at y 168.
- Intro, 8px below: "Tell us about your recent shipment. Your feedback helps us improve our service.", Poppins Regular 14/21, `#575F57`, wraps at 320px.
- **Shipment details card**, 24px below the intro (y 301):
  - 320px wide, background `#EFF4EC`, 1px `#D5DED4` border, radius 16, padding 20, vertical gap 13;
  - header row: "Shipment details" (Poppins SemiBold 14/21, `#023819`) on the left, "Delivered" (Poppins SemiBold 11/16, `#023819`) on the right;
  - 1px divider `#D5DED4`;
  - **{Customer company name}**: Poppins Medium 14/21, `#023819`;
  - **{Shipment reference}**: Poppins Regular 12/18, `#575F57`;
  - **{Origin} to {Destination}**: Poppins Medium 14/21, `#202822`. Use the word "to", not an arrow;
  - **Delivered {delivery date}**, e.g. "Delivered 27 Nov 2026": Poppins Regular 12/18, `#575F57`.

**Form card** (x 580, y 168, width 664)
- White, 1px `#D5DED4` border, radius 16, padding 28, vertical gap 20.
- Content width is 606px. In order:
  1. **Full name**: outlined text field, 606 × 56, 1px `#023819` border, radius 4, padding 16.
     - The label "Full name" sits **on the top border** (floating label): Poppins Regular 12, `#023819`, on a white patch with 3px side padding, starting 13px from the left edge.
     - Placeholder "Enter your full name": Poppins Regular 16, `#023819` at about 60% opacity. Typed text is 16px `#023819` at full opacity.
  2. Divider, 1px `#D5DED4`.
  3. **Overall satisfaction**: Poppins SemiBold 17/25, `#023819`.
     - Helper, 5px below: "How satisfied were you with your shipment experience?", Poppins Regular 13/19, `#575F57`.
     - Five buttons **1 · 2 · 3 · 4 · 5** in one row, 10px below the helper:
       - each 115 × 44, 8px gap, white, 1px `#D5DED4` border, radius 8;
       - number centred, Poppins Regular 13/19, `#023819`.
     - Under the row, 10px below: "Very dissatisfied" on the left and "Very satisfied" on the right, Poppins Regular 11/16, `#575F57`.
  4. Divider.
  5. **Service ratings**: Poppins SemiBold 17/25, `#023819`.
     - Helper: "Choose one rating for each service area.", 13/19, `#575F57`.
     - Then three rows, each with:
       - a row label in Poppins Medium 13/19, `#202822`: **"Timeliness of service"**, **"Issue resolution"**, **"Cargo safety"**;
       - 8px below the label, four option buttons: **Not satisfied · Neutral · Satisfied · Extremely satisfied**. Each is 146 × 44 with about 7.5px gaps (four equal columns across 606px), white, 1px `#D5DED4` border, radius 8, label centred in Poppins Regular 13/19, `#023819`;
       - 16px between rows.
  6. Divider.
  7. **General comments**: outlined multi-line field, 606 × 80, the same style as Full name, with the floating label "General comments" and the placeholder "Tell us what went well or what we could improve". The user can resize it vertically.
  8. **Submit feedback** button, right-aligned, 20px below:
     - 184 × 48, background `#BFFB4F`, radius 8, padding 12px 18px;
     - text "Submit feedback" in Poppins SemiBold 13, `#023819`.
  9. Divider.
  10. **Privacy line**: Poppins Regular 11/16, `#575F57`, full content width. "Privacy Policy" is underlined and links to `PRIVACY_POLICY_URL` (opens in a new tab). Exact wording:
      > OnePort 365 uses your answers to improve its service. Customer Success, Operations and Sales can access your responses, which we keep for 24 months. Read our Privacy Policy.

There are **no question numbers and no asterisks** anywhere on the page.

### 8.3 States of the controls

- **Selected option** (the 1–5 buttons and every service-rating option): background `#023819`, border `#023819`, white text, Poppins SemiBold. One choice per group, so picking another option moves the selection.
- **Hover** (pointer devices): border `#023819`.
- **Keyboard:** each group is a radio group (`role="radiogroup"`). Arrow keys move the choice, and focus shows a 2px `#023819` outline 2px outside the button. The text fields show the same outline on focus.
- **Submit while sending:** disable the button and show "Submitting…" until the server answers.

### 8.4 Required answers and errors

**Every answer is required** (US5): Full name, the 1–5 score, all three service ratings and General comments.

On **Submit**, if anything is missing:
- Don't send anything.
- Show a message in `#D92D20`, Poppins Regular 12/18, directly under the section that's missing. Turn that field's border, or the buttons' borders, `#D92D20` until it's answered:
  - Full name: **"Enter your full name."**
  - Overall satisfaction: **"Choose a score from 1 to 5."**
  - Service ratings: **"Rate {missing rows}."**, e.g. "Rate Issue resolution and Cargo safety." Use the row labels, joined with commas and "and".
  - General comments: **"Enter your comments."**
- Scroll smoothly to the first section with an error and move focus to it.
- Each message disappears as soon as that section is answered.

Text limits: Full name is trimmed and 2–120 characters. Comments are trimmed and 1–2,000 characters. Above the limit, stop accepting input. Treat whitespace-only answers as missing.

### 8.5 After a successful submit: the thank-you popup (frame "Send Document")

- Cover the page with an overlay in `#0A1A0C` at 42% opacity.
- Centre a white card on it:
  - 480 × 311, radius 16;
  - shadows `0 18px 40px -16px rgba(2,56,25,.22)` and `0 4px 8px rgba(2,56,25,.06)`.
- **×** close icon in the top-right corner, `#808080`, about 20px, with a 44 × 44 tap area.
- Title, centred: **"Thank You For Your Feedback"**, Poppins Bold 20, `#023819`.
- Body, centred, 16px below, Poppins Regular 14 with 160% line height, `#808080`, max width 394px:
  > We received your response for shipment {shipment reference}. Your feedback helps our Customer Success and Operations teams improve your next shipment.
- Closing the popup (×, Esc, or clicking the overlay) shows the **"Already answered"** state (§8.6). The form must not be fillable again.

### 8.6 Other states of the link

These use the same page shell (background, top bar and left column) as the form. The **form card is replaced** by a white card with the same border and radius, padding 40px, and its content centred. Its title is Poppins Bold 20, `#023819`, and its body is Poppins Regular 14/160%, `#808080`.

| State | When | Left column | Card title | Card body |
|---|---|---|---|---|
| Already answered | Survey is `Responded` | Shown (shipment details) | Thank You For Your Feedback | We've already received your answers for shipment {shipment reference}. |
| Closed | Survey is `Closed`, or now ≥ `closesAt` | Shown | This survey has closed | The survey for shipment {shipment reference} closed on {close date}. |
| Invalid link | Token not found | **Hidden** (we don't know the shipment) | This survey link isn't valid | Check that you opened the full link from our email, or contact your OnePort 365 account manager. |

A `Not sent` survey has no token, so it can't be opened.

### 8.7 Phones and small screens (not in the design; build like this)

- **900px and above:** the two-column layout above, centred. Keep the left column and form card widths, and let the outer margins grow.
- **Below 900px:** one column with 16px side gutters.
  - The top bar becomes full width, with no 32px inset, 56px tall and 16px padding. The logo scales to about 32px tall.
  - Then "How did we do?" (at 28px), the intro, the Shipment details card (full width) and the form card (full width, padding 20).
- **Below 600px:** the four service options wrap **two per row**, each 50% minus the gap. The 1–5 buttons stay five across, sharing the width.
- The thank-you popup becomes 100% width minus 32px.
- Tap targets are at least 44px tall.

### 8.8 Page behaviour

- **Loading:** `GET` the survey by token (§9.1) and show the matching state. While it loads, show the page shell with the form card area empty.
- **First open:** the first time the page is opened for a survey (any state except Invalid), the server sets `openedAt` and logs "Customer opened the survey link" (US13). Later opens don't log again.
- **Start time:** record when this visit's form first rendered, and send it with the submit as `startTime`. The server takes `completionTime` from its own clock at submit.
- **Submit:** `POST` (§9.2).
  - On success: the popup (§8.5).
  - If the server says already answered or closed: show that state.
  - On a network or server error: keep everything the customer typed and show "We couldn't send your feedback. Check your connection and try again." in `#D92D20` above the Submit button.

---

## 9. API

Two public endpoints, used by the survey page and identified by token only. All other endpoints sit behind normal Backoffice login.

### 9.1 `GET /api/surveys/public/{token}`
`200` response:
```json
{
  "state": "open" | "responded" | "closed",
  "shipment": {
    "reference": "ZILOS26070003",
    "customerName": "Unilever Nigeria",
    "origin": "Shanghai",
    "destination": "Lagos",
    "deliveredOn": "2026-09-08"
  },
  "closesOn": "2026-09-16"
}
```
- `404` if the token is unknown, which the page shows as Invalid.
- Return nothing else: no emails, no contact names, no internal IDs.

### 9.2 `POST /api/surveys/public/{token}/response`
Request:
```json
{
  "fullName": "Adaeze Nwankwo",
  "overall": 4,
  "aspects": { "timeliness": "Satisfied", "issueResolution": "Neutral", "cargoSafety": "Extremely satisfied" },
  "comments": "Smooth clearance, but the delivery window moved twice.",
  "startTime": "2026-09-09T10:02:11+01:00"
}
```
Allowed aspect values: `Not satisfied`, `Neutral`, `Satisfied`, `Extremely satisfied`.

The server re-checks everything before saving (US6):
- the token exists, otherwise `404`;
- the survey is not `Responded`, otherwise `409` `{ "state": "responded" }`;
- the survey is not `Closed` and now < `closesAt`, otherwise `409` `{ "state": "closed" }`;
- every field is present and valid (§8.4 limits, `overall` 1–5, aspect values from the list), otherwise `422` with the field names.

**One response per survey.** Save the response and set the status to `Responded` in **one transaction with a row lock** (or a unique constraint on `response.surveyId`), so two simultaneous submits can't both save.

On success return `201` `{ "state": "responded" }`, then do §10 (Template 4 and in-app notifications) and log it.

**Abuse protection:** limit to 10 requests per minute per IP per token on both endpoints. The token's randomness is the main protection.

### 9.3 Internal (logged-in) endpoints
- `GET /api/shipments/{id}/survey`: the survey record, its timeline and the response, for the shipment card (§11.1).
- `GET /api/surveys/export.xlsx`: the export (§11.3). Allowed for the same roles that can open the Shipments module.

---

## 10. Notifications (US7, US9)

| Event | Email | In-app notification (Backoffice bell) |
|---|---|---|
| Response received | Template 4 to the CC recipients | To each CC recipient: "Survey filled for {shipment reference} · {customer name} · {score}/5", linking to the shipment's Overview |
| Not sent (no contact, no email, or Template 1 bounce) | None | To each CC recipient: "Survey not sent for {shipment reference}: {reason}", linking to the shipment's Overview |

There are **no low-score alerts** in v1.

---

## 11. Backoffice screens

### 11.1 Shipment → Overview → "Customer survey" card (US10)

- Show it **only once a survey exists**, meaning after the shipment's first Delivered (including a `Not sent` attempt).
- Title: **Customer survey**.
- Under it, a **vertical timeline** in time order, oldest at the top. Each entry has its label, date and time (format `9 Sept 2026, 10:02`, WAT):
  - **Not sent**: red. There's one entry per failed attempt, each with an **ⓘ** button that opens the modal **"Why the survey wasn't sent"**, which shows:
    - **Reason:** the stored reason;
    - **Who it goes to:** "The primary contact on the deal" or, with no deal, "The shipment's booking contact", plus their name if known;
    - **How to fix it:** for no email, "Add an email address for {name} in CRM. The survey then sends automatically — no need to change the shipment status." For no contact: "Add a contact with an email address to {customer} in CRM. The survey then sends automatically." For a bounce: "Correct the email address for {name} in CRM. The survey then sends automatically."
    - Once a later attempt succeeds, the "How to fix it" part becomes **"What happened next: Fixed — the survey was sent on {date} to {name} ({email})"**;
    - a button **Open {customer} in CRM**, hidden once fixed.
  - **Sent**, with a **Survey link** button that opens the customer's page in a new tab. Show the button only while the survey is open (`Sent` or `Reminded`).
  - **Reminded (1)**, only if reminder 1 was sent.
  - **Reminded (2)**, only if reminder 2 was sent.
  - **Responded**, with a **View** button. It opens a modal titled "Survey response" with:
    - Full name, Customer, Shipment and Submitted (date and time);
    - Overall satisfaction (n/5);
    - Timeliness of service, Issue resolution and Cargo safety;
    - General comments.
  - **Closed**.
- Nothing else goes on the card: no To/CC list, no dates list and no email buttons.

### 11.2 Leadership View → job drawer → "Survey answered" step (US12)

| Survey | Indicator |
|---|---|
| No survey yet, `Not sent`, or `Closed` without a response | **Not started** |
| `Sent` or `Reminded` | **In progress** |
| `Responded` | **Done** |

### 11.3 Responses export (US11)

- The Backoffice database is the master record.
- `GET /api/surveys/export.xlsx` returns one sheet, **Responses**, with one row per stored response, oldest first.
- These are the exact headers, in this order (the same as `docs/Customer survey responses.xlsx`):

| # | Header | Value |
|---|---|---|
| 1 | `ID` | Running response number (1, 2, 3…) |
| 2 | `Start time` | `startTime`, WAT, `yyyy-mm-dd hh:mm:ss` |
| 3 | `Completion time` | `completionTime`, same format |
| 4 | `Email` | The survey's To address |
| 5 | `Name` | Full name typed |
| 6 | `Customer name` | From the shipment |
| 7 | `Shipment reference` | From the shipment |
| 8 | `Overall, how satisfied are you with your recent shipment experience with OnePort 365?` | 1–5 |
| 9 | `How would you rate OnePort 365 on different service aspects?.Timeliness of Service` | Option label |
| 10 | `How would you rate OnePort 365 on different service aspects?.Issue Resolution` | Option label |
| 11 | `How would you rate OnePort 365 on different service aspects?.Cargo Safety` | Option label |
| 12 | `Any General Comments?` | Comments |

- Keep these headers exactly as written, even though the page now shows shorter wording, so the export matches the agreed workbook.
- **Where the export button goes in the app is out of scope for v1.** Build and secure the endpoint now.

---

## 12. Privacy (NDPA)

**In v1:**
- The survey page shows the privacy line (§8.2).
- Every customer email has the Privacy Policy link in its footer (§7).
- The page and emails link to `PRIVACY_POLICY_URL`.
- The public endpoints return only the shipment facts shown on the page (§9.1).
- Responses are visible only to logged-in Backoffice users.

**Not in v1 (decided by the product owner):**
- a "Stop feedback requests" opt-out;
- automatic deletion of responses after a period.

**Outside engineering** (legal and compliance, listed so nobody waits on them):
- confirm the privacy policy URL;
- sign Postmark's data processing agreement, including standard contractual clauses for transfer outside Nigeria;
- write the Legitimate Interest Assessment;
- confirm the NDPC registration is current;
- decide how retention and opt-out requests are handled until v2.

---

## 13. Audit trail (US13)

Log each of these on the shipment, with time and actor (`System` or the user's name):

| Event | Log text |
|---|---|
| Sent | Survey sent to {name} ({email}), CC {names} |
| Not sent | Survey not sent: {reason} |
| Retry sent | Survey sent on retry to {name} ({email}) |
| Skipped re-delivery | Delivered again — survey already sent on {date}, not sent again |
| Link opened (first time) | Customer opened the survey link |
| Reminder 1 | Reminder 1 sent to {name} ({email}) |
| Reminder 2 | Reminder 2 sent to {name} ({email}) |
| Response | Survey filled by {Full name}: {score}/5 |
| Notification | Response notification sent to {names} |
| Bounce | Email bounced ({template}): {description} |
| Closed | Survey closed with no response |

---

## 14. Data model

```
survey (one per shipment) {
  id, shipmentId (unique),
  status: 'Not sent' | 'Sent' | 'Reminded' | 'Responded' | 'Closed',
  reason,                         // set while Not sent
  dealId,                         // deal used to resolve recipients (nullable)
  contactId, to: { name, email },
  cc: [ { role: 'Sales Executive' | 'Account owner' | 'Customer Success Officer', userId, name, email } ],
  from,
  token (unique, indexed),        // set when sent
  sentAt, messageId,
  remindAt, remind2At, closesAt,  // sentAt + 3 / 7 / 8 days
  remindedAt, reminded2At, closedAt,
  openedAt,                       // first page open
  respondedAt, responseId,
  attempts: [ { at, ok, messageId?, error? } ],
  log: [ { at, actor, text } ]
}

response {
  id, n,                          // n = running number (export column ID)
  surveyId (unique), shipmentId,
  customer,                       // company name at submit time, from the shipment
  shipmentReference,
  email,                          // the survey's To address
  name,                           // Full name typed
  startTime, completionTime,
  overall,                        // 1–5
  timeliness, issueResolution, cargoSafety,   // option labels
  comments
}
```

---

## 15. Engineering defaults (decided so nothing blocks you)

These details weren't in the stories, so they're fixed here. Change them only with the product owner.
- The scheduler and the retry safety net run **every 15 minutes**. Retry also runs immediately when a contact email is saved.
- "Day N" = N × 24 hours after `sentAt`. All displayed dates are in `Africa/Lagos`.
- Token: ≥ 128 random bits, base64url.
- Limits: Full name 2–120 characters, comments 1–2,000, whitespace-only counts as missing.
- Rate limit: 10 requests per minute per IP per token on the public endpoints.
- Error colour: `#D92D20`.
- The responsive rules in §8.7.
- The states in §8.6, using the popup's text styles.
- Closing the thank-you popup shows the "Already answered" state.
- The duplicate-person rule in CC (§6).
- Bounce handling (§7): only a hard bounce on Template 1 changes the status.

---

## 16. Configuration

| Key | Value |
|---|---|
| `SURVEY_FROM` | Generic sender address (to confirm in production) |
| `SURVEY_CSO_USER_ID` | The Customer Success Officer's user (to confirm) |
| `SURVEY_REMIND_1_DAYS` | `3` |
| `SURVEY_REMIND_2_DAYS` | `7` |
| `SURVEY_CLOSE_DAYS` | `8` |
| `SURVEY_SCHEDULER_MINUTES` | `15` |
| `SURVEY_PAGE_BASE_URL` | `https://oneport.com/{path}` (engineering chooses `{path}`) |
| `PRIVACY_POLICY_URL` | OnePort's published privacy policy (to confirm) |
| Postmark template aliases | `survey`, `survey-reminder`, `survey-reminder-final`, `survey-response` |
| Postmark | Server token (existing account), bounce webhook URL |

---

## 17. Test checklist (definition of done)

**Sending**
- [ ] Delivered sends Template 1 to the deal's primary contact, CC the deal owner and the CSO. Status Sent; `messageId`, token, `remindAt`, `remind2At` and `closesAt` stored; footer has the Privacy Policy link.
- [ ] No other status change sends anything.
- [ ] Delivered → Active → Delivered: no second email, and the "Delivered again…" log line is written.
- [ ] Deal found through the quote, and through the RFQ, when the shipment has no direct deal link.
- [ ] No deal at all: To the booking contact, CC the account owner and the CSO.
- [ ] Same person in two CC roles: copied once.

**Not sent and retry**
- [ ] Contact without email: Not sent with the reason, plus an in-app notice to CC. Adding the email sends straight away, and the timeline shows both attempts.
- [ ] No contact: Not sent with the reason, retried once a contact with an email is added.
- [ ] Hard bounce on Template 1: Not sent with the bounce reason, reminders cancelled, in-app notice.

**Reminders and close**
- [ ] No response: reminder 1 at day 3 (status Reminded), reminder 2 at day 7, Closed at day 8, nothing after. The link shows "This survey has closed".
- [ ] A response before day 3 means no reminders and no close. A response between day 3 and day 7 means no reminder 2.
- [ ] A scheduler re-run never sends twice.

**Survey page** (compare against Figma frames "Signed" and "Send Document")
- [ ] Layout, fonts, colours, sizes and copy match §8.2, with no numbers or asterisks.
- [ ] Shipment details card shows the real customer, reference, "{origin} to {destination}" and "Delivered {date}".
- [ ] Submitting empty shows all four messages, scrolls to Full name and sends nothing.
- [ ] With one service row missing: "Rate {row}." under Service ratings.
- [ ] A valid submit saves the response, sets the status to Responded, sends Template 4 and the in-app notices, shows the popup, and closing it shows "Already answered".
- [ ] Reopening the link: "Already answered". A second submit from a stale tab gets 409 and shows "Already answered".
- [ ] Unknown token: "This survey link isn't valid", with the left column hidden.
- [ ] First open sets `openedAt` and logs once.
- [ ] Below 900px: one column. Below 600px: service options two per row. Keyboard and screen-reader use works (radio groups, focus outlines).

**Backoffice**
- [ ] The shipment card's timeline order and the ⓘ, View and Survey link behaviour match §11.1.
- [ ] Leadership indicator shows Not started, In progress or Done per §11.2.
- [ ] Export: .xlsx with the exact 12 headers and one row per response.
- [ ] Every event in §13 is logged with time and actor.

---

## 18. Prototype-only behaviour: do NOT build

The prototype fakes the customer so the flow can be demoed. Production uses the real timings and the real customer:
- reminders after 30 and 45 seconds;
- an automatic random answer within 60 seconds;
- the `#survey--preview` sample page;
- a placeholder Privacy Policy page.

---

## Appendix A: stories and acceptance criteria (from Jira, epic V2-3803)

### V2-3804 · US1: Send the survey automatically when a shipment is delivered
**As** the Customer Success team, **I want** a survey emailed automatically when a shipment is Delivered, **so that** every customer is asked for feedback without manual work.
- Changing a shipment's status to Delivered sends the survey email immediately.
- No other status change sends it.
- The send is recorded on the shipment with date, time and Postmark message ID.
- The shipment's survey status becomes **Sent**.

### V2-3805 · US2: Only one survey per shipment
**As** a customer, **I want** one survey per shipment, **so that** I'm not asked twice.
- If a survey was already sent for the shipment, setting it to Delivered again sends nothing.
- The event log records "Delivered again — survey already sent on [date], not sent again".
- The only exception: if the earlier attempt was **Not sent**, the retry (US9) sends it.

### V2-3806 · US3: Survey recipient, CC and sender
**As** Operations, **I want** the survey to reach the right customer contact, with the right internal people copied.
- **To:** the primary contact on the shipment's deal. Every deal has a contact email.
  - The deal is found from the shipment, else its quote, else its RFQ.
  - Only a shipment with no deal at all falls back to its booking contact.
- **CC:** the Sales Executive who owns the deal, and the Customer Success Officer.
  - With no deal, the customer's account owner in CRM is copied instead of the Sales Executive.
- **From:** the configured generic sender address.
- The same To and CC are used on the survey email, reminder 1 and reminder 2.

### V2-3807 · US4: Approved survey emails via Postmark
**As** the Customer Success team, **I want** consistent, approved emails.
- Every email is a Postmark template.
- Variables and footer as in §7.
- The wording in §7 is approved and used exactly.

### V2-3808 · US5: OnePort survey page
**As** a customer, **I want** a short, branded survey page that already knows my company and shipment.
- A public page at `oneport.com/{path}/{token}`. No login. The token is random and unguessable, and identifies the shipment.
- Full name, overall satisfaction (1–5), three service ratings and general comments are all required.
- Selected options are dark green with white text.
- A missing answer shows a message under that question, and the page scrolls to it.
- Privacy line under Submit.
- A thank-you after submitting; already-answered, closed and invalid-link states.
- Works on phones.
- Layout and copy follow the final Figma design (§8). Jira V2-3808 was updated to match on 15 Dec 2026: two-column page with the Shipment details card, section headings instead of numbered questions, no asterisks, the new privacy line, and the "Thank You For Your Feedback" popup.

### V2-3809 · US6: Save survey responses in the Backoffice
**As** the Customer Success team, **I want** each response saved against its shipment the moment it's submitted.
- Submitting the survey page saves the answers and the Full Name to the shipment identified by the token.
- The server re-checks before saving: the token is valid, the survey is still open, and all answers are complete.
- Only one response per shipment. A second submit gets the "already received" state.
- The shipment's survey status becomes **Responded**, with the submit time.
- The answers can be viewed in the app (US10).

### V2-3810 · US7: Notify the CC recipients when a survey is filled
**As** the deal's Sales Executive or the Customer Success Officer, **I want** to know as soon as a customer responds.
- Both receive Template 4 (survey filled) by email via Postmark.
- Both get a Backoffice notification that links to the shipment.
- No low-score alerts in v1.

### V2-3811 · US8: Survey reminders and close
**As** the Customer Success team, **I want** unanswered surveys chased twice, then closed.
- No response by **day 3** after sending: **reminder 1** (Template 2) is sent, and the status becomes **Reminded**.
- No response by **day 7**: **reminder 2** (Template 3) is sent.
- No response by **day 8**: the status becomes **Closed**, and no more emails go out.
- A response at any point stops further reminders and the close.
- After closing, the survey link shows "This survey has closed".

### V2-3812 · US9: Handle surveys that couldn't be sent
**As** Operations, **I want** to know when a survey couldn't go out, why, and how to fix it.
- These set the status to **Not sent**, with the reason stored: no contact; no email address; a Postmark bounce, received by webhook.
- The CC recipients get a Backoffice notification.
- Once a contact email exists, the survey retries automatically for Delivered shipments, with no status change needed.
- Every attempt (failed or sent) is kept in the history.

### V2-3813 · US10: Customer survey card with timeline on the shipment
**As** anyone viewing a shipment, **I want** to see the survey's progress at a glance.
- The card appears on the shipment's Overview once a survey exists.
- The timeline shows, in order and each with date and time: Not sent (each failed attempt); Sent; Reminded (1); Reminded (2); Responded or Closed.
- **Sent** has a **Survey link** button, while the survey is open, that opens the page the customer sees.
- **Not sent** has an ⓘ button. It opens the reason and who the survey goes to, how to fix it (or "Fixed — sent on …"), and a button to open the customer in CRM.
- **Responded** has a **View** button that opens the Full Name and all answers in the app.

### V2-3814 · US11: Survey responses export
**As** the Customer Success team, **I want** all responses in one spreadsheet.
- The Backoffice database is the master record.
- An **.xlsx export** with these columns, in order: ID, Start time, Completion time, Email, Name (the Full Name typed); Customer name, Shipment reference; one column per question (Q2, Q3 split per aspect, Q4).
- Layout: `docs/Customer survey responses.xlsx`.
- Where the export button sits in the app is out of scope for v1. Build the export now.

### V2-3815 · US12: Leadership View survey indicator
**As** Leadership, **I want** the "Survey answered" step to reflect the survey's real state.
- **Not started:** before a survey is sent, if it's Not sent, or if it closed with no response.
- **In progress:** once the survey is sent and while waiting for a response, including after reminders.
- **Done:** a response has been received.

### V2-3816 · US13: Survey audit trail
**As** an admin, **I want** a record of every survey event.
- Each of these is logged on the shipment with time and actor (system or user): send, retry and skipped re-delivery; survey link opened; reminder 1 and reminder 2; response; notification; close.
