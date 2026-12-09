<div align="center">

# MDoc

> A high-performance, structured document generation and cryptographic signing service built on Nitro and Vue.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Runtime: Bun | Node 22+](https://img.shields.io/badge/Runtime-Bun%20%7C%20Node%2022+-fbf0df?logo=bun)](https://bun.sh)
[![Framework: Nitro v3](https://img.shields.io/badge/Framework-Nitro%20v3-ea580c?logo=nuxt)](https://nitro.unjs.io)
[![PDF Engine: MuPDF + Vue-PDF](https://img.shields.io/badge/PDF-MuPDF%20%2B%20Vue--PDF-0284c7)](https://mupdf.com)

</div>

---

## Overview

**MDoc** is a document compilation and cryptographic signing service engineered on [Nitro v3](https://nitro.unjs.io) and [Vue 3](https://vuejs.org). It translates structured business data into cryptographically sealed, court-admissible PDF deliverables—including invoices, quotations, certificates, and multi-party service contracts.

Unlike headless browser-based PDF generators that require heavy memory allocations and produce unpredictable pagination, MDoc uses declarative, native PDF layout compilation (`@ceereals/vue-pdf`) combined with exact visual stamp positioning (MuPDF, `@napi-rs/canvas`) and raw byte-level cryptographic signature injection (`@signpdf/signpdf`, `pkijs`).

### Features

- ⚡ **Declarative Native PDF Layout**: Compiles Vue 3 templates directly to vector PDF primitives with accurate page wrapping, avoiding headless Chromium overhead.
- 🔏 **Dual Signing Architecture**: Supports client-side hardware DSC (USB tokens / SmartCards / WebCrypto) with Adobe Acrobat-compatible CMS/PKCS#7 byte-range padding, as well as automated server-side PKCS#12 (`.p12`) signing.
- 📐 **Visual Stamp Positioning**: Places signature stamps, initials, dates, and dynamic checkboxes at precise points and coordinates across pages using MuPDF and `@napi-rs/canvas`.
- 🔄 **Sequential & Parallel Envelopes**: Multi-party routing state machine tracking status transitions (`Draft` &rarr; `Sent` &rarr; `Partially Signed` &rarr; `Completed`), next-signer assignment, and watermark invalidation (`Void`).
- 🎨 **Dynamic Theming & On-Demand Typography**: Automatic organization branding resolution, Google Fonts fetching and caching via `unifont`, and sanitised SVG/raster decor picker.
- 🤖 **Agent-Ready MCP Integration**: Built-in Model Context Protocol endpoint (`/mcp`) via `nitro-mcp-toolkit` for autonomous AI agents to inspect health and node status.

---

## Nitro CLI Tasks & Automation

MDoc defines Nitro tasks under `server/tasks/` for asset generation, font pre-warming, and maintenance.

> [!NOTE]
> Nitro tasks require the development server (`bun run dev`) to be running in another terminal.

```bash
# Generate static sample page images for template picker (public/templates/<id>/sample-<n>.png)
bun x nitro task run templates:sample-images

# CI verification: fails with non-zero exit code if template images are stale
bun x nitro task run templates:sample-images --payload '{"check":true}'

# Pre-fetch and cache Google Fonts declared by templates
bun x nitro task run fonts:warm

# Pre-fetch additional brand fonts
bun x nitro task run fonts:warm --payload '{"families":["Inter","Poppins"]}'

# Import the templates' built-in terms into an organisation's term library
bun x nitro task run terms:seed --payload '{"orgId":"modest-human-brands"}'

# Generate missing PNG thumbnails for stored PDFs
bun x nitro task run backfill-thumbnails

# Force re-generation of all thumbnails
bun x nitro task run backfill-thumbnails --payload '{"force":true}'
```

### Task Options Reference

| Task Name                 | Payload Option    | Type       | Default | Description                                                                                                                                                                    |
| :------------------------ | :---------------- | :--------- | :------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `templates:sample-images` | `check`           | `boolean`  | `false` | When `true`, validates existing manifest and images against current template definitions without writing files. Exits non-zero on mismatch.                                    |
| `fonts:warm`              | `families`        | `string[]` | `[]`    | Extra font families to resolve via Google Fonts and cache into `.data/fonts/` alongside template fonts.                                                                        |
| `documents:migrate`       | `dryRun`, `force` | `boolean`  | `false` | Copies generated `.pdf`/`.png` files from the local `static/` folder to the document storage (R2/S3). Idempotent; skips keys that already exist unless `force`. Never deletes. |
| `backfill-thumbnails`     | `force`           | `boolean`  | `false` | When `true`, regenerates thumbnails for all `.pdf` files in the `documents` storage even if a `.png` thumbnail already exists.                                                 |

---

## REST API Reference

All API routes are exposed under `/api/**` with CORS enabled.

### Endpoints Overview

| Method      | Endpoint                                      | Description                                                                 | Auth / Key Params                                                                                                 |
| :---------- | :-------------------------------------------- | :-------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `GET`       | `/api/health`                                 | Node status, app version, and build timestamp.                              | Public                                                                                                            |
| `GET`       | `/api/document/template`                      | List registered templates with category, description, and sample URLs.      | Public                                                                                                            |
| `GET`       | `/api/document/template/:id`                  | Template JSON Schema, field hints, and signer requirements.                 | `:id` (Template ID)                                                                                               |
| `GET`       | `/api/document/template/:id/sample.pdf`       | Sample PDF stream with placeholder tokens (`?variant=sample\|branded`).     | `:id`, `variant` (default: `sample`)                                                                              |
| `GET`       | `/api/document/template/:id/sample/:page.png` | Pre-rendered template page PNG for preview galleries.                       | `:id`, `:page`, `v` (cache hash)                                                                                  |
| `POST`      | `/api/document/template/preview`              | Live PDF rendering (`{ pdfBase64, pageCount, warnings }`).                  | `?draft=true`, body: `{ templateId, variant, variables }`                                                         |
| `POST`      | `/api/document/template`                      | Generate PDF, create thumbnail, and persist draft record in Notion.         | Body: `{ name, templateId, contactId, userId?, data }`; branding comes from the `x-org-id` organisation in Notion |
| `GET`       | `/api/document/numbering/next`                | Peek next document serial number (`{OrgCode}-{Type}-{YY}-{Seq}`).           | `templateId` (req); org code from the `x-org-id` organisation in Notion                                           |
| `GET`       | `/api/organization`                           | Organisation profile and branding, read from Notion.                        | Verified or Active members only; returns `revision`                                                               |
| `PATCH`     | `/api/organization`                           | Write changed profile and branding fields to the Notion page.               | Body: `{ revision, ...changes }`; 409 when `revision` is stale                                                    |
| `GET`       | `/api/organization/:id/logo/:file`            | Serve an uploaded logo (public).                                            | Notion stores this link in the `Branding` property                                                                |
| `GET`       | `/api/document`                               | Filtered, paginated list of documents.                                      | Query: `limit`, `offset`, `templateId`, `status`                                                                  |
| `GET`       | `/api/document/:id`                           | Fetch document record, status, relations, and stored `rawData`.             | `:id` (Notion Page ID)                                                                                            |
| `PATCH`     | `/api/document/:id`                           | Update document metadata (`name`, `status`).                                | `:id`, body: `{ name?, status? }`                                                                                 |
| `PUT`       | `/api/document/:id`                           | Edit a `Draft`: replace its data and re-render. The template cannot change. | `:id`, body: `{ revision, data, name?, contactId?, projectId? }`                                                  |
| `GET`       | `/api/document/:id/content`                   | Serve PDF file or thumbnail PNG (`?type=image`, `?download`).               | `:id`, query: `type`, `download`                                                                                  |
| `POST`      | `/api/document/:id/envelope`                  | Configure signer queue and initiate envelope (`Sent` status).               | `:id`, body: `{ routingType, signers }`                                                                           |
| `POST`      | `/api/document/:id/session`                   | Generate a signer session token (30 characters) for magic-link signing.     | `:id`, body: `{ signerEmail, expiresIn? }`                                                                        |
| `POST`      | `/api/document/:id/session/verify`            | Verify active signer session token.                                         | `:id`, body: `{ sessionToken }`                                                                                   |
| `POST`      | `/api/document/:id/sign/prepare`              | Apply visual stamps and inject `/ByteRange` placeholder for signing.        | `:id`, body: `{ sessionToken, fields, certificateDerHex? }`                                                       |
| `POST`      | `/api/document/:id/sign/client`               | Inject hardware DSC signature (USB token / SmartCard / WebCrypto).          | Body: `{ sessionId, signatureHex }`                                                                               |
| `POST`      | `/api/document/:id/sign/server`               | Apply automated server-side digital signature (`certificate.p12`).          | Body: `{ sessionId }`                                                                                             |
| `POST`      | `/api/document/:id/sign/verify`               | Cryptographically verify digital signature integrity via PKCS#7 / CMS.      | `multipart/form-data` with `pdf` file                                                                             |
| `POST`      | `/api/document/:id/void`                      | Invalidate document with a diagonal VOID watermark across all pages.        | `:id`, body: `{ reason }` (&ge; 5 characters)                                                                     |
| `GET`       | `/api/decor`                                  | List built-in SVG/raster decor assets (`?slot=`).                           | Query: `slot` (e.g. `panel-corner`)                                                                               |
| `GET`       | `/api/decor/builtin/:file.png`                | Serve built-in decor thumbnail.                                             | `:file` (e.g. `leaf.png`)                                                                                         |
| `POST`      | `/api/decor/upload`                           | Upload custom decor asset (PNG, JPG, WebP, SVG &le; 2 MB).                  | `multipart/form-data` with `file`                                                                                 |
| `GET`       | `/api/decor/upload/:file.png`                 | Serve uploaded content-addressed decor asset.                               | `:file` (e.g. `<sha1>.png`)                                                                                       |
| `GET`       | `/api/fonts`                                  | Search Google Fonts catalog available for on-demand resolution.             | Query: `q`, `limit` (max 50, default 20)                                                                          |
| `GET\|POST` | `/mcp`                                        | Model Context Protocol endpoint for autonomous agent tooling.               | MCP Protocol                                                                                                      |

---

## Integration Guide & Code Examples

### 1. Unified Error Contract

Validation errors return HTTP `400 Bad Request` with an exact path to the offending field:

```json
{
  "statusCode": 400,
  "statusMessage": "Bad Request",
  "data": {
    "errors": [
      {
        "field": "recipient.email",
        "message": "Invalid recipient email",
        "code": "invalid_format"
      }
    ]
  }
}
```

> [!NOTE]
> **Authentication.** Every protected `/api/**` request sends `x-api-key: <NITRO_MDOC_PRIVATE_API_KEY>`, `x-org-id` (the organisation's **Notion page ID**) and `x-user-id` (the **Notion page ID of the caller's Organization Member row**, not the User page), checked in order: key (401 when missing or wrong, 503 when the server has none), `x-org-id` and `x-user-id` present and Notion page IDs, 32 hex characters with dashes optional (400 `required` / `invalid_format`), the organization exists (404 `organization_not_found`), and the member is in its `Organization Members` relation with Status Verified or Active (403 `not_a_member`). Errors name the header in `data.errors[{ field, message, code }]`. Organizations and members are read from Notion and kept for 30 seconds. `GET /api/access` returns `{ organization: { id, slug }, member: { id, userId, name, role }, role }`, the same in every service. Routes under `/api/document/:id` (content, get, patch, void, envelope, session) and `GET /api/document` return 403 / filter out documents whose `User` relation is not the User page the member links to, or whose `Organization` relation is not `x-org-id`; `POST /api/document/template` relates the new document to that User page (403 `no_linked_user` when the member links to none), and its optional `userId` must be the member or that User page. Signer routes (`session/verify`, `sign/prepare`, `sign/client`, `sign/server`) are **public and rate limited** (30 requests per minute per client address and route): they take no API key or identity headers and are authenticated by the signer's magic-link token (or the short-lived signing session it creates), which is bound to one document and one signer. Public exceptions: `GET /api/health`, template sample images and PDFs (`/sample/:page.png`, `/sample.pdf`) and decor images (`/api/decor/builtin|upload/:file`), so they work in `<img>` tags. If the key is unset, every protected route answers 503 (development included). Error responses, including 401, carry the same CORS headers as successes so a browser on another origin can read them. The web app's Setup screen verifies the details with `GET /api/access`. Terms are stored under the organisation's `Id` slug.
>
> Stack traces and local file system paths are completely stripped from error payloads across both development and production environments.

> **Editing drafts.** Only a `Draft` can be edited (`PUT /api/document/:id`, otherwise 403 `not_draft`). It takes the same data as creation; `template`/`templateId` is 400 `template_immutable`. Send the `revision` from `GET /api/document/:id` (409 `stale_revision` if the document changed since). The PDF is re-rendered with the current organisation branding and term wording, and the document keeps its ID and share link. A `Ready` document can be switched back to `Draft` with `PATCH` to edit it; a sent or delivered one cannot.

> **Signing rules.** An envelope can only be sent from `Draft`/`Ready`, or re-sent while nobody has signed (otherwise 409). Signers are always created `PENDING` and emails are stored lower-case. Only `SEQUENTIAL` routing is supported. Session tokens always expire: 7 days by default, at most 30 (`expiresIn`). A token is 30 characters: a version, the expiry, the signer's place in the queue and a truncated HMAC-SHA256 over the document, that place and the expiry (keyed from `NITRO_MDOC_PRIVATE_JWT_SECRET`), so a signing link is about 90 characters. It holds no email address. Links sent as long JWTs before this change still verify until they expire. A signing session lives 5 minutes in the document storage. Completing a signature re-reads the document, so a voided, advanced or already-signed document is rejected (409/403), and the signed file is discarded if the status cannot be saved (503, retry). Client-side (certificate) signatures are verified against the document before they are stored (`invalid_signature`, `certificate_expired`, `unsupported_algorithm` for non-RSA); the certificate's subject, issuer, serial and expiry are recorded on the signer. Audit telemetry (IP, user agent) is taken from the request, not the body. Signature images must be PNG/JPEG under 1 MB, and a `SIGNATURE` field is required unless the template sets `required: false`. `POST /api/document/:id/sign/verify` checks every signature in the uploaded PDF (max 25 MB) and reports `isIntact: false` when content was added after the last one.

### 2. Live Preview with Draft Tolerances

When rendering live previews during user input, call `POST /api/document/template/preview?draft=true`. Missing or temporarily invalid values will fall back to placeholders and emit `warnings` rather than throwing HTTP 400:

```typescript
// Live Preview Request (TypeScript / Fetch)
const response = await fetch('http://localhost:3000/api/document/template/preview?draft=true', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    templateId: 'invoice',
    variant: 'filled',
    variables: {
      recipient: {
        name: 'Wayne Enterprises',
        email: 'billing@wayne.ent',
        address: '1007 Mountain Drive, Gotham',
        phone: '+1 555-0199',
      },
      project: {
        title: 'Brand Refresh & UI System',
        invoiceNumber: 'MHB-I-26-001',
        invoiceDate: '2026-10-15',
        quoteNumber: 'MHB-Q-26-001',
        quoteDate: '2026-10-01',
        shootLocation: 'Remote',
        shootDate: '2026-10-10',
        deliverables: [
          { title: 'Brand Guidelines', quantity: 1, rate: 5000 },
          { title: 'Design System Tokens', quantity: 1, rate: 8500 },
        ],
      },
      dueDate: '2026-10-31',
    },
  }),
})

const { pdfBase64, pageCount, warnings } = await response.json()
console.log(`Rendered ${pageCount} pages. Warnings:`, warnings ?? 'none')
```

#### Preview Variants

| Variant   | Organization Scope                              | Data Fields                         | Typical Wizard Stage           |
| :-------- | :---------------------------------------------- | :---------------------------------- | :----------------------------- |
| `sample`  | Neutral placeholder ("Your Company", gray logo) | Shows `{{Field Label}}` tokens      | Template gallery cards         |
| `branded` | Organization branding applied (from Notion)     | Shows `{{Field Label}}` tokens      | Brand selection step           |
| `filled`  | Organization branding applied                   | User variables merged over defaults | Form completion / final review |

**Organization.** The Notion Organization database is the only store for profiles and branding (`NOTION_DB_ID` needs an `organization` data source ID, and the integration needs access to the Organization and Organization Member databases). `x-org-id` selects the record and `x-user-id` must be a member with Status Verified or Active. Creating a document always uses that record and ignores any `organization` in the request. A preview may send an `organization` object to show unsaved edits: it is used exactly as sent, with only the brand colours and font falling back to defaults. `name` and `contactEmail` are required (a missing one is a 400 on create and a warning in previews). In development without an `organization` ID, the local Notion mock provides two sample organisations. Previews also return `warnings` with code `missing_recommended` for fields a template prints that are empty (`address`, and `accountDetails` for invoices and quotations).

---

### 3. Creating & Persisting a Document

Calling `POST /api/document/template` compiles the PDF, creates a PNG thumbnail, and writes a record to Notion:

```typescript
const response = await fetch('http://localhost:3000/api/document/template', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'MHB-I-26-001',
    templateId: 'invoice',
    contactId: 'contact-page-id', // Notion Contact relation ID
    userId: 'member-page-id', // optional: the x-user-id member (or the User page it links to)
    organizationId: 'modest-human-brands',
    data: {
      recipient: {
        name: 'Wayne Enterprises',
        email: 'billing@wayne.ent',
        address: '1007 Mountain Drive, Gotham',
        phone: '+1 555-0199',
      },
      project: {
        title: 'Brand Refresh',
        invoiceNumber: 'MHB-I-26-001',
        invoiceDate: '2026-10-15',
        quoteNumber: 'MHB-Q-26-001',
        quoteDate: '2026-10-01',
        shootLocation: 'Remote',
        shootDate: '2026-10-10',
        deliverables: [{ title: 'Brand Strategy', quantity: 1, rate: 5000 }],
      },
      dueDate: '2026-10-31',
    },
  }),
})

const result = await response.json()
// Returns: { id: "notion-id", templateId: "invoice", name: "MHB-I-26-001", sizeBytes: 160578 }
```

---

### 4. End-to-End Cryptographic Signing Pipeline

The signing pipeline supports both automated corporate seals and interactive client hardware tokens:

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    actor Signer
    participant API as MDoc Server
    participant Storage as File Storage (fs / data)
    participant Notion as Notion DB / Mock

    Admin->>API: POST /api/document/:id/envelope (Define Signers & Order)
    API->>Notion: Update Status -> "Sent"
    API->>Admin: 200 OK (Next Signer: signer@example.com)

    Signer->>API: POST /api/document/:id/session (signerEmail)
    API->>Signer: 200 OK (sessionToken)

    Signer->>API: POST /api/document/:id/sign/prepare (sessionToken, visual fields)
    API->>API: MuPDF & Canvas apply visual stamps
    API->>API: @signpdf adds /ByteRange placeholder (16,384 bytes)
    API->>Storage: Cache session (TTL: 300s)
    API->>Signer: 200 OK (sessionId, digestHex)

    alt Server-Side Signing (P12 Certificate)
        Signer->>API: POST /api/document/:id/sign/server (sessionId)
        API->>Storage: Load static/certificate.p12
        API->>API: Sign byte range with SignPdf & P12Signer
    else Client Hardware DSC (SmartCard / USB Token)
        Signer->>API: POST /api/document/:id/sign/client (sessionId, signatureHex)
        API->>API: Embed signed CMS into ByteRange
    end

    API->>Storage: Save signed PDF (e.g. <title>-signed.pdf)
    API->>Notion: Update Status -> "Partially Signed" or "Completed"
    API->>Signer: 200 OK (documentStatus: "Completed")
```

#### Step A: Initiate Envelope

```bash
curl -X POST http://localhost:3000/api/document/DOC_ID/envelope \
  -H "Content-Type: application/json" \
  -d '{
    "routingType": "SEQUENTIAL",
    "signers": [
      { "order": 1, "name": "Jane Doe", "email": "signer@example.com", "role": "Contractor" },
      { "order": 2, "name": "Corporate Officer", "email": "officer@example.com", "role": "Company" }
    ]
  }'
```

#### Step B: Create Session Token

```bash
curl -X POST http://localhost:3000/api/document/DOC_ID/session \
  -H "Content-Type: application/json" \
  -d '{ "signerEmail": "signer@example.com" }'
```

#### Step C: Prepare Visual Stamps & Byte Range

```bash
curl -X POST http://localhost:3000/api/document/DOC_ID/sign/prepare \
  -H "Content-Type: application/json" \
  -d '{
    "sessionToken": "....",
    "fields": {
      "contractor-signature": "data:image/png;base64,iVBORw0KGgo...",
      "contractor-city": "Mumbai"
    }
  }'
# Returns: { "sessionId": "UUID", "digestHex": "...", "signerEmail": "signer@example.com" }
```

#### Step D: Execute Signature

```bash
# Option 1: Automated Server Seal (.p12)
curl -X POST http://localhost:3000/api/document/DOC_ID/sign/server \
  -H "Content-Type: application/json" \
  -d '{ "sessionId": "UUID_FROM_PREPARE" }'

# Option 2: Client Hardware Signature
curl -X POST http://localhost:3000/api/document/DOC_ID/sign/client \
  -H "Content-Type: application/json" \
  -d '{ "sessionId": "UUID_FROM_PREPARE", "signatureHex": "CMS_SIGNATURE_HEX" }'
```

#### Step E: Verify Cryptographic Integrity

```bash
curl -X POST http://localhost:3000/api/document/DOC_ID/sign/verify \
  -F "pdf=@signed-document.pdf"
# Returns: { "isIntact": true, "signer": "Modest Human Brands LLP", "message": "Document is intact and signature is valid." }
```

---

## Template Catalog

The server registers 5 production document templates:

| Template ID                         | Label                             | Category     | Default Pages | Signers | Fonts Used                         |
| :---------------------------------- | :-------------------------------- | :----------- | :-----------: | :-----: | :--------------------------------- |
| `invoice`                           | Billing Invoice                   | Billing      |       1       |    0    | `Exo2`, `Oxanium`                  |
| `quotation`                         | Quotation                         | Billing      |       6       |    2    | `Exo2`, `Oxanium`                  |
| `internship-completion-certificate` | Internship Completion Certificate | Certificates |       1       |    1    | `Exo2`, `IslandMoments`, `Oxanium` |
| `retainer-contract`                 | Retainer Contract                 | Contracts    |       4       |    2    | `Exo2`, `Oxanium`                  |
| `shoot-contract`                    | Shoot Contract                    | Contracts    |       3       |    2    | `Exo2`, `Oxanium`                  |

### JSON Schema Layout Hints

Calling `GET /api/document/template/:id` generates standard JSON Schema enriched with UI layout hints:

- **`x-section`**: Heading for grouping fields in forms/accordions.
- **`x-column`**: Suggested layout width (`1` = half-width, `2` = full-width).
- **`x-order`**: 1-based sequential sort index for input rendering.
- **`x-auto`**: Field is server-calculated (`invoiceNumber`, `quoteNumber`). Render as read-only and prefill via `/api/document/numbering/next`.
- **`x-boilerplate`**: Long-form legal or Markdown terms content.

### Dynamic QR Codes

Every QR-bearing template (`quotation`, `invoice`, `receipt`, `session-report`, `appointment-confirmation`, `retainer-contract`, `shoot-contract`) renders a QR code generated with [`uqr`](https://github.com/unjs/uqr), styled from the organisation's branding. **By default, scanning it opens the created document's public link**, `<NITRO_MDOC_PUBLIC_DOC_URL>/d/<id>` (the same as `/api/document/<id>/view`, which older QR codes use and which keeps working), which serves the PDF read-only without authentication (the link is a capability URL: anyone holding the id can view that PDF). `POST /api/document/template` returns it as `shareUrl`; document list/detail responses include it too.

`invoice` and `receipt` are the exception: while an amount is still due they keep the UPI payment QR (`upi://pay?pa=…&am=<amount due>`, needs `accountDetails.upiId`) and switch to the document link once paid.

The destination is configurable, most specific first:

1. Per document, in the request variables: `{ "qr": { "url": "https://example.com/thanks" } }` (any `http(s)` URL) or `{ "qr": { "target": "document" | "verify" | "upi" } }`.
2. Per organisation: `organization.branding.qr.target` (same values).
3. Default: the document link.

`verify` encodes `<base>/verify/<document number>`, where the base is `NITRO_MDOC_PUBLIC_VERIFY_URL`, falling back to the organisation `website`.

Customise it per organisation under `organization.branding.qr` (all optional) and set `organization.accountDetails.upiId` for payment QRs:

```json
{
  "accountDetails": { "upiId": "name@bank" },
  "branding": { "qr": { "color": "brand", "eyeShape": "rounded", "eyeColor": "brand", "logo": true } }
}
```

- `color` / `eyeColor`: `brand` (accent colour) or `monochrome`. A brand colour with poor contrast on white falls back to near-black so the code stays scannable.
- `eyeShape`: `square`, `rounded`, `circle` or `leaf`.
- `logo`: place the brand logo in the centre (the code switches to high error correction).

### Terms (Term Library)

`quotation`, `invoice`, `retainer-contract`, `shoot-contract` and `appointment-confirmation` render terms from a **per-organisation library** (scoped by `x-org-id`). Terms are reusable snippets that are **selected, never typed, when a document is created**.

**Library API** (`/api/compliance`, stored in the document storage mount under `_terms:<org>:<slug>.json`):

| Method   | Path                                   | Description                                                                                                                       |
| :------- | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/compliance`                      | List terms. `?template=<id>` limits to terms usable on it and adds `required` / `selected`; `?status=` (archive only on request). |
| `POST`   | `/api/compliance`                      | Create a `Draft` term `{ title, slug, type?, appliesTo?, defaultFor?, requiredFor?, order? }` → `{ doc }`.                        |
| `GET`    | `/api/compliance/:slug`                | Term with its Tiptap `content` and rendered `markdown`.                                                                           |
| `PATCH`  | `/api/compliance/:slug`                | Metadata: `title`, `type`, `status` (`Plan`/`Draft`/`Release`/`Archive`), `appliesTo`, `defaultFor`, `requiredFor`, `order`.      |
| `PUT`    | `/api/compliance/:slug`                | Save content (Tiptap JSON limited to paragraphs, h1–h3, bullet/ordered lists, bold/italic). Bumps `version`.                      |
| `DELETE` | `/api/compliance/:slug`                | Archive (soft delete). Documents already created are unaffected.                                                                  |
| `PUT`    | `/api/compliance/defaults/:templateId` | Replace the template's default set `{ slugs }` (also sets their order). Required terms always stay.                               |

`appliesTo` empty means any template; `requiredFor` implies `defaultFor`. Only `Release` terms can be picked.

**Picking.** `GET /api/document/template/:id` exposes the field as `{ "type": "terms", "multiple": true, "options": [{ slug, title, type, version, order }], "default": [slugs], "required": [slugs] }` for the caller's organisation. Create and preview then take an ordered slug list:

```json
{ "templateId": "quotation", "variables": { "terms": ["payment", "cancellation"] } }
```

- The server **snapshots** each chosen term (`id`, `slug`, `title`, `version`, markdown `content`) into the document's stored data, so later edits never change an issued document.
- Free text is rejected: `terms` must be an array of slugs that are `Release` terms usable on the template (400 `invalid_term` otherwise). A required term left out is rejected with 400 (`required`) on every preview variant, draft or not; an unusable slug is `invalid_term`. Omitting `terms` uses the template's default set (which includes the required terms).
- Each term renders as `N. <title>` followed by its markdown body; `N` is assigned by position. `{{variable}}` placeholders resolve against the template's variables; the retainer contract also supports `{{#if condition}}…{{/if}}`. A term shorter than roughly 1,800 characters is kept on one page.
- Without any library terms the template falls back to its built-in text (quotation, contracts) or renders no terms section (invoice, appointment confirmation).
- Import the built-in text of the quotation, retainer and shoot contract templates as library terms with `bun x nitro task run terms:seed --payload '{"orgId":"modest-human-brands"}'` (add `"publish":false` to import as drafts).

---

## Local Development & Operations

<details>
<summary><strong>Environment Configuration, Build Scripts & Docker</strong></summary>

### Prerequisites

- **Bun** `>= 1.2.9` (recommended) or **Node.js** `>= 22.12.0`
- Native module compilation tools (required for `mupdf` and `@napi-rs/canvas`):
  - **Linux (Ubuntu/Debian)**: `sudo apt-get install -y build-essential python3 pkg-config libpixman-1-dev libcairo2-dev libpango1.0-dev`
  - **macOS**: `xcode-select --install`
  - **Windows**: Visual Studio C++ Build Tools

### Environment Variables

| Variable                                        | Type     | Default                      | Description                                                                                                                   |
| :---------------------------------------------- | :------- | :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                      | `string` | `development`                | Set to `development` for offline file-backed Notion mock (`.data/notion-mock.json`). Set to `production` for live Notion API. |
| `PORT`                                          | `number` | `3000`                       | Port for the HTTP server.                                                                                                     |
| `NITRO_PRESET`                                  | `string` | `node-server`                | Nitro deployment target (e.g. `node-server`, `bun`).                                                                          |
| `NITRO_APP_VERSION`                             | `string` | `package.json version`       | Application version emitted by `/api/health`.                                                                                 |
| `NITRO_APP_BUILD_TIME`                          | `string` | `Build timestamp`            | Build time string emitted by `/api/health`.                                                                                   |
| `NITRO_MDOC_PUBLIC_DOC_URL`                     | `string` | `http://localhost:3000`      | Base public URL of the service used when constructing preview URLs.                                                           |
| `NOTION_DB_ID`                                  | `string` | `{"document":"mock-doc-db"}` | JSON string containing Notion Database IDs: `{"document":"<db-id>"}`.                                                         |
| `NITRO_MDOC_PRIVATE_JWT_SECRET`                 | `string` | (required)                   | Secret key for signing and verifying magic-link session tokens.                                                               |
| `NITRO_MDOC_PRIVATE_API_KEY`                    | `string` | (required in production)     | Shared secret every `/api` request must send in the `x-api-key` header. Unset in development disables the check.              |
| `NITRO_MDOC_PRIVATE_CERTIFICATE_SECRET`         | `string` | (required for .p12)          | Passphrase for unlocking `static/certificate.p12`.                                                                            |
| `NITRO_MDOC_PRIVATE_DOCUMENT_BUCKET`            | `string` | (required in production)     | Bucket for generated documents (Cloudflare R2 or any S3-compatible service).                                                  |
| `NITRO_MDOC_PRIVATE_DOCUMENT_ENDPOINT`          | `string` | (required with bucket)       | S3 endpoint, e.g. `https://<account>.r2.cloudflarestorage.com` or `https://s3.<region>.amazonaws.com`.                        |
| `NITRO_MDOC_PRIVATE_DOCUMENT_REGION`            | `string` | `auto`                       | Bucket region (`auto` for R2).                                                                                                |
| `NITRO_MDOC_PRIVATE_DOCUMENT_ACCESS_KEY_ID`     | `string` | (required with bucket)       | Access key ID with read/write access to the bucket.                                                                           |
| `NITRO_MDOC_PRIVATE_DOCUMENT_SECRET_ACCESS_KEY` | `string` | (required with bucket)       | Secret access key.                                                                                                            |
| `NOTION_API_KEY`                                | `string` | (optional in dev)            | Notion integration secret key (required when `NODE_ENV=production`).                                                          |

### Storage Mounts

The service relies on two storage layers defined in `nitro.config.ts`:

- **`documents` storage**: Generated `.pdf` documents and `.png` thumbnails. In production it is an S3-compatible bucket (Cloudflare R2, AWS S3) configured through `NITRO_MDOC_PRIVATE_DOCUMENT_*` and mounted by `server/plugins/storage.ts`; startup fails if it is not configured. In development without those variables it falls back to `.data/documents/`. Move existing files with `bun run documents:migrate`.
- **`static/` (`fs` storage)**: Only the server signing certificate (`certificate.p12`). It is deliberately kept out of the bucket.
- **`.data/` (`data` storage)**: Stores the font cache (`.data/fonts/`), uploaded decor assets (`.data/decor-uploads/`), signing sessions (`.data/sign/`), and the local database mock (`.data/notion-mock.json`).

### Package Scripts

| Script                 | Command                                              | Description                                                                 |
| :--------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------- |
| `bun run dev`          | `nitro dev`                                          | Starts local development server with hot-reload at `http://localhost:3000`. |
| `bun run build`        | `nitro build`                                        | Compiles server output to `.output/server/index.mjs`.                       |
| `bun run start`        | `node --env-file=.env.prod .output/server/index.mjs` | Starts built production server using Node.js runtime.                       |
| `bun run preview`      | `nitro preview`                                      | Previews production build locally.                                          |
| `bun run lint`         | `eslint . --fix`                                     | Runs ESLint over project code.                                              |
| `bun run format`       | `prettier . --write`                                 | Formats codebase with Prettier.                                             |
| `bun run test:load`    | `k6 run tests/load.test.ts`                          | Runs k6 load tests against endpoints.                                       |
| `bun run clean`        | `nitro cleanup`                                      | Cleans up Nitro build artifacts.                                            |
| `bun run docker:build` | `docker build ...`                                   | Builds container image `mdoc:dev`.                                          |
| `bun run docker:start` | `docker run ...`                                     | Runs containerized server on port `3500`.                                   |

### Docker Deployment

Build and run using the optimized multi-stage `Dockerfile`:

```bash
# Build production Docker image
docker build --build-arg VERSION=0.3.12 --build-arg BUILD_TIME=$(date -u +'%Y-%m-%dT%H:%M:%SZ') -t mdoc:latest .

# Run container with persistent storage volumes
docker run -d \
  --name mdoc \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e NITRO_MDOC_PUBLIC_DOC_URL=https://doc.example.com \
  -e NITRO_MDOC_PRIVATE_JWT_SECRET="your-jwt-secret" \
  -e NITRO_MDOC_PRIVATE_CERTIFICATE_SECRET="your-p12-secret" \
  -e NITRO_MDOC_PRIVATE_API_KEY="your-api-key" \
  -e NITRO_MDOC_PRIVATE_DOCUMENT_BUCKET="mdoc-documents" \
  -e NITRO_MDOC_PRIVATE_DOCUMENT_ENDPOINT="https://<account>.r2.cloudflarestorage.com" \
  -e NITRO_MDOC_PRIVATE_DOCUMENT_REGION="auto" \
  -e NITRO_MDOC_PRIVATE_DOCUMENT_ACCESS_KEY_ID="..." \
  -e NITRO_MDOC_PRIVATE_DOCUMENT_SECRET_ACCESS_KEY="..." \
  -e NOTION_API_KEY="secret_..." \
  -e NOTION_DB_ID='{"document":"your-notion-db-id"}' \
  -v $(pwd)/static:/app/static \
  -v $(pwd)/.data:/app/.data \
  mdoc:latest
```

</details>

---

## License

Published under the [MIT License](https://github.com/Modest-Human-Brands/mdoc/blob/main/LICENSE).

<br>

<a href="https://github.com/Modest-Human-Brands/mdoc/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Modest-Human-Brands/mdoc" alt="Contributors" />
</a>
