# Architecture

## Initial structure

    .
    ├── AGENTS.md
    ├── README.md
    ├── docs/
    │   ├── ARCHITECTURE.md
    │   └── ROADMAP.md
    ├── client/
    │   ├── index.html
    │   └── src/
    │       ├── App.jsx
    │       ├── main.jsx
    │       └── styles.css
    ├── vite.config.mjs
    ├── server/
    │   └── index.js
    ├── public/                 # Existing prototype, preserved
    ├── server.js               # Existing prototype, preserved
    └── test/                   # Existing prototype tests, preserved

The root package.json and package-lock.json describe the new setup and keep the prototype runnable through the prototype script.

## Roles

The future host dashboard will publish versioned lighting configurations. Client display windows will subscribe and render the effects locally. A small server on the host computer will keep session state, relay updates and provide the authoritative clock.

Milestone 1 established the React/Vite and Express/Socket.IO project boundary. Milestone 2 adds a host-created six-character room, direct invite links, client joins, display status, and a 30-second reconnection window. The server keeps room state in memory, so restarting the process closes rooms. Lighting control and clock synchronization remain later milestones. The existing prototype stays available for reference.

## Synchronization plan

1. Each client sends a clock probe with local monotonic timestamp t1.
2. The server records receive and send times t2 and t3, then replies.
3. The client records receive time t4.
4. Estimate round-trip time as (t4 - t1) - (t3 - t2) and offset as ((t2 - t1) + (t3 - t4)) / 2.
5. Repeat probes periodically and favor samples with lower round-trip time. Smooth offset changes to avoid visible jumps.
6. The host sends versioned configuration with color, brightness, pattern parameters and a future server-time applyAt.
7. Each client queues updates and samples its effect locally using performance.now() plus the estimated offset. requestAnimationFrame() paints the current phase.

The shared timeline reduces the influence of message arrival differences. It cannot guarantee zero latency or frame lock because clients have different display refresh rates, browser scheduling, network conditions and panel processing.

## Transport and deployment

Socket.IO uses WebSocket with polling fallback through the Vite development proxy on the host’s LAN address. The backend provides LAN addresses for invitation links. The client dev server and backend bind to network interfaces during local testing. A production build will need to serve the Vite output from Express so clients use one host and origin. Keep the service on a trusted private network. Do not expose an unauthenticated development server to the public internet.

For optional hosted testing, Express serves the Vite build from dist/ and Socket.IO shares its origin and port. The Render blueprint uses one free web service. Hosted invitation links retain the public origin. Rooms remain in memory and are lost when the process restarts. Local LAN use remains available without a cloud provider.

## Future effect model

The effect engine should accept a versioned configuration and synchronized time and return a color/intensity sample. Planned parameters include RGB or HEX color, frequency, brightness, duty cycle, pattern and session state. Solid ambient output is the safe starting mode. Strobe needs an explicit warning, frequency cap and emergency stop.

## Music extension

Future audio analysis belongs on the host. If added, distribute derived beat or lighting parameters with timestamps so clients continue rendering from the same shared timeline. Do not make clients independently analyze audio.
