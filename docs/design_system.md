# The Titanium Monochrome: Design System Specification

## 1. Overview & Creative North Star
This design system is built for environments where data integrity and split-second decision-making are paramount. The Creative North Star is **"The Titanium Monochrome"**—an aesthetic that mirrors high-end industrial engineering and terminal-based command centers.

Unlike consumer-grade interfaces that rely on soft blurs and decorative "slop," this system celebrates the raw beauty of structural clarity. It breaks the "template" look through **Rigid Asymmetry** and **Information Density**. We do not hide complexity; we organize it through a brutalist commitment to sharp edges, high-contrast boundaries, and a rejection of all non-functional ornamentation. Every pixel must earn its place.

## 2. Core Principles
1. **0px Border Radius**: Absolutely no rounded corners on primary structural elements or containers.
2. **Zero Drop Shadows**: Hierarchy is established through high-contrast borders (`border-outline`, `border-outline-variant`) and inset spacing, never through floating Z-axis drop shadows.
3. **Monospace Dominance**: Use `Space Grotesk` / `font-mono` for all technical data, labels, buttons, and navigation, reinforcing the application's terminal-grade aesthetic.
4. **Vibrant Accents on Dark Slate**: Deep backgrounds (`#0a0a0a`, `#121212`) contrasted with highly saturated neon Emerald accents (`#22d3ee` or designated primary variants).
5. **Rigid Asymmetry**: Layouts should feel constructed and mechanical, favoring off-center high-information density over perfectly centered white space.

## 3. Typography
We utilize a dual-font system that pairs precise monospace technicality with high-legibility sans-serif reading text.

*   **Primary (Data & UI)**: `Space Grotesk` (`font-mono`)
    *   *Usage*: Headers, buttons, labels, Navigation (ThreadRail), metric readouts, tool status pills, code blocks.
    *   *Styling*: Often paired with `uppercase font-bold tracking-widest text-[11px]` for metadata tags or labels.
*   **Secondary (Reading)**: `Inter` (`font-sans`)
    *   *Usage*: Only for long-form explanatory text (e.g., chat message paragraphs or documentation).
    *   *Styling*: Increased `text-base leading-[1.7]` to ensure optimal legibility over dark backgrounds.

## 4. Color Palette & Surfaces
Colors map to Tailwind CSS variables scoped in [index.css](file:///Users/poujhit/Code/BlitzOrch/web/src/index.css). Gradients and glassmorphism (blurs) are stripped out in favor of solid architectural blocks.

*   **Backgrounds**: Deep, unadulterated slate or true black.
    *   `bg-background`: The foundational void.
    *   `bg-surface-container`: The baseline module background.
    *   `bg-surface-container-high`: Used for elevated elements like inactive buttons or secondary panels.
    *   `bg-surface-container-highest`: Used for active UI constraints or prominent input fields.
*   **Borders (Crucial for Hierarchy)**:
    *   `border-outline`: High contrast divider (e.g., separating main panes).
    *   `border-outline-variant`: Subtle dividers (e.g., separating chat blocks).
*   **Accents**:
    *   `bg-primary` / `text-primary`: The vibrant Emerald accent used for primary actions, active states, and structural emphasis.
    *   `bg-primary-dim`: Hover states for primary buttons.

## 5. Component Specifications

### 5.1 Inputs & Textareas
*   **Style**: Solid `bg-surface-container-highest` background, distinct `border-outline-variant` borders.
*   **Focus State**: Borders snap to `border-primary` with zero box-shadow ring.
*   **Autofill**: Custom WebKit CSS override enforced to prevent browser autofill from flashing white backgrounds (`-webkit-box-shadow: 0 0 0px 1000px hsl(var(--surface-container-highest)) inset`).

### 5.2 Buttons
*   **Shape**: Stripped of all `rounded-*` classes. Strictly rectangular.
*   **Primary Button**: `bg-primary text-on-primary uppercase font-mono font-bold tracking-wider hover:bg-primary-dim transition-colors`.
*   **Secondary/Ghost**: `border border-outline bg-transparent hover:bg-surface-container-high hover:text-on-surface`.

### 5.3 Modal Dialogs & Empty States
*   **Structure**: Centered, but utilizing rigid grid-aligned boundaries.
*   **Styling**: `border border-outline bg-surface-container-highest`.
*   **Headers**: `text-2xl` or `text-3xl`, `font-bold uppercase font-mono`.

### 5.4 Chat & Workflow Output (Data Density)
*   **Message Bubbles**: Replaced chat bubble paradigms with full-width or structural rectangular blocks (`border border-outline-variant px-5 py-4`).
*   **Text Wrapping**: Use `break-all` and `break-words` in flex containers explicitly constrained with `w-full` to prevent unbreakable technical strings (JSON, Code) from blowing out layout dimensions.
*   **Tool Executions**: Distinct structural separation between `ARGUMENTS` and `OUTPUT` using `tracking-widest` labels and variable surface depths.

## 6. Layout Sizing and Architecture
The structure of pages like `/chat` utilizing the [Layout.tsx](file:///Users/poujhit/Code/BlitzOrch/web/src/components/Layout.tsx) wrapper should inherently define precise column widths rather than fluid gaps.
*   **Left Rail (Thread navigation)**: Fixed width (e.g., `w-[280px] xl:w-[300px]`), heavily reliant on `border-r border-outline`.
*   **Flex Constraints**: Any dynamically sizing block containing arbitrary length strings must be nested within `min-w-0 flex-1` to enforce layout boundary limits properly against `max-content` blowouts.
