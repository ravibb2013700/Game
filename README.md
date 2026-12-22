# World Dominion

Two game builds are included and served together:

- **FPS arena** at `/`: play against practice bots or join the same match from another browser.
- **Strategy build** at `/strategy/`: an offline country strategy game with AI battles.

## Run locally

Install Node.js 18 or newer, then run:

```sh
cd world-dominion
npm install
npm start
```

Open <http://localhost:3000>. To use another device on the same network, open `http://YOUR-COMPUTER-IP:3000` there and allow the port through your firewall. Both games require a browser with WebGL enabled. The arena server keeps match state in memory; restarting it resets matches. The strategy build stores its progress in the browser.

## FPS controls

Enter a name and select **Enter arena**. Move with WASD, look with the mouse, fire with left click, and aim with right click. Shift runs, Space jumps, C crouches, Z kneels, Q/E lean, 1–5 select gadgets, V switches camera, and Escape opens the menu. Touch controls appear on touch devices.
