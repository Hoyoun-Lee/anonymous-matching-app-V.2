import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import {
  assignAccessoryColors,
  clampPace,
  createInitialHandHoldState,
  GenderRole,
  getSeoulHour,
  getTimeOfDayFromHour,
  HandHoldState,
  PaceLevel,
  RoomSnapshot,
  ServerToClientEvent,
  transitionHandHold,
  WalkerState,
  ClientToServerEvent,
} from './src/shared/walkLogic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientSession {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
  nickname: string;
  gender: GenderRole;
  pace: PaceLevel;
  roomId: string | null;
}

interface ActiveRoom {
  roomId: string;
  timeOfDay: ReturnType<typeof getTimeOfDayFromHour>;
  walkers: [WalkerState, WalkerState];
  clientIds: [string, string];
  handHold: HandHoldState;
}

const clients = new Map<string, ClientSession>();
const waitingQueue: string[] = [];
const rooms = new Map<string, ActiveRoom>();
let roomColorSeed = 0;

function sendEvent(ws: WebSocket, event: ServerToClientEvent) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

function broadcastPresenceCount() {
  const payload: ServerToClientEvent = {
    type: 'presence_count',
    activeCount: clients.size,
  };
  for (const client of clients.values()) {
    sendEvent(client.ws, payload);
  }
}

function removeFromQueue(clientId: string) {
  const idx = waitingQueue.indexOf(clientId);
  if (idx !== -1) {
    waitingQueue.splice(idx, 1);
  }
}

function closeRoomForClient(clientId: string, reason: 'ended' | 'disconnected') {
  const client = clients.get(clientId);
  const roomId = client?.roomId;
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) {
    if (client) client.roomId = null;
    return;
  }

  rooms.delete(roomId);
  for (const memberId of room.clientIds) {
    const member = clients.get(memberId);
    if (!member) continue;
    member.roomId = null;
    if (memberId !== clientId) {
      sendEvent(member.ws, { type: 'partner_left', reason });
    } else if (reason === 'ended') {
      sendEvent(member.ws, { type: 'room_closed' });
    }
  }
}

function tryMatchQueue() {
  // Prune any disconnected IDs in queue
  for (let i = waitingQueue.length - 1; i >= 0; i--) {
    const c = clients.get(waitingQueue[i]);
    if (!c || c.ws.readyState !== WebSocket.OPEN || c.roomId !== null) {
      waitingQueue.splice(i, 1);
    }
  }

  while (waitingQueue.length >= 2) {
    const idA = waitingQueue.shift()!;
    const idB = waitingQueue.shift()!;
    const clientA = clients.get(idA);
    const clientB = clients.get(idB);
    if (!clientA || !clientB || idA === idB) continue;

    const roomId = crypto.randomUUID();
    const [colorA, colorB] = assignAccessoryColors(
      clientA.gender,
      clientB.gender,
      roomColorSeed++
    );

    const walkerA: WalkerState = {
      id: clientA.id,
      nickname: clientA.nickname,
      gender: clientA.gender,
      side: 'left',
      accessoryColor: colorA,
      pace: clientA.pace,
    };
    const walkerB: WalkerState = {
      id: clientB.id,
      nickname: clientB.nickname,
      gender: clientB.gender,
      side: 'right',
      accessoryColor: colorB,
      pace: clientB.pace,
    };

    const room: ActiveRoom = {
      roomId,
      timeOfDay: getTimeOfDayFromHour(getSeoulHour()),
      walkers: [walkerA, walkerB],
      clientIds: [clientA.id, clientB.id],
      handHold: createInitialHandHoldState(),
    };

    rooms.set(roomId, room);
    clientA.roomId = roomId;
    clientB.roomId = roomId;

    const snapshot: RoomSnapshot = {
      roomId: room.roomId,
      timeOfDay: room.timeOfDay,
      walkers: room.walkers,
      handHold: room.handHold,
    };

    sendEvent(clientA.ws, { type: 'matched', room: snapshot });
    sendEvent(clientB.ws, { type: 'matched', room: snapshot });
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeCount: clients.size,
      waitingCount: waitingQueue.length,
      activeRooms: rooms.size,
      serverTimeOfDay: getTimeOfDayFromHour(getSeoulHour()),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/api/download-zip', (_req, res) => {
      const zipPath = '/tmp/night-walk-chat.zip';
      if (!fs.existsSync(zipPath)) {
        const pyScript = [
          'import os, zipfile',
          "files = ['.gitignore', '.env.example', 'metadata.json', 'package.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'server.ts']",
          "for root, _, names in os.walk('src'):",
          '  for n in sorted(names):',
          "    files.append(os.path.join(root, n).replace('\\\\', '/'))",
          `with zipfile.ZipFile(${JSON.stringify('/tmp/night-walk-chat.zip')}, 'w', zipfile.ZIP_DEFLATED) as zf:`,
          '  for f in files:',
          '    if os.path.exists(f): zf.write(f, f)',
        ].join('\n');
        execFileSync('python3', ['-c', pyScript], { cwd: __dirname });
      }
      res.download(zipPath, 'night-walk-chat.zip');
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID();
    const session: ClientSession = {
      id: clientId,
      ws,
      isAlive: true,
      nickname: '산책하는 여행자',
      gender: 'man',
      pace: 2,
      roomId: null,
    };
    clients.set(clientId, session);

    sendEvent(ws, {
      type: 'welcome',
      clientId,
      activeCount: clients.size,
      serverTimeOfDay: getTimeOfDayFromHour(getSeoulHour()),
    });
    broadcastPresenceCount();

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: ClientToServerEvent;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerEvent;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'join_queue': {
          closeRoomForClient(clientId, 'ended');
          removeFromQueue(clientId);

          const cleanNick = (msg.nickname || '').trim().slice(0, 18) || '익명의 산책러';
          session.nickname = cleanNick;
          session.gender = msg.gender === 'woman' ? 'woman' : 'man';
          session.pace = clampPace(msg.pace ?? 2);

          waitingQueue.push(clientId);
          sendEvent(ws, { type: 'queue_joined', position: waitingQueue.length });
          tryMatchQueue();
          break;
        }

        case 'leave_queue': {
          removeFromQueue(clientId);
          sendEvent(ws, { type: 'queue_left' });
          break;
        }

        case 'set_pace': {
          const pace = clampPace(msg.pace);
          session.pace = pace;
          if (!session.roomId) return;
          const room = rooms.get(session.roomId);
          if (!room) return;

          const isHolding = room.handHold.status === 'holding';
          for (const w of room.walkers) {
            if (isHolding || w.id === clientId) {
              w.pace = pace;
              const member = clients.get(w.id);
              if (member) member.pace = pace;
            }
          }

          for (const memberId of room.clientIds) {
            const member = clients.get(memberId);
            if (member) {
              sendEvent(member.ws, {
                type: 'pace_updated',
                walkerId: clientId,
                pace,
                syncedBoth: isHolding,
              });
            }
          }
          break;
        }

        case 'chat_message': {
          const text = (msg.text || '').trim().slice(0, 160);
          if (!text || !session.roomId) return;
          const room = rooms.get(session.roomId);
          if (!room) return;
          const walker = room.walkers.find((w) => w.id === clientId);
          if (!walker) return;

          const bubble = {
            id: crypto.randomUUID(),
            senderId: clientId,
            side: walker.side,
            nickname: walker.nickname,
            text,
            createdAt: Date.now(),
          };

          for (const memberId of room.clientIds) {
            const member = clients.get(memberId);
            if (member) {
              sendEvent(member.ws, { type: 'chat_message', bubble });
            }
          }
          break;
        }

        case 'hand_request':
        case 'hand_respond':
        case 'hand_cancel':
        case 'hand_release': {
          if (!session.roomId) return;
          const room = rooms.get(session.roomId);
          if (!room) return;

          const action =
            msg.type === 'hand_request'
              ? ({ type: 'request', actorId: clientId } as const)
              : msg.type === 'hand_respond'
                ? ({ type: msg.accept ? 'accept' : 'reject', actorId: clientId } as const)
                : msg.type === 'hand_cancel'
                  ? ({ type: 'cancel', actorId: clientId } as const)
                  : ({ type: 'release', actorId: clientId } as const);

          const { next, changed, error } = transitionHandHold(room.handHold, action, Date.now());
          if (!changed) {
            if (error) {
              sendEvent(ws, { type: 'error_notice', message: error });
            }
            return;
          }

          room.handHold = next;

          // When hands clasp, harmonize both walkers' pace to average/requester pace
          if (next.status === 'holding') {
            const syncedPace = clampPace(
              Math.round((room.walkers[0].pace + room.walkers[1].pace) / 2) || 2
            );
            room.walkers[0].pace = syncedPace;
            room.walkers[1].pace = syncedPace;
            for (const memberId of room.clientIds) {
              const member = clients.get(memberId);
              if (member) {
                member.pace = syncedPace;
                sendEvent(member.ws, {
                  type: 'pace_updated',
                  walkerId: clientId,
                  pace: syncedPace,
                  syncedBoth: true,
                });
              }
            }
          }

          for (const memberId of room.clientIds) {
            const member = clients.get(memberId);
            if (member) {
              sendEvent(member.ws, {
                type: 'hand_updated',
                handHold: room.handHold,
                actorId: clientId,
              });
            }
          }
          break;
        }

        case 'leave_room': {
          removeFromQueue(clientId);
          closeRoomForClient(clientId, 'ended');
          break;
        }
      }
    });

    ws.on('close', () => {
      removeFromQueue(clientId);
      closeRoomForClient(clientId, 'disconnected');
      clients.delete(clientId);
      broadcastPresenceCount();
    });
  });

  // Heartbeat to evict dead sockets (especially mobile tabs closed abruptly)
  const heartbeat = setInterval(() => {
    for (const [id, session] of clients.entries()) {
      if (!session.isAlive) {
        removeFromQueue(id);
        closeRoomForClient(id, 'disconnected');
        clients.delete(id);
        session.ws.terminate();
        broadcastPresenceCount();
        continue;
      }
      session.isAlive = false;
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.ping();
      }
    }
  }, 25000);

  server.on('close', () => clearInterval(heartbeat));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
