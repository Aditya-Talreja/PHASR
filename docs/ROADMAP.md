# Roadmap

## Milestone 1 — Project setup

- [x] Inspect the existing prototype.
- [x] Preserve prototype files as a reference.
- [x] Add React/Vite frontend scaffold.
- [x] Add Express and Socket.IO server scaffold.
- [x] Add local development scripts and LAN bind configuration.
- [x] Verify the frontend build and backend Socket.IO connection.

## Milestone 2 — Multi-computer connectivity

- [x] Host creates a room and shares a six-character invitation code/link.
- [x] Clients join by room code or direct invitation link.
- [x] Show online and reconnecting display status.
- [x] Reconnect clients after brief network interruptions.
- [x] Retain rooms for 30 seconds during host reconnects, then close them safely.

## Milestone 3 — Clock synchronization

- [x] Implement t1/t2/t3/t4 ping-pong clock probes.
- [x] Estimate offset from repeated low-RTT samples.
- [x] Smooth corrections and periodically resynchronize.
- [ ] Measure timing behavior on multiple computers.

## Milestone 4 — Lighting engine

- [x] Add fullscreen client rendering.
- [x] Add timestamped configuration updates.
- [x] Add local solid, pulse, strobe and color cycle patterns.
- [x] Add brightness, duty cycle and frequency limits.
- [x] Add photosensitivity warning and emergency stop.

## Milestone 5 — Master dashboard

- [x] Add master color, speed, brightness and duty-cycle controls.
- [x] Add session start, pause, resume and stop.
- [x] Show connected clients and fullscreen status.

## Milestone 6 — Lighting patterns

- [ ] Add ambient, alternate-color and smooth transition patterns.
- [ ] Keep patterns modular and timestamp-driven.

## Milestone 7 — Music reactivity

- [ ] Add optional host-side Web Audio analysis.
- [ ] Distribute timestamped beat and frequency-derived parameters.

## Milestone 8 — Testing and optimization

- [ ] Test varied refresh rates and browsers.
- [ ] Test network interruption and safe reconnect.
- [ ] Measure display alignment and document practical limits.
- [ ] Reduce rendering and network overhead where measurements justify it.

## Session refinements

- [x] Add fade, gradient, soft flicker and display sweep patterns.
- [x] Blend ordinary changes on the shared timeline and add local brightness calibration.
- [x] Reduce redundant display status broadcasts.
- [ ] Measure alignment and transitions on physical displays under varied network conditions.
