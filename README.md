# SocraticTrace

**Interactive Execution-Trace & Misconception Graph Debugger for Python Learners**

SocraticTrace helps learners understand *why* their code fails instead of handing them the answer. It combines live Python execution tracing (`sys.settrace`) with static AST analysis to surface misconceptions, loop stalls, and code smells as an interactive graph paired with a Socratic Q&A Probe Drawer.

---

## Live Demo

- **Frontend (Vercel):** https://socratic-trace.vercel.app
- **Backend API (Render):** https://socratic-trace.onrender.com
- **API Docs (Swagger):** https://socratic-trace.onrender.com/docs
- **GitHub Repository:** https://github.com/coder1397924/Socratic-Trace

---

## Key Features

- **Dual Analysis Engine**
  - **Execution Tracing (`sys.settrace`):** Captures runtime state transitions, loop stalls, infinite loops, and unreachable code with connected control-flow edges.
  - **Static AST Analysis:** Flags independent code smells and redundancies (e.g., unused imports, self-assignments, redundant boolean checks, unreachable statements) as clean standalone nodes.
- **Interactive Misconception Graph (React Flow):** Filter findings by **All**, **Probes**, and **Errors**, pan/zoom across nodes, and click any node to inspect its line and state.
- **Socratic Probe Drawer:** Prompts learners to form and submit a hypothesis before checking their understanding, keeping the focus on reasoning over rote fixes.
- **Dry-Run Verification Gate:** Encourages learners to trace state manually before running checks.
- **Monaco Code Editor:** Full Python syntax highlighting with sample presets (`Binary Search Pointer Stall`, `Built-in Type Shadowing`, `Strict Redundancy Check`, `Restricted Import (os)`).
- **Multi-Session Trace Management:** Use the `+` button under **TRACES** to create, switch between, and delete custom trace sessions persisted in `localStorage`.
- **Responsive Design:** Dark-theme UI (`#0B0B0E` canvas, `#111114` surfaces, `#FF6A3D` accents) with side-by-side split panes on desktop and a full-height (`h-[100dvh]`) `Code` | `Graph` tab switcher on mobile and tablet.

---

## Tech Stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Monaco Editor, React Flow
- **Backend:** Python, FastAPI, Uvicorn, `sys.settrace`, `ast`
- **Hosting & CI/CD:**
  - Frontend auto-deployed via **Vercel** (`Root Directory: frontend`)
  - Backend auto-deployed via **Render**

---

## Architecture Overview

```
socratic-trace/
├── backend/
│   └── main.py              # FastAPI server, CORS config, /health & /api/trace endpoints
└── frontend/
    ├── app/
    │   ├── layout.tsx       # Root layout & responsive viewport config
    │   └── page.tsx         # Main workspace (desktop split-pane & mobile tabs)
    ├── components/
    │   ├── layout/
    │   │   └── session-sidebar.tsx
    │   └── workspace/
    │       └── misconception-graph-pane.tsx
    └── lib/
        ├── trace-api.ts     # API client reading NEXT_PUBLIC_API_URL
        └── trace-types.ts   # Shared TypeScript interfaces
```

---

## Local Setup

### 1. Clone the repository
```bash
git clone https://github.com/coder1397924/Socratic-Trace.git
cd Socratic-Trace
```

### 2. Run the FastAPI Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
Backend will be available at `http://localhost:8000` (Swagger UI at `http://localhost:8000/docs`).

### 3. Run the Next.js Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend will be available at `http://localhost:3000`.

### Environment Variables

In `frontend/.env.local` (or Vercel Project Settings):
```env
NEXT_PUBLIC_API_URL=https://socratic-trace.onrender.com
```
*(Use `http://localhost:8000` for local backend development. No trailing slash.)*

---

## API Reference

- `GET /health` — Health check endpoint returning `{"status": "ok"}`.
- `POST /api/trace` — Accepts Python source code and returns the execution/static analysis graph.

**Request Body:**
```json
{
  "code": "def example():\n    return 1",
  "language": "python"
}
```

**Response Schema:**
```json
{
  "trace_id": "string",
  "status": "ok",
  "language": "python",
  "nodes": [],
  "edges": []
}
```

---

## Notes on Graph Edges

- **Execution-traced presets** (e.g., *Binary Search Pointer Stall*) display directed edges connecting runtime state transitions (`enter loop`, `state repeats`, `never reached`).
- **Static analysis presets** (e.g., *Strict Redundancy Check*) intentionally render standalone nodes with zero edges because AST findings are independent checks rather than sequential execution steps.
