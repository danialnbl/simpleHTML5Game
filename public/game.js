const socket = io();

let hasJoined = false;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const TILE_W = 64;
const TILE_H = 32;
const MAP_W = 10;
const MAP_H = 10;

const originX = canvas.width / 2;
const originY = 120;

const players = {};

function preparePlayer(player) {
  const pos = isoToScreen(player.x, player.y);

  return {
    ...player,
    screenX: pos.x,
    screenY: pos.y,
    targetX: player.targetX ?? player.x,
    targetY: player.targetY ?? player.y,
    path: player.path ?? [],
    moving: false
  };
}

const furniture = [
  { x: 4, y: 4, color: "#8b5a2b" },
  { x: 6, y: 3, color: "#2f855a" },
  { x: 3, y: 7, color: "#805ad5" }
];

function isoToScreen(x, y) {
  return {
    x: originX + (x - y) * TILE_W / 2,
    y: originY + (x + y) * TILE_H / 2
  };
}

function screenToIso(screenX, screenY) {
  const x = screenX - originX;
  const y = screenY - originY;

  return {
    x: Math.floor((x / (TILE_W / 2) + y / (TILE_H / 2)) / 2),
    y: Math.floor((y / (TILE_H / 2) - x / (TILE_W / 2)) / 2)
  };
}

function drawTile(x, y, color = "#8fd3ff") {
  const pos = isoToScreen(x, y);

  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);
  ctx.lineTo(pos.x + TILE_W / 2, pos.y + TILE_H / 2);
  ctx.lineTo(pos.x, pos.y + TILE_H);
  ctx.lineTo(pos.x - TILE_W / 2, pos.y + TILE_H / 2);
  ctx.closePath();

  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "#4d9fca";
  ctx.stroke();
}

function drawFurniture(item) {
  const pos = isoToScreen(item.x, item.y);
  const height = 38;

  ctx.fillStyle = item.color;

  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y - height);
  ctx.lineTo(pos.x + TILE_W / 2, pos.y + TILE_H / 2 - height);
  ctx.lineTo(pos.x, pos.y + TILE_H - height);
  ctx.lineTo(pos.x - TILE_W / 2, pos.y + TILE_H / 2 - height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = shadeColor(item.color, -25);

  ctx.beginPath();
  ctx.moveTo(pos.x - TILE_W / 2, pos.y + TILE_H / 2 - height);
  ctx.lineTo(pos.x, pos.y + TILE_H - height);
  ctx.lineTo(pos.x, pos.y + TILE_H);
  ctx.lineTo(pos.x - TILE_W / 2, pos.y + TILE_H / 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = shadeColor(item.color, -40);

  ctx.beginPath();
  ctx.moveTo(pos.x + TILE_W / 2, pos.y + TILE_H / 2 - height);
  ctx.lineTo(pos.x, pos.y + TILE_H - height);
  ctx.lineTo(pos.x, pos.y + TILE_H);
  ctx.lineTo(pos.x + TILE_W / 2, pos.y + TILE_H / 2);
  ctx.closePath();
  ctx.fill();
}

function drawPlayer(player) {
  const pos = {
  x: player.screenX,
  y: player.screenY
};

  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 28, 18, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fill();

  ctx.fillStyle = player.id === socket.id ? "#2563eb" : "#dc2626";
  ctx.fillRect(pos.x - 10, pos.y - 35, 20, 35);

  ctx.beginPath();
  ctx.arc(pos.x, pos.y - 45, 13, 0, Math.PI * 2);
  ctx.fillStyle = "#f2c29b";
  ctx.fill();

  ctx.fillStyle = "#222";
  ctx.fillRect(pos.x - 12, pos.y - 58, 24, 8);

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(pos.x - 9, pos.y, 7, 20);
  ctx.fillRect(pos.x + 2, pos.y, 7, 20);

  drawUsername(pos.x, pos.y + 50, player.username);

  if (player.message) {
    drawChatBubble(pos.x, pos.y - 85, player.message);
  }
}

function drawUsername(x, y, username) {
  ctx.font = "12px Arial";
  const width = ctx.measureText(username).width + 12;

  ctx.fillStyle = "rgba(0,0,0,0.55)";
  roundRect(ctx, x - width / 2, y - 10, width, 20, 6, true, false);

  ctx.fillStyle = "white";
  ctx.fillText(username, x - width / 2 + 6, y + 4);
}

function drawChatBubble(x, y, text) {
  ctx.font = "14px Arial";
  const padding = 10;
  const width = ctx.measureText(text).width + padding * 2;
  const height = 32;

  ctx.fillStyle = "white";
  ctx.strokeStyle = "#333";

  roundRect(ctx, x - width / 2, y - height, width, height, 10, true, true);

  ctx.fillStyle = "#111";
  ctx.fillText(text, x - width / 2 + padding, y - 12);
}

function roundRect(ctx, x, y, width, height, radius, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();

  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function isBlocked(x, y) {
  return furniture.some(item => item.x === x && item.y === y);
}

function updatePlayers() {
  Object.values(players).forEach((player) => {
    if (!player.path || player.path.length === 0) return;

    const nextTile = player.path[0];
    const targetPos = isoToScreen(nextTile.x, nextTile.y);

    const dx = targetPos.x - player.screenX;
    const dy = targetPos.y - player.screenY;

    const distance = Math.sqrt(dx * dx + dy * dy);
    const speed = 4;

    if (distance < speed) {
      player.screenX = targetPos.x;
      player.screenY = targetPos.y;
      player.x = nextTile.x;
      player.y = nextTile.y;
      player.path.shift();

      if (player.id === socket.id) {
        socket.emit("stepComplete", {
          x: player.x,
          y: player.y
        });
      }
    } else {
      player.screenX += (dx / distance) * speed;
      player.screenY += (dy / distance) * speed;
    }
  });
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const blocked = isBlocked(x, y);
      drawTile(x, y, blocked ? "#b5d7e8" : "#8fd3ff");
    }
  }

  furniture.forEach(drawFurniture);

  Object.values(players).forEach(drawPlayer);
}

function updateUserList() {
  const onlineCount = document.getElementById("onlineCount");
  const userList = document.getElementById("userList");

  const playerArray = Object.values(players);

  onlineCount.textContent = `Online: ${playerArray.length}`;
  userList.innerHTML = "";

  playerArray.forEach((player) => {
    const li = document.createElement("li");

    if (player.id === socket.id) {
      li.textContent = `${player.username} (You)`;
    } else {
      li.textContent = player.username;
    }

    userList.appendChild(li);
  });
}

function gameLoop() {
  updatePlayers();
  draw();
  requestAnimationFrame(gameLoop);
}

canvas.addEventListener("click", (event) => {

  if (!hasJoined) return;

  const rect = canvas.getBoundingClientRect();
  const mouseX = event.clientX - rect.left;
  const mouseY = event.clientY - rect.top;

  const tile = screenToIso(mouseX, mouseY);

  if (
    tile.x >= 0 &&
    tile.x < MAP_W &&
    tile.y >= 0 &&
    tile.y < MAP_H &&
    !isBlocked(tile.x, tile.y)
  ) {
    socket.emit("movePlayer", {
      x: tile.x,
      y: tile.y
    });
  }
});

const joinScreen = document.getElementById("join-screen");
const gameWrapper = document.getElementById("game-wrapper");
const usernameInput = document.getElementById("usernameInput");
const joinBtn = document.getElementById("joinBtn");

joinBtn.addEventListener("click", joinGame);

usernameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") joinGame();
});

function joinGame() {
  const username = usernameInput.value.trim();

  if (!username) {
    alert("Please enter a username.");
    return;
  }

  socket.emit("joinGame", username);

  joinScreen.classList.add("hidden");
  gameWrapper.classList.remove("hidden");

  hasJoined = true;
}

document.getElementById("sendBtn").addEventListener("click", sendChat);

document.getElementById("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendChat();
});

function sendChat() {

  if (!hasJoined) return;

  const input = document.getElementById("chatInput");
  const text = input.value.trim();

  if (!text) return;

  socket.emit("sendChat", text);

  input.value = "";
}

socket.on("currentPlayers", (serverPlayers) => {
  Object.keys(serverPlayers).forEach((id) => {
    players[id] = preparePlayer(serverPlayers[id]);
  });

  updateUserList();
});

socket.on("playerJoined", (player) => {
  players[player.id] = preparePlayer(player);
  updateUserList();
});

socket.on("playerPath", (data) => {
  if (!players[data.id]) return;

  players[data.id].path = data.path;
});

socket.on("chatMessage", (data) => {
  if (players[data.id]) {
    players[data.id].message = data.message;
  }
});

socket.on("playerLeft", (playerId) => {
  delete players[playerId];
  updateUserList();
});

function shadeColor(color, percent) {
  const num = parseInt(color.replace("#", ""), 16);
  const amt = Math.round(2.55 * percent);

  const r = (num >> 16) + amt;
  const g = (num >> 8 & 0x00ff) + amt;
  const b = (num & 0x0000ff) + amt;

  return "#" + (
    0x1000000 +
    (r < 255 ? r < 1 ? 0 : r : 255) * 0x10000 +
    (g < 255 ? g < 1 ? 0 : g : 255) * 0x100 +
    (b < 255 ? b < 1 ? 0 : b : 255)
  ).toString(16).slice(1);
}

gameLoop();