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

Milestone 1 established the React/Vite and Express/Socket.IO project boundary. Milestone 2 adds a host-created six-character room, direct invite links, client joins, display status, and a 30-second reconnection window. The server keeps room state in memory, so restarting the process closes rooms. Milestone 3 adds clock synchronization. The existing prototype stays available for reference.

## Clock synchronization

1. Each client sends a clock probe with local monotonic timestamp t1.
2. The server records receive and send times t2 and t3, then replies.
3. The client records receive time t4.
4. Estimate round-trip time as (t4 - t1) - (t3 - t2) and offset as ((t2 - t1) + (t3 - t4)) / 2.
5. Repeat probes periodically and favor samples with lower round-trip time. Smooth offset changes to avoid visible jumps.
6. The host sends versioned configuration with color, brightness, pattern parameters and a future server-time applyAt.
7. Each client queues updates and samples its effect locally using performance.now() plus the estimated offset. requestAnimationFrame() paints the current phase.

The shared timeline reduces the influence of message arrival differences. It cannot guarantee zero latency or frame lock because clients have different display refresh rates, browser scheduling, network conditions and panel processing.

The implemented `clock:probe` exchange uses Node and browser monotonic clocks. The browser collects eight initial probes, then probes every two seconds. It keeps up to 64 samples over 120 seconds, favors low-delay observations, rejects offset outliers and estimates bounded clock drift once enough time has elapsed. Corrections are slewed to keep the estimated server timeline monotonic. Reconnection and returning to a visible tab reset the estimate. The dashboard shows the lowest recent RTT and provides the estimated drift in its tooltip. Neither metric measures physical screen alignment.

## Transport and deployment

Socket.IO uses WebSocket with polling fallback through the Vite development proxy on the host’s LAN address. The backend provides LAN addresses for invitation links. The client dev server and backend bind to network interfaces during local testing. Keep the development server on a trusted private network.

For optional hosted testing, Express serves the Vite build from dist/ and Socket.IO shares its origin and port. The Render blueprint uses one free web service. Hosted invitation links retain the public origin. Rooms remain in memory and are lost when the process restarts. Local LAN use remains available without a cloud provider.

## Lighting model

The room host publishes lighting changes through Socket.IO. The server validates parameters, increments the version and schedules normal changes on its monotonic clock. Blackout takes effect immediately and cancels queued changes. Displays render locally using the shared clock. Strobe requires consent on each output. Disconnecting or hiding the page revokes local consent. Host disconnection blacks out the room. The configurable strobe cap defaults to 2 Hz and cannot exceed 4 Hz.

Displays report their lowest recent clock-probe RTT to the room. The server schedules normal updates with a lead of at least 180 ms, or the highest reported display RTT plus 60 ms, capped at 1200 ms. Updates retain timestamp order when the lead shrinks. This gives slower connections more time to receive changes and cannot guarantee simultaneous screen refreshes. The console shows each display's RTT and the current lead.

## Music extension

Future audio analysis belongs on the host. If added, distribute derived beat or lighting parameters with timestamps so clients continue rendering from the same shared timeline. Do not make clients independently analyze audio.

## Transitions and display calibration

Fade and gradient use the selected accent colour. Soft flicker uses continuous, deterministic brightness variation. Sweep offsets the gradient by a stable room display slot. Slots are assigned on join and retained during the reconnect window.

Each display blends ordinary lighting changes over a configurable duration (250 ms by default) from the output at the shared apply timestamp. Blackout, pause and strobe transitions remain immediate at their scheduled time. A local brightness calibration is stored in each browser and does not alter other displays.

Display RTT reports update the scheduling estimate immediately. Small changes are batched before broadcasting room status to reduce unnecessary UI updates. Reconnection retains display slots during the existing room recovery window. Host disconnection still triggers blackout and requires an explicit restart of output.
