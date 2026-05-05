const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const MAP_W = 10;
const MAP_H = 10;

const furniture = [
  { x: 4, y: 4 },
  { x: 6, y: 3 },
  { x: 3, y: 7 }
];

const rooms = {
  lobby: {
    id: "lobby",
    name: "Main Lobby",
    owner: "System",
    players: {}
  }
};

const players = {};

const movementTimeouts = {};

function clearMovementTimeout(playerId) {
  if (movementTimeouts[playerId]) {
    clearTimeout(movementTimeouts[playerId]);
    delete movementTimeouts[playerId];
  }
}

// const movementTimers = {};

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

function stopMovement(playerId) {
  if (movementTimers[playerId]) {
    clearInterval(movementTimers[playerId]);
    delete movementTimers[playerId];
  }
}

function startServerMovement(socket, path) {
  const player = players[socket.id];
  if (!player || !player.roomId) return;

  stopMovement(socket.id);

  player.path = [...path];

  movementTimers[socket.id] = setInterval(() => {
    const currentPlayer = players[socket.id];

    if (!currentPlayer || !currentPlayer.roomId) {
      stopMovement(socket.id);
      return;
    }

    if (!currentPlayer.path || currentPlayer.path.length === 0) {
      stopMovement(socket.id);
      return;
    }

    const nextStep = currentPlayer.path.shift();

    currentPlayer.x = nextStep.x;
    currentPlayer.y = nextStep.y;

    io.to(currentPlayer.roomId).emit("playerStep", {
      id: socket.id,
      x: currentPlayer.x,
      y: currentPlayer.y
    });

    if (currentPlayer.path.length === 0) {
      stopMovement(socket.id);
    }
  }, 250);
}

function getRoomList() {
  return Object.values(rooms).map(room => ({
    id: room.id,
    name: room.name,
    owner: room.owner,
    online: Object.keys(room.players).length
  }));
}

function leaveCurrentRoom(socket) {
  clearMovementTimeout(socket.id);

  const player = players[socket.id];
  if (!player || !player.roomId) return;

  const room = rooms[player.roomId];
  if (!room) return;

  delete room.players[socket.id];

  socket.leave(player.roomId);

  socket.to(player.roomId).emit("playerLeft", socket.id);

  io.emit("roomList", getRoomList());

  player.roomId = null;
  player.path = [];
  player.movement = null;
}

io.on("connection", (socket) => {
  console.log("Connected:", socket.id);

  socket.emit("roomList", getRoomList());

  socket.on("requestRoomState", () => {
  const player = players[socket.id];
  if (!player || !player.roomId) return;

  const room = rooms[player.roomId];
  if (!room) return;

  socket.emit("roomState", {
    roomId: room.id,
    roomName: room.name,
    serverTime: Date.now(),
    players: room.players
  });
});

  socket.on("joinGame", (username) => {
    const cleanUsername = String(username)
      .trim()
      .replace(/[^a-zA-Z0-9_]/g, "")
      .substring(0, 16);

    if (!cleanUsername) return;

    players[socket.id] = {
  id: socket.id,
  username: cleanUsername,
  roomId: null,
  x: 2,
  y: 2,
  targetX: 2,
  targetY: 2,
  path: [],
  movement: null,
  message: ""
};

    socket.emit("joinedGame", {
      id: socket.id,
      username: cleanUsername
    });

    socket.emit("roomList", getRoomList());
  });

  socket.on("createRoom", (roomName) => {
    const player = players[socket.id];
    if (!player) return;

    const cleanRoomName = String(roomName)
      .trim()
      .substring(0, 24);

    if (!cleanRoomName) return;

    const roomId = "room_" + Date.now();

    rooms[roomId] = {
      id: roomId,
      name: cleanRoomName,
      owner: player.username,
      players: {}
    };

    io.emit("roomList", getRoomList());
  });

  socket.on("joinRoom", (roomId) => {
    
    const player = players[socket.id];
    if (!player) return;

    const room = rooms[roomId];
    if (!room) return;

    leaveCurrentRoom(socket);

    player.roomId = roomId;
    player.x = 2;
    player.y = 2;
    player.targetX = 2;
    player.targetY = 2;
    player.path = [];
    player.movement = null;
    player.message = "";

    room.players[socket.id] = player;

    socket.join(roomId);

    socket.emit("enteredRoom", {
      roomId: room.id,
      roomName: room.name,
      players: room.players
    });

    socket.to(roomId).emit("playerJoined", player);

    io.emit("roomList", getRoomList());
  });

  socket.on("leaveRoom", () => {
    leaveCurrentRoom(socket);
    socket.emit("leftRoom");
  });

  socket.on("movePlayer", (data) => {
  const player = players[socket.id];
  if (!player || !player.roomId) return;

  const targetX = Number(data.x);
  const targetY = Number(data.y);

  if (!isInsideMap(targetX, targetY)) return;
  if (isBlocked(targetX, targetY)) return;

  const path = findPath(player.x, player.y, targetX, targetY);

  if (path.length === 0) return;

  const stepDuration = 200;
  const startedAt = Date.now();
  const totalDuration = path.length * stepDuration;

  player.path = path;

  player.movement = {
    path,
    stepDuration,
    startedAt,
    totalDuration
  };

  io.to(player.roomId).emit("playerPath", {
    id: socket.id,
    path,
    stepDuration,
    startedAt
  });

  clearMovementTimeout(socket.id);

  movementTimeouts[socket.id] = setTimeout(() => {
    const currentPlayer = players[socket.id];

    if (!currentPlayer || !currentPlayer.roomId) return;

    const lastStep = path[path.length - 1];

    currentPlayer.x = lastStep.x;
    currentPlayer.y = lastStep.y;
    currentPlayer.path = [];
    currentPlayer.movement = null;

    delete movementTimeouts[socket.id];
  }, totalDuration);
});

  

  socket.on("sendChat", (message) => {
    const player = players[socket.id];
    if (!player || !player.roomId) return;

    const cleanMessage = String(message).trim().substring(0, 80);
    if (!cleanMessage) return;

    player.message = cleanMessage;

    io.to(player.roomId).emit("chatMessage", {
      id: socket.id,
      message: cleanMessage
    });

    setTimeout(() => {
      if (players[socket.id] && players[socket.id].roomId) {
        players[socket.id].message = "";

        io.to(players[socket.id].roomId).emit("chatMessage", {
          id: socket.id,
          message: ""
        });
      }
    }, 5000);
  });

  socket.on("disconnect", () => {
  console.log("Disconnected:", socket.id);

  clearMovementTimeout(socket.id);
  leaveCurrentRoom(socket);

  delete players[socket.id];

  io.emit("roomList", getRoomList());
});
});

const PORT = process.env.PORT || 0;

server.listen(PORT, () => {
  const address = server.address();
  console.log(`Mini Hotel running on port ${address.port}`);
});