# CLAUDE.md — FinOps Portal Engineering & MCP Handoff Guide

## Overview
FinOps Portal is a full-stack React 19 + TypeScript + Express + Vite application integrating:
- **Firebase Auth & Cloud Firestore** (`firebase-applet-config.json`, `firestoreDatabaseId`: `ai-studio-d8d5ffce-bbc7-40b4-8852-0781a0c18185`)
- **Gmail REST API v1** (client-side OAuth via `src/lib/googleAuth.ts`, mandatory confirmation modal in `src/context/GmailContext.tsx`)
- **Server-Side Gemini API** (`server.ts` using `@google/genai`: `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`, and `gemini-embedding-2`)
- **QuickBooks & Xero CSV Importer** (`src/lib/accountingCsv.ts` + `src/components/AccountingCsvImportView.tsx`)
- **Claude Code MCP Servers**:
  - Local Stdio MCP: `mcp/finops-mcp-server.mjs` (configured in `.mcp.json`)
  - Live HTTP MCP Endpoint: `POST /api/mcp` in `server.ts`

## Key Commands
- `npm run dev` — Starts Express + Vite middleware server on port `3000` (`tsx server.ts`)
- `npm run lint` — Runs TypeScript check (`tsc --noEmit`)
- `npm run build` — Builds frontend bundle into `dist/`
- `npm start` — Runs production Express server (`node server.ts`)
- `npx eslint firestore.rules` — Validates hardened Firestore security rules

## Architecture Rules & Guardrails
1. **Never expose `GEMINI_API_KEY` or call `@google/genai` from `src/`.** All Gemini chat and `gemini-embedding-2` calls belong in `server.ts`.
2. **Never store Gmail OAuth tokens in `localStorage` or `sessionStorage`.** Keep tokens strictly in memory (`src/lib/googleAuth.ts`).
3. **Keep `firebase-blueprint.json` and `firestore.rules` synchronized.** Every collection lives under `/users/{userId}/...` with `ownerId == request.auth.uid`, `email_verified == true`, bounded arrays, and `serverTimestamp()` integrity.
4. **Do not pass `temperature`, `topP`, `topK`, or `thinkingBudget` to Gemini 4 models.**
5. **CSV Imports** must sanitize document IDs (`^[a-zA-Z0-9_-]+$`) and keep batches `<= 50` rows.

## Connecting Claude Code via MCP
- **Local Repo (Full Build / Debug / Edit)**:
  Clone or export the workspace locally, open the directory, and run `claude`. Claude Code automatically reads `.mcp.json` and attaches `finops-portal`, or register manually:
  ```bash
  claude mcp add finops-portal -- node mcp/finops-mcp-server.mjs
  ```
- **Fina finance tools** (`mcp/fina-tools.mjs`, exposed as `fina_*`): accounts, cash position, transactions, cash-basis P&L, customers, invoices, AR aging, deposit-to-invoice matching (Hudson $5 fee aware), and write tools (create invoice, add customer, add transaction) that only run with `FINA_ALLOW_WRITES=1`. The server reads `FINA_API_KEY`, `FINA_PROFILE_ID` and `FINA_ALLOW_WRITES` from the project `.env`. Fina's API cannot update, mark paid or delete invoices, and has no bills/AP endpoints.
- **Remote HTTP MCP Inspection**:
  ```bash
  claude mcp add --transport http finops-portal <APP_URL>/api/mcp
  ```
