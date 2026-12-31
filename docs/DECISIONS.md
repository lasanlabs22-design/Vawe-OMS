# Decisions and assumptions

The OMS was built before every question to the client was answered. Where an answer was missing, the default below was used. Each one can be changed, and the "Where" column says where.

## Access and sign-in

| Question | Default used | Where |
| --- | --- | --- |
| What "verified login" means | Password with lockout (5 tries, 15 minutes), forced change of temporary passwords, server-side sessions. **No one-time codes yet:** email codes can be added once Resend is set up | `apps/api/src/routes/auth.ts` |
| Who uses ops | Admins only | `authRoutes("ops")` |
| Same account for ops and app | Yes. One account, separate sessions | `apps/api/src/lib/sessions.ts` |
| Access granularity | None / view / edit per module (Sales, Vendors, Orders, Finance) **for admins and staff alike** (client decision, 23 Nov). Admins also get Inventory (view/edit) and Catalogue & prices (none/view/edit). Everyone views Inventory; only admins with edit change stock, prices or options. New admins default to full edit; admins who existed before were given full edit once | `packages/shared/src/access.ts` |
| Production-step permissions for factory staff | Not separate: anyone with Orders edit can move stages | Order stage endpoint |
| Forgotten password | An admin resets it in ops (temporary password, shown once) | Ops → People |
| Who changes a sign-in email | Admins, in ops. People can't change their own | Ops → Edit person |

## Orders and DWG

| Question | Default used |
| --- | --- |
| DWG | The drawing and job card the OMS generates from the items (confirmed by the client). Printed or saved as PDF from the browser |
| Stages | As in the client's PDF: In design → In QA → Waiting for DWG confirmation → Waiting for estimate confirmation → Waiting for advance confirmation → In production → Profile cutting → Glass cutting → Profile drill → Hinge hole → Assembly → Packing → Route planning, then Dispatched → Delivered (+ Cancelled). "On hold for procurement" is the hold below, not a stage |
| Moving between stages | Any stage can be set, forwards or back. Every move is recorded with who and when |
| Procurement hold | A flag on the order at any stage before dispatch. The stage stays the same; a held order can't move forward within production until it's released |
| Stages per order or per item | Per order |
| Editing | Details can change any time. Items and vendor only before production; the estimate is then recalculated |
| Expected delivery | Unless set on the order (client request, Dec 2026, replacing the workbook's 2 days): 3 working days after the order date for 45 MM and 20 MM profile shutters with everyday glass (tinted, clear, frosted, fluted, mirror). 10 for every other profile, any sliding shutter (client's product pages, 31 Dec 2026) and special glass (laminate glass, laminate insertion, lacquered, digital print, cane, etched, pattern). Still to be confirmed: whether special glass on a 45 or 20 MM shutter takes 3. Sundays off, and the slowest item decides. Clearing the date on an existing order works it out again; changing its items alone doesn't |
| Order code | `VW-YYMM-0001`, numbered per month |
| City (client request, Dec 2026) | A dropdown in place of the free-text Location, still optional: Bangalore, Chennai, Tirupati, Hyderabad, Mumbai, Delhi. Older orders keep the location typed on them until a city is picked |
| Category (client request, Dec 2026) | In Order details: an order type and the glass it uses, one or more, chosen from a dropdown. An order can have several. Items choose only from these. Saving is refused when a category has no glass, a category has no item, an item has no glass chosen, or a category's glass isn't used by any item. "No Glass" counts as a choice (user's choice). Nothing extra is stored: the categories are worked out from the items when an order is opened |
| Unsaved new order (client request, Dec 2026) | Kept on the person's own account as they fill it in, and listed in Orders > Drafts to continue or delete, on any device. A person can have several, and nobody else sees them. Pictures in a draft stay as long as the draft does. Saving the order, emptying the form or "Start over" removes the draft. If the connection drops, the form says the latest changes aren't kept yet and keeps trying while it's open (new vendors too). Leaving on purpose (Back, Cancel, a menu link) asks whether to save the draft (client request): "Don't save" removes a new one, and puts a draft opened from the list back as it was. A refresh, closed tab or lost connection can't ask, so the draft is kept (new vendors too). Changes to an existing order aren't kept: the browser warns before leaving, as before |
| Unsaved new vendor (client request, Dec 2026) | Kept on the person's own account as they fill it in, and listed in Vendors > Drafts to continue or delete. A person can have several, and nobody else sees them. Saving the vendor or emptying the form removes the draft. Changes to an existing vendor aren't kept: the browser warns before leaving, as before |
| Drafts on the Overview (client request, Dec 2026) | A card for unfinished orders and one for vendors, with how many there are and the latest one. Each opens that Drafts tab. Shown only when the person has some, and only their own |
| Deleting a category | Deletes its items too, asking first if sizes or pictures were entered. An order always has at least one |
| Item quantity | "No. of shutters" |
| Handle colour | Removed on 30 Dec 2026: the client doesn't need it. Orders, job cards and shares show only the handle type and position, the live view draws the handle in the frame colour, and materials count handles by type. The colours already saved stay in the database until an order's items are edited, but aren't shown |
| Order value in reports | Before GST, cancelled orders excluded |
| Dashboard cards (client request, 8 Dec) | Always shown on Overview: overall orders received vs pending, new orders, awaiting DWG confirmation, awaiting estimation, in queue for production, delayed, urgent, ready to dispatch, product level order view. The seven earlier cards (where orders are, production flow, delivery promise, on hold for procurement, waiting longest, what's being made, order intake) are widgets, saved per person like the other pages |
| New orders | Placed in the last 7 days, today included, against the 7 days before |
| Awaiting DWG / awaiting estimation | Orders now at "Waiting for DWG confirmation" and "Waiting for estimate confirmation", longest waiting first. The second is the same list as "Estimations to be confirmed" in Sales |
| In queue for production | Orders at "Waiting for advance confirmation" (user's choice): DWG and estimate are confirmed. The ones with any payment recorded are first and shown as ready to push |
| Urgent order | Marked by staff with Orders edit (user's choice), on the order form or the order page. The page button is recorded in the history. It stops showing once the order is dispatched |
| Delayed order | Same rule as the main Overview: not dispatched yet and past its expected delivery date |
| Ready to dispatch | Orders at "Route planning" (user's choice), the last stage before Dispatched |
| Received vs pending | Received: every order ever placed, cancelled ones left out. Pending: not delivered yet, so a dispatched order is still pending. Shown for all time and for this month's orders (user's choice) |
| Product level order view | Pending orders per order type, split by phase. An order with two products counts under both |
| DWG drawing shape | Follows the workbook's macros (handle bar, hinge circles, divider offsets, labels, one box per sliding shutter) with one change the user asked for: the box takes the item's real W:H shape instead of the workbook's fixed boxes. Longest side 300 pt (profile) or 200 pt (sliding box), each side at least 60 pt |
| Send to WhatsApp (order page) | Opens WhatsApp to the `WHATSAPP_TO` number with the order's details as text and a share link; the person taps Send. No WhatsApp Business API yet, so no file or video is attached. Test number for now, set in the API's environment, not in the repo. No price in the message (user's choice) |
| Share estimation and Share diagram (order page) | Plain links that open WhatsApp with the text ready; the person picks the chat and taps Send. Share estimation sends each item's amount, discount, GST and total (the only message with prices). Share diagram sends the link to the drawings page, which has no prices. Sending the DWG and job card as a PDF on WhatsApp comes later, with the WhatsApp Business API |
| DWG & job card download | On desktop only (a wide screen with a mouse). Opens the browser's print window, where Save as PDF suggests the order code, "DWG and job card" and the download date as the file name |
| Order page buttons | Icons only, with the name shown on hover (computers; phones have no hover). The button that moves the order on keeps its words, because the next stage changes |
| What a share link shows | `/s/<token>`, no sign-in: everything entered on the order (firm, customer, project, city, project manager and number, where it came from, dates, notes) and each item's specs, DWG drawing and live view (plays once on open). The user chose to include names and phones, knowing a forwarded link shows them too. No prices, payments, stage or history. The token is signed with `SHARE_SECRET`; links can't be revoked one by one, and changing the secret revokes all of them |
| Live view in the order form | The DWG layout in colour (same box, handle bar, hinges and dividers), so the two always match. Finishes follow the Vawe website's studios. "Champion" is shown as Champagne. Lacquered glass shows ivory, since an item has no lacquer colour field. Digital print shows a sample print |
| Hiding the live view | A hide button on each live view and a "Live preview" on/off switch that stays on screen through the order form (under the estimate; on phones it floats at the bottom right). Either one shows or hides the live view of every item; the choice is remembered on that device. The DWG drawing always shows, and so does the live view on the share page |
| Calculator | In the left menu, for everyone who signs in. A floating box to drag and resize; its place is remembered per device, its sums are not saved. "1200 + 18%" adds 18% of the 1200, as phone calculators do |

## Shutter order form (client's shutter notes, Dec 2026)

The full comparison is in [SHUTTER-ORDER-NOTES.md](SHUTTER-ORDER-NOTES.md).

| Question | Default used |
| --- | --- |
| Maximum height (written "2950/3000", and again "2950X3000" on 17 Dec) | 2950 mm for sliding and profile shutters, the lower reading, so nothing taller goes through unconfirmed. Still to be confirmed with the client |
| Profile shutter maximum width | 600 mm (**confirmed by the client, 17 Dec**) |
| Units | Sizes in mm; only stock glass in feet (8 ft = 2438 mm) |
| Outside the usual size | Sliding 600 to 1200 mm wide, profile up to 600 mm wide, both up to 2950 mm high. Outside these a dialog asks to confirm. Once confirmed the order goes ahead and the item shows "over size (confirmed)" |
| "FTC" | The workbook's "FTC Sliding" order type. Its glass starts as "to be procured" (can be unticked). It has no frame type (client request, Dec 2026): the field is empty and greyed out, and nothing is saved for it. Orders saved before that keep the "FTC" frame type until their items are changed |
| "Push to procurement" | Marks the item's glass "to be procured". It does not hold the order. On save, Procurement is told through the order's history and the Overview's Procurement card. Anyone with Orders edit marks it "Glass procured". Changing the glass that's needed puts it back on the list |
| Glass above 8 ft | Asked for any item with glass, profile or sliding, once per height |
| Sliding divisions | The divider is hidden on sliding items. After a design is uploaded, staff choose how many sections it has (1 to 12, numbered left to right, top to bottom) and an insert material for each, from the glass list |
| Pricing with sections | Priced at the item's main glass / insert, as before. Sections are recorded for production |
| Uploads | Pictures only (JPEG or PNG; PDFs not yet), shrunk in the browser to at most 2000 px and 680 KB, stored in the database. Not on the public share page |
| Measurement taken by, site visit date | One each per order (in Order details), optional. Measured by is Vendor or Vawe team member (client request, Dec 2026). A team member is picked from the active people in the OMS or typed in, and is saved as a name, so it stays if they leave. The site visit date is asked only for a Vawe team member; choosing Vendor clears it. Older orders keep the name and date entered on them until one is chosen |
| Customer name, P.M. name | Required, as starred in the client's sketch. Old orders need them filled in the next time they're saved |
| Hinge position | Left, Right, Top or Bottom. Starts across from the handle and can't be on the handle's side. Older items keep hinges across from the handle |
| Hinge measurements | Three simple measurements in mm: from the top to the 1st hinge, from the bottom to the last hinge, and hinge to hinge (left and right for top/bottom hinges). Distances between hinges left empty are spaced evenly. They must add up to the shutter's height. Required with more than 2 hinges, optional with 2. The DWG and live view draw the hinges at those places, and the DWG writes the distances beside them. Orders made before 30 Dec 2026 keep their one-edge text until their items are edited |
| Divider measurement | "Measured from" (top or bottom) and the measurement in mm, as text. Required with a divider. Shown on the DWG as text |
| Profile hinge Yes / No | Only for profile types named 20 mm, air or pin ("Air/Fin" read as air and pin hinges, from the stock list). Defaults to No |
| Decorative glass | "Etched Design" and "Pattern Glass" added, priced at the fluted/mirror rate. A reference picture can be uploaded for etched, digital print and pattern glass (optional) |
| Hinge holes | 2 to 6 |

## What goes with each profile (client's product pages, 31 Dec 2026)

The order form offers only these, and the API refuses anything else on a new order. An existing order keeps what it was saved with. The rules are in `packages/shared/src/domain.ts` (`PROFILE_RULES`) and go by the names in the catalogue.

| Profile | Handles | Colours |
| --- | --- | --- |
| 45 MM | I, G | Black, Rose Gold, Brush Gold, Gold, Grey, CP Brush, Aluminum, Electro Champagne, Champion |
| 20 MM | I | Black, Rose Gold, Brush Gold, Gold, Champion |
| 20 MM CNC | CNC 200 and 1200, Hockey 200, D, Horizontal and Vertical Concealed | Black, Rose Gold, Brush Gold |
| 50 MM Bella | Bella 200, 1200, 3000 | Black, Rose Gold, Brush Gold |
| 25 MM Air Hinge (25 kg or 30 kg) | Air Hinge L 200, 1200 | Black, Rose Gold, Brush Gold |
| 55 MM Leather | Butterfly, Rod, 7/L Type, Concealed | Grey, Brown, Teal Green |
| FTC Sliding (no profile) | C, H, T | Black, Rose Gold, Brush Gold, Electro Champagne, Champion |

| Question | Default used |
| --- | --- |
| Options the pages don't name | "No Handle", "No Profile Only Glass" and anything an admin adds go with every profile. A new handle with CNC, Bella, Leather or Air Hinge in its name goes only with that profile. The other sliding types have no limits |
| 25 kg and 30 kg air hinge | Two profile types, so the weight shows on the job card |
| CNC L type handle | The existing "CNC Handle 200MM" and "CNC Handle 1200MM". The page's longer length reads 1010 or 1200, so the longer Hockey handle isn't added until the client says which |
| Waiting on the client | Pasting, Full leather and Pin hinge profiles (handles, some colours), Bella 50 or 55 mm, the sliding door type and divider, rates per profile |

## Pricing

The estimate rebuilds the workbook's formulas (`packages/shared/src/pricing.ts`, with tests).

**Two workbook bugs are fixed:**
- Profile Shutter pricing never ran, because the code checked for "Profile Shutters" (plural).
- The first item's type priced the whole order. Now every item is priced by its own type.

**Assumptions to confirm:**
- **1 sq ft per group:** an extra 1 sq ft is added per group of matching items (frame + handle + glass), as in the workbook. It also counts in the glass area for RFT vendors.
- **Glass with no shutter rate:** a profile shutter with lacquered, digital print, cane or laminate glass has no rate in the workbook. It's priced at that glass's FTC rate.
- **5% discount flag:** becomes a per-vendor discount %, applied to the subtotal before GST.
- **"FD" delivery:** stored as text on the vendor. It isn't charged in the estimate because its meaning is still unconfirmed.
- **6-inch glass rounding:** one vendor's 6-inch rounding remark isn't applied automatically. It's kept as a remark.
- **GST:** 18%, shown separately.
- **Walk-ins and missing rates:** walk-in customers and any rate a vendor lacks use the **default price list**. The import sets it to the most common workbook rates; admins edit it in Settings → Catalogue & prices.
- **Who changes prices:** only admins change prices and discounts.

## Vendors

| Question | Default used |
| --- | --- |
| Vendors | B2B buyers who pay Vawe. Raw material suppliers are a separate list (Inventory → Suppliers) |
| Vendor ID | `VND-0001` |
| Payment terms | Fixed types (advance, before delivery, every 15 days, 30 days, monthly, custom days) plus a free-text note. The workbook's wording is kept in the note |
| When payment is due | On delivery, plus the term's days (advance and before-delivery: due on delivery) |
| Health | **At risk:** anything more than 30 days overdue. **Watch:** anything overdue, or under 70% of due orders paid on time. **Good:** otherwise. **New:** nothing due yet |
| Communication | Follow-ups: what to discuss, with whom, by when, outcome |
| GSTIN lookup | Checked offline first (format, check digit, state, PAN), then Cashfree Secure ID when keys are set. Field names confirmed with the sandbox. Fetch fills legal name, firm name if empty (from the trade name), address, city, pincode, state (from the GST record), GST status and branches (principal place plus additional places). Trade name, business type, taxpayer type and GST registration date were taken off the vendor form and page (client request, Dec 2026); values saved before stay in the database. A GSTIN Cashfree has no record of is shown as not found. Cashfree only accepts whitelisted IPs, so production needs Railway's IP whitelisted or the public-key option |
| Branches | A number only |
| Vendor contacts (client request, Dec 2026) | One contact, and a second behind "Add another contact". Each has a name, position in the firm (typed), how many branches they're responsible for, number and email, all optional. The branch count isn't checked against the firm's own number of branches |
| Same GSTIN on two vendors (decided 19 Dec) | Warned, not blocked: saving shows which vendor already has the GSTIN, and pressing Save again keeps both (branches of one firm in a state share a GSTIN). Checked only when a vendor is added or its GSTIN changes |
| GST lookup cost | Each paid answer is kept for 24 hours, so a GSTIN is paid for once a day. At most 30 paid lookups per person per 15 minutes |
| Walk-in customers | One built-in "Direct customer (walk-in)" vendor, with the customer's name and phone on each order |
| Overview cards (client request, 4 Dec) | Always shown: active vendors, top vendors, new vendor performance, low performance vendors, current month vs last month. The walk-in account is left out of all five. Every earlier card is a widget each person adds with "Add widget", saved on their own account. The four summary tiles above the tabs became the "Owed to Vawe" widget |
| Month comparisons | This month so far against the **same days** of last month (1 to 4 Dec vs 1 to 4 Nov), so the start of a month isn't compared with a whole month |
| Top vendors | Billed this month so far, top 6. All-time billing stays in the "Biggest buyers" widget |
| New vendor | Added in the last 90 days, most billed first. After the workbook import every vendor counts as new for 90 days |
| Low performance | Buying less than the same days of last month, **or** health Watch / At risk. Vendors with both reasons first |

## Finance

| Question | Default used |
| --- | --- |
| "Portel" | Porter: transport cost for an order (expense type "Porter", linked to an order) |
| Delivery / factory expense | Two expense types: Delivery and Factory |
| Daily production expense | Expense type "Daily production", entered per day (one or more entries) |
| Returns | A credit against an order that lowers what's owed. A credit of 0 is allowed for items remade at no charge |
| Purchases | Supplier, invoice, amount, description. The supplier is picked from the supplier list; a new name is added to the list automatically. Stock is added separately in Inventory by an admin and can be linked to the purchase |
| Dashboard cards (client request, 7 Dec) | Always shown on Overview, all about the current month: overall expenses, expense (item level), stock purchase, vendor payments to be made, compare last 3 months expenses. The nine earlier cards are widgets, saved per person like Sales and Vendors. The date range sits above the widgets and changes only those |
| Overall expenses | Expenses **plus** stock purchases, with the split shown (user's choice). A purchase counts on the day it was bought, not the day it was paid, and paying a supplier never counts as a second expense |
| Expense (item level) | This month's expense entries grouped by type, each type opening to its entries (user's choice) |
| Vendor payments to be made | What Vawe owes its **suppliers** for purchases (user's choice), not what vendors owe Vawe, which stays under "To be received". Earliest due first, then purchases with no due date |
| Paying suppliers | A purchase is saved as still to be paid, with an optional "Pay by" date, or as paid in full. Finance edit records full or part payments, never more than is left. Purchases entered before this existed count as unpaid until a payment is recorded |
| Compare last 3 months expenses | This month so far against the average of the 3 months before, each up to the same day of the month (user's choice, same rule as Sales) |
| Invoices | The OMS doesn't create GST invoices. It tracks amounts (assumes invoicing stays in Tally/Zoho) |
| Payment methods | Cash, UPI, bank transfer, cheque |
| Deleting payments (received or to suppliers) or expenses | Admins only, for mistakes |

## Inventory

| Question | Default used |
| --- | --- |
| Item list | The IMS list in the client's typed requirements PDF, plus glass (one line per glass type), silicone and screens. "Silicum fold" in the PDF is read as the slide-cum-fold kit (S+1 to S+5) |
| Raw material suppliers | Inventory → Suppliers: name, contact, phone, GSTIN, what they supply, notes, with purchase count and last purchase. Spend is shown only to people with Finance view. Admins with Inventory edit add and edit them |
| Colours | Not seeded, because the client hasn't named them per item. Admins add each colour (the expected count is shown) |
| Units | Profiles and handle profiles in bars, glass in sq ft, kits in sets, the rest in pieces/rolls/boxes/tubes. Changeable per item |
| Stock changes | Only through movements (in, out, recount), so usage history and the 3-month comparison are exact |
| Automatic deduction | **Not automatic.** Each order shows its material needs (profile r ft, glass sq ft, handles, hinges) and an admin records stock-out against the order. Automatic deduction needs a map from frame + colour to stock line, which the client hasn't given yet |
| Locations | One |

## Sales

| Question | Default used |
| --- | --- |
| Day-by-day view | A continuous range, defaulting to one month to the same day of the next ("Month to month"), compared with the same number of days before it |
| Funnel | Orders and value split by source and sub-source (no enquiry stage) |
| Social media | Platform plus format: Instagram reel or ad, Facebook reel or ad, Google ad or search |
| "Product" | Order type, switchable to frame, glass or handle |
| Dashboard cards (client request, 4 Dec) | Always shown on "This month": current month vs last 3 months, estimations to be confirmed, lead funnel, sales coming from, regular vendors not giving orders, product level orders. The earlier cards (sales this month, month by month, orders on each day, what sold) are widgets, saved per person like the Vendors page |
| Current month vs last 3 months | This month so far against the **average** of the 3 months before, each counted up to the same day of the month (user's choice) |
| Estimations to be confirmed | Orders now at "Waiting for estimate confirmation", with days since they reached it. Not tied to the picked month |
| Lead funnel | There is no separate leads list: every order placed in the month is a new lead. Each step counts the orders at or past it, by where they stand now: DWG confirmed, estimate confirmed, advance received, delivered. Cancelled orders count only as leads and as cancelled |
| Regular vendor not giving orders | Regular: 3+ orders in the last 90 days. Flagged when the days since their last order are more than twice their usual gap between orders, and at least 14. A vendor quiet for over 90 days stops counting as regular; the Vendors "Gone quiet" widget still shows them |
| Product level orders | Orders per order type in the month; the ones with no orders are listed in one line |

## Overview (main dashboard)

| Question | Default used |
| --- | --- |
| Cards (client request, 4 Dec) | Always shown: production status, procurement, finance (amount received vs amount to be received), current month orders vs order value. The earlier cards (sales this month, where orders are, production flow, collected this month, order activity, money owed by age, vendor payment health, stock levels) are widgets, saved per person like Sales and Vendors |
| Top right | Today's date and the time (India time), the range picker, and the delayed orders count, which opens the list |
| Range | Defaults to this month so far. Presets: this month, last 30 days, last 90 days, or any dates up to a year. It changes the orders vs order value card and "Received". Production status, procurement, "To be received" and delayed orders always show today |
| Orders vs order value | Orders placed in the range (not cancelled), their value before GST and the average order. Compared with the same days of last month when the range is a month so far or a whole month, otherwise with the same number of days just before it. Drawn as two running totals side by side, orders and order value (user's choice): this period as a filled area up to today, the period before as a dashed line. A month so far is drawn over the whole month against the whole of last month, so the dashed line shows what is left to beat |
| Received vs to be received | Received: payments dated in the range. To be received: everything vendors owe today, with the overdue part shown under it |
| Production status | Orders at each production step (In production to Route planning), plus dispatched, past their delivery date and on hold within production |
| Procurement | Orders on hold for procurement, longest held first, and the stock lines at or under their reorder level |
| Delayed order | Not dispatched yet and past its expected delivery date |

## Sample data and a fresh start (Ops → Data)

| Question | Default |
| --- | --- |
| Who can use it | Admins, in the ops console. Loading needs edit access to every module, since the data goes through those modules |
| What the sample is | 6 vendors named "Sample …" with their own rates, 36 orders over the last 4 months (older ones delivered, 2 on hold, 1 cancelled, 1 return), payments, 2 follow-ups, daily production costs for 60 days, 8 purchases from 3 "Sample …" suppliers, and 18 new stock colour lines with usage. Fictional names only |
| The client's price list | Untouched: sample vendors carry their own rates |
| Removing the sample | Removes everything it created, plus anything later attached to it (an order placed with a sample vendor, a payment on a sample order). Order and vendor numbers then carry on from the highest one left |
| Remove all data keeps | People and access, the catalogue, the stock list and its colour lines (stock set to zero), the price list, company details and the activity log. Everything else goes; numbering restarts at 0001. Confirmed by typing DELETE |
| Records | Each load, removal and wipe shows in ops Activity |

## Not built yet (waiting on the client)

- **Email one-time codes, password-reset emails and payment reminders:** waiting on Resend and domain DNS.
- **WhatsApp alerts** sent by the system (needs the WhatsApp Business API). Sending an order's DWG by hand is built (above).
- **Importing past orders and payments.**
- **Dark mode:** follows the device setting; there's no manual toggle.
- **"Same GSTIN detected" tab (planned, 19 Dec):** a list of vendors sharing a GSTIN, where staff mark each pair as a real branch or unmark it. Not built yet.
