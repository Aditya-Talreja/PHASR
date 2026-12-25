# PHASR

PHASR is a mini project and a fun way to light up my hostel room. It turns connected screens into synchronized lights that I can control together and time to music by hand.

## What it does

- Create a room and invite phones or computers with a link or room code.
- Mix RGB colours and control brightness, speed and duty from the lighting desk.
- Switch between solid, pulse, strobe and colour cycle modes.
- Open fullscreen output on each display and use the host keyboard shortcuts to control the room.

Each screen renders its own effects using an estimate of the shared server clock. Network conditions and display refresh rates can affect alignment. PHASR does not currently detect beats or analyse audio automatically.

## Run locally

Use Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173 on the host. The development API runs on port 3001. For another device on the same network, use the host computer's reachable LAN address and the Vite port, or share the room invitation link.

## Use the built app

```sh
npm run build
npm start
```

The server serves the app and Socket.IO on port 3001 by default, or the hosting platform's `PORT` value. Railway can use `npm run build` as its build command and `npm start` as its start command.

## Controls

- **M** cycles effect modes.
- **R**, **G**, **B** select a colour channel.
- **I** selects brightness and **S** selects speed.
- **Up/Down** adjust the selected value. Hold **Shift** for larger steps.
- **F** toggles fullscreen output and **Space** triggers blackout on the host.

Strobe can trigger photosensitive seizures. Avoid flashing when anyone may be sensitive and use solid lighting when unsure. The desk includes blackout and a capped strobe frequency.

## Project notes

The React/Vite client lives in `client/` and the Express/Socket.IO server in `server/`. Rooms are kept in memory and may end when the server restarts.

Run tests with `npm test`.

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)