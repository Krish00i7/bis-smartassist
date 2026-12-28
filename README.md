# BIS SmartAssist

**Standards. Certification. Intelligence.**

An independent, multilingual educational assistant for Indian Standards, BIS certification guidance and BIS services. BIS SmartAssist is an academic project by **Krishnakumar M**.

**Live application:** https://bissmartassist.vercel.app/  
**Source code:** https://github.com/Krish00i7/bis-smartassist

> BIS SmartAssist is an independent academic project. It is not affiliated with, endorsed by, or an official service of the Bureau of Indian Standards (BIS). It provides educational information, not legal advice or official certification decisions.

---

## Overview

BIS SmartAssist brings several connected tools into one workspace:

- a multilingual AI assistant grounded in original educational guides, permission-approved sources and verified catalogue records;
- a limited standards catalogue with search, saved records and side-by-side comparison;
- a rule-based certification guidance wizard with saved sessions and checklists;
- industry guides and an official BIS services directory.

Every module shows its data status and limits. The assistant refuses to invent requirements when its sources do not contain an answer, and catalogue or guidance results never decide mandatory applicability, fees or timelines.

## Problem statement and objectives

Information about Indian Standards, BIS certification schemes and services is spread across long official pages, scheme documents and notices. It is often technical, and language can be a barrier. A general-purpose AI assistant can also produce confident but unsupported answers about standards, fees or legal duties.

BIS SmartAssist aims to:

1. Give clear, source-grounded answers in English and 11 Indian languages, with citations beside factual claims.
2. Keep a limited, verifiable standards catalogue instead of pretending to be the complete BIS database.
3. Offer deterministic, rule-based guidance for common certification routes and make its limits explicit.
4. Preserve source attribution and distinguish original educational guides from official website content.
5. Keep administrative ingestion controlled: only explicitly approved public pages, with recorded human verification of permission evidence, are fetched.
6. Keep private credentials and restricted material out of the browser and source repository.

## Key features

- **Accounts and access control:** Email/password accounts through Supabase Auth. Profile roles are read from `public.profiles` under Row Level Security. Admin pages and Edge Function actions check the role on the server.
- **AI Assistant:** Conversational answers in English, Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia and Urdu. Answers use retrieved passages and verified catalogue metadata only, show numbered citations, and add a fixed server-side disclaimer in the answer language. The assistant returns a clear insufficient-knowledge response when sources do not cover the question.
- **Standards Search:** Searches the limited published catalogue by IS number, title, category or keyword across eight categories: Electronics & IT, Construction & Materials, Food Products, Electrical Equipment, Consumer Products, Jewellery, Industrial Equipment and Safety Products. Records can be saved and up to three can be compared on metadata alone.
- **Certification Guidance:** A rule-based wizard covering Product Certification (ISI Mark), the Compulsory Registration Scheme (CRS), Hallmarking and limited Foreign Manufacturers Certification Scheme (FMCS) guidance. It shows potential routes, catalogue records to review, general steps, preparation checklists and official links. It does not decide compliance, fees, timelines or mandatory applicability. Sessions and checklist progress can be saved.
- **Industry Guides:** Six broad industry views (Electronics & IT, Construction & Materials, Food Products, Electrical Equipment, Consumer Products, and Jewellery & Precious Metals) with live catalogue matches, potential routes, preparation steps and official BIS links.
- **BIS Services:** A directory of official BIS services and portals with preparation links. BIS SmartAssist does not submit applications or complaints.
- **Global appearance:** Light, Dark and System themes cover every page, with a shared navy-blue visual identity. The choice is saved in `localStorage`, defaults to the device appearance, follows OS changes in System mode, and is applied before first paint to avoid theme flashes. A compact toggle is available in the shared headers and navigation, and Profile & Settings includes a full Appearance control.
- **Admin — Standards Catalogue:** Create, edit, verify, publish, archive and delete catalogue records. RLS allows authenticated users to read published rows and administrators to manage all rows.
- **Admin — Knowledge Base:** Manage approved sources and paths, record and verify public-access, collection and AI-processing evidence, run manual ingestion, inspect documents and safe errors, and start embedding batches. Write and ingestion actions are protected by explicit feature flags.
- **Security controls:** Row Level Security, server-side token and admin-role checks, CORS allowlists, request limits, safe error responses, constant-time worker-secret comparison, server-only credentials, and path/redirect/DNS/SSRF checks in the ingestion worker.
- **Accessibility & responsive layout:** Mobile navigation uses a shared drawer for both the standard pages and the AI Assistant, with 44px touch targets, focus handling, Escape support and scroll locking. Navigation and appearance tests run at mobile widths from 320px to 430px.

## Technology stack

### Frontend
- React 19 and TypeScript
- Vite 8
- Tailwind CSS 4 with semantic theme CSS variables (light and dark)
- React Router 7
- `@supabase/supabase-js`
- Lucide icons and Fontsource variable fonts

### Backend and data
- Supabase Postgres with Row Level Security
- Supabase Auth (email/password accounts)
- Supabase Edge Functions (Deno/TypeScript)
- `pgvector` for 768-dimension embeddings
- Google Gemini REST API for embeddings (`gemini-embedding-001` by default) and answer generation (`gemini-3.5-flash-lite` by default)
- No separate application server

### Testing and deployment
- Node.js built-in test runner (`node --test`)
- TypeScript checks for the frontend and each Edge Function
- Vercel hosting with GitHub integration for the primary live deployment
- Freebuff Sites kept as a fallback deployment
- Supabase (Postgres, Auth and Edge Functions) as the existing backend
- `vercel.json` includes the SPA rewrite for Vercel hosting
- `supabase/config.toml` configures the Edge Function gateway

## System architecture

```text
Browser (React + TypeScript SPA)
  |
  |-- Supabase Auth -------------------> JWT / user session
  |
  |-- PostgREST + RLS -----------------> profiles, conversations, messages,
  |                                      standards_catalogue, guidance_sessions
  |
  |-- POST /functions/v1/kb-chat ------> kb-chat Edge Function
  |                                        |-- verifies user token in code
  |                                        |-- local intent handling
  |                                        |-- Gemini query embedding
  |                                        |-- pgvector search RPC
  |                                        |-- Gemini grounded answer
  |                                        +-- saves messages via atomic RPC
  |
  +-- POST /functions/v1/kb-admin -----> kb-admin Edge Function
                                           |-- verifies user token + profiles.role = admin
                                           |-- CORS allowlist and strict payload validation
                                           |-- sources, paths, evidence, runs, catalogue-support actions
                                           +-- dispatches kb-ingest / kb-embed with worker secret

Server-to-server Edge Functions:
  kb-ingest  <-- x-kb-worker-secret --  admin dispatch
    fetches only approved www.bis.gov.in HTML paths (robots.txt, DNS/SSRF and
    redirect checks, pinned HTTPS), extracts text, chunks, stores versions,
    preserves last good version on a failed refresh, records safe errors

  kb-embed   <-- x-kb-worker-secret --  admin dispatch / guide import script
    reads pending chunks and stores Gemini embeddings through a service-role RPC
```

### Database objects

The migrations under `supabase/migrations/` create and extend:

- `profiles`, `conversations`, `messages` — account and chat data (baseline in `20261218000000_base_app_schema.sql`);
- `kb_sources`, `kb_source_paths`, `kb_ingestion_runs`, `kb_documents`, `kb_document_versions`, `kb_chunks`, `kb_audit_log` — knowledge pipeline;
- `standards_catalogue` — published/verified standards metadata;
- `guidance_sessions` — saved wizard results and checklist progress;
- service-role-only RPC functions for atomic chat history, vector search, embedding updates, guide import and admin writes.

All knowledge tables are default-deny for browser roles. The Edge Functions use the service-role key only on the server after authentication and validation.

### RAG workflow

1. The browser sends the question, selected language and optional conversation/standard id to `kb-chat` with the user's access token.
2. `kb-chat` validates the token, body and language, and handles simple greetings or clearly out-of-scope chat with local rules.
3. The question is normalized. Lightweight multilingual topic rules add English expansion terms and can limit retrieval to matching original guide paths. No extra model call is used for this step.
4. The Gemini embedding model embeds the query as a 768-dimension vector.
5. The `kb_vector_search_v1` RPC runs cosine similarity search over embedded chunks for the latest document versions. Only approved real sources, approved original guides and (when explicitly enabled) labelled synthetic test documents are candidates.
6. If a catalogue record is selected, its verified metadata is included as a separate guarded source block.
7. Retrieved chunks from each document are grouped into numbered sources. A strict system instruction tells the model to use only those sources, cite factual claims with source numbers, never invent requirements or fees, and return the `INSUFFICIENT_KNOWLEDGE` sentinel when the sources do not answer the question.
8. The server checks the sentinel, removes stray model tags and model-written disclaimer blocks, strips citations from non-factual closing text, removes uncited regulatory sentences and stray characters from unrelated scripts, builds the citation list from the source numbers used, and appends one fixed disclaimer footer in the answer language with no citation markers.
9. The question and answer are saved atomically through the `kb_chat_append_messages_v1` RPC and returned to the browser with citations.

### Knowledge ingestion and embeddings

- Source paths must be canonical paths on `https://www.bis.gov.in`, approved by an admin, and have verified public-access, collection-permission and AI-processing evidence. A basis or reference string alone is not permission.
- The ingestion worker checks `robots.txt`, resolves DNS and blocks private/internal addresses, validates redirects, uses a pinned HTTPS connection, accepts HTML only (no PDFs or Indian Standard full text), extracts cleaned text, chunks it deterministically, and stores versioned text and safe error records.
- A failed refresh of a document with stored content keeps the last successful version and status, and records the failure separately in `last_refresh_failed_at` and `last_refresh_error_code`.
- `kb-embed` embeds pending chunks with Gemini and stores the 768-dimension vectors in `pgvector`.
- `KB_INGEST_ENABLED` defaults to false and gates live ingestion. The repository includes no collected BIS pages, embeddings or permission correspondence. A deployment must establish its own approved sources and evidence before enabling ingestion.

## Project directory structure

```text
.
├── content/
│   └── original-guides.json          # Original BIS SmartAssist educational guides
├── public/
│   └── favicon.svg
├── scripts/
│   ├── build-function-bundles.mjs    # Builds single-file deployment bundles (ignored output)
│   └── import-original-guides.mjs    # Imports original guides and optionally triggers embeddings
├── src/
│   ├── components/
│   │   ├── assistant/                # Chat message, history and sources panels
│   │   ├── auth/                     # Route guards and sign-out
│   │   ├── brand/                    # Logo
│   │   ├── knowledge/                # Knowledge base admin panels
│   │   ├── landing/                  # Landing preview
│   │   ├── layout/                   # App shell, sidebar, topbar and navigation
│   │   ├── standards/                # Standard card
│   │   └── ui/                       # Shared buttons, cards, fields, notices and tabs
│   ├── context/                      # Auth and application state
│   ├── data/                         # Services, industries, languages, notices, prompts
│   ├── hooks/                        # Published standards and logout hooks
│   ├── lib/                          # Auth, chat, guidance, catalogue, knowledge and Supabase clients
│   ├── pages/                        # Landing, auth, dashboard, assistant, standards,
│   │                                 # certification, compare, guides, services, admin, settings
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   └── types.ts
├── supabase/
│   ├── config.toml                   # Edge Function gateway configuration
│   ├── functions/
│   │   ├── _shared/gemini.ts         # Shared Gemini REST client
│   │   ├── kb-admin/                 # Admin API, validation, operations, Supabase store, tests
│   │   ├── kb-chat/                  # Chat handler, RAG, retrieval, intents, Supabase store, tests
│   │   ├── kb-embed/                 # Embedding worker, handler, Supabase store, tests
│   │   └── kb-ingest/                # Worker, extraction, chunking, robots, safe fetch, tests
│   ├── migrations/                   # Ordered SQL migrations (baseline + feature migrations)
│   └── rollback/                     # Rollback SQL for selected migrations
├── tests/                            # Guidance, industry/services, branding, theme and navigation tests
├── .env.example                      # Placeholder environment variables
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
└── vercel.json                       # Vercel SPA rewrite
```

## Local installation and setup

### Prerequisites

- Node.js 22 or newer and npm
- A Supabase project (for Auth, Postgres and Edge Functions)
- The Supabase CLI for deploying functions and applying migrations
- A Google Gemini API key for embeddings and chat answers

### 1. Install frontend dependencies

```bash
npm ci
cp .env.example .env.local
```

Fill in only the public frontend values in `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
```

Never put a service-role key, Gemini key or worker secret in a `VITE_` variable.

Start the development server:

```bash
npm run dev
```

The Vite server listens on port `3001`.

### 2. Apply the database schema

Link the Supabase CLI to your own project and apply the migrations in filename order:

```bash
supabase link --project-ref your-project-ref
supabase db push
```

The baseline migration creates `profiles`, `conversations` and `messages`, the signup profile trigger and the ownership RLS policies. Later migrations add the knowledge tables, the atomic admin write RPCs, `pgvector`, catalogue, guidance sessions and refresh-failure fields. The `vector` extension is enabled in the `extensions` schema; `pgcrypto` must also be available there for original guide import.

Before applying migrations to a real project, you can validate the full migration chain on a local disposable PostgreSQL database:

```bash
npm run validate:migrations
```

This script runs in memory through PGlite with the `vector` and `pgcrypto` extensions. It creates a minimal Supabase-like base (the `auth` schema, `auth.uid()`, roles and the `extensions` schema), applies every migration in filename order, re-runs the baseline, and checks the main RLS policies, constraints, RPCs, guide import, embeddings, vector search and chat message ordering. It uses no hosted database, network or paid service. Because PGlite has one connection, the dblink concurrency checks are not part of this script.

To make an account an administrator, register normally, then set its role from a trusted server/SQL session:

```sql
update public.profiles set role = 'admin' where id = '<your-user-uuid>';
```

Do not add a client-side role update path.

### 3. Set Edge Function secrets and deploy

Set these secrets in the Supabase project (never commit real values):

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Project URL (available to deployed functions) |
| `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY` | Public key used to verify user tokens |
| `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` | Server-only database key |
| `GEMINI_API_KEY` | Gemini API key for embeddings and answers |
| `KB_WORKER_SECRET` | Long random shared secret for server-to-server calls |
| `KB_ALLOWED_ORIGINS` | Comma-separated browser origins, e.g. `http://localhost:3001` |
| `KB_USER_AGENT` | Polite ingestion user agent with a contact URL |
| `KB_ADMIN_WRITE_ENABLED` | `true` to allow admin write actions |
| `KB_INGEST_ENABLED` | `true` only for approved manual ingestion batches; default `false` |
| `KB_CHAT_INCLUDE_SYNTHETIC` | `true` only for test documents; default `false` |

Deploy the four functions from the source directories:

```bash
supabase functions deploy kb-admin kb-chat kb-ingest kb-embed
```

`supabase/config.toml` sets `verify_jwt = false` at the gateway because each function performs its own token/secret check. Do not remove those in-function checks. `npm run build:functions` can also produce single-file bundles for dashboard deployment; generated bundles are ignored by Git.

### 4. Seed the original guides

The eight original educational guides live in `content/original-guides.json`. Import them with the service-role key from a trusted local shell:

```bash
SUPABASE_URL=https://your-project-ref.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key \
KB_WORKER_SECRET=your-worker-secret \
npm run import:guides
```

If `KB_WORKER_SECRET` is omitted, the script imports the guides without embeddings; an administrator can start embedding from the Knowledge Base admin page.

### 5. Configure the frontend origins and features

- Add your local origin and deployed origin to Supabase Auth redirect URLs and to `KB_ALLOWED_ORIGINS`.
- Keep `KB_INGEST_ENABLED=false` until an administrator has created a source, added approved paths, and recorded and verified the required permission evidence for each path.
- Keep `KB_CHAT_INCLUDE_SYNTHETIC=false` in normal use.
- The repository does not include collected BIS page content, embeddings, database dumps or private permission records.

## Environment variables

All example values are placeholders in [`.env.example`](.env.example).

### Frontend (bundled into browser code)

| Variable | Example placeholder | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://your-project-ref.supabase.co` | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `your-supabase-publishable-or-anon-key` | Public publishable/anon key only |

### Supabase Edge Functions (server-side secrets)

| Variable | Example placeholder | Notes |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | `your-supabase-service-role-key` | Never expose to browser or logs |
| `GEMINI_API_KEY` | `your-gemini-api-key` | Used only by `kb-chat` and `kb-embed` |
| `KB_WORKER_SECRET` | `generate-a-long-random-secret` | Shared by `kb-admin`, `kb-ingest`, `kb-embed` |
| `KB_USER_AGENT` | `BISSmartAssistBot/1.0 (+https://your-domain.example)` | Use a real contact URL for a deployment |
| `KB_ALLOWED_ORIGINS` | `http://localhost:3001` | Comma-separated exact origins |
| `KB_ADMIN_WRITE_ENABLED` | `false` | Set `true` only when admin writes are approved |
| `KB_INGEST_ENABLED` | `false` | Gates live ingestion and manual run dispatch |
| `KB_CHAT_INCLUDE_SYNTHETIC` | `false` | Excludes labelled synthetic test documents from chat |

Optional tuning variables are documented in `.env.example`.

## Testing

Run the checks from the project root:

```bash
# TypeScript checks
npm run typecheck
npm run typecheck:kb-chat
npm run typecheck:kb-ingest
npm run typecheck:kb-admin
npm run typecheck:kb-embed

# Unit tests (mocked/in-memory; no live services)
npm run test:guidance   # includes theme preference and mobile navigation regression tests
npm run test:kb-chat
npm run test:kb-ingest
npm run test:kb-admin
npm run test:kb-embed

# Migration validation on an isolated in-memory PostgreSQL database
npm run validate:migrations

# Production frontend build
npm run build
```

The tests use in-memory stores and mocked fetch/Gemini responses. They do not call BIS, Supabase or Gemini. There are no tests that require real credentials.

## Live application

The primary live deployment is available at:

**https://bissmartassist.vercel.app/**

The Freebuff Sites deployment remains available as a fallback environment:

**https://bissmartassist.freebuff.site**

Both deployments use the existing Supabase backend. Deployment secrets are not included in this repository.

## Deployment

- **Hosting:** The primary site is hosted on Vercel.
- **GitHub integration:** The Vercel project is connected to the `Krish00i7/bis-smartassist` GitHub repository. Updates pushed to `main` are deployed to production.
- **Frontend build:** Vercel builds the Vite frontend with `npm run build` and serves the `dist` output. `vercel.json` rewrites all routes to `index.html` so client-side routes work on refresh and direct links.
- **Backend:** The deployed frontend connects to the existing Supabase backend for Postgres with Row Level Security, Supabase Auth and the four Edge Functions. No separate application server is used.
- **Frontend environment variables:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project settings. Never add service-role keys, Gemini keys or worker secrets to `VITE_` variables.
- **Fallback:** The Freebuff Sites deployment is preserved as a fallback environment.

## Independent academic project and responsible use

- BIS SmartAssist is an **independent academic project** created by **Krishnakumar M**. It is **not affiliated with or endorsed by the Bureau of Indian Standards (BIS)**.
- The standards catalogue is a **limited verified subset**, not the complete BIS database. Catalogue publication only shows visibility in this application; always open the official BIS link for the full standard, amendments and current lifecycle status.
- Certification guidance and industry guides are **educational**, do not decide legal compliance or mandatory applicability, and do not state fees or timelines. Check current Quality Control Orders, notifications, scheme pages and official BIS contacts before acting.
- The AI Assistant answers only from its configured knowledge sources. It can be incomplete or wrong; verify important facts on official BIS pages.
- BIS website content is included only when the deployment operator has recorded and verified the required permission evidence. No official BIS content, collected pages, embeddings or private permission records are shipped in this repository.
- Do not commit `.env.local`, `.env` files, API keys, service-role keys, worker secrets, database dumps, personal data, screenshots or internal logs.

## Developer attribution

**Krishnakumar M**  
GitHub: [Krish00i7](https://github.com/Krish00i7)
