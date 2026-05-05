const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const players = {};

const MAP_W = 10;
const MAP_H = 10;

const furniture = [
  { x: 4, y: 4 },
  { x: 6, y: 3 },
  { x: 3, y: 7 }
];

function isBlocked(x, y) {
  return furniture.some(item => item.x === x && item.y === y);
}

function isInsideMap(x, y) {
  return x >= 0 && x < MAP_W && y >= 0 && y < MAP_H;
}

function findPath(startX, startY, targetX, targetY) {
  const queue = [];
  const visited = new Set();
  const parent = {};

  const startKey = `${startX},${startY}`;
  const targetKey = `${targetX},${targetY}`;

  queue.push({ x: startX, y: startY });
  visited.add(startKey);

  const directions = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    const currentKey = `${current.x},${current.y}`;

    if (currentKey === targetKey) {
      const path = [];
      let key = targetKey;

      while (key !== startKey) {
        const [x, y] = key.split(",").map(Number);
        path.unshift({ x, y });
        key = parent[key];
      }

      return path;
    }

    for (const dir of directions) {
      const nextX = current.x + dir.x;
      const nextY = current.y + dir.y;
      const nextKey = `${nextX},${nextY}`;

      if (!isInsideMap(nextX, nextY)) continue;
      if (isBlocked(nextX, nextY)) continue;
      if (visited.has(nextKey)) continue;

      visited.add(nextKey);
      parent[nextKey] = currentKey;
      queue.push({ x: nextX, y: nextY });
    }
  }

  return [];
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.on("joinGame", (username) => {
  const cleanUsername = String(username)
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, "")
    .substring(0, 16);

  if (!cleanUsername) return;

  players[socket.id] = {
    id: socket.id,
    username: cleanUsername,
    x: 2,
    y: 2,
    targetX: 2,
    targetY: 2,
    path: [],
    message: "",
  };

  socket.emit("currentPlayers", players);

  socket.broadcast.emit("playerJoined", players[socket.id]);
});

  socket.on("movePlayer", (data) => {
  const player = players[socket.id];
  if (!player) return;

  const targetX = Number(data.x);
  const targetY = Number(data.y);

  if (!isInsideMap(targetX, targetY)) return;
  if (isBlocked(targetX, targetY)) return;

  const path = findPath(player.x, player.y, targetX, targetY);

  if (path.length === 0) return;

  player.path = path;

  io.emit("playerPath", {
    id: socket.id,
    path
  });
});

socket.on("stepComplete", (data) => {
  const player = players[socket.id];
  if (!player) return;

  const x = Number(data.x);
  const y = Number(data.y);

  if (!isInsideMap(x, y)) return;

  player.x = x;
  player.y = y;
});

  socket.on("sendChat", (message) => {
    const player = players[socket.id];
    if (!player) return;

    const cleanMessage = String(message).trim().substring(0, 80);
    if (!cleanMessage) return;

    player.message = cleanMessage;

    io.emit("chatMessage", {
      id: socket.id,
      message: cleanMessage,
    });

    setTimeout(() => {
      if (players[socket.id]) {
        players[socket.id].message = "";
        io.emit("chatMessage", {
          id: socket.id,
          message: "",
        });
      }
    }, 5000);
  });

  socket.on("disconnect", () => {
    console.log("Player disconnected:", socket.id);

    delete players[socket.id];

    io.emit("playerLeft", socket.id);
  });
});

const PORT = process.env.PORT || 0;

server.listen(PORT, () => {
  const address = server.address();
  console.log(`Mini Hotel running on port ${address.port}`);
});