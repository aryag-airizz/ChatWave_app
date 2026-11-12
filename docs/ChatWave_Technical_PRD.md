**AIRIZZ PRESENTS**

**ChatWave**

Technical Product Requirements Document

A multi-tenant SaaS on Meta’s WhatsApp Cloud API: connection settings, media, templates, campaigns, replies and subscriptions

| **Item**     | **Detail**                           |
|--------------|--------------------------------------|
| **Product**  | ChatWave, by AIRIZZ                  |
| **Document** | Technical PRD                        |
| **Version**  | 1.3, draft for review                |
| **Date**     | 9 October 2026                       |
| **Owner**    | Praveen Prabhakar, AIRIZZ            |
| **Audience** | Founders, engineering, design and QA |

| **Version** | **Date**       | **Change**                                                                                   |
|-------------|----------------|----------------------------------------------------------------------------------------------|
| **1.0**     | 9 October 2026 | First draft                                                                                  |
| **1.1**     | 9 October 2026 | Product named ChatWave                                                                       |
| **1.2**     | 9 October 2026 | MVP includes image templates and image and text messages (section 1.2)                       |
| **1.3**     | 9 October 2026 | MVP includes the campaign wizard with CSV/Excel upload and frequency schedules (section 1.3) |

**Contents**

If the contents list is empty, right-click it in Word and choose Update Field.

1\. Summary

AIRIZZ will build **ChatWave**, a multi-tenant web app that lets each customer connect their own WhatsApp Business number through Meta’s Cloud API. From one dashboard they manage images, create and submit message templates, import contacts, run broadcasts and multi-step campaigns, and see replies with alerts to their team.

The first release serves 4–5 pilot customers onboarded by the AIRIZZ team. The same codebase becomes a self-serve SaaS with Razorpay subscriptions, without a rewrite: billing, plans and Embedded Signup are planned modules, not afterthoughts.

1.1 Key decisions

| **Decision**            | **Choice**                                                          | **Reason**                                                                                                 |
|-------------------------|---------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------|
| **Architecture**        | Modular monolith: one codebase, two runtimes (API and workers)      | Simple to run for 5 users; module boundaries let us split out services later.                              |
| **Language**            | TypeScript end to end                                               | One language for web, API and workers; shared validation schemas and types.                                |
| **Frontend**            | Next.js, React, Tailwind CSS, shadcn/ui                             | Fast to build polished dashboards; large hiring pool in Kerala and across India.                           |
| **Backend**             | NestJS on Fastify (Node.js 24 LTS)                                  | Its module system maps to the product modules; dependency injection, guards for roles, OpenAPI generation. |
| **Database**            | PostgreSQL (managed), Drizzle ORM                                   | Relational integrity, JSONB for templates and rules, row-level security for tenant isolation.              |
| **Jobs and scheduling** | Valkey/Redis + BullMQ                                               | Delayed jobs, retries and per-number rate limiting for campaign sends.                                     |
| **Media**               | Cloudflare R2 + CDN                                                 | No egress fees when Meta fetches an image thousands of times in one campaign.                              |
| **Authentication**      | Better Auth (self-hosted)                                           | Workspaces, roles and 2FA with data in our own database; no per-user fees.                                 |
| **Payments**            | Razorpay Subscriptions behind a payment adapter                     | UPI AutoPay, cards and eMandate for Indian customers; Stripe can be added for international.               |
| **Hosting**             | AWS Mumbai (ap-south-1), Docker                                     | Data stays in India; the same containers run on one server now and on managed containers later.            |
| **WhatsApp onboarding** | Manual connection now; Embedded Signup after Tech Provider approval | Pilot customers are not blocked by Meta’s app review.                                                      |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>Scope of this document</strong></p>
<p>This PRD covers the product requirements, technical architecture, data model, integrations, non-functional requirements and delivery plan. The current event campaign (13 October – 4 December 2026) continues on the standalone script from the implementation guide and is not on this project’s critical path.</p></td>
</tr>
</tbody>
</table>

1.2 MVP messaging: images and text

The MVP (P1) lets users add images to templates and send both image and text messages. WhatsApp allows two kinds of message, and ChatWave supports both from the first release.

| **Message**                                                    | **When WhatsApp allows it**                   | **Where users send it in ChatWave**                                 | **Phase** |
|----------------------------------------------------------------|-----------------------------------------------|---------------------------------------------------------------------|-----------|
| **Text template (text body, optional buttons)**                | Any time, to contacts who opted in            | Broadcasts, journeys, quick send                                    | P1        |
| **Image template (image header, text body, optional buttons)** | Any time, to contacts who opted in            | Broadcasts, journeys, quick send; the image can change on each send | P1        |
| **Free-form text message**                                     | Within 24 hours of the contact’s last message | Inbox replies, automatic rule replies                               | P1        |
| **Free-form image message with caption**                       | Within 24 hours of the contact’s last message | Inbox replies, automatic rule replies                               | P1        |

Image template flow: upload or pick the image in the template builder, preview it, submit to Meta (ChatWave uploads the sample automatically), then use the approved template in a broadcast, journey step or quick send. Requirements: MED-01 to MED-07, TPL-01 to TPL-06, TPL-12, SND-07, SND-09 and INB-03.

1.3 MVP campaign flow: list upload, frequency and bulk sending

In the MVP a user creates and launches a bulk campaign in one guided flow, without leaving the campaign screen. Requirements: CNT-01 to CNT-03, CMP-01 to CMP-10 and CMP-14 to CMP-17.

1.  **Basics:** campaign name, WhatsApp number, time zone and daily send window.

2.  **Audience:** upload a CSV or Excel file (column mapping, consent statement, number cleaning and duplicate removal happen here), or pick existing tags or segments.

3.  **Messages:** choose one or more approved templates, text or image; map template variables to file columns; pick the image for each send.

4.  **Frequency:** send once, or set a schedule with phases, for example weekly for two weeks, then twice a week, then every two days until the event.

5.  **Rules:** stop on reply, opt-out handling, team alerts.

6.  **Review and launch:** audience counts, the dated list of every send with its template, estimated Meta cost and the messaging-limit plan; launch now or at a set time.

| **Frequency option**      | **Example**                                                                      | **Notes**                                                     |
|---------------------------|----------------------------------------------------------------------------------|---------------------------------------------------------------|
| **Once**                  | Tue 13 Oct, 10:30                                                                | A one-off broadcast                                           |
| **Daily**                 | Every day at 18:00 until 30 Nov                                                  | Sends falling outside the send window move to the next window |
| **Weekly on chosen days** | Every Tue and Fri at 10:30                                                       |                                                               |
| **Every N days**          | Every 2 days from 24 Nov                                                         |                                                               |
| **Phases**                | Weekly for 2 weeks, then Tue and Fri until 20 Nov, then every 2 days until 4 Dec | Each phase can have its own templates and audience rule       |

When a schedule sends several times, the user lists templates in order and ChatWave rotates through them, so contacts don’t get the same message twice in a row. A per-contact cap (default one marketing message a day, editable) applies across all campaigns on the number.

2\. Background, goals and non-goals

2.1 Problem

Indian small and medium businesses want to run WhatsApp campaigns through the official API. Today they either pay a monthly platform fee plus a per-message markup to a provider such as WATI or AiSensy, or they need a developer to call Meta’s API directly.

AIRIZZ’s first client campaign (8,000 contacts, 16 waves, event on 4 December 2026) runs on a custom script. Every new client would need the same work repeated: setup, templates, list cleaning, scheduling, webhooks and reply alerts. ChatWave turns that one-off build into a repeatable service that customers can operate themselves.

2.2 Goals

| **\#** | **Goal**                                             | **Measure**                                                                          | **Target**    |
|--------|------------------------------------------------------|--------------------------------------------------------------------------------------|---------------|
| **G1** | Pilot customers run campaigns without developer help | 4–5 workspaces live, each sending at least one campaign unaided                      | January 2027  |
| **G2** | Self-serve template creation                         | 90% of templates submitted from the app; median draft-to-approved time under 1 day   | Pilot         |
| **G3** | Reliable bulk sending                                | 10,000-recipient step sent in 15 minutes or less on one number; zero duplicate sends | Pilot         |
| **G4** | Replies are never missed                             | 100% of inbound messages stored; team alert within 60 seconds (p95)                  | Pilot         |
| **G5** | Tenant isolation                                     | No cross-tenant data access in automated tests or production                         | Always        |
| **G6** | Ready to sell                                        | Self-serve signup, plans and Razorpay subscriptions live                             | February 2027 |

2.3 Non-goals for version 1

- Chatbot or flow builder, and AI reply agents.

- Other channels: SMS, Instagram, RCS, email campaigns.

- WhatsApp Flows, catalogs, commerce and payments inside WhatsApp.

- Reselling Meta’s messaging charges through a wallet or credit line (that needs Solution Partner status).

- Native mobile apps. The web app must work well in mobile browsers instead.

- WhatsApp voice calling.

3\. Users, roles and permissions

A user can belong to several workspaces, and each workspace is one customer business. This matters from day one: AIRIZZ staff, and later agencies, will manage several client workspaces from one login.

3.1 Personas

| **Persona**          | **Who**                           | **Main jobs**                                                                                          |
|----------------------|-----------------------------------|--------------------------------------------------------------------------------------------------------|
| **Platform admin**   | AIRIZZ team                       | Onboard pilot customers, monitor number health and queues, support users, manage plans and rate cards. |
| **Workspace owner**  | Customer’s business owner         | Connect WhatsApp numbers, manage members and billing, approve campaigns.                               |
| **Workspace admin**  | Customer’s manager                | Everything except billing and deleting the workspace.                                                  |
| **Campaign manager** | Customer’s marketing staff        | Media, templates, contacts, campaigns and reports.                                                     |
| **Agent**            | Customer’s sales or support staff | Read and reply to conversations; receive alerts.                                                       |
| **Viewer**           | Stakeholders, client of an agency | Read-only reports.                                                                                     |

3.2 Permission matrix

| **Capability**                       | **Owner** | **Admin**     | **Campaign manager** | **Agent** | **Viewer** |
|--------------------------------------|-----------|---------------|----------------------|-----------|------------|
| **Billing and plan**                 | Yes       | –             | –                    | –         | –          |
| **Members and roles**                | Yes       | Yes           | –                    | –         | –          |
| **WhatsApp connections**             | Yes       | Yes           | –                    | –         | –          |
| **Media library and templates**      | Yes       | Yes           | Yes                  | –         | –          |
| **Contacts: import, edit, export**   | Yes       | Yes           | Yes (no export)      | –         | –          |
| **Create and launch campaigns**      | Yes       | Yes           | Yes                  | –         | –          |
| **Approve campaigns (when enabled)** | Yes       | Yes           | –                    | –         | –          |
| **Inbox: read and reply**            | Yes       | Yes           | Yes                  | Yes       | –          |
| **Reports**                          | Yes       | Yes           | Yes                  | –         | Yes        |
| **Erase contacts, delete workspace** | Yes       | Contacts only | –                    | –         | –          |

4\. Product scope and phases

The product ships in four phases. Each later phase adds modules to the same codebase, so the pilot does not need throwaway work.

| **Phase**                   | **Serves**                        | **Scope**                                                                                                                                                            | **Exit criteria**                                                               |
|-----------------------------|-----------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------|
| **P1 Pilot (M0–M2)**        | 4–5 customers onboarded by AIRIZZ | Manual WhatsApp connection, media library, template builder and submission, contacts, broadcasts and journeys, sending engine, inbox, alerts, reports, admin console | Pilot customers send campaigns unaided for 4 weeks with no severity-1 incidents |
| **P2 Meta onboarding (M3)** | Customers connecting themselves   | Embedded Signup v4 including Coexistence, business profile editor, campaign approvals, audit log                                                                     | Tech Provider approved; a customer connects a number in under 10 minutes        |
| **P3 SaaS launch (M4)**     | Paying customers                  | Self-serve signup, plans and entitlements, Razorpay subscriptions, GST invoices, usage metering                                                                      | First paid subscription renews automatically                                    |
| **P4 Scale (M5 onward)**    | 50–1,000 workspaces               | Managed containers, partitioned tables, public API keys, Zapier and n8n, Marketing Messages API option                                                               | Load test passes at 10× pilot volume; external penetration test passed          |

Each functional requirement in section 5 carries the phase that delivers it (P1–P4).

5\. Functional requirements

Requirements are grouped by product module and use stable IDs for tickets and test cases.

5.1 Identity, workspaces and roles (IAM)

| **ID**     | **Requirement**                                                                                                                              | **Phase** |
|------------|----------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **IAM-01** | Sign up and sign in with email and password, or Google; email verification. In P1 sign-up is by invitation only; open sign-up arrives in P3. | P1        |
| **IAM-02** | Optional TOTP two-factor authentication; mandatory for workspace owners and platform admins.                                                 | P1        |
| **IAM-03** | Workspaces: a user can belong to several, with a switcher in the top bar. Every request is scoped to the active workspace.                   | P1        |
| **IAM-04** | Invite members by email with a role; revoking access invalidates their sessions immediately.                                                 | P1        |
| **IAM-05** | Workspace settings: name, logo, time zone (default Asia/Kolkata), business address, GSTIN.                                                   | P1        |
| **IAM-06** | Session management: HTTP-only cookies, 30-day idle expiry, list of active devices with sign-out.                                             | P2        |
| **IAM-07** | Audit log of security and configuration events: sign-ins, role changes, connection edits, campaign launches, exports.                        | P2        |

5.2 WhatsApp connection settings (CON)

Settings → WhatsApp is where a workspace connects one or more numbers. Two connection modes share the same data model, so a workspace can move from manual mode to Embedded Signup without losing templates or history.

| **Aspect**                                     | **Manual mode (P1)**                                                                     | **Embedded Signup (P2)**                                                                             |
|------------------------------------------------|------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------|
| **Who owns the Meta app**                      | The customer (or AIRIZZ on their behalf), inside the customer’s business portfolio       | AIRIZZ’s Tech Provider app                                                                           |
| **What the user enters**                       | WABA ID, phone number ID, app ID, app secret, permanent system-user token                | Nothing: clicks Connect WhatsApp and completes Meta’s pop-up                                         |
| **Access token**                               | Customer’s system-user token, stored encrypted                                           | Business token from the code exchange, stored encrypted                                              |
| **Webhooks**                                   | Customer’s app points to a per-connection URL and verify token generated by the platform | Our app is subscribed to the customer’s WABA; one shared endpoint routes by WABA and phone number ID |
| **Needs Meta review**                          | No                                                                                       | Yes: Tech Provider app review (advanced access)                                                      |
| **WhatsApp Business App number (Coexistence)** | Not supported                                                                            | Supported through the Embedded Signup Coexistence option                                             |

| **ID**     | **Requirement**                                                                                                                                                                                                                                              | **Phase** |
|------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **CON-01** | Manual connection form with field-level help and links showing where each ID is found in Meta’s dashboards.                                                                                                                                                  | P1        |
| **CON-02** | Generate a unique webhook callback URL and verify token per connection; show copy buttons and a step-by-step setup checklist.                                                                                                                                | P1        |
| **CON-03** | Test connection: validate the token and its permissions; read the phone number (display number, verified name, name status, quality rating); read the WABA; confirm a webhook verification handshake arrived. Show each check as pass or fail, with the fix. | P1        |
| **CON-04** | Optional test message: send an approved template to the user’s own number and confirm the delivery webhook.                                                                                                                                                  | P1        |
| **CON-05** | Store tokens and app secrets encrypted (section 12). Never return them to the browser after saving; show only the last 4 characters.                                                                                                                         | P1        |
| **CON-06** | Rotate token without disconnecting the number, then re-run the tests.                                                                                                                                                                                        | P1        |
| **CON-07** | Health panel per number: quality rating, business portfolio messaging limit, display name status, last webhook received, templates by status. Refreshed every 6 hours and on webhook events.                                                                 | P1        |
| **CON-08** | Business profile editor: about text, address, email, websites and profile photo.                                                                                                                                                                             | P2        |
| **CON-09** | Embedded Signup v4: Connect WhatsApp launches Meta’s flow; on completion the server exchanges the code for a business token, subscribes our app to the WABA, registers the number with a generated two-step PIN and runs the CON-03 tests.                   | P2        |
| **CON-10** | Coexistence option in Embedded Signup for customers who keep using the WhatsApp Business App on the same number.                                                                                                                                             | P2        |
| **CON-11** | Prompt the customer to add a payment method in WhatsApp Manager; campaign launch stays blocked until a test send succeeds.                                                                                                                                   | P2        |
| **CON-12** | Disconnect: stop campaigns on the number, unsubscribe webhooks (Embedded Signup mode), keep history read-only.                                                                                                                                               | P1        |
| **CON-13** | Multiple numbers per workspace, each with its own templates (per WABA) and sending queue; number limit set by plan (1–2 in the pilot).                                                                                                                       | P1        |

5.3 Media library: image provision (MED)

Users upload images, videos and PDFs once and reuse them in template samples and campaign steps. The platform hosts each file on a CDN for sending, and obtains whichever Meta handle each use needs.

| **Type**     | **Formats**                  | **Meta size limit** | **Platform processing**                                                                                                          |
|--------------|------------------------------|---------------------|----------------------------------------------------------------------------------------------------------------------------------|
| **Image**    | JPEG, PNG                    | 5 MB                | Strip metadata, convert to sRGB, resize the longest side to 1,600 px if larger, compress (target under 1 MB), create a thumbnail |
| **Video**    | MP4 (H.264 video, AAC audio) | 16 MB               | Validate codecs; thumbnail from the first frame; no transcoding in v1                                                            |
| **Document** | PDF                          | 100 MB              | Check it opens; thumbnail of page 1                                                                                              |

| **ID**     | **Requirement**                                                                                                                                                                                                                                                 | **Phase** |
|------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **MED-01** | Upload by drag and drop or file picker. The browser uploads straight to object storage with a pre-signed URL whose policy enforces the size limit.                                                                                                              | P1        |
| **MED-02** | Server-side validation of the real file type (magic bytes, not the extension), size and dimensions; clear rejection reasons.                                                                                                                                    | P1        |
| **MED-03** | Image optimisation in a worker (sharp): keep the original, store an optimised copy and a thumbnail.                                                                                                                                                             | P1        |
| **MED-04** | Each asset gets a stable, unguessable CDN URL (https://media.\<domain\>/\<workspace\>/\<uuid\>.jpg) that Meta can fetch without authentication.                                                                                                                 | P1        |
| **MED-05** | Template sample handle: when an asset is used in a template header, upload it with Meta’s Resumable Upload API under the connection’s app ID, and cache the returned handle per app (section 9.4).                                                              | P1        |
| **MED-06** | Meta media ID: upload images to /{phone-number-id}/media and send by media ID when a link can’t be used (fallback when Meta can’t fetch the CDN link, and for images attached in the inbox); cache per number and refresh before Meta’s expiry (about 30 days). | P1        |
| **MED-07** | Library screen: grid with search, tags and folders; usage shown (for example “used in 3 templates, 2 campaigns”); deleting is blocked while an asset is in use.                                                                                                 | P1        |
| **MED-08** | Personalised media: a campaign step can take the media URL from a contact field (for example a ticket image per person).                                                                                                                                        | P3        |
| **MED-09** | Storage quota by plan, with usage shown in Settings.                                                                                                                                                                                                            | P3        |

5.4 Template management (TPL)

The template builder replaces WhatsApp Manager for day-to-day work: users draft, preview, submit, track and reuse templates inside the app. Meta stays the source of truth for status, which the platform syncs by webhook and on a schedule.

**Builder fields**

- Name (lowercase letters, digits and underscores; the builder converts as you type), language (English, Malayalam, Hindi and others) and category (Marketing, Utility, Authentication).

- Header: none, text (one variable allowed), image, video or document picked from the media library.

- Body up to 1,024 characters, with positional variables ({{1}}) or named variables ({{first_name}}); toolbar for bold, italic, strikethrough and monospace.

- Footer up to 60 characters, for example “Reply STOP to opt out”.

- Buttons: quick reply, URL (static or with one variable suffix), phone number and copy code, within Meta’s button limits.

- Sample values for every variable, which Meta requires for review.

| **ID**     | **Requirement**                                                                                                                                                                                                                                               | **Phase** |
|------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **TPL-01** | Live WhatsApp-style preview in a phone frame (light and dark), updating as the user types.                                                                                                                                                                    | P1        |
| **TPL-02** | Validation against Meta’s rules before submission, in the browser and on the server: name format, character limits, variable order and samples, no variable at the start or end of the body, button limits, URL formats.                                      | P1        |
| **TPL-03** | Category guidance: warn when a Utility draft contains promotional wording (offer, discount, sale, buy now), explaining that Meta may reclassify it as Marketing.                                                                                              | P1        |
| **TPL-04** | Submit: upload any header media sample (MED-05), call POST /{waba-id}/message_templates, store Meta’s template ID and status.                                                                                                                                 | P1        |
| **TPL-05** | Track status (pending, approved, rejected with reason, paused, disabled), quality (high, medium, low) and category changes from webhooks and a 6-hourly sync; notify the creator by email and in-app.                                                         | P1        |
| **TPL-06** | Import all existing templates and languages from Meta when a number is connected.                                                                                                                                                                             | P1        |
| **TPL-07** | Edit an approved template within Meta’s edit limits (currently one edit per 24 hours and up to 10 per 30 days); show when the next edit is allowed.                                                                                                           | P2        |
| **TPL-08** | Duplicate a template, add a language version under the same name, and delete, with a warning if campaigns use it.                                                                                                                                             | P1        |
| **TPL-09** | Template library with filters (status, category, language, number) and usage counts.                                                                                                                                                                          | P1        |
| **TPL-10** | Starter templates that users copy and edit: event invitation, reminder, registration confirmation, team reply alert.                                                                                                                                          | P2        |
| **TPL-11** | Respect per-WABA limits: 100 template creations per hour; 250 templates for unverified business portfolios, up to 6,000 when verified.                                                                                                                        | P1        |
| **TPL-12** | Image templates in one step: choose Image as the header and upload a new image or pick one from the library. The upload is validated and optimised (MED-02, MED-03), shown in the preview, and its sample handle is created automatically on submit (MED-05). | P1        |

5.5 Contacts and audiences (CNT)

| **ID**     | **Requirement**                                                                                                                                                                                          | **Phase** |
|------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **CNT-01** | Import CSV or XLSX (up to 100,000 rows per file in P1) with column mapping, a preview of the first 20 rows and a background job with progress.                                                           | P1        |
| **CNT-02** | Normalise numbers to E.164 (default country India), reject invalid ones, and de-duplicate within the file and against existing contacts; downloadable file of rejected rows.                             | P1        |
| **CNT-03** | Consent capture at import: source (for example “event registrations 2025”), date, and a required statement that the contacts agreed to receive WhatsApp messages from this business. Stored per contact. | P1        |
| **CNT-04** | Custom attributes (text, number, date, choice) stored as JSONB, usable as template variables and segment filters.                                                                                        | P1        |
| **CNT-05** | Tags, bulk tagging, and segments built from rules (attributes, tags, engagement status, last reply date, campaign membership) with live counts.                                                          | P1        |
| **CNT-06** | Suppression list per workspace: opt-outs (STOP, opt-out buttons, Meta marketing opt-out), invalid numbers and manual blocks; enforced by the sending engine on every send.                               | P1        |
| **CNT-07** | Contact profile: attributes, tags, consent, message timeline and campaign memberships.                                                                                                                   | P1        |
| **CNT-08** | Export contacts and statuses to CSV (owners and admins only; recorded in the audit log).                                                                                                                 | P1        |
| **CNT-09** | Erase a contact on request: delete personal data, keep anonymised counts for reports and a hashed number in suppressions so the contact is not re-imported.                                              | P2        |
| **CNT-10** | Registration sync from Google Sheets or an inbound webhook (form and ticketing tools) to update contacts and tags.                                                                                       | P2        |

5.6 Campaigns and journeys (CMP)

A campaign is a set of steps on one number. A broadcast has one step; a journey (such as the 16-wave event campaign) has many, each with its own template, image, audience rule and time. Contacts move between paths based on replies, button taps and tags.

| **ID**     | **Requirement**                                                                                                                                                                                                                                                      | **Phase** |
|------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **CMP-01** | Campaign types: broadcast (one step) and journey (multiple steps).                                                                                                                                                                                                   | P1        |
| **CMP-02** | Step settings: template and language, header media from the library, variable mapping (contact field, static value, fallback), quick-reply payload tags.                                                                                                             | P1        |
| **CMP-03** | Step audience rule: everyone enrolled, or a filter on status, tags and engagement (for example “Engaged and not Registered”).                                                                                                                                        | P1        |
| **CMP-04** | Timing: an absolute date and time, or relative (“3 days after the previous step”). Per-campaign send window, default 08:00–20:30 in the workspace time zone; steps that fall outside wait for the next window.                                                       | P1        |
| **CMP-05** | Rules on inbound events (reply, specific button payload, keyword, opt-out): stop the sequence, set a status or tag, send a free-form text or image reply, alert the team.                                                                                            | P1        |
| **CMP-06** | Enrolment from an uploaded file, tags or a segment at launch; optional continuous enrolment of contacts who join the segment later (P2).                                                                                                                             | P1        |
| **CMP-07** | Pre-launch review: audience count per step, exclusions (suppressed, invalid, no consent), messaging-limit check, estimated Meta cost from the rate card, template approval status.                                                                                   | P1        |
| **CMP-08** | Messaging-limit planner: when a step’s unique recipients exceed the portfolio’s current limit, split the step across days automatically (priority contacts first) and show the plan.                                                                                 | P1        |
| **CMP-09** | Test send to up to 10 internal numbers before launch.                                                                                                                                                                                                                | P1        |
| **CMP-10** | Launch, pause, resume and cancel; a workspace-wide kill switch stops all sending within 10 seconds.                                                                                                                                                                  | P1        |
| **CMP-11** | Optional approval: campaign managers submit, owners or admins approve before launch.                                                                                                                                                                                 | P2        |
| **CMP-12** | Clone a campaign, or save it as a reusable journey template (for example “Event countdown”).                                                                                                                                                                         | P2        |
| **CMP-13** | Calendar of all scheduled steps across campaigns and numbers.                                                                                                                                                                                                        | P2        |
| **CMP-14** | Campaign wizard: basics, audience, messages, frequency, rules, review and launch (section 1.3). The list upload runs inside the wizard using CNT-01 to CNT-03, and progress is saved as a draft.                                                                     | P1        |
| **CMP-15** | Frequency schedules: once, daily, weekly on chosen days, or every N days, with start and end dates or a send count; several phases per campaign. ChatWave expands the schedule into dated sends shown on the review screen; future sends can be edited after launch. | P1        |
| **CMP-16** | Template rotation: an ordered list of templates per phase, used in turn on each scheduled send.                                                                                                                                                                      | P1        |
| **CMP-17** | Per-contact frequency cap across all campaigns on a number (default one marketing message a day, editable per workspace); capped sends move to the next allowed day.                                                                                                 | P1        |

5.7 Sending engine (SND)

| **ID**     | **Requirement**                                                                                                                                                                                                                        | **Phase** |
|------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **SND-01** | Exactly-once intent: a row per (campaign step, contact) is created before sending, and a unique constraint prevents duplicates even if a job runs twice.                                                                               | P1        |
| **SND-02** | Queue per phone number with a Redis token bucket: default 20 messages per second, configurable up to the number’s Meta throughput.                                                                                                     | P1        |
| **SND-03** | Checks at send time: contact not suppressed; marketing opt-out respected for Marketing templates; template still approved; inside the send window; workspace and campaign not paused; plan quota available (P3).                       | P1        |
| **SND-04** | Error classification (Appendix A): retry with back-off, skip for this step, suppress the contact, or stop the step and alert.                                                                                                          | P1        |
| **SND-05** | Store Meta’s message ID (wamid), category and status timestamps. Statuses only move forward (sent, delivered, read) even when webhooks arrive out of order.                                                                            | P1        |
| **SND-06** | Quality guard: when a number’s quality drops to medium or a template is paused, pause marketing steps on that number and notify the owner.                                                                                             | P1        |
| **SND-07** | Free-form messages (text, image, document) only inside the 24-hour customer service window; outside it the interface requires a template.                                                                                              | P1        |
| **SND-08** | Marketing Messages API option: route marketing templates through /marketing_messages for workspaces that have onboarded, with fallback to the Cloud API.                                                                               | P4        |
| **SND-09** | Quick send: send an approved text or image template to one contact, or to a pasted list of up to 100 numbers, without creating a campaign. Image, variables and preview are on one screen; suppression and opt-out checks still apply. | P1        |

5.8 Webhook processing (WHK)

| **ID**     | **Requirement**                                                                                                                                       | **Phase** |
|------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **WHK-01** | Endpoints: /webhooks/meta/{pathId} for manual connections and /webhooks/meta for Embedded Signup connections (routed by WABA ID and phone number ID). | P1 / P2   |
| **WHK-02** | Verify the X-Hub-Signature-256 HMAC with the relevant app secret; reject mismatches.                                                                  | P1        |
| **WHK-03** | Store the raw payload, enqueue it and return 200 within 500 ms (p95). No calls to Meta and no business logic inside the request.                      | P1        |
| **WHK-04** | Process asynchronously and idempotently (de-duplicate by wamid or event ID) for the subscribed fields listed in section 9.5.                          | P1        |
| **WHK-05** | Dead-letter queue for events that fail 5 times, with a replay button in the admin console.                                                            | P1        |
| **WHK-06** | Keep raw webhook events for 30 days, then delete them; processed data stays in the normal tables.                                                     | P1        |
| **WHK-07** | Alert the platform team when an active number that sent messages receives no webhook for 24 hours.                                                    | P2        |

5.9 Inbox and alerts (INB)

| **ID**     | **Requirement**                                                                                                                                                                                                                                                                                  | **Phase** |
|------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **INB-01** | Conversation list per number: last message, unread count, 24-hour window timer, source campaign, assignee.                                                                                                                                                                                       | P1        |
| **INB-02** | Conversation view with the full timeline: campaign messages with images, delivery statuses, replies and button taps.                                                                                                                                                                             | P1        |
| **INB-03** | Reply with text, image or document inside the window; send a template outside it.                                                                                                                                                                                                                | P1        |
| **INB-04** | Assign to a member, add internal notes, mark resolved.                                                                                                                                                                                                                                           | P1        |
| **INB-05** | Alert rules: on any reply, a specific button, a keyword, or a reply within a chosen campaign, notify chosen members or phone numbers by WhatsApp (a utility alert template created automatically at connection), email and in-app. Throttle: one alert per contact per 30 minutes, configurable. | P1        |
| **INB-06** | Coexistence: messages answered from the WhatsApp Business App appear in the inbox, marked as replied from the phone.                                                                                                                                                                             | P2        |
| **INB-07** | Saved replies and conversation search.                                                                                                                                                                                                                                                           | P2        |

5.10 Analytics and reports (RPT)

| **ID**     | **Requirement**                                                                                                                     | **Phase** |
|------------|-------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **RPT-01** | Campaign dashboard per step: sent, delivered, read, replied, button taps, failed by error code, opt-outs; delivery and reply rates. | P1        |
| **RPT-02** | Journey funnel: contacts by status over time (Active, Engaged, Registered, Opted out).                                              | P1        |
| **RPT-03** | Estimated Meta cost per step and campaign from the rate card, by category, including GST.                                           | P1        |
| **RPT-04** | Daily email summary to chosen members at 09:00 workspace time.                                                                      | P1        |
| **RPT-05** | CSV export of message-level results and contact statuses.                                                                           | P1        |
| **RPT-06** | Usage page: messages by category, contacts, storage and seats against plan limits.                                                  | P3        |

5.11 Billing and subscriptions (BIL)

The platform charges a subscription for its software. Meta’s messaging charges stay between Meta and the customer, billed to the payment method in the customer’s own WhatsApp account (the Tech Provider model). The platform shows cost estimates but does not resell messages in version 1.

| **Plan (illustrative)** | **Numbers** | **Seats** | **Contacts** | **Campaign messages / month** | **Adds**                                |
|-------------------------|-------------|-----------|--------------|-------------------------------|-----------------------------------------|
| **Starter**             | 1           | 2         | 5,000        | 25,000                        | Broadcasts, templates, inbox            |
| **Growth**              | 2           | 5         | 25,000       | 150,000                       | Journeys, alert rules, daily reports    |
| **Pro**                 | 5           | 15        | 100,000      | 750,000                       | Approvals, API access, priority support |

Prices and limits are placeholders for AIRIZZ to decide (open question 2).

| **ID**     | **Requirement**                                                                                                                                                                                      | **Phase** |
|------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **BIL-01** | Plans and entitlements (limits and feature flags) stored in the database. Code checks entitlements through one service and never by plan name.                                                       | P3        |
| **BIL-02** | Razorpay Subscriptions: plans synced from the admin console; checkout supports UPI AutoPay, cards and eMandate; 14-day free trial; monthly and annual billing.                                       | P3        |
| **BIL-03** | Handle Razorpay webhooks idempotently after signature verification: subscription.activated, subscription.charged, subscription.pending, subscription.halted, subscription.cancelled, payment.failed. | P3        |
| **BIL-04** | Dunning: on a failed charge, notify the owner, let Razorpay retry, give 7 days’ grace with a banner, then switch to read-only (no new sends; the inbox stays open).                                  | P3        |
| **BIL-05** | Upgrade immediately with proration; downgrade at the end of the period after checking current usage fits the lower plan.                                                                             | P3        |
| **BIL-06** | GST invoices: capture GSTIN and billing state; CGST + SGST (9% + 9%) for customers in Kerala, IGST 18% for other states; sequential invoice numbers; PDF emailed and listed in Settings.             | P3        |
| **BIL-07** | Usage metering: count campaign messages, contacts and storage daily; warn at 80%; at 100% block new launches while running campaigns finish.                                                         | P3        |
| **BIL-08** | Payment adapter interface (create customer, create subscription, change plan, cancel, verify webhook) so Stripe can serve international customers later.                                             | P3        |
| **BIL-09** | Coupons and custom plans for pilot customers, set by a platform admin.                                                                                                                               | P3        |

5.12 Platform admin (ADM)

| **ID**     | **Requirement**                                                                                                                       | **Phase** |
|------------|---------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **ADM-01** | Workspace list: plan, numbers, quality ratings, messages this month, last activity.                                                   | P1        |
| **ADM-02** | Create workspaces and invite owners (pilot onboarding).                                                                               | P1        |
| **ADM-03** | Impersonate a workspace for support, with a reason, a 30-minute limit, a visible banner and an audit entry; tokens are never visible. | P1        |
| **ADM-04** | Feature flags per workspace; Meta rate card editor (per country and category, with effective dates).                                  | P1        |
| **ADM-05** | Queue and dead-letter dashboards (Bull Board) behind admin sign-in.                                                                   | P1        |
| **ADM-06** | Suspend a workspace for policy abuse, stopping all sending immediately.                                                               | P1        |

5.13 Notifications (NOT)

| **ID**     | **Requirement**                                                                                                                                                                                           | **Phase** |
|------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| **NOT-01** | Email and in-app notices: template approved or rejected; campaign started, finished or paused; quality drop; invalid token; webhook silence; import finished; payment failed and plan limit reached (P3). | P1        |
| **NOT-02** | Per-user notification preferences.                                                                                                                                                                        | P2        |

6\. Recommended tech stack

Use TypeScript across the stack: a NestJS modular monolith with separate API and worker processes, PostgreSQL, Valkey/Redis with BullMQ, and Cloudflare R2, all in Docker on AWS Mumbai. It runs cheaply on one server for the pilot and scales by adding containers rather than rewriting code.

| **Layer**                  | **Choice**                                                  | **Why**                                                                    | **Alternative**                          |
|----------------------------|-------------------------------------------------------------|----------------------------------------------------------------------------|------------------------------------------|
| **Monorepo**               | pnpm workspaces + Turborepo                                 | One repo for web, server and shared packages; cached builds                | Nx                                       |
| **Frontend**               | Next.js (App Router), React, TypeScript                     | Mature; server rendering for the marketing site; large talent pool         | Vite + React SPA                         |
| **UI kit**                 | Tailwind CSS, shadcn/ui, TanStack Table, React Hook Form    | Accessible components we own and can restyle; fast dashboard building      | Mantine                                  |
| **Data fetching**          | TanStack Query + typed client generated from OpenAPI        | Typed end to end; caching and retries                                      | tRPC (ties web to server)                |
| **Backend**                | NestJS on Fastify, Node.js 24 LTS                           | Modules, dependency injection, guards, interceptors, OpenAPI               | FastAPI (Python), see 6.1                |
| **Validation**             | Zod schemas in a shared contracts package                   | One definition for forms, API validation and docs                          | class-validator                          |
| **ORM and migrations**     | Drizzle ORM + drizzle-kit                                   | SQL-first; handles RLS, partitions and JSONB cleanly                       | Prisma                                   |
| **Database**               | PostgreSQL 17, managed (AWS RDS, ap-south-1)                | Integrity, JSONB, row-level security, partitioning, point-in-time recovery | Supabase or Neon (Mumbai)                |
| **Queue and cache**        | Valkey/Redis 7 + BullMQ                                     | Delayed and repeatable jobs, retries, flows, dashboard                     | AWS SQS (later, if needed)               |
| **Object storage and CDN** | Cloudflare R2 with a custom domain                          | S3-compatible; zero egress fees when Meta fetches media                    | AWS S3 + CloudFront                      |
| **Image processing**       | sharp (libvips) in workers                                  | Fast resize and compression                                                | Cloudflare Images                        |
| **Authentication**         | Better Auth (organization and 2FA plugins)                  | Self-hosted; user data in our Postgres; no per-user fees                   | Clerk (hosted, per-user cost)            |
| **Payments**               | Razorpay Subscriptions via a payment adapter                | UPI AutoPay, cards, eMandate for India                                     | Cashfree; Stripe for international       |
| **Email**                  | Amazon SES (Mumbai) + React Email                           | Low cost, good deliverability                                              | Resend                                   |
| **Secrets and encryption** | AWS KMS (envelope encryption) + Secrets Manager             | Token keys never stored in the app                                         | libsodium with a master key (pilot only) |
| **Observability**          | Sentry; OpenTelemetry to Grafana Cloud; Better Stack uptime | Errors, traces, logs and alerts; free tiers cover the pilot                | Datadog                                  |
| **CI/CD**                  | GitHub Actions; images in GHCR or ECR                       | Tests, type checks, migrations and deploys on merge                        | GitLab CI                                |
| **Infrastructure as code** | Terraform (from P3)                                         | Reproducible environments                                                  | AWS CDK                                  |
| **Testing**                | Vitest, Testcontainers, Playwright, k6                      | Unit, integration, end-to-end and load tests                               | Jest, Cypress                            |

6.1 Why TypeScript and NestJS rather than Python and FastAPI

The event campaign script is Python, and FastAPI with Celery and SQLAlchemy would be a valid equivalent. TypeScript is recommended for three reasons:

- One language for web, API and workers lets a small team work across the whole stack and share validation schemas and types.

- NestJS modules map one-to-one to the product modules, with dependency injection, role guards and OpenAPI generation built in.

- Next.js is the most mature option for the dashboard, and it has no Python equivalent of the same maturity.

If the team is stronger in Python, keep the same architecture with FastAPI, Celery or Dramatiq, SQLAlchemy and a React frontend. The module boundaries, data model and integrations in this document do not change.

6.2 Hosting by phase

| **Phase**                              | **Setup**                                                                                                                                                                                                                                                    | **Approx. monthly cost**    |
|----------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------|
| **Pilot (4–5 workspaces)**             | One EC2 instance (t4g.medium: 2 vCPU, 4 GB) running Docker Compose with web, API, worker, Valkey and Caddy; RDS PostgreSQL db.t4g.small single-AZ with automated backups and point-in-time recovery; R2; Cloudflare free plan; staging on a smaller instance | ₹5,000–8,000                |
| **SaaS launch (up to 100 workspaces)** | Two app instances behind a load balancer (or ECS Fargate); workers scaled separately; RDS Multi-AZ; ElastiCache Valkey; full staging environment                                                                                                             | ₹25,000–45,000              |
| **Scale (100–1,000 workspaces)**       | ECS Fargate auto-scaling per service (web, API, webhook ingress, sender, processors); RDS with a read replica; partitioned message tables                                                                                                                    | ₹60,000 and up, with volume |

Costs are approximate list prices converted at about ₹85 per US dollar, excluding GST; confirm with the AWS pricing calculator before committing.

7\. Architecture

7.1 Principles

1.  **Modular monolith.** One deployable codebase with strict module boundaries, so any module can later become a separate service without changing its interface.

2.  **Two runtimes from day one.** The API process serves HTTP and webhooks; worker processes run queues and schedules. They scale independently.

3.  **Asynchronous external calls.** Anything that calls Meta or Razorpay runs in a worker with retries; HTTP requests only enqueue work.

4.  **Idempotency everywhere.** Unique keys on sends, webhook events and payment events.

5.  **Tenant isolation by design.** Every tenant table has workspace_id, and Postgres row-level security enforces it as a second line of defence.

6.  **Adapters for providers.** Meta, storage, payments and email sit behind interfaces, so they can be mocked in tests or replaced.

7.  **Twelve-factor configuration.** Settings come from environment variables, and the same Docker images run in every environment.

7.2 System architecture


*Figure 1. System architecture*

Users reach the web app and API through Cloudflare. The API handles configuration and onboarding calls to Meta; workers handle all sending, syncing and webhook processing; Meta posts events to the webhook ingress, which stores and queues them for the workers.

7.3 Module map


*Figure 2. Modules and shared kernel*

- Each module owns its tables. Other modules use its exported service or subscribe to its events; a lint rule (eslint-plugin-boundaries) blocks imports of another module’s internals.

- Cross-module events go through a transactional outbox: the event is written in the same database transaction as the change, then published to the queue, so no event is lost if a process crashes.

- Example events: contact.replied, contact.opted_out, template.status_changed, campaign.step_completed, connection.quality_changed, subscription.changed.

- Each module has a short README describing its public service, events and tables.

7.4 Repository structure

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p>chatwave/</p>
<p>apps/</p>
<p>web/ Next.js: dashboard, settings, builder, inbox, marketing site</p>
<p>server/ NestJS, one codebase with two entry points</p>
<p>src/main.api.ts HTTP: REST API + webhook ingress</p>
<p>src/main.worker.ts BullMQ processors + schedulers</p>
<p>src/modules/</p>
<p>identity/ connections/ media/ templates/ contacts/</p>
<p>campaigns/ sending/ webhooks/ inbox/ analytics/</p>
<p>billing/ notifications/ admin/</p>
<p>(each: controller, service, repository, events, dto, tests, README)</p>
<p>src/kernel/</p>
<p>meta-graph/ events/ queue/ crypto/ storage/ payments/ db/ config/</p>
<p>packages/</p>
<p>contracts/ Zod schemas + generated OpenAPI client shared with web</p>
<p>ui/ shared React components</p>
<p>config/ eslint, tsconfig, prettier presets</p>
<p>infra/</p>
<p>docker/ Dockerfiles, compose.dev.yml, compose.prod.yml, Caddyfile</p>
<p>terraform/ AWS and Cloudflare (from P3)</p>
<p>docs/</p>
<p>adr/ architecture decision records</p></td>
</tr>
</tbody>
</table>

7.5 Message lifecycle


*Figure 3. From a due campaign step to an alerted team*

The sender never waits for delivery. Meta reports delivery, reads and replies through webhooks, and the processor updates the contact, applies the campaign rules and sends alerts.

7.6 Multi-tenancy and data isolation

- Shared database and schema; workspace_id on every tenant table; composite indexes that start with workspace_id.

- The API resolves the active workspace from the session and membership; the repository layer adds the workspace filter to every query.

- Row-level security: each transaction sets app.workspace_id, and Postgres policies hide every other workspace’s rows. Workers set it per job.

- Fair use: sending queues are per phone number, so one tenant’s large campaign cannot delay another’s; job concurrency is capped per workspace.

- Later, a large tenant can move to a dedicated database through connection routing in the database kernel, without code changes in the modules.

7.7 Scaling path

| **Trigger**                                                  | **Change**                                                                                                      |
|--------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------|
| Over 1 million messages a month, or webhook p95 above 500 ms | Run the webhook ingress as its own service; add processor workers                                               |
| Message tables over 50 million rows                          | Monthly partitions for messages and inbound_messages; archive partitions older than 13 months to object storage |
| Reports slow the primary database                            | Read replica for analytics; daily roll-up tables                                                                |
| Many tenants sending at once                                 | Auto-scale sender workers on queue depth; per-number queues already isolate tenants                             |
| Enterprise customers                                         | Dedicated database option; SAML single sign-on                                                                  |

8\. Data model

These are the core tables. Every tenant table also has id (UUID v7), workspace_id, created_at and updated_at. Money is stored in paise as integers, and times are stored in UTC and shown in the workspace time zone.

| **Table**                                                 | **Key columns**                                                                                                                                                                                                                             | **Notes**                                                              |
|-----------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------|
| **workspaces**                                            | name, slug, timezone, gstin, billing_state, plan_id, status                                                                                                                                                                                 | Tenant root                                                            |
| **users, memberships**                                    | email, name, phone, two_factor / workspace_id, user_id, role                                                                                                                                                                                | Users managed by Better Auth; unique (workspace_id, user_id)           |
| **wa_connections**                                        | mode, meta_app_id, waba_id, phone_number_id, display_phone, verified_name, name_status, quality_rating, messaging_limit, token_ciphertext, token_key_id, app_secret_ciphertext, webhook_path_id, verify_token_hash, last_webhook_at, status | Unique (phone_number_id)                                               |
| **media_assets**                                          | kind, mime, bytes, width, height, sha256, storage_key, cdn_url, tags, deleted_at                                                                                                                                                            | De-duplicated by (workspace_id, sha256)                                |
| **media_meta_refs**                                       | media_asset_id, connection_id, ref_type (header_handle or media_id), value, expires_at                                                                                                                                                      | Cache of Meta handles                                                  |
| **templates**                                             | connection_id, waba_id, name, language, category, parameter_format, components (JSONB), meta_template_id, status, rejection_reason, quality, last_edited_at                                                                                 | Unique (waba_id, name, language)                                       |
| **contacts**                                              | phone_e164, name, language, attributes (JSONB), consent_source, consent_at, status, marketing_opt_out, last_inbound_at                                                                                                                      | Unique (workspace_id, phone_e164); GIN index on attributes             |
| **tags, contact_tags, segments**                          | name / contact_id, tag_id / name, rules (JSONB), cached_count                                                                                                                                                                               | Segment rules compiled to SQL                                          |
| **suppressions**                                          | phone_hash, reason, source                                                                                                                                                                                                                  | Hash keeps suppression after erasure                                   |
| **campaigns**                                             | connection_id, type, name, status, send_window, settings (JSONB), approved_by                                                                                                                                                               |                                                                        |
| **campaign_steps**                                        | campaign_id, position, template_id, media_asset_id, variable_map (JSONB), audience_rule (JSONB), schedule (JSONB), status                                                                                                                   |                                                                        |
| **campaign_schedules**                                    | campaign_id, phase, recurrence (daily, weekly days, every N days), starts_at, ends_at, max_sends, template_rotation (JSONB), audience_rule (JSONB)                                                                                          | Expanded into dated campaign_steps; edits re-expand future steps only  |
| **imports**                                               | file_key, source (csv or xlsx), mapping (JSONB), consent_source, status, total, valid, invalid, duplicates, rejects_file_key                                                                                                                | Import jobs; rejects file kept 30 days                                 |
| **campaign_rules**                                        | campaign_id, trigger (reply, button, keyword, opt_out), condition, actions (JSONB)                                                                                                                                                          |                                                                        |
| **enrollments**                                           | campaign_id, contact_id, status, stopped_reason, enrolled_at                                                                                                                                                                                | Unique (campaign_id, contact_id)                                       |
| **messages**                                              | connection_id, contact_id, campaign_step_id, direction, wamid, category, template_id, status, error_code, cost_paise_est, sent_at, delivered_at, read_at                                                                                    | Partitioned monthly; unique (campaign_step_id, contact_id) and (wamid) |
| **inbound_messages**                                      | connection_id, contact_id, wamid, type, text, button_payload, media_ref, received_at                                                                                                                                                        | Partitioned monthly; unique (wamid)                                    |
| **conversations**                                         | connection_id, contact_id, assignee_id, window_expires_at, last_message_at, state                                                                                                                                                           | One open conversation per contact per number                           |
| **alert_rules, alert_deliveries**                         | trigger, recipients, channels, throttle / rule_id, contact_id, channel, status                                                                                                                                                              |                                                                        |
| **webhook_events**                                        | source, connection_id, signature_ok, payload (JSONB), status, attempts, received_at                                                                                                                                                         | Kept 30 days                                                           |
| **outbox_events**                                         | aggregate, type, payload, published_at                                                                                                                                                                                                      | Transactional outbox                                                   |
| **plans, subscriptions, invoices, payments, usage_daily** | entitlements (JSONB) / provider ids, status, period_end / number, amounts, tax / provider_payment_id / metric, value                                                                                                                        | Billing (P3)                                                           |
| **rate_cards**                                            | country, category, price_paise, effective_from                                                                                                                                                                                              | Cost estimates                                                         |
| **audit_logs**                                            | actor_id, action, target, ip, metadata, at                                                                                                                                                                                                  | Append-only                                                            |

9\. Integration specifications

9.1 Meta Graph API usage

| **Purpose**                         | **Endpoint (Graph API v26.0)**                                                              | **Module**     |
|-------------------------------------|---------------------------------------------------------------------------------------------|----------------|
| **Validate token and permissions**  | GET /debug_token                                                                            | Connections    |
| **Read number details and quality** | GET /{phone-number-id}?fields=display_phone_number,verified_name,quality_rating,name_status | Connections    |
| **Exchange Embedded Signup code**   | GET /oauth/access_token (server-side only)                                                  | Connections    |
| **Subscribe app to WABA webhooks**  | POST /{waba-id}/subscribed_apps                                                             | Connections    |
| **Register number**                 | POST /{phone-number-id}/register                                                            | Connections    |
| **Business profile**                | GET and POST /{phone-number-id}/whatsapp_business_profile                                   | Connections    |
| **Upload template sample media**    | POST /{app-id}/uploads, then POST /{upload-session-id}                                      | Media          |
| **Upload media for sending**        | POST /{phone-number-id}/media                                                               | Media          |
| **List and create templates**       | GET and POST /{waba-id}/message_templates                                                   | Templates      |
| **Edit a template**                 | POST /{template-id}                                                                         | Templates      |
| **Delete a template**               | DELETE /{waba-id}/message_templates?name=…                                                  | Templates      |
| **Send messages, mark as read**     | POST /{phone-number-id}/messages                                                            | Sending, Inbox |
| **Marketing Messages API (P4)**     | POST /{phone-number-id}/marketing_messages                                                  | Sending        |

The Graph API version is a configuration value. Review Meta’s changelog at each release and upgrade within three months; v26.0 was released on 29 July 2026.

9.2 Manual connection flow (P1)

1.  The customer, or AIRIZZ on their behalf, creates a Meta app inside the customer’s business portfolio and adds the WhatsApp use case.

2.  They create an Admin system user, assign it the app and the WABA, and generate a non-expiring token with whatsapp_business_messaging and whatsapp_business_management.

3.  In Settings → WhatsApp → Add number (manual), the user enters the WABA ID, phone number ID, app ID, app secret and token.

4.  The platform encrypts and saves the secrets, then shows the callback URL https://api.\<domain\>/webhooks/meta/{pathId} and a verify token.

5.  The user pastes them into the Meta app’s WhatsApp configuration, subscribes the webhook fields in 9.5, and publishes the app.

6.  The platform subscribes the app to the WABA, runs the connection tests (CON-03), imports existing templates (TPL-06), and creates the team alert utility template.

9.3 Embedded Signup flow (P2)

1.  The user clicks Connect WhatsApp. The web app loads Meta’s JavaScript SDK and launches Embedded Signup v4 with AIRIZZ’s app ID and configuration ID, offering Coexistence when the user has a WhatsApp Business App number.

2.  Meta returns a short-lived code to the browser, plus the WABA ID and phone number ID from the session event; the browser sends them to the API.

3.  The API exchanges the code for a business token using the app ID and secret, then encrypts and stores it.

4.  The API subscribes AIRIZZ’s app to the WABA, registers the number with a generated 6-digit PIN (stored encrypted), and runs the connection tests.

5.  The platform asks the user to add a payment method in WhatsApp Manager; campaigns unlock after a successful test send.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p><strong>Meta constraints for Embedded Signup</strong></p>
<p>Build only on Embedded Signup v4: Meta deprecates v2 on 15 October 2026. All token calls must be server-to-server. Onboarding more than 200 businesses a week requires becoming a Meta Business Partner, which is well above the 2027 plan.</p></td>
</tr>
</tbody>
</table>

9.4 Template media upload

1.  The user picks an image from the media library for a template header.

2.  A worker starts an upload session: POST /{app-id}/uploads?file_name=…&file_length=…&file_type=image/jpeg returns an upload session ID.

3.  The worker uploads the bytes: POST /{upload-session-id} with the header file_offset: 0 returns a handle (h).

4.  The handle goes into the template’s HEADER component as example.header_handle, and is cached in media_meta_refs for reuse under the same app.

5.  At send time, the step passes the asset’s CDN link (or a Meta media ID) as the header parameter. The sample handle is only used for Meta’s review.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><p>POST /v26.0/{WABA_ID}/message_templates</p>
<p>{</p>
<p>"name": "event_invite",</p>
<p>"language": "en",</p>
<p>"category": "MARKETING",</p>
<p>"parameter_format": "named",</p>
<p>"components": [</p>
<p>{ "type": "HEADER", "format": "IMAGE", "example": { "header_handle": ["&lt;HANDLE&gt;"] } },</p>
<p>{ "type": "BODY",</p>
<p>"text": "Hi {{first_name}}, you're invited to {{event_name}} on {{event_date}}.",</p>
<p>"example": { "body_text_named_params": [</p>
<p>{ "param_name": "first_name", "example": "Anil" },</p>
<p>{ "param_name": "event_name", "example": "Kochi Expo" },</p>
<p>{ "param_name": "event_date", "example": "4 December" } ] } },</p>
<p>{ "type": "FOOTER", "text": "Reply STOP to opt out" },</p>
<p>{ "type": "BUTTONS", "buttons": [</p>
<p>{ "type": "QUICK_REPLY", "text": "I'm interested" },</p>
<p>{ "type": "QUICK_REPLY", "text": "Not for me" } ] }</p>
<p>]</p>
<p>}</p></td>
</tr>
</tbody>
</table>

9.5 Webhook fields

| **Field**                       | **Used for**                                                        |
|---------------------------------|---------------------------------------------------------------------|
| messages                        | Inbound messages, button taps, delivery statuses and send errors    |
| message_template_status_update  | Approvals, rejections, pauses and disables                          |
| message_template_quality_update | Template quality changes                                            |
| template_category_update        | Meta changing a template’s category                                 |
| phone_number_quality_update     | Quality rating and messaging limit changes                          |
| phone_number_name_update        | Display name review results                                         |
| account_update                  | Account restrictions, policy actions and onboarding events          |
| user_preferences                | A contact stopping or resuming marketing messages from the business |

9.6 Razorpay

1.  A platform admin creates plans in the admin console; the billing module creates matching Razorpay plans and stores their IDs.

2.  At checkout, the API creates a Razorpay subscription and opens Razorpay Checkout, where the customer authorises UPI AutoPay, a card or an eMandate.

3.  Razorpay webhooks (BIL-03) update the subscription; the entitlements service applies the plan’s limits immediately.

4.  Each successful charge generates a GST invoice (BIL-06) and an email receipt.

5.  Webhooks are verified with X-Razorpay-Signature and the webhook secret; event IDs are stored to ignore duplicates.

10\. Internal REST API

The web app uses a versioned REST API (/api/v1) documented with OpenAPI. In P4 the same API becomes the public API with workspace API keys. All endpoints are scoped to the workspace through the session or API key, use cursor pagination, and return RFC 9457 problem details on errors.

| **Area**                  | **Endpoints**                                                                                                                                                                                                      |
|---------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Workspace and members** | GET/PATCH /workspace, GET/DELETE /members/{id}, POST /invitations                                                                                                                                                  |
| **Connections**           | GET/POST /connections, POST /connections/embedded/complete, POST /connections/{id}/test, POST /connections/{id}/rotate-token, DELETE /connections/{id}                                                             |
| **Media**                 | POST /media/uploads (pre-signed URL), POST /media/{id}/complete, GET /media, DELETE /media/{id}                                                                                                                    |
| **Templates**             | GET/POST /templates, GET/PATCH/DELETE /templates/{id}, POST /templates/validate, POST /templates/sync                                                                                                              |
| **Contacts**              | GET/POST /contacts, GET/PATCH /contacts/{id}, POST /contacts/{id}/erase, POST /imports, GET /imports/{id}, GET/POST /segments, GET/POST /tags                                                                      |
| **Campaigns**             | GET/POST /campaigns, GET/PATCH /campaigns/{id}, PUT /campaigns/{id}/audience, PUT /campaigns/{id}/schedule, PUT /campaigns/{id}/steps, POST /campaigns/{id}/preview, /test-send, /launch, /pause, /resume, /cancel |
| **Inbox**                 | GET /conversations, GET /conversations/{id}/messages, POST /conversations/{id}/messages, PATCH /conversations/{id}                                                                                                 |
| **Alerts and reports**    | GET/POST /alert-rules, GET /reports/campaigns/{id}, GET /reports/usage, POST /exports                                                                                                                              |
| **Billing (P3)**          | GET /billing/plans, GET /billing/subscription, POST /billing/checkout, POST /billing/change-plan, GET /billing/invoices                                                                                            |
| **Webhooks (public)**     | GET/POST /webhooks/meta, GET/POST /webhooks/meta/{pathId}, POST /webhooks/razorpay                                                                                                                                 |
| **Platform admin**        | /admin/workspaces, /admin/impersonations, /admin/rate-cards, /admin/flags, /admin/dead-letters                                                                                                                     |

11\. Non-functional requirements

| **Area**                 | **Requirement**                                                                                                                                                                              |
|--------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Performance**          | API p95 under 300 ms for reads and 800 ms for writes; dashboard pages interactive within 2.5 s on 4G                                                                                         |
| **Throughput**           | 20 messages per second per number by default (configurable to Meta’s limit); a 10,000-recipient step sent within 15 minutes; webhook ingress handles 200 events per second on pilot hardware |
| **Webhook latency**      | 200 response p95 under 500 ms; event processed and alert sent p95 under 60 s                                                                                                                 |
| **Availability**         | 99.5% a month in the pilot, 99.9% from P3; sending resumes after restarts without duplicates                                                                                                 |
| **Durability**           | Recovery point objective 5 minutes (point-in-time recovery); recovery time objective 4 hours in the pilot, 1 hour from P3; quarterly restore drill                                           |
| **Scalability**          | Stateless API and workers scale horizontally to 1,000 workspaces and 10 million messages a month without code changes                                                                        |
| **Security**             | OWASP ASVS Level 2 controls; secrets encrypted; MFA for privileged users; external penetration test before P3                                                                                |
| **Privacy**              | Data stored in India (ap-south-1); retention and erasure as in section 12.2                                                                                                                  |
| **Accessibility**        | WCAG 2.1 AA for core flows                                                                                                                                                                   |
| **Browsers and devices** | Latest Chrome, Edge, Safari and Firefox; responsive down to 360 px wide                                                                                                                      |
| **Localisation**         | English UI at launch with strings externalised for Malayalam and Hindi; INR and Indian number formats; workspace time zones                                                                  |
| **Observability**        | Structured JSON logs with request, job and workspace IDs; error tracking; metrics for queue depth, send rate, error rate and webhook lag; on-call alerts                                     |

12\. Security, privacy and compliance

12.1 Security controls

- **Token and secret encryption:** AES-256-GCM with a data key per record, wrapped by an AWS KMS key (envelope encryption). Secrets are decrypted only in worker memory when calling Meta, and never logged.

- **Webhook verification:** Meta HMAC SHA-256 with the app secret; Razorpay signature with the webhook secret; duplicate events ignored by ID.

- **Authentication and authorisation:** secure, HTTP-only, SameSite cookies; a role guard on every endpoint; row-level security in Postgres.

- **Input safety:** Zod validation, parameterised queries, protection against CSV formula injection in exports, file-type checks by magic bytes, and image re-encoding that strips embedded payloads.

- **Abuse protection:** rate limits per IP and per workspace on sign-in and API routes; Cloudflare WAF.

- **Least privilege:** separate database roles for the API, workers and migrations; admin console behind 2FA and an IP allow-list.

- **Audit:** append-only audit log kept for one year.

- **Supply chain:** dependency updates (Renovate), npm audit and container image scanning in CI.

12.2 Data protection (DPDP Act, 2023)

- For contacts uploaded by customers, AIRIZZ acts as data processor and the customer is the data fiduciary. The terms of service and a data processing agreement state this.

- For its own users’ account data, AIRIZZ is the data fiduciary: privacy notice, consent at sign-up and a named grievance contact.

- Consent is recorded per contact (CNT-03), and opt-outs take effect across all campaigns within one minute.

- Data minimisation: only fields used for messaging are stored; raw webhooks are deleted after 30 days; message content is kept 13 months by default (configurable per workspace), then deleted or anonymised.

- Export and erasure on request (CNT-08, CNT-09). Deleting a workspace purges its data within 30 days; backups expire within 35 days.

- Breach runbook: assess, contain, and notify affected customers and authorities within the legally required time.

- Legal review of the terms, data processing agreement and privacy notice before the P3 launch.

12.3 WhatsApp policy compliance

- A consent statement is required on every import, alongside a short summary of Meta’s messaging policy.

- The sending engine, not only the interface, blocks suppressed numbers.

- Marketing pauses automatically on quality drops (SND-06), and platform admins can suspend abusive workspaces (ADM-06).

- Marketing templates get an opt-out footer by default.

13\. Delivery: environments, CI/CD and operations

| **Topic**         | **Approach**                                                                                                                                                 |
|-------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Environments**  | Local (Docker Compose with Postgres, Valkey, MinIO and a Meta mock server); staging (separate Meta test app and test number, Razorpay test mode); production |
| **Branching**     | Trunk-based; pull requests need review, type checks, lint, unit and integration tests                                                                        |
| **Pipeline**      | Build, test, Docker image, migrations (expand-and-contract so old and new code both work), deploy API and workers, smoke tests, notify                       |
| **Feature flags** | Unfinished modules (for example billing) stay behind flags so the main branch is always deployable                                                           |
| **Backups**       | RDS automated snapshots with point-in-time recovery; R2 object versioning; monthly restore test in staging during the pilot                                  |
| **Runbooks**      | Meta outage, revoked token, quality drop, queue backlog, webhook silence, payment webhook failure                                                            |
| **On-call**       | During the pilot, alerts go to two AIRIZZ engineers by WhatsApp or Slack; 1-hour response in business hours                                                  |

14\. Testing strategy

| **Level**            | **Tooling**                                                   | **Covers**                                                                                                                                                                                                                                       |
|----------------------|---------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Unit**             | Vitest                                                        | Template validation, audience rules, error classification, tax calculation, schedule maths                                                                                                                                                       |
| **Integration**      | Vitest + Testcontainers (Postgres, Valkey)                    | Repositories, RLS policies, queues, outbox, webhook processing with recorded Meta payloads                                                                                                                                                       |
| **Contract**         | Recorded Meta and Razorpay fixtures; Meta mock server         | Request shapes, error handling, Graph API version upgrades                                                                                                                                                                                       |
| **End-to-end**       | Playwright                                                    | Connect a number, upload an image, create and submit an image template, send it by broadcast and quick send, create a campaign from an uploaded Excel list with a phased frequency schedule, receive a reply, answer with an image, get an alert |
| **Live sandbox**     | Meta test WABA and number; Razorpay test mode                 | Real approvals, sends, webhooks and subscription lifecycle before each release                                                                                                                                                                   |
| **Load**             | k6                                                            | 10,000-recipient step; 200 webhook events per second; 50 concurrent dashboard users                                                                                                                                                              |
| **Security**         | OWASP ZAP baseline in CI; external penetration test before P3 | Authentication, tenancy, injection, file upload                                                                                                                                                                                                  |
| **Tenant isolation** | Automated suite                                               | Every resource requested from another workspace must return 404                                                                                                                                                                                  |

15\. Roadmap and milestones

Five milestones over about 23 weeks take the product from foundations to a public SaaS launch, with the pilot starting in January 2027.

| **Milestone**                | **Dates**                                 | **Deliverables**                                                                                                                                                                                            | **Exit criteria**                                                  |
|------------------------------|-------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------|
| **M0 Foundations**           | 19 Oct – 30 Oct 2026                      | Monorepo, CI/CD, environments, auth, workspaces, roles, admin shell, design system                                                                                                                          | Staging deployed; sign-in and invitations work                     |
| **M1 Connect and create**    | 2 Nov – 20 Nov 2026                       | Manual connection and tests, media library, template builder with image headers, submission and sync, contact import, tags, segments, suppression                                                           | A pilot number connects; a template is approved from the app       |
| **M2 Campaigns and replies** | 23 Nov – 18 Dec 2026                      | Campaign wizard with CSV/Excel upload and frequency schedules; text and image sending (broadcasts, journeys, quick send, inbox replies), sending engine, webhooks, inbox, alert rules, reports, daily email | 10,000-recipient load test passes; end-to-end suite green          |
| **Pilot**                    | 4 Jan – 29 Jan 2027                       | 4–5 customers onboarded by AIRIZZ; weekly feedback and fixes                                                                                                                                                | Each pilot customer runs a campaign unaided                        |
| **M3 Meta onboarding**       | 4 Jan – 22 Jan 2027 (parallel with pilot) | Embedded Signup v4, Coexistence, business profile, approvals, audit log                                                                                                                                     | Tech Provider approved; customer self-connects in under 10 minutes |
| **M4 SaaS billing**          | 25 Jan – 19 Feb 2027                      | Plans, entitlements, Razorpay subscriptions, GST invoices, usage metering, self-serve signup, marketing site                                                                                                | First live subscription charged and invoiced                       |
| **M5 Scale and launch**      | 22 Feb – 26 Mar 2027                      | Terraform, ECS Fargate, partitions, read replica, public API keys, Zapier and n8n, penetration test                                                                                                         | Test findings fixed; public launch                                 |

15.1 Team

| **Role**                              | **Allocation**                                                        |
|---------------------------------------|-----------------------------------------------------------------------|
| **Full-stack engineers (TypeScript)** | 2 full-time                                                           |
| **Product designer**                  | Half-time in M0–M2, quarter-time after                                |
| **QA and test automation**            | Half-time from M1                                                     |
| **Product owner (AIRIZZ)**            | Quarter-time: priorities, pilot customers, Meta and Razorpay accounts |
| **DevOps support**                    | Quarter-time in M0 and M5                                             |

16\. Risks and mitigations

| **Risk**                                            | **Impact**                                | **Mitigation**                                                                                                   |
|-----------------------------------------------------|-------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| **Tech Provider approval delayed or rejected**      | No Embedded Signup; slower onboarding     | Manual mode works without it; record app review videos from the staging app early                                |
| **A customer spams and their number is restricted** | Customer churn; reputational damage       | Consent statements, enforced suppression, quality auto-pause, admin suspension, acceptable use policy            |
| **Meta changes pricing, limits or APIs**            | Wrong cost estimates; broken features     | Admin-editable rate card; pinned Graph API version reviewed each release; Meta client isolated behind an adapter |
| **Per-user marketing limits reduce delivery**       | Weaker campaign results                   | Engagement-based journeys, Utility templates for transactional steps, 131049 rates shown in reports              |
| **Token leak**                                      | Unauthorised sends from a customer number | KMS envelope encryption, no tokens in logs or the UI, rotation flow, least-privilege system users                |
| **Webhook downtime**                                | Missed replies and statuses               | Fast acknowledgement and durable storage, Meta retries, silence alerts, dead-letter replay                       |
| **Small team, wide scope**                          | Delays                                    | Phase gates; billing behind flags; buy authentication, email and payments rather than build them                 |
| **Competition from established providers**          | Slower sales                              | Focus on Kerala SMBs, Malayalam support, done-for-you onboarding, no per-message markup                          |

17\. Open questions

| **\#** | **Question**                                                                         | **Owner**         | **Needed by** |
|--------|--------------------------------------------------------------------------------------|-------------------|---------------|
| **1**  | Domain for ChatWave, and a trademark search for the name in classes 9, 35 and 42     | AIRIZZ            | M0            |
| **2**  | Plan prices and limits (the table in 5.11 is illustrative)                           | AIRIZZ            | M3            |
| **3**  | Will AIRIZZ also sell done-for-you campaign management as an add-on?                 | AIRIZZ            | M4            |
| **4**  | Do pilot customers need a Malayalam interface, or only Malayalam templates?          | AIRIZZ and pilots | M1            |
| **5**  | Is 13 months an acceptable default retention for message content?                    | AIRIZZ and legal  | M2            |
| **6**  | Will AIRIZZ later pursue Solution Partner status to resell messaging (wallet model)? | AIRIZZ            | After P3      |
| **7**  | Are AIRIZZ’s AWS organisation, Cloudflare account and GitHub organisation ready?     | AIRIZZ            | M0            |

Appendix A. Meta error handling

| **Code**      | **Meaning**                                                | **Engine action**                                       |
|---------------|------------------------------------------------------------|---------------------------------------------------------|
| **4, 130429** | App rate limit or throughput limit reached                 | Retry with exponential back-off                         |
| **5xx**       | Meta server error                                          | Retry with back-off, up to 5 attempts                   |
| **131026**    | Undeliverable: not on WhatsApp or an outdated app          | Mark contact invalid and suppress                       |
| **131047**    | Free-form message outside the 24-hour window               | Require a template                                      |
| **131049**    | Meta’s per-user marketing limit reached                    | Skip for this step; no retry within 24 hours            |
| **131050**    | Contact stopped marketing messages from this business      | Set marketing opt-out; Utility messages still allowed   |
| **131056**    | Too many messages to one contact too quickly               | Delay and retry once                                    |
| **131042**    | Payment issue on the WhatsApp account                      | Pause sending on the account; notify the owner          |
| **132xxx**    | Template parameter mismatch, or template paused or missing | Stop the step; alert the campaign owner                 |
| **190**       | Access token expired or invalid                            | Pause the connection; ask the owner to rotate the token |

Appendix B. Glossary

| **Term**                    | **Meaning**                                                                                                   |
|-----------------------------|---------------------------------------------------------------------------------------------------------------|
| **WABA**                    | WhatsApp Business Account: holds phone numbers and templates inside a Meta business portfolio                 |
| **Phone number ID**         | Meta’s ID for a business phone number, used in send and media endpoints                                       |
| **wamid**                   | Meta’s message ID, used to match statuses and replies to sent messages                                        |
| **Template**                | A pre-approved message format required to start a conversation; category Marketing, Utility or Authentication |
| **Customer service window** | The 24 hours after a contact’s last message, when free-form replies are allowed                               |
| **Quality rating**          | Meta’s rating of a number based on recent user feedback such as blocks and reports                            |
| **Messaging limit**         | Unique contacts a business portfolio can start conversations with in 24 hours                                 |
| **Tech Provider**           | Meta partner tier allowed to onboard other businesses to the WhatsApp API through Embedded Signup             |
| **Embedded Signup**         | Meta’s pop-up flow for a business to connect its WhatsApp account to a provider’s app                         |
| **Coexistence**             | Using the same number on the WhatsApp Business App and the Cloud API at the same time                         |
| **RLS**                     | Row-level security: Postgres policies that restrict which rows a session can see                              |
| **Transactional outbox**    | Writing events in the same database transaction as the change, then publishing them                           |
| **Entitlement**             | A plan’s limit or feature flag, checked by code instead of plan names                                         |

Appendix C. Sources

- [Meta: Become a Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers)

- [Meta: Embedded Signup overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview/)

- [Meta: Onboarding customers as a Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider)

- [Meta: Template fundamentals](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview)

- [Meta: Template components](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components)

- [Meta: Template media](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-media/)

- [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits)

- [Meta: Per-user marketing template limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits/)

- [Meta: Send marketing messages (Marketing Messages API)](https://developers.facebook.com/documentation/business-messaging/whatsapp/marketing-messages/send-marketing-messages/)

- [Meta: Graph API v26.0 release](https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/)

- [Razorpay: Subscriptions](https://razorpay.com/docs/payments/subscriptions/)

- [Authkey: India WhatsApp rate update](https://authkey.io/blogs/?p=1840)

- [Chakra: WhatsApp API delivery error codes](https://chakrahq.com/help/chat/faqs/whatsapp-api-error-code-troubleshooting/whatsapp-api-message-delivery-errors)
