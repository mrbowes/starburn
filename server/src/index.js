import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { StarRoom } from './room.js';
import { startStatus, stopStatus } from './status.js';

const port = Number(process.env.PORT || 2567);
const server = new Server({ transport: new WebSocketTransport() });

// Rooms fill up to 50 players; joinOrCreate opens a new room when the current ones are full.
server.define('starburn', StarRoom);

// Fly stops the machine with a signal when nobody is connected; report "asleep" on the way out.
server.onBeforeShutdown(stopStatus);

await server.listen(port, '0.0.0.0');
startStatus();
console.log(`Starburn server listening on :${port}`);
