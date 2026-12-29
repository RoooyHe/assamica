# Assamica

[![CI](https://github.com/RoooyHe/assamica/actions/workflows/tea.yml/badge.svg)](https://github.com/RoooyHe/assamica/actions/workflows/tea.yml)

Assamica is a Next.js workspace for configuring, quoting, and managing custom Pu'er tea products. Customers can preview tea cakes, loose tea, packaging, and gift boxes in 3D, then submit an inquiry. Manufacturers can manage the catalog, production workflow, fulfillment, and customer follow-up from the admin workspace.

> The included catalog, prices, images, and lead times are demonstration data. Confirm product details, packaging dimensions, pricing, supply, and delivery dates with the manufacturer before using this project for real orders.

## Highlights

- **Customer storefront** for tea cakes and loose tea, with packaging, gift-box, material, finish, and quantity options.
- **3D and flat previews** with editable text, logo, background, templates, mixed tea sets, and downloadable proof images.
- **Quote and inquiry flow** that revalidates the catalog and recalculates the total on the server before saving an order snapshot.
- **Optional AI purchasing advisor** using local rules by default or a compatible Chat Completions endpoint.
- **Customer order center** for order lookup, proof delivery, production progress, shipping updates, payment records, after-sales requests, and invoices.
- **Manufacturer workspace** for catalog publishing, pricing rules, supply planning, production, costing, shipping, CRM follow-up, billing, and metrics.
- **SQLite persistence** for local development, including order snapshots, generated proofs, and background mail tasks.
- **Email preview by default**. SMTP delivery is opt-in and can be processed with the worker command.
- **CRM channel adapters** for WeChat, SMS, email, and logistics with an approval-gated outbox, retries, receipts, and monitoring. See [channel adapter configuration](docs/channel-adapters.md).

## Screenshots

- [Storefront preview](docs/preview.png)
- [3D configurator](docs/configurator.png)
- [Manufacturer workspace](docs/admin.png)
- [Customer order center](docs/customer.png)
- [Operations metrics](docs/metrics.png)

## Tech stack

- Next.js 16 with the App Router and TypeScript
- React 19 and Tailwind CSS 4
- Three.js for interactive previews
- SQLite for local data and order workflows
- Nodemailer for optional SMTP delivery
- Sharp, `@napi-rs/canvas`, and `pdf-lib` for proofs and documents

## Requirements

- Node.js 24 or newer
- npm

## Quick start

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The main routes are:

- `/` — customer storefront
- `/#studio` — configurator
- `/admin` — manufacturer workspace
- `/login` — customer and manufacturer sign-in

The development server listens on localhost. Keep it private when the admin key is empty.

## Useful commands

```bash
npm run dev       # start the local development server
npm test          # run the Node test suite
npm run build     # create a production build
npm start         # run the production build locally
npm run worker    # process queued mail tasks once
```

## Configuration

Copy `.env.example` to `.env.local` and set only the values needed for your environment.

| Variable | Purpose |
| --- | --- |
| `ASSAMICA_DATA_DIR` | Directory for the SQLite database and stored order files. The default is `data/`. |
| `ASSAMICA_MAIL` | Use `preview` for local previews or `smtp` for real mail delivery. |
| `ASSAMICA_ADMIN_KEY` | Shared key accepted by protected admin APIs during local integration. |
| `ASSAMICA_ADMIN_EMAIL` | Email address promoted to the administrator role after verification. |
| `FACTORY_EMAIL`, `MAIL_FROM`, `SMTP_*` | Factory recipient, sender identity, and SMTP connection settings. |
| `CRM_LIVE_MESSAGING`, `ASSAMICA_WECHAT_*`, `ASSAMICA_SMS_*`, `ASSAMICA_LOGISTICS_OUTBOUND_*` | CRM supplier adapter switch, endpoints, and bearer keys. |
| `ASSAMICA_CHANNEL_CALLBACK_KEY` | Bearer key for asynchronous CRM channel receipts. |
| `ASSAMICA_CHANNEL_NOTIFY_*`, `ASSAMICA_CHANNEL_ALERT_*` | Generic real-time provider test and failure notification webhooks. |
| `ASSAMICA_FEISHU_WEBHOOK_URL`, `ASSAMICA_DINGTALK_WEBHOOK_*`, `ASSAMICA_WECOM_WEBHOOK_URL` | Feishu, DingTalk, and WeCom notification robot adapters. |
| `ASSAMICA_AI_URL`, `ASSAMICA_AI_MODEL`, `ASSAMICA_AI_KEY` | Optional initial settings for a compatible Chat Completions service. Settings saved in the admin workspace take precedence. |
| `WECHAT_APP_ID`, `WECHAT_APP_SECRET`, `WECHAT_REDIRECT_URI` | Optional WeChat website login. |
| `ASSAMICA_LOGISTICS_KEY` | Optional bearer token that enables the logistics callback endpoint. |

For production, configure real authentication, HTTPS, request limiting, backups, mail delivery, and access controls. Do not commit `.env.local`, the SQLite database, generated proofs, or customer data.

## Mail and background jobs

Local development uses preview mode and does not send orders externally. To enable SMTP delivery, configure the mail variables, set `ASSAMICA_MAIL=smtp`, and restart the application. Run `npm run worker` from a scheduler or deployment worker to retry queued messages. The worker and the web process must use the same `ASSAMICA_DATA_DIR`.

## Data and operational notes

- The server recalculates and validates submitted configurations. Client-side totals are only estimates.
- Customer query codes and authenticated sessions protect order access. Treat them as secrets.
- Proof images and 3D models are communication aids. The manufacturer must approve dimensions, copy, colors, and print files before production.
- The default catalog is fictional demonstration content. The application does not connect to payment providers or automatically place production orders.
- The detailed Chinese product and architecture notes are available in [`docs/README.zh-CN.md`](docs/README.zh-CN.md). API and data-contract notes are in [`docs/contracts.md`](docs/contracts.md), and authentication notes are in [`docs/auth.md`](docs/auth.md).

## Project layout

```text
app/          Customer storefront, admin pages, and API routes
lib/          Shared catalog, pricing, artwork, and domain helpers
server/       SQLite access, authentication, mail, proofs, and workflows
data/         Local runtime data (ignored by Git)
docs/         Product notes, contracts, and screenshots
tests/        Node test suite
```

## License

Copyright (c) 2026 Roy He

Assamica is licensed under the [GNU General Public License, version 3 only](LICENSE)
(`GPL-3.0-only`). Commercial use is allowed.

When distributing copies, preserve the required notices and include the license.
If you distribute a modified version, mark your changes and their dates and
license the entire covered work under GPLv3. If you distribute binaries, make
the complete corresponding source available to recipients as required by section 6.

Third-party components retain their own licenses, including the
[shadcn components](app/ui/LICENSE.md). This change does not revoke rights
already granted under the MIT License for earlier versions.
