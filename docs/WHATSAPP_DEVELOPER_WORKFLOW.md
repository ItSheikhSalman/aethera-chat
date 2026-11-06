# WhatsApp developer workflow

The November 6 owner request restores developer WhatsApp OTP delivery and adds
plan/order requests. It supersedes the earlier admin-only message policy.
The bot's setup, QR, worker control and owner dashboard remain private.

## Developer commands

Send these in a direct conversation with the configured bot account:

| Command | Result |
| --- | --- |
| `otp` or `login` | Eight-digit website login code for this verified sender; valid for ten minutes and usable once. |
| `help` or `menu` | Command list. |
| `plans` or `pricing` | Existing public plans, monthly/yearly prices and key quotas. |
| `methods` | Configured payment method names and IDs. |
| `buy developer month` | Create a Developer monthly order when exactly one payment method exists. |
| `buy business year <method>` | Create an order with an explicit configured method; prices come from the website catalogue. |
| `orders` | This sender's ten most recent orders. |
| `order <order ID>` | This sender's order status and authenticated website checkout link. |
| `pay <order ID> <transaction ID>` | Submit this sender's payment reference for manual review; it does not approve payment. |
| `account` or `status` | This sender's subscription status. |
| `keys` | Website API-key workspace link; secrets are never sent through WhatsApp. |

At `https://muvlk.vercel.app/developer`, enter the same WhatsApp number and code.
The existing website session, billing, quotas and API-key controls are reused.
Website-created orders can be queried/submitted through the bot and bot-created
orders can be managed on the website. There is no second account store.

Commands are case insensitive. `otp <someone else's number>` is invalid. Sender
identity comes from the WhatsApp transport or verified LID mapping, never from
the message text, contact display name or an unverified alternate identity.
Groups, attachments, reactions and self-generated login echoes are ignored.

## Payment administration

Creating a plan order on either channel now immediately queues one request for
each configured administrator. No payment or subscription is marked as confirmed
at selection. An administrator can confirm actual payment independently and reply
`done` to the delivered request without requiring the developer to enter a
transaction reference first. The existing `pay` command remains available and
queues a separate notice with the supplied reference. Pending requests expire;
duplicate orders and duplicate approval replies do not duplicate activation.

Only allowlisted administrators can reply to their recorded payment-review
notification with `done` or `reject <reason>`. Check the payment independently
before approval. A developer, fabricated reply ID, another administrator's
review ID, or standalone approval cannot activate a subscription. Repeated
approval/rejection does not duplicate notifications, audit records or renewal.
Owner website billing actions retain their existing MFA/CSRF checks.

The authenticated outbox delivers `login_success`, `plan_activation`,
`plan_rejected` and allowlisted `payment_review` only. It retains the existing
durable send intent, uncertain-send refusal and acknowledgement retry behavior.
OTPs are direct sender-bound replies, never queued. Website event deduplication
stores an empty result for OTP events; it removes old cached OTP replies while
preserving their dedup markers. A new command is required after an interrupted
reply, subject to the existing one-minute issuance throttle. Commands retain
the per-sender 30/minute bound, open-order limit and single-use OTP verifier.

## Release and activation

Deploy the reviewed website command engine and then the matching worker code;
keep owner, pairing and worker flags disabled until their existing gates pass.
An old worker will still reject developer commands even if website OTP APIs
are ready. No schema migration or credential rotation is part of this change.

Setup URL: `https://muvlk.vercel.app/owner/whatsapp` after approved owner MFA
enrollment. There is no public Render bot-management URL. Customers use the
website's configured WhatsApp link. Publishing code alone does not pair a phone.
The existing activation requirements still include verified runtime TLS/roles,
distinct account pins, independent encrypted recovery, and the owner scanning
the private Linked Devices QR after authorization. A five-minute health ping
does not prove durable bot operation or guaranteed Render availability.

The owner landing view now has one Connect WhatsApp action. Account configuration,
technical status, recovery uploads and billing detail live under Advanced settings.
Connect uses one fresh, action-bound owner approval to perform the existing
database/storage/recovery verification and then pair, or recover registered state.
It retains both release flags, the signed control channel and the original expiry;
failed checks never open a WhatsApp connection. Publishing this UI does not install
provider credentials or supply a real recovery receipt.
