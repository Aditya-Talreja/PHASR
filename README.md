# Luma synchronized screen lighting

Luma is a free, self-hosted LAN app for coordinating ambient colors and lighting effects across computer displays. The host computer will run the controller and synchronization server. Other computers will join as client displays.

The existing plain JavaScript prototype is preserved in root server.js and public/. The current React/Vite and Express/Socket.IO app lives in client/ and server/.

## Milestone 1 setup

Install Node.js 18 or newer. From this folder run:

    npm install
    npm run dev

The Vite dashboard is at http://localhost:5173. The Express and Socket.IO service listens at http://localhost:3001. Vite proxies Socket.IO requests to the backend.

## Create and share a room

On the host computer, open the Vite address printed in the terminal and choose **Create room**. The dashboard shows a six-character code and a direct invitation link. Share either with computers on the same trusted Wi-Fi or Ethernet LAN. If the host has several network adapters, select the address clients can reach.

On each client computer, open the invitation link or visit the host’s Vite address on port 5173, choose **Join a room**, and enter the code. The host dashboard shows online and reconnecting displays. A room survives a short host disconnect so the same browser can reconnect. If the host stays disconnected for 30 seconds, the room closes. Client connections are also retained for up to 30 seconds to allow quick reconnection.

Room codes are random and are not passwords. Keep this service on a trusted private LAN. This milestone has room membership and connection status. It does not yet synchronize lighting settings or provide production deployment.

To run the preserved prototype instead:

    npm run prototype

## Run the built app

    npm ci
    npm run build
    npm start

The Express server serves the built dashboard and Socket.IO on the same port. It defaults to http://localhost:3001 and respects the hosting platform's PORT environment variable.

## Hosted testing

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FAditya-Talreja%2FPHASR)

The included render.yaml describes a Render Free web service. Connect the GitHub repository to Render and create a Blueprint, or create a Node web service with build command `npm ci && npm run build` and start command `npm start`. Use the resulting HTTPS address to create a room and share its invitation link.

Render Free can sleep after inactivity and may restart. Rooms are held in memory and disappear on restart. Hosted testing uses the internet, so timing will differ from a local Ethernet or Wi-Fi setup. A static GitHub Pages site alone cannot run the Node and Socket.IO server.

## Planned synchronization

Each client will estimate the host clock from repeated four-timestamp ping-pong probes. The client will prefer low round-trip samples and use performance.now() as its local clock. The host will timestamp versioned configuration changes for a future applyAt time. Each display will schedule and render effects locally with requestAnimationFrame(), instead of receiving individual flash commands.

This design reduces visible timing differences. It cannot guarantee zero latency or frame lock because local networks, browser scheduling, refresh rates and display processing vary.

## Safety direction

Solid ambient lighting will be the default. Strobe will require a photosensitivity warning, conservative frequency limit and an immediate emergency stop. Reconnecting displays must not unexpectedly resume aggressive flashing.

## Project notes

- [Architecture and synchronization protocol](docs/ARCHITECTURE.md)
- [Milestone roadmap](docs/ROADMAP.md)
- [Persistent project instructions](AGENTS.md)

The implementation is intentionally proceeding by milestone. Lighting controls and synchronized effects are later milestones.
