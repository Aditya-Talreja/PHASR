# Luma project instructions

## Product

Build a free, self-hosted web app that uses several computer displays as synchronized ambient lighting. A host computer will control client displays on a local network. This is a screen lighting tool, not a conventional music visualizer.

## Architecture

- Frontend: React, Vite, JavaScript and CSS.
- Backend: Node.js, Express and Socket.IO.
- Run the synchronization server on the host computer. Keep client displays connected to the host over the LAN.
- Use Socket.IO for real-time control messages and reconnection.
- Keep effect rendering local to each client. Do not broadcast individual flash edges.
- Synchronize using repeated ping-pong clock samples, favor the lowest round-trip samples, and estimate server time against each client’s performance.now() clock.
- Give configuration updates a version and future server applyAt timestamp. Clients apply updates against the estimated shared clock.
- Render effects with requestAnimationFrame(). Avoid animation work in React render cycles.
- Separate reusable pure timing/effect calculations from UI and networking.
- Do not add paid services or unnecessary dependencies.

## Safety and reliability

- Default to a non-flashing ambient state with conservative brightness and duty cycle.
- Show a photosensitivity warning before strobe can be enabled.
- Provide an immediately available emergency stop.
- Put a configurable maximum on strobe frequency.
- Do not restart aggressive flashing after a client reconnects.
- Stop effects when a session ends. Respect browser visibility and fullscreen behavior.
- Describe physical sync limits honestly. Display refresh, network variation and panel processing prevent a zero-latency guarantee.

## Workflow

- Read this file at the beginning of project work.
- Inspect existing files before editing. Preserve the current plain JavaScript prototype while the React/Vite scaffold is introduced.
- Follow the milestone order in docs/ROADMAP.md. Complete and verify one milestone before moving on.
- Ask for approval before starting a subsequent major milestone.
- Update README.md, docs/ARCHITECTURE.md and docs/ROADMAP.md when decisions or progress change.
- Keep interface styling intentional and avoid generic dashboard filler.
- Do not add music-reactive behavior until multi-computer synchronization is reliable.

## Current stack decision

The current prototype uses a small built-in Node HTTP server and server-sent events. It remains in the root server.js and public/ as a reference. New development uses the requested React/Vite, Express and Socket.IO stack under client/ and server/. Do not remove the prototype without an explicit request.
