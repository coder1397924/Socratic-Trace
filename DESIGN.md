# SocraticTrace — Design System & Layout Specification

> Derived from `/references` (`style-ref.png`, `bento-prompt.txt`, `sidebar-prompt.txt`, `workspace-prompt.txt`).  
> This document is the single source of truth for SocraticTrace's dark-mode visual language, spacing, component states, and 3-pane split-screen architecture.

---

## 1. Visual Identity & Color Palette

SocraticTrace uses a high-contrast, low-glare dark-mode palette designed for prolonged code inspection, graph exploration, and Socratic reasoning traces.

### Core Tokens

| Token | Value | CSS Variable | Usage |
| :--- | :--- | :--- | :--- |
| **Background (Canvas)** | `#09090B` | `--bg` | App shell background, Monaco editor gutter/canvas, React Flow canvas |
| **Surface (Elevated)** | `#111114` | `--surface` | Sidebar, panel headers, cards, Dry-Run Gate modal, node backgrounds, dropdowns |
| **Surface Hover / Subtle** | `color-mix(in srgb, #FAFAFA 4%, #111114)` | `--surface-hover` | Hovered sidebar items, table/list row hover, secondary button hover |
| **Text (Primary)** | `#FAFAFA` | `--text` | Primary headings, active labels, code/graph node titles, primary body |
| **Text (Muted)** | `color-mix(in srgb, #FAFAFA 58%, transparent)` | `--muted` | Secondary descriptions, timestamps, metadata, inactive nav icons |
| **Text (Subtle)** | `color-mix(in srgb, #FAFAFA 38%, transparent)` | `--subtle` | Placeholders, disabled labels, keyboard shortcut hints |
| **Accent (Primary)** | `#FF6A3D` | `--accent` | Primary CTAs, active nav indicator, live trace pulse, misconception highlight, focus ring |
| **Accent (Soft Fill)** | `color-mix(in srgb, #FF6A3D 14%, transparent)` | `--accent-soft` | Active badges, icon containers, selected graph node glow, Dry-Run status pill |
| **Accent (Border Glow)** | `color-mix(in srgb, #FF6A3D 75%, transparent)` | `--accent-glow` | Focused inputs, active Dry-Run Gate border, spotlight card border |

### Semantic Status Tokens

| State | Color | Soft Fill | Usage |
| :--- | :--- | :--- | :--- |
| **Success / Verified** | `#22C55E` | `rgba(34, 197, 94, 0.14)` | Dry-Run Gate passed, resolved misconception node |
| **Warning / Probe** | `#F59E0B` | `rgba(245, 158, 11, 0.14)` | Unverified assumption, partial trace match |
| **Error / Misconception** | `#EF4444` | `rgba(239, 68, 68, 0.14)` | Critical misconception edge, syntax/API failure, blocked gate |
| **Info / Neutral** | `#3B82F6` | `rgba(59, 130, 246, 0.14)` | Informational trace annotation |

---

## 2. 1px Hairline Border System

Inspired by `style-ref.png` and `workspace-prompt.txt`, structural separation relies on crisp **1px hairline borders** rather than heavy drop shadows.

- **Subtle Divider (`--line`)**: `1px solid color-mix(in srgb, #FAFAFA 10%, transparent)`
  - Used for internal section dividers, panel header bottom borders, and subtle grid lines.
- **Interactive / Structural Border (`--line2`)**: `1px solid color-mix(in srgb, #FAFAFA 16%, transparent)`
  - Used for pane boundaries (`border-r`, `border-b`), cards, modal containers, inputs, and React Flow nodes.
- **Active / Focus Border**: `1px solid #FF6A3D` (or `--accent-glow`)
  - Used on focused inputs, active `ResizableHandle` drag state, and selected graph nodes.
- **Resizable Panel Handles**:
  - `1px` (`w-px` horizontal / `h-px` vertical) track using `--line2`, expanding hit-target to `8px` via pseudo-element (`after:w-2` / `after:h-2`).
  - Optional centered `GripVertical` pill (`12px × 16px`, `rounded-sm`, `1px` border `--line2`, `--surface` background).

---

## 3. Typography

- **Display / Headings**: `"Bricolage Grotesque", system-ui, sans-serif`
  - Weights: `600` (SemiBold) for pane titles, modal headers, and section headings.
  - Tracking: `-0.02em` for component/panel titles; `-0.04em` for hero display text.
- **Body / UI Chrome**: `var(--font-inter, "Inter"), system-ui, sans-serif`
  - Base size: `14px` (`0.875rem`), compact UI labels: `12px–13px` (`0.75rem–0.8125rem`).
  - Tabular numerals (`font-variant-numeric: tabular-nums`) on all metrics, line numbers, latencies, and trace counts.
- **Code & Trace Telemetry**: `var(--font-jetbrains-mono, "JetBrains Mono"), monospace`
  - Used inside Monaco Editor, inline code chips, trace IDs, and Dry-Run Gate payloads.

---

## 4. 4px / 8px Spacing Grid & Radii

All layout spacing, padding, gaps, and component dimensions snap strictly to a **4px / 8px grid**:

| Step | Value | Common Usage |
| :--- | :--- | :--- |
| `space-1` | `4px` (`0.25rem`) | Icon-to-badge micro gaps, tight list item gaps (`gap-1`) |
| `space-2` | `8px` (`0.5rem`) | Standard control padding, icon-to-label gap (`gap-2`), compact toolbar padding |
| `space-3` | `12px` (`0.75rem`) | Input horizontal padding, card/node compact padding, section gap |
| `space-4` | `16px` (`1rem`) | Panel body padding, modal section spacing, form field stack gap |
| `space-5` | `20px` (`1.25rem`) | Card/tile internal padding |
| `space-6` | `24px` (`1.5rem`) | Modal padding, major layout section spacing |
| `space-8` | `32px` (`2rem`) | Standard nav item height (`h-8`), compact button height (`h-8`) |
| `space-12` | `48px` (`3rem`) | Collapsed sidebar width (`48px` / `3rem`), top workspace header height (`48px`–`56px`) |

### Border Radii

- **Compact Controls / Nav Items / Inputs**: `6px` (`rounded-md`) or `8px` (`rounded-lg`)
- **Graph Nodes / Cards**: `12px` (`rounded-xl`)
- **Modals / Bento Tiles**: `16px`–`20px`
- **Status Pills / Eyebrows / Live Dots**: `9999px` (`rounded-full`)

---

## 5. 3-Pane Split-Screen Layout Architecture

SocraticTrace uses a full-viewport (`100vw × 100vh`, `overflow-hidden`) 3-pane workspace built on `framer-motion` (sidebar) and `react-resizable-panels` (main workspace).

```text
+--------+-----------------------------------+-----------------------------------+
|        |  [Header: Trace Title | Actions | Dry-Run Gate CTA]                   |
|        +-----------------------------------+-----------------------------------+
|  Left  |                                   |                                   |
|  Side  |        Pane 2:                    |        Pane 3:                    |
|  bar   |        Monaco Editor              |        React Flow                 |
|        |        (Code & Trace Input)       |        Misconception Graph        |
| (48px  |                                   |                                   |
|  <->   |  - Line numbers & annotations     |  - Interactive nodes & edges      |
| 240px) |  - Misconception inline markers   |  - Minimap & zoom controls        |
|        |  - Language / sample selector     |  - Node inspector / probe drawer  |
+--------+-----------------------------------+-----------------------------------+
                                   |
                    [Dry-Run Gate Modal (Overlay)]
```

### Pane 1: Collapsible Left Sidebar
- **Dimensions**: `48px` (`3rem`) collapsed ↔ `240px` (`15rem`) expanded.
- **Behavior**: Hover-to-expand or explicit pin/collapse toggle button; animated via Framer Motion (`type: "tween"`, `ease: "easeOut"`, `duration: 0.2`), respecting `prefers-reduced-motion`.
- **Structure**:
  1. **Header (`48px`–`54px`, `border-b`)**: SocraticTrace workspace/project switcher dropdown.
  2. **Navigation (`ScrollArea`, `p-2`, `gap-1`)**:
     - Primary views: Workspace, Trace History, Misconception Library, Analytics.
     - Active item styling: `bg-[#FAFAFA]/[0.06] text-[#FAFAFA]` with a `2px` `#FF6A3D` left accent bar or `#FF6A3D` icon tint.
     - Logical groups separated by `1px` `Separator` (`--line`).
  3. **Footer (`p-2`, `border-t`)**: Settings link + User/Session dropdown.

### Pane 2: Monaco Editor (Main Workspace — Left Split)
- **Container**: `ResizablePanel` (`defaultSize={48}`, `minSize={30}`, `border="right"`).
- **Header (`48px`, `border-b`, `px-4`)**: File/trace selector, language badge (`JetBrains Mono`), and quick-action buttons (`Format`, `Clear`, `Load Example`).
- **Editor Surface**: Custom Monaco theme matching `#09090B` background, `#111114` gutter/current-line highlight, `#FAFAFA` foreground, `#FF6A3D` cursor/selection highlight, and `JetBrains Mono` font.
- **Inline Misconception Markers**: Squiggly/gutter indicators in `#FF6A3D` or `#EF4444` synced with selected nodes in Pane 3.

### Pane 3: React Flow Misconception Graph (Main Workspace — Right Split)
- **Container**: `ResizablePanel` (`defaultSize={52}`, `minSize={30}`).
- **Header (`48px`, `border-b`, `px-4`)**: Graph filter pills (`All`, `Active`, `Resolved`), layout reset, and `Run Dry-Run Gate` primary `#FF6A3D` CTA.
- **Canvas**: `#09090B` background with subtle `1px` dot grid (`--line2`).
- **Nodes**: `#111114` surface, `1px` `--line2` border (`12px` radius), `#FF6A3D` border + soft glow when selected or active.
- **Edges**: Animated dashed flow (`--accent`) for active misconception causal paths; muted `--line2` for resolved/inactive paths.
- **Controls**: Bottom-left zoom/fit controls (`#111114`, `1px` `--line2` border); bottom-right compact minimap.

### Responsive Behavior
- **Desktop (`>= 1024px`)**: Horizontal split (`Monaco Editor | React Flow Graph`) beside collapsible sidebar.
- **Tablet / Narrow (`< 1024px`)**: Main workspace switches `ResizablePanelGroup` direction from `horizontal` to `vertical` (`Monaco Editor` top, `React Flow Graph` bottom).

---

## 6. Dry-Run Gate Modal

A centered modal overlay (`backdrop-blur-sm bg-[#09090B]/80`) that gates trace execution or Socratic probe dispatch until pre-flight checks pass.

- **Container**: `#111114` surface, `1px solid --line2` border, `16px` radius, `max-w-[560px]`, `p-6`.
- **Sections**:
  1. **Header**: Eyebrow pill with pulsing `#FF6A3D` dot (`PRE-FLIGHT GATE`), `Bricolage Grotesque` title, close button.
  2. **Validation Checklist**: 1px-bordered rows (`rounded-lg`, `p-3`) showing check status (Syntax Valid, Misconception Anchors Linked, Token/Rate Budget OK) with `#22C55E` / `#F59E0B` / `#EF4444` icons.
  3. **Probe / Override Input**: Optional dry-run parameter or Socratic prompt override field.
  4. **Footer (`border-t`, `pt-4`, `gap-2`)**: Ghost `Cancel` button + Primary `#FF6A3D` `Confirm & Execute` button (disabled until required checks pass).

---

## 7. Consistent Form & Input States

All inputs, textareas, selects, and prompt fields share a unified state contract:

| State | Background | Border (`1px`) | Text / Ring |
| :--- | :--- | :--- | :--- |
| **Default** | `color-mix(in srgb, #FAFAFA 4%, #111114)` | `--line2` (`16% #FAFAFA`) | `#FAFAFA` text, `--subtle` placeholder |
| **Hover** | `color-mix(in srgb, #FAFAFA 6%, #111114)` | `color-mix(in srgb, #FAFAFA 28%, transparent)` | Smooth `150ms` transition |
| **Focus (`:focus-visible`)** | `#111114` | `#FF6A3D` | `0 0 0 3px color-mix(in srgb, #FF6A3D 18%, transparent)` |
| **Disabled** | `color-mix(in srgb, #FAFAFA 2%, #09090B)` | `--line` (`10% #FAFAFA`) | `opacity-50`, `cursor-not-allowed` |
| **Error / Invalid** | `rgba(239, 68, 68, 0.06)` | `#EF4444` | `0 0 0 3px rgba(239, 68, 68, 0.16)` + inline `12px` `#EF4444` helper text |
| **Read-Only** | `#09090B` | `--line` (`10% #FAFAFA`) | `JetBrains Mono` when displaying trace IDs/hashes |

---

## 8. Explicit Empty, Loading & Error States

Every data-driven region in SocraticTrace must implement explicit Empty, Loading, and Error states—never blank containers.

### Left Sidebar (Trace History)
- **Loading**: 5× `Skeleton` rows (`h-8 rounded-md`, `--line` shimmer) matching nav item height.
- **Empty**: Compact dashed `1px` `--line2` box (`p-3 rounded-lg`) with `FileCode2` icon, `"No saved traces yet"`, and a `+ New Trace` button.
- **Error**: Inline `#EF4444` tinted banner (`p-2 rounded-md`) with `"Failed to load traces"` and a `Retry` ghost button.

### Monaco Editor (Pane 2)
- **Loading**: Centered `#111114` card over `#09090B` canvas with spinner + `"Initializing editor..."` in `13px` `--muted`.
- **Empty**: Subtle centered overlay prompt when buffer is empty: `"Paste student code or load a sample trace to begin"` + `Load Sample` (`#FF6A3D` soft button).
- **Error**: Top `1px`-bordered `#EF4444` diagnostic bar (`px-4 py-2`) showing parse/analysis error message and `Jump to Line` / `Dismiss` actions.

### React Flow Misconception Graph (Pane 3)
- **Loading**: Pulsing `#FF6A3D` core indicator + `"Tracing misconception graph..."` centered over the dot-grid canvas.
- **Empty**: Centered `#111114` card (`1px solid --line2`, `max-w-xs`, `p-6`, `rounded-xl`) with `Network` icon, `"No misconceptions mapped"`, and `"Run analysis or trigger Dry-Run Gate to generate the graph."`
- **Error**: Centered `#111114` card with `1px solid #EF4444` border, `AlertTriangle` icon, failure reason, and `Re-run Analysis` button.

### Dry-Run Gate Modal
- **Loading (Validating / Executing)**: Checklist items show animated `#FF6A3D` progress bar; primary CTA switches to `"Validating..."` with spinner and disabled state.
- **Empty (No Checks Applicable)**: `"No pre-flight rules configured for this trace"` with `Proceed` enabled.
- **Error (Gate Blocked)**: Failed checklist item highlighted in `#EF4444` with remediation hint; primary CTA remains disabled (or labeled `"Fix Issues to Proceed"`) until resolved.
