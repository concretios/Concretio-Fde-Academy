// The final assignment of the three Salesforce FDE courses: one guide shared by all of them, and one assignment brief per
// level. The guide ("From Use Case to Live Agent on Agentforce") is a shared module, so it is stored once and the three
// courses link to it. Each brief becomes two things in its course: a Stage 1 step (the use case proposal, which the
// reviewer reviews) and the final assessment (Stage 2, the solution build, which the reviewer approves).
import type { SfLevel } from '../shared/progress.js';
import type { CourseLesson, FinalAssessment } from '../shared/courses.js';

export const GUIDE_MODULE_ID = 'sf-final-guide';
export const GUIDE_TITLE = 'Final assignment guide: from use case to live agent';

const NOTE = '**For learning only.** The use cases, scenarios, frameworks and examples in this guide (Pronto, Refund, Order Recovery, At-Risk Customer Save and the rest) are provided for learning. They must not be used in the submission of an actual milestone or assignment. Choose and develop your own use case for any submission.';

const part1 = `${NOTE}

A learning guide for Salesforce developers. This part covers choosing, defining, designing, building, testing and running an Agentforce agent. The next two steps have a library of six use cases, a framework template with three filled frameworks and the Order Recovery build flow. The last step covers the final milestone and points to the brief for each level.

## 1. Start with the job, not the tool

A good agent starts as a sentence, not a configuration. Write the use case as a Job To Be Done with three lines: **When** (a specific, detectable moment), **I want** (the action or outcome), **So that** (the goal that can be measured). If the moment cannot be detected by a system or the goal cannot be measured, the use case is not ready for Builder yet.

**Example: Order Recovery Agent.** When a merchant marks an ordered item unavailable, the customer wants a substitute offered in chat instead of an automatic refund, so the business keeps the revenue and the customer keeps a choice.

## 2. Choose the use case by value and complexity

Plot candidates on a two by two. Value runs low to high, complexity runs low to high. The cells are Very Suitable, Potentially Suitable, Maybe Suitable and Not Suitable. High value with low complexity is the natural first build. High value with high complexity can still be right, but it belongs in a later wave and should be presented that way.

| Complexity driver | Why it raises the effort |
|---|---|
| Number of systems read or written | Each system adds an integration, an auth path and a failure mode. |
| Real time reasoning across records | The agent must combine data that changes independently, such as an order and a live menu. |
| Money or customer data changes | Writes need confirmation, limits and audit trails. |
| Number of channels and handoffs | Every channel needs its own session handling and a human fallback. |

The matrix, with the Pronto use cases 1 to 5 placed on it (full summaries in the next step). Use Case 6 is scored on the worksheet.

| | Low complexity | High complexity |
|---|---|---|
| **High value** | **Very Suitable**: Use Cases 1 and 5 | **Potentially Suitable**: Use Case 4 |
| **Low value** | **Maybe Suitable**: Use Case 2 | **Not Suitable**: Use Case 3 |

## 3. Fill the use case framework

Beyond the three job lines, the framework has KPIs and five boxes. Each box should be specific enough to turn into a test.

| Box | What good looks like |
|---|---|
| KPIs | Value, quality and safety measures, each with a target and a data source. Include one that would show the agent doing harm. |
| Audience | Who uses it, and who is out of scope with where they go instead. |
| Data sources | Only what the actions need. Each source traces to an action or a guardrail. |
| Actions | Verbs in execution order. Verify before writing, check duplicates before money moves, end with a handover. |
| Guardrails | Numbers, states and checks that can be tested, enforced by rules rather than left to the model. |
| Channels | Phased. Start with what can be tested now. Always include the human handoff view. |

**Example: Order Recovery Agent, guardrails.** Never substitute without customer confirmation, always show the price difference, never override an allergen flag, never bypass merchant pricing rules, escalate on a dispute. Add numbers: a price difference limit, a response window, and a dispatch cutoff after which the refund runs.

## 4. Design the mechanics

**Trigger.** Decide what starts the agent. A customer message starts a conversational agent. A record change can start a triggered agent through a record triggered Flow. A pattern across many records, such as repeated bad experiences, is better detected in Data 360 and used as a segment entry signal. Pick the lightest option that reacts fast enough.

**Grounding.** A retriever does semantic search over unstructured content such as knowledge articles and PDFs. An action runs a structured query or operation. A yes or no question on structured data, such as an allergy check, should be an action backed by Flow or Apex, not a retriever.

**Rules versus reasoning.** Let the model handle conversation and wording. Put confirmation gates, limits and eligibility checks in deterministic logic, using Agent Script and the action code itself. If a rule must always hold, the model should not be the only thing enforcing it.

**Integration.** For external systems, use Named Credentials with Invocable Apex or External Services, return small structured responses, and handle timeouts explicitly so the agent can fall back instead of stalling.

## 5. Build in small steps

- Create the agent and a topic with a narrow scope and clear instructions. Use classification descriptions that separate topics from each other.
- Build each action on its own and test it outside the agent first. Keep inputs and outputs few and well named, because the model reads those names.
- Wire the trigger and confirm it fires only in the intended state.
- Configure the channel, such as Messaging for In-App and Web, and use rich response types like carousels or choices where they reduce ambiguity.
- Route escalations through Omni-Channel to the Service Console with the conversation context attached.

## 6. Test before release

Turn every guardrail into at least two cases: one that must succeed and one that must be blocked. Run them in Agentforce Testing Center in a sandbox. Start with batch tests of single utterances, then add conversation level tests with different personas, and use custom evaluations for checks such as tone or policy wording. Agentforce DX supports running tests from the command line, which allows quality gates in a deployment pipeline. Keep each test suite within the documented size limit.

| Test type | What it proves |
|---|---|
| Topic and action routing | The right topic and action are chosen for typical and tricky phrasings. |
| Guardrail pass and block | Limits, confirmation and eligibility rules hold at and around the boundary. |
| Persona conversations | The agent copes with vague, upset or off topic users and hands off cleanly. |
| Failure paths | Timeouts and empty results lead to a safe fallback, not a silent stop. |

## 7. Plan Day 2 care

A live agent needs owners and numbers. Track business KPIs, which show value, and technical KPIs, which show health. For each one, write the target, the data source, the owner, the review cadence and the action to take on a miss.

| KPI | Type | Example target | If it misses |
|---|---|---|---|
| Share of cases resolved by the agent | Business | 40% or higher | Review option ranking and wording |
| Revenue or cost impact | Business | Positive in the first quarter | Break results down by segment |
| Time to first response | Technical | Under 60 seconds | Check Flow and callout latency |
| Successful action rate | Technical | 85% or higher | Fix source data before changing agent logic |
| Escalation rate | Safety | Watch the trend, not zero | A spike means drift; retest and retune |

**Care plan: two kinds of health**

- **Technical health** shows the agent performs with reliability and precision (first attempt success rate, response times, average quality score, pass and error rate, reasoning correctness, harmful output frequency, P95 response time). If this fails, the agent is broken.
- **Business value** shows the agent is worth running (deflection rate, resolution time, handling time, time to first response, CSAT, share of sessions escalated, revenue or cost impact). If this fails, the agent is irrelevant.
- Business metrics follow the use case, so employee, service, SDR and sales coach agents each use a different set. Technical health metrics are shared across them.
- A care plan is a pre agreed set of measures. It does not replace hands on tuning or stakeholder engagement.

## 8. Common mistakes

- Starting in Builder before the job, trigger and data are written down.
- Using a retriever for a structured yes or no check.
- Relying on instructions alone for a rule that must never be broken.
- KPIs with no target, or with no measure of harm.
- No fallback when a callout fails or no result is found.
- Treating launch as the finish line, with no owner for Day 2.

**Checks before release**

- Every action reads from or writes to a listed data source.
- Every guardrail has a number, a state or a check that can be tested.
- Every KPI has a source, a target and an owner.
- Value, quality and safety are each covered by a KPI.
- A person can always take over with context attached.
- Out of scope requests say where the user goes instead.`;

const part2 = `${NOTE}

Six use cases for the fictional Pronto platform and where each sits on the value and complexity matrix. These are for learning and not for use in a submission. The next step has the framework template, three filled frameworks and the Order Recovery build flow.

## 9. Pronto in brief

**Pronto** is a food delivery platform. It operates at the intersection of consumers, merchants and internal support teams.

| Area | Description |
|---|---|
| B2C (Customer Service) | Customers place food orders and need help: missing items, late deliveries, address changes or refunds. |
| B2B (Merchant Operations) | Manage merchant partners, storefronts, menus, promotions and reviews. It is the operational control center for B2B workflows and merchant support. |

**Pronto and Agentforce**

| Audience | What the agents do |
|---|---|
| Internal | Agents serving employees focus on efficiency and consistency for internal operations teams. They assist support, onboarding and operations staff by automating repetitive tasks and guiding workflows. |
| B2B | Agents serving merchants focus on operational self-service and assisted management. They let merchants, or internal teams acting on their behalf, manage storefront data without risking unauthorized or accidental changes. |
| B2C | Agents serving customers focus on support, recovery and personalization. They help customers understand order status, resolve issues and complete support workflows without exposing internal systems or sensitive data. |

## 10. The use cases at a glance

| # | Use case | Quadrant | Suggested level |
|---|---|---|---|
| 1 | FAQ and Policy Deflection | Very Suitable | Associate FDE |
| 2 | Delivery Address Update | Maybe Suitable | Associate FDE (practice case) |
| 3 | Merchant Payout Dispute | Not Suitable | Associate FDE (simpler first scope only) |
| 4 | Merchant Promotion Creation and Campaign Management | Potentially Suitable | FDE Engineer |
| 5 | Customer Refund Request | Very Suitable | Associate FDE |
| 6 | At-Risk Customer Save | To be scored | Sr FDE (Data 360) |

Patterns across the five:

- Start where the agent reads and answers (Use Case 1), or where the data model already supports the full action chain (Use Case 5).
- Keep money, identity and eligibility rules out of model judgment. Enforce them with deterministic Agent Script conditions (Use Cases 2, 4 and 5).
- Put a confirmation gate in front of every write (Use Case 4).
- Leave multi system financial determinations to humans (Use Case 3).
- Where a use case is hard, the considerations point to a simpler first scope: profile only (2), last 5 transactions plus a Case (3), pause and end of promotions (4).

## 11. Use case summaries

### Use Case 1: FAQ and Policy Deflection (Very Suitable, low complexity and high value)

| | |
|---|---|
| Scenario | Sandra is a new restaurant owner onboarding to Pronto. She has questions about commission rates, payout schedules and how promotions work. Pronto has all this information in a FAQ section of its website. She wants to ask these questions in a chat on the Merchant Support Site rather than wade through documentation. |
| Customer ask | When do I get paid for last week's orders? |
| Why this quadrant | FAQ deflection is consistently one of the highest ROI Agentforce implementations. Some customers have reported a 70% deflection rate using web scraped FAQ content. No authentication is required, no writes are made to any system, and the agent can be grounded entirely in Pronto's Knowledge articles or a web crawled FAQ site. This is a read only, unauthenticated, single system pattern and one of the simplest Agentforce implementation patterns. |

Implementation considerations:

- Configure a Custom Retriever to return source URLs alongside answers: the default retriever strips the URL field.
- Use topic filtering in Agent Script to prevent this unauthenticated topic from accessing any actions that require verified identity.
- Add negative constraints in agent instructions to prevent the agent from giving advice on topics with liability (for example food allergen guidance); route those to a human.
- Monitor Data 360 credit consumption for web crawler ingestion; volumes can be higher than expected at scale.

### Use Case 2: Delivery Address Update (Maybe Suitable, low complexity and low value)

| | |
|---|---|
| Scenario | Kenji placed an order and immediately realizes he put in his old home address instead of his office. He has to call Customer Support to update the delivery address. Pronto wants Kenji to update his order address through Agentforce. |
| Customer ask | I just placed an order and put in the wrong delivery address. Can you change it to 123 Main St, Atlanta, GA? |
| Why this quadrant | Address updates are low complexity (Pronto has a pre-built Update Contact Record flow action and an Add Delivery Instructions action). However, the business value window is extremely narrow. The address can only be changed if the order has not been dispatched to the restaurant yet. Most of the time, by the time the customer opens support, it is too late, so the success rate for autonomous resolution is low. Updates to an active order address (versus the contact profile) may also require integration with the Pronto operational system, not just the CRM record. |

Considerations:

- Use Agent Script to enforce a hard rule: check order dispatch status before attempting any address update. If dispatched, the agent must immediately inform the customer and offer a refund path instead.
- Distinguish between updating the Contact profile address (easy, a CRM write) and updating the in flight order delivery address (hard, needs operational system integration). For Phase 1, scope to profile only.
- Measure the actual success rate in production before expanding. If dispatch timing makes this a sub 10% resolution rate, the ROI may not justify the ongoing maintenance.

### Use Case 3: Merchant Payout Dispute (Not Suitable, high complexity and low value)

| | |
|---|---|
| Scenario | Marcus is a high volume merchant who believes his weekly payout from Pronto does not match his order totals. He wants an agent that can pull his transaction history from Pronto's finance system, cross reference it against his Salesforce records, identify discrepancies and open a dispute ticket. |
| Customer ask | My payout last week was a lot lower than expected. Can you please fix and reissue? |
| Why this quadrant | Payout reconciliation requires joining data across Pronto's financial and billing backend, the Salesforce Transaction object and potentially external banking data. This is a multi system, multi schema integration challenge with high data sensitivity and legal and audit implications. Monolithic API payloads from financial systems routinely exceed agent context limits, and reconciliation logic is inherently complex. An incorrect agent determination here could create significant trust and liability issues. |

Considerations:

- Phase 1 alternative: a simpler agent that surfaces the last 5 transactions from the Transaction object in Salesforce and creates a Case for human review. Leave the reconciliation logic to finance systems.
- Never let the agent make a determination of "you were underpaid": surface data only, and escalate to a human specialist.

### Use Case 4: Merchant Promotion Creation and Campaign Management (Potentially Suitable, high complexity and high value)

| | |
|---|---|
| Scenario | Grace runs marketing for a regional restaurant chain on Pronto. She wants a Merchant Agent that can create and manage time bound discount promotions, setting offer type, discount percentage, applicable menu items and activation dates, without needing a developer or accessing the backend. |
| Customer ask | Create a 20% off promotion on all pasta dishes this Saturday from 11am to 3pm. |
| Why this quadrant | Promotions directly drive order volume and merchant GMV, which makes this high value. However, this use case requires the agent to collect and confirm multiple structured inputs (discount type, value, item scope, start and end times), which creates looping and hallucination risk if not tightly controlled. Promotions that fire incorrectly (wrong percentage or wrong items) carry real financial consequences. |

Considerations:

- Use Agent Script confirmation gates before writing any Promotion record. The agent should display a full summary and require explicit merchant confirmation.
- Promotion status management (pause and end) is lower risk and could be separated as a simpler Phase 1 topic.
- Time and date parsing edge cases (timezones, ambiguous date references) need robust handling.

### Use Case 5: Customer Refund Request (Very Suitable, low complexity and high value)

| | |
|---|---|
| Scenario | Sheila is a loyal Pronto customer. She ordered a Classic Burger Combo (a burger, fries and a drink) from her favorite restaurant on the Pronto app. When her order arrived, the fries were missing and the drink was the wrong size. Frustrated, she opens the Pronto customer support chat on the mobile web experience, hoping to resolve this quickly without waiting on hold or navigating a complex self service portal. |
| Customer ask | My order just arrived but the fries were missing and I got the wrong drink size. I want a refund. |
| Why this quadrant | Missing and incorrect item complaints are the single highest volume refund driver in food delivery platforms. Every one of these interactions that is resolved autonomously directly reduces support cost per contact and improves CSAT. If the refund amount crosses a configurable threshold (for example over $25), or if the system detects this is Sheila's third refund request in 30 days, the agent does not issue the credit automatically and instead routes it to a human support specialist with full context pre populated. Pronto's data model supports the full action chain: Verify Identity (OTP Flow), Get Related Cases (deduplication), Create Case, Issue Refund or Create Gift Certificate. This pattern mirrors what other Agentforce customers are already doing at scale. |

Considerations:

- Refund eligibility rules (for example within 24 hours, first occurrence versus repeat) should be enforced deterministically using Agent Script conditions, not left to LLM interpretation.
- Escalation rules route the case to a human agent.

### Use Case 6: At-Risk Customer Save (to be scored on the worksheet)

| | |
|---|---|
| Scenario | A customer has a late delivery, then a wrong order, then a refund, and never complains a third time. They simply stop ordering, and support never sees a ticket. The trigger is two or more negative order events within 30 days. |
| Why this quadrant | The value is retention revenue that is invisible to support today. Complexity is higher than a lookup: the agent needs a pattern across order, case and CSAT data, a bounded credit and proactive outreach. |

Considerations:

- Trigger from a Data 360 signal (a calculated insight over a 30 day window feeding a segment entry), not a record triggered Flow.
- Ground on order history, Case records, CSAT and ratings, and the customer profile through a data graph, read by actions rather than a retriever.
- Actions: send push or email outreach, issue a bounded goodwill credit, log a retention touchpoint.
- Guardrails: credit cap per incident and per rolling 90 days, at most one contact per 14 days, human sign off above the credit threshold, escalate at once on a negative reply.
`;

const part2b = `${NOTE}

The framework template, three filled frameworks and the Order Recovery build flow. These are for learning and not for use in a submission.

## 12. Framework template and filled frameworks

Copy the template for your own use case. Each box says what it needs.

| Part | What it needs |
|---|---|
| **When** (moment) | A specific moment a system can detect: a trigger, not a topic. |
| **I want** (action) | What the person wants to do or get, in their words, and the friction removed. |
| **So that** (goal) | The outcome that matters to the customer and the business. It should map to a KPI. |
| **KPIs** | A value KPI with a target and data source; a quality KPI with a target; a safety KPI that would show harm; more if needed. |
| **Audience** | Who is in scope; who is out of scope, and where they go instead. |
| **Data sources** | Only what the actions need. Each source traces to an action or a guardrail. |
| **Actions** | Verbs in execution order. Verify before writing. Check duplicates before money moves. End with a handover. |
| **Guardrails** | Numbers, states and checks that can be tested. Enforced by rules, not left to the model. |
| **Channels** | What can be tested now; later phases; the human handoff view. |

### Framework A: Customer Refund Request

Missing or wrong items reported in support chat. A fully developed framework.

| Part | Content |
|---|---|
| **When** | A customer receives a Pronto delivery and finds one or more items missing or wrong. |
| **I want** | To report the problem in support chat and get a refund or credit straight away, without calling support or digging through a portal. |
| **So that** | The customer gets a fair, fast resolution, keeps trusting Pronto and orders again with confidence. |
| **KPIs** | Fewer inbound refund related support requests (target: 40 to 60% deflection); average handle time for a refund resolution (target: under 2 minutes); CSAT after the refund conversation; refund abuse rate; duplicate claim detection rate; escalation rate to human agents. |
| **Audience** | Pronto end customers; guests and signed in users; first time customers; high frequency and loyalty customers. Out of scope: storefront merchants, who go to the Merchant Agent. |
| **Data sources** | Orders (details, items, totals); customer profile (identity, order history); case data (prior cases and claims); gift certificate and credit balance; OTP or identity verification flow. |
| **Actions** | Greet the customer and verify identity; retrieve the most recent or named order; log the complaint as a Case with the order attached; check for duplicates before issuing credit or a refund; issue a gift certificate or process the refund; escalate to a human agent. |
| **Guardrails** | Never issue a refund without identity verification; never process a refund when a case already exists for the same order; never auto approve a refund above the dollar limit (for example $25); never auto approve when the customer is over the claims limit (for example 3 claims in 30 days), route to a human; never decide that a claim is fraud, flag and escalate only; never show another customer's order. |
| **Channels** | In app chat inside the Pronto app; web chat widget (MIAW) on the support portal; voice (Phase 2); SMS (Phase 2); Service Console as the human agent handoff view. |

### Framework B: Order Recovery Agent

A stockout becomes a substitution offer instead of an automatic refund. Shown with notes on strengths and gaps.

| Part | Content |
|---|---|
| **When** | A merchant flags an ordered item unavailable during fulfillment, before auto cancellation and refund. |
| **I want** | The agent checks the merchant's live menu for a same category substitute, presents it via chat, and updates the order on acceptance or falls back to refund on decline. |
| **So that** | Pronto recovers revenue currently lost to cancellation, improves CSAT with a real choice, and reduces avoidable refund driven support contacts. |
| **KPIs** | Stockout events resolved via substitution; incremental revenue recovered; reduction in refunds; CSAT on substitution interactions. |
| **Audience** | Consumers (primary): via chat or app at the moment of stockout. Support agents (secondary): escalation path. |
| **Data sources** | Merchant menu and inventory data (availability, category tags); order details (items, quantities, price); customer profile via Data 360 (dietary flags, past substitution acceptance). |
| **Actions** | Detect the stockout and find same category substitutes; present options with the price difference to the customer; update the order on acceptance; notify the merchant of the substitution; fall back to refund if no substitute is accepted. |
| **Guardrails** | Never auto substitute without customer confirmation; never suggest off category or off price items undisclosed (no disguised upsell); never override dietary or allergen flags on file; never bypass merchant pricing and inventory rules; escalate if the customer disputes or is dissatisfied. |
| **Channels** | In app chat (Pronto app); Experience Cloud self service portal; Merchant Management App notification (internal). |

What it does well:

- One clear trigger, and the refund fallback is built into the I want line.
- The guardrails cover the main risks: customer confirmation, disclosed substitutes, allergens, merchant pricing rules and escalation.
- It brings the merchant in through an internal notification and uses Data 360 for dietary flags.
- The value story is revenue recovered, not only cost saved.

Where it could go further:

- **KPIs:** add targets, and a KPI that would reveal a bad substitution such as complaints after a swap. Align "reduction in refunds" with the goal of fewer support contacts.
- **Guardrails:** add numbers: a price difference limit, a response window and what happens at the dispatch cutoff.
- **Audience:** name who is out of scope.
- **Channels:** phase them, and add a human handoff view such as the Service Console.

### Framework C: At-Risk Customer Save

Proactive outreach to customers with repeated bad experiences, triggered by a Data 360 signal.

| Part | Content |
|---|---|
| **When** | A customer has two or more negative order events (late delivery, missing item, refund, low rating) inside a 30 day window. |
| **I want** | The agent reaches out first, before the customer contacts support, with an apology and a bounded goodwill incentive. |
| **So that** | Pronto keeps the customer's future order volume instead of losing the customer silently. |
| **KPIs** | Retention rate of flagged customers within 30 days (target: baseline plus 15%); goodwill credit cost per saved customer (below new customer acquisition cost); false positive rate (under 10%); escalation rate to a human agent (watch the trend). |
| **Audience** | Customers who match the repeat negative event pattern in the last 30 days. Out of scope: customers with a single bad delivery. |
| **Data sources** | Order history; case records for refunds and complaints; CSAT and rating data; customer profile; all read through Data 360 (data graph and calculated insight). |
| **Actions** | Send proactive outreach by push or email; issue a bounded goodwill credit; log a retention touchpoint on the customer record. |
| **Guardrails** | Never exceed the credit cap per incident or per rolling 90 days; never contact the same customer more than once every 14 days; never issue a credit above the threshold without human sign off; never argue with a negative reply, escalate to a person at once. |
| **Channels** | Push notification; email; Service Console for human follow up. |

## 13. Order Recovery: how it is built in Salesforce

A proposed end to end flow for the customer app. Check components against current Salesforce documentation before build.

| Step | What happens | Salesforce piece |
|---|---|---|
| 1 | Merchant marks an ordered item unavailable. The order has not dispatched. | Record triggered Flow on the item or order record |
| 2 | The Flow finds same category substitutes, checks availability and price, and removes any that conflict with dietary or allergen flags on file. | Invocable Apex, Named Credential callout to the merchant menu, Data 360 lookup as an action |
| 3 | Customer is notified and lands in the right conversation. | Push notification (for example Marketing Cloud MobilePush) with a deep link into in app chat |
| 4 | Agent presents substitutes with price and price difference, and the customer picks one or asks for a refund. | Messaging for In-App and Web with a carousel and choice or quick reply responses |
| 5 | Confirmation gate: the substitute and any price change are confirmed explicitly before any write or payment adjustment. | Agent Script condition, then an Apex or Flow action to the payment service |
| 6 | Order is updated, the merchant is notified, the customer gets a confirmation. | Flow or Apex action, Merchant Management App notification |
| 7 | Fallback: decline, no reply in the response window, or the dispatch cutoff leads to the existing refund flow. A dispute goes to a person. | Existing refund Flow; Omni-Channel to the Service Console |
| 8 | Outcome is logged for the care plan KPIs: substitution rate, revenue recovered, time to notice, match rate. | Fields on the order or Case, reports and dashboards |

**Why the data lookup is an action.** The allergen check is a yes or no on structured data. Retrievers search unstructured content, so they are the wrong tool. The agent calls a Flow or Apex action, which reads Data 360 through a data graph or a query and returns a small result.

**Who triggers it and when.** The merchant's own status change triggers it, in real time, so no schedule or batch job is involved. The only timers are the customer response window and the dispatch cutoff.`;

const part3 = `${NOTE}

What the final milestone asks for, and where to find the brief for your level. **The brief for your level is in the next two steps of this course after this guide:** a Stage 1 step (your use case proposal) and the final assessment (Stage 2, the solution build).

## 14. The final milestone

The final milestone is to deliver a documented use case proposal. Once the proposal is reviewed, the next step is to create the solution, considering every area of the agent lifecycle and every deliverable listed below.

### Stage 1: documented use case proposal

| Section | What it contains |
|---|---|
| Strategy | The scale trigger from the earlier phase (for example a stable 80% FAQ deflection), the goal such as ROI, the use case plotted on the value and complexity matrix, and the business logic. |
| Technical blueprint | Job To Be Done, audience, data sources, actions (Flow or Apex), guardrails and channels, as in the framework page. This is the core of the proposal. |
| Care and reliability | Business and technical KPIs with targets, how the agent is monitored, and how it is remediated when it drifts or fails. |
| ROI | The ROI inputs and the estimated saving or revenue recovered, with every assumption stated. |

The reviewer looks for three things: **growth thinking** (does it move beyond FAQs to real ROI), **technical precision** (is the agent properly grounded, and are actions and guardrails specific) and the **care factor** (is there a plan for when the agent drifts or fails).

### Stage 2: solution build, after the proposal is reviewed

| Deliverable | What it should show |
|---|---|
| Live org with the solution | A working agent in a Salesforce org: topics, instructions, Agent Script rules, Flow and Apex actions, data setup and the chosen channel. |
| GitHub repository | The full solution metadata and a README, submitted with the solution. See the repository requirements below. |
| Agent test suite | Test cases in Agentforce Testing Center covering routing, guardrail pass and block cases, persona conversations and failure paths, with run results. |
| Data and integration setup | Sample data, Named Credentials or external service setup, and Data 360 configuration where the level calls for it. |
| Escalation and handoff | Omni-Channel routing and the Service Console view, with context passed to the human agent. |
| Care plan and Day 2 plan | KPI targets, data sources, owners, review cadence, remediation steps, and an evaluation of how the agent performed in testing. |
| ROI and design documentation | Final ROI model, architecture and flow diagram, guardrail list and deployment notes. |
| Demo recording | A walkthrough of the working agent, including a blocked guardrail case and an escalation. |

### Submission requirement: GitHub repository

Along with the submission, you must provide a GitHub repository that contains the full solution metadata and a README file. The solution in the live org and the repository must match, so a reviewer can set the solution up from the repository alone.

**What the repository contains**

- **Full solution metadata** in a Salesforce DX project (source format): Apex classes and tests, Flows, custom objects and fields, permission sets, Named Credentials or external service setup, Agentforce agent metadata (agent, topics and actions), messaging and channel setup, and any Data 360 configuration the level needs.
- **Agent test suite** as a test spec and the generated test definition, so the tests can be created and run again.
- **Sample data** and a data load script, so the agent can be tried straight after deployment.
- **A .gitignore, sfdx-project.json and a manifest** (package.xml) listing what is deployed.
- **No secrets.** Keys, passwords and tokens never go in the repository. Name them in the README and say where to set them.

**What the README covers**

| Section | What it says |
|---|---|
| Overview | The use case, the job (When, I want, So that), the audience and the expected value. |
| Architecture | A diagram and a short explanation: trigger, agent, topics, actions, data sources, channels and handoff. Say what is rules (Agent Script, Flow, Apex) and what is model reasoning. |
| Prerequisites | Org type and edition, licences and features to enable (Agentforce, Data 360, messaging), CLI version, and access needed. |
| Pre-deploy steps | Everything done before deployment: enable features, create users and permission assignments, set Named Credentials and secrets, configure channels, load reference data. |
| Deploy | Exact commands, in order, with the target org alias, and what to do if a step fails. |
| Post-deploy steps | Manual steps after deployment: activate the agent, assign permission sets, publish the channel, load sample data, run a smoke test. |
| Testing | How to create and run the agent test suite, and the expected results. |
| Day 2 care | KPIs and targets, where they are measured, owners, and the steps to take when a KPI misses. |
| Known limitations and troubleshooting | Items not built, assumptions, and common errors with their fixes. |

**Tips for the proposal**

- State the quadrant honestly. High value with high complexity is a strong second wave case, and saying so reads as credibility.
- Slow down on guardrails and on the retriever versus action distinction. Both draw the most follow up questions.
- Check every named person and figure against source material, because outside tools can invent details.

## 15. Find your level

Expectations differ by level, so each level has its own short brief. Read this guide, then read only the brief for your level. The use cases in this guide are for learning and must not be submitted.

| Level | Your brief |
|---|---|
| Salesforce FDE Associate | The Stage 1 step and the final assessment of the Associate course |
| Salesforce FDE | The Stage 1 step and the final assessment of the FDE course |
| Salesforce Senior FDE | The Stage 1 step and the final assessment of the Senior FDE course |

## 16. Glossary

| Term | Meaning |
|---|---|
| JTBD | Jobs To Be Done: When (the moment), I want (the action), So that (the goal). |
| Scale trigger | The result from an earlier phase that justifies investing in the next one. |
| Simpler first scope | A smaller slice of a harder use case that can ship first, as suggested in the considerations of Use Cases 2, 3 and 4. |
| Agent Script | Deterministic rules and gates around the model, for example confirmation and eligibility checks. |
| Retriever | Semantic search over unstructured content such as articles and PDFs. |
| Action | A structured operation or query run through Flow, Apex or an external service. |
| Triggered agent | An agent started by an event, such as a record change or a Data 360 signal, instead of a customer message. |
| MIAW | Messaging for In-App and Web, the chat channel used in the examples. |
| Care plan | A pre agreed set of technical health and business value measures used from sandbox to adoption. |`;

/** The shared guide: four steps that every Salesforce level course links to as one module. */
export const guideLessons = (): CourseLesson[] => [
  { id: 'fg-1', title: 'Guide part 1: building an Agentforce agent', body: part1 },
  { id: 'fg-2', title: 'Guide part 2: the use case library', body: part2 },
  { id: 'fg-3', title: 'Guide part 3: frameworks and the Order Recovery build', body: part2b },
  { id: 'fg-4', title: 'Guide part 4: the final milestone and your level', body: part3 },
].map((l) => ({ ...l, section: GUIDE_TITLE, moduleId: GUIDE_MODULE_ID }));

const SELF_CHECK = `## Self check before you submit

- The use case is your own and not one of the learning examples.
- Every guardrail has a pass test and a block test.
- The org solution and the repository match.
- A reviewer can set it up from the README alone.
- Every KPI has a target, a source and an owner.`;

const STAGE1_NOTE = 'Read the guide above first. Hand in your Stage 1 proposal as a link to a document or as text. Your reviewer reviews it. **Wait for your reviewer to approve the proposal before you start Stage 2**, because Stage 2 builds what the proposal describes. The framework template is in part 3 of the guide. Use your own use case: the guide examples (Pronto and the rest) must not be submitted.';

interface Brief { stage1Title: string; stage1: string; final: FinalAssessment }

/** One brief per level: the Stage 1 step and the final assessment (Stage 2). */
export const SF_BRIEFS: Record<SfLevel, Brief> = {
  associate: {
    stage1Title: 'Stage 1: your use case proposal (Associate FDE)',
    stage1: [
      STAGE1_NOTE,
      '## Your assignment\n\nDeliver a simple, working Agentforce agent that handles one clear job end to end and hands over to a person when it should.',
      '## Scope and complexity reference\n\nChoose your own use case of comparable scope and complexity to Use Case 1 or Use Case 5 in the guide. A simpler first scope, as in Use Case 2, 3 or 4, is also acceptable.',
      '## What to hand in for Stage 1\n\n- A filled use case framework: job, KPIs, audience, data sources, actions, guardrails and channels.\n- Your quadrant placement on the value and complexity matrix, with a reason.\n- A simple ROI formula with every assumption stated.',
      '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| ROI insight | One simple formula with every assumption stated. |\n| Planning and strategy | Job, quadrant and filled framework. |',
    ].join('\n\n'),
    final: {
      title: 'Stage 2: solution build (Associate FDE)',
      brief: [
        'Build the agent from your approved Stage 1 proposal and hand in the solution. Use your own use case, not one of the learning examples in the guide.',
        '## Your assignment\n\nDeliver a simple, working Agentforce agent that handles one clear job end to end and hands over to a person when it should.',
        '## What to hand in for Stage 2\n\n- A working agent in a developer org: one topic, read and light write actions, and a handover.\n- A small test suite with a pass test and a block test for each guardrail, with run results.\n- Two business and two technical KPIs with targets.\n- The GitHub repository and README.',
        '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| Technical build | One topic, read and light write actions on records such as Contact or Case, and a handover. |\n| Testing and evaluation | Small test set in a sandbox with pass and block cases. |\n| Day 2 care | Two business and two technical KPIs with targets, a source and an owner. |',
        '## GitHub repository and README\n\nAt this level the repository must include:\n\n- A Salesforce DX project with the agent metadata, Apex or Flow actions, custom fields and permission set.\n- The agent test spec and sample data.\n- A README with: overview, architecture diagram, prerequisites, pre-deploy steps, deploy commands, post-deploy steps, how to run the tests, known limitations.',
        '## KPIs\n\nPick two business KPIs and two technical KPIs. Give each a target, a data source and an owner, and say what you would do if it misses.',
        '## Not required at this level\n\n- Data 360 setup.\n- Multi system integration or Named Credentials.\n- Deployment pipeline gates.',
        SELF_CHECK,
      ].join('\n\n'),
      criteria: [
        'The use case is the learner\'s own and is not one of the learning examples in the guide',
        'A working agent in a developer org with one topic, read and light write actions, and a handover to a person',
        'Every guardrail has a pass test and a block test, with run results',
        'Two business and two technical KPIs, each with a target, a data source, an owner and what to do if it misses',
        'The repository holds the Salesforce DX project (agent metadata, Apex or Flow actions, custom fields, permission set), the agent test spec and sample data',
        'The README lets a reviewer set the solution up alone: overview, architecture diagram, prerequisites, pre-deploy steps, deploy commands, post-deploy steps, how to run the tests, known limitations',
        'The org solution and the repository match, and no secrets are in the repository',
      ],
    },
  },
  fde: {
    stage1Title: 'Stage 1: your use case proposal (FDE)',
    stage1: [
      STAGE1_NOTE,
      '## Your assignment\n\nDeliver a full agent solution with several topics, enforced rules, an integration, escalation, a complete test suite and a hypercare plan.',
      '## Scope and complexity reference\n\nChoose your own use case of comparable scope and complexity to Use Case 4 in the guide (the level of Framework B), or to Use Case 5 with order status and returns added.',
      '## What to hand in for Stage 1\n\n- A filled use case framework with KPI targets and numbers in the guardrails.\n- Your matrix placement, a simpler first scope, and later phases.\n- An ROI model with low, base and high cases.',
      '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| ROI insight | Several inputs with low, base and high cases. |\n| Planning and strategy | A simpler first scope, later phases, and the rules to enforce before any write. |',
    ].join('\n\n'),
    final: {
      title: 'Stage 2: solution build (FDE)',
      brief: [
        'Build the solution from your approved Stage 1 proposal and hand it in. Use your own use case, not one of the learning examples in the guide.',
        '## Your assignment\n\nDeliver a full agent solution with several topics, enforced rules, an integration, escalation, a complete test suite and a hypercare plan.',
        '## What to hand in for Stage 2\n\n- A working agent with several topics, Agent Script gates, Flow and Apex actions, an integration and an escalation route.\n- A full test suite: routing, guardrail pass and block, persona conversations, failure paths, with run results and a regression run.\n- A hypercare plan with owners and remediation steps.\n- The GitHub repository and README.',
        '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| Technical build | Several topics, Agent Script gates, Flow and Apex actions, an integration through a Named Credential, and escalation through Omni-Channel. |\n| Testing and evaluation | Batch and persona conversation tests, regression runs, and a pipeline gate where possible. |\n| Day 2 care | A hypercare plan, owners, review cadence and remediation steps for each KPI. |',
        '## GitHub repository and README\n\nAt this level the repository must include:\n\n- A Salesforce DX project with all agent, Apex, Flow, object, permission set and Named Credential metadata, and channel setup.\n- The agent test spec, sample data and a data load script.\n- A README with: overview, architecture diagram, prerequisites, pre-deploy steps (including secrets to set), ordered deploy commands, post-deploy steps, test instructions, Day 2 care, troubleshooting.',
        '## KPIs\n\nCover value, quality and safety. Give each KPI a target, a source, an owner and a review cadence, and include at least one KPI that would show the agent doing harm.',
        '## Not required at this level\n\n- Data 360 modelling beyond a simple lookup.\n- A signal based trigger across many records.',
        SELF_CHECK,
      ].join('\n\n'),
      criteria: [
        'The use case is the learner\'s own, of comparable scope to Use Case 4 (the level of Framework B) or Use Case 5 with order status and returns added',
        'A working agent with several topics, Agent Script gates, Flow and Apex actions, an integration through a Named Credential and an escalation route through Omni-Channel',
        'The rules to enforce before any write are enforced in rules, and the guardrails carry numbers',
        'A full test suite: routing, guardrail pass and block, persona conversations and failure paths, with run results and a regression run (a pipeline gate where possible)',
        'A hypercare plan with owners, review cadence and remediation steps for each KPI',
        'KPIs cover value, quality and safety, each with a target, a source, an owner and a review cadence, including at least one that would show the agent doing harm',
        'The repository holds the Salesforce DX project (agent, Apex, Flow, object, permission set, Named Credential metadata and channel setup), the agent test spec, sample data and a data load script',
        'The README lets a reviewer set the solution up alone: overview, architecture diagram, prerequisites, pre-deploy steps including secrets to set, ordered deploy commands, post-deploy steps, test instructions, Day 2 care, troubleshooting',
        'The org solution and the repository match, and no secrets are in the repository',
      ],
    },
  },
  senior: {
    stage1Title: 'Stage 1: your use case proposal (Senior FDE)',
    stage1: [
      STAGE1_NOTE,
      '## Your assignment\n\nDeliver an Agentforce solution built on Data 360, with a signal based trigger, multi system actions, an evaluation of how well it works, and a complete care plan.',
      '## Scope and complexity reference\n\nChoose your own use case of comparable scope and complexity to Use Case 6 in the guide, using Data 360 and a signal based trigger.',
      '## What to hand in for Stage 1\n\n- A filled use case framework and a roadmap with data readiness.\n- ROI tied to retention or lifetime value, and cost per saved customer.\n- Stakeholder alignment: who owns the data, the credits and the sign-offs.',
      '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| ROI insight | Ties to retention or lifetime value, and cost per saved customer. |\n| Planning and strategy | Roadmap, data readiness and stakeholder alignment. |',
    ].join('\n\n'),
    final: {
      title: 'Stage 2: solution build (Senior FDE)',
      brief: [
        'Build the solution from your approved Stage 1 proposal and hand it in. Use your own use case, not one of the learning examples in the guide.',
        '## Your assignment\n\nDeliver an Agentforce solution built on Data 360, with a signal based trigger, multi system actions, an evaluation of how well it works, and a complete care plan.',
        '## What to hand in for Stage 2\n\n- A working solution with Data 360 setup (data model, a calculated insight, a segment or signal and a data graph), a triggered agent and multi system actions.\n- A test suite plus an evaluation of false positives and drift, with quality gates in a pipeline.\n- A full care plan with thresholds, review cadence and a remediation playbook.\n- The GitHub repository and README.',
        '## What is expected at this level\n\n| Area | What is expected |\n|---|---|\n| Technical build | Data 360 data model, signal based trigger, multi system actions with deterministic guardrails. |\n| Testing and evaluation | Evaluation of false positives and drift, with quality gates in the deployment pipeline. |\n| Day 2 care | Full care plan with thresholds, cadence and a remediation playbook. |',
        '## GitHub repository and README\n\nAt this level the repository must include:\n\n- A Salesforce DX project with agent, Apex, Flow and permission metadata, plus Data 360 configuration as metadata or as exported setup steps.\n- The agent test spec, evaluation data, a pipeline file that runs the tests, and sample data.\n- A README with: overview, architecture and data flow diagram, prerequisites (including Data 360 and credit use), pre-deploy steps, ordered deploy commands, post-deploy steps, tests and quality gates, Day 2 care, troubleshooting.',
        '## KPIs\n\nCover technical health and business value. Set thresholds that trigger action, name the owner, and write the remediation playbook for each KPI, including false positive rate and escalation trend.',
        '## Not required at this level\n\n- No area is reduced at this level. Expect full depth throughout.',
        SELF_CHECK,
      ].join('\n\n'),
      criteria: [
        'The use case is the learner\'s own, of comparable scope to Use Case 6, using Data 360 and a signal based trigger',
        'Data 360 setup: a data model, a calculated insight, a segment or signal and a data graph',
        'A triggered agent with multi system actions and deterministic guardrails',
        'A test suite plus an evaluation of false positives and drift, with quality gates in a pipeline that runs the tests',
        'A full care plan with thresholds that trigger action, a review cadence, owners and a remediation playbook for each KPI',
        'KPIs cover technical health and business value, including false positive rate and escalation trend',
        'The repository holds the Salesforce DX project (agent, Apex, Flow and permission metadata, Data 360 configuration as metadata or exported setup steps), the agent test spec, evaluation data, the pipeline file and sample data',
        'The README lets a reviewer set the solution up alone: overview, architecture and data flow diagram, prerequisites including Data 360 and credit use, pre-deploy steps, ordered deploy commands, post-deploy steps, tests and quality gates, Day 2 care, troubleshooting',
        'The org solution and the repository match, no secrets are in the repository, and full depth is shown in every area',
      ],
    },
  },
};

/** The Stage 1 step of a level: an assignment the reviewer reviews before the learner builds. */
export const stage1Lesson = (id: SfLevel): CourseLesson => ({
  id: `sf-stage1-${id}`, title: SF_BRIEFS[id].stage1Title, kind: 'assignment', body: SF_BRIEFS[id].stage1, section: 'Final assignment',
});
