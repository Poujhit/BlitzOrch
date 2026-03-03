# BlitzOrch V3 Changelog
> Summary of improvements and features implemented for the V3 framework, focusing on production readiness, event-driven integrations, robust execution options, and enhanced UI components. *(Note: Phase 2 and 2.5 are deferred to an upcoming V3.5 release).*

---

## 🏗 Infrastructure & Core Architecture
- **Refactoring DAG to NATS Task Execution Model:** Repurposed the internal Python executor logic to leverage NATS, ensuring isolated, external task executions leading to scalable worker environments.
- **Python Tasks and Worker Implementation:** Complete decoupled Python execution via robust standalone workers integrating neatly directly via NATS events.
- **Deployment Modifications:** Provided Kubernetes deployment configurations customized for setting up NATS, the Orchestrator node, and parallel Python workers. Added `Skaffold` capabilities for efficient local rapid loop iterations. Removed direct Python dependencies from the main go-orchestrator image switching to a minimal Debian-based layer.

## ⚡ Execution Management & Real-time Integration
- **Asynchronous Workflows:** Supported firing async requests resulting in decoupled dispatch and completion notifications.
- **Real-Time Synchronous Updates (SSE):** Executing pipelines emit Server-Sent Events reflecting instant execution steps right on UI dashboards making task progress transparent.
- **Initial Context Injections:** Added ability to inject necessary payload / arguments (`initial_context`) directly at an entry node.
- **Callback Test Server & Signatures:** Added capabilities where users can provide external Webhook targets alongside their triggers; upon completion (success or fail), workflows notify callbacks equipped with HMAC signature validation.
- **Workflow Logging & Tracking:** Pushed updates tracking duration/timeouts down to single nodes capturing deep contextual errors and system logs.

## 📦 Dependency & Package Management
- **Installation Upsert Triggers:** Users can upsert Pip dependencies causing explicit dynamic pushes resolving via NATS on running workers. Handles Retrigger installations to clean broken package states explicitly via API calls. 

## 🎨 UI/UX and Frontend Experience
- **Workflow Runs & Real-time Nodes Tab:** Brought UI integration supporting full historical listings of Workflow Runs to view past output, latency & failures. `Nodes` tab assists in curating functional node snippets locally.
- **Full Screen Editor:** Rolled out the Full Screen Node editor providing more horizontal/vertical real estate for drafting Python custom nodes right off browsers coupled seamlessly with syntax capabilities.
- **RunWithContext Payload Editor:** Enabled popup dialogs during rapid manual triggering forcing required parameters via structured JSON validation. 
- **Theming & Landing Architecture:** Redone the theme integration introducing persistent darker mode layout. Rewrote onboarding mechanisms hooking to a React-Ts-enabled Landing framework via Vite. 
