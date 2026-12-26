const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const { Server } = require('socket.io');
const io = new Server(server);
const fs = require('fs');
const path = require('path');

// Simple JSON DB Setup (kept for compatibility, isolated per room)
const DATA_DIR = path.join(__dirname, 'data');
const SCORES_FILE = path.join(DATA_DIR, 'scores.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(SCORES_FILE)) fs.writeFileSync(SCORES_FILE, JSON.stringify([]));

app.use(express.static('public'));
app.use(express.json());

// ============================================================
// AUTHORITATIVE ROOM MANAGER
// ============================================================
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No 0/O or 1/I
const CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
const MAX_PLAYERS_PER_ROOM = 8;
const PUBLIC_ROOM_CODE = 'PUBLIC';
const PUBLIC_NOBOTS_ROOM_CODE = 'PUB_PVP';
const PUBLIC_MIN_FIGHTERS = 4;
const ROUND_DURATION = 180;

const players = {};      // socketId -> { id, username, skin, room, position, rotation, velocity, health, stealth, shield, isHost }
const roomsState = {};   // roomCode -> room object

const WEATHER_MODES = ['clear', 'rain', 'thunderstorm', 'fog'];
const ALLOWED_WORLDS = ['festive', 'dark'];
const STRUCT_RESPAWN_MS = 30000;

function sanitizeWorld(w, fallback = 'festive') {
    return ALLOWED_WORLDS.includes(w) ? w : fallback;
}

function randomWindForWeather(mode) {
    if (mode === 'thunderstorm') return { x: (Math.random() - 0.5) * 14, z: (Math.random() - 0.5) * 14 };
    if (mode === 'rain') return { x: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 8 };
    if (mode === 'fog') return { x: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 3 };
    return { x: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 };
}

function ensurePublicRoom(botsEnabled = true) {
    const code = botsEnabled ? PUBLIC_ROOM_CODE : PUBLIC_NOBOTS_ROOM_CODE;
    if (!roomsState[code]) {
        roomsState[code] = {
            code,
            mode: 'public',
            botsEnabled: !!botsEnabled,
            hostId: null,
            status: 'playing',
            roundTime: ROUND_DURATION,
            roundActive: true,
            maxPlayers: MAX_PLAYERS_PER_ROOM,
            scores: {},
            roundTimerHandle: null,
            weather: 'clear',
            wind: { x: 1.5, z: -1.0 },
            weatherTimer: 40,
            world: 'festive',
            destructibles: {}
        };
    }
    return roomsState[code];
}

function generateUniqueRoomCode() {
    for (let attempt = 0; attempt < 200; attempt++) {
        let code = '';
        for (let i = 0; i < 6; i++) {
            code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
        }
        if (code !== PUBLIC_ROOM_CODE && !roomsState[code]) {
            return code;
        }
    }
    // Fallback (extremely unlikely)
    return 'R' + Date.now().toString(36).toUpperCase().slice(-5).replace(/[0O1I]/g, 'X');
}

function getRoomPlayers(roomCode) {
    const list = {};
    Object.values(players).forEach(p => {
        if (p.room === roomCode) list[p.id] = p;
    });
    return list;
}

function getRoomPlayerCount(roomCode) {
    let count = 0;
    Object.values(players).forEach(p => {
        if (p.room === roomCode) count++;
    });
    return count;
}

function getBotCountForRoom(room) {
    if (!room || room.mode !== 'public' || room.botsEnabled === false) return 0; // Bots strictly public-bots arena only
    const humanCount = getRoomPlayerCount(room.code);
    return Math.max(0, PUBLIC_MIN_FIGHTERS - humanCount);
}

function getRoomScoresArray(room) {
    if (!room) return [];
    return Object.values(room.scores).sort((a, b) => b.kills - a.kills).slice(0, 12);
}

function broadcastRoomState(roomCode) {
    const room = roomsState[roomCode];
    if (!room) return;
    const roomPlayersMap = getRoomPlayers(roomCode);
    const playerList = Object.values(roomPlayersMap).map(p => ({
        id: p.id,
        username: p.username,
        skin: p.skin,
        isHost: p.id === room.hostId
    }));
    const humanCount = playerList.length;
    const botCount = getBotCountForRoom(room);

    io.to(roomCode).emit('roomState', {
        code: room.code,
        mode: room.mode,
        status: room.status,
        hostId: room.hostId,
        humanCount,
        botCount,
        maxPlayers: room.maxPlayers,
        roundTime: room.roundTime,
        roundActive: room.roundActive,
        world: room.world,
        weather: room.weather,
        players: playerList
    });
    io.to(roomCode).emit('playerCount', humanCount);
    io.to(roomCode).emit('botCount', botCount);
}

function leaveCurrentRoom(socket) {
    const existing = players[socket.id];
    if (!existing) return;

    const oldRoomCode = existing.room;
    const oldRoom = roomsState[oldRoomCode];

    socket.leave(oldRoomCode);
    delete players[socket.id];

    if (!oldRoom) return;

    io.to(oldRoomCode).emit('playerDisconnect', socket.id);

    const remainingIds = Object.keys(getRoomPlayers(oldRoomCode));

    if (remainingIds.length === 0) {
        if (oldRoom.mode === 'private') {
            // Delete empty private rooms and free their code immediately
            if (oldRoom.roundTimerHandle) clearTimeout(oldRoom.roundTimerHandle);
            delete roomsState[oldRoomCode];
            console.log(`Deleted empty private room: ${oldRoomCode}`);
        }
        return;
    }

    // Migrate host to the next remaining player if the host left
    if (oldRoom.hostId === socket.id) {
        oldRoom.hostId = remainingIds[0];
        if (players[oldRoom.hostId]) {
            players[oldRoom.hostId].isHost = true;
        }
    }

    broadcastRoomState(oldRoomCode);
}

function addPlayerToRoom(socket, room, username, skin) {
    // Prevent duplicate joins: cleanly exit any prior room first
    if (players[socket.id]) {
        leaveCurrentRoom(socket);
    }

    const cleanName = String(username || '').trim().slice(0, 12) || ('Pilot_' + Math.floor(Math.random() * 1000));
    const allowedSkins = ['drone', 'bamboo', 'bat', 'jet'];
    const cleanSkin = allowedSkins.includes(skin) ? skin : 'drone';

    const spawnAngle = Math.random() * Math.PI * 2;
    const spawnDist = 24 + Math.random() * 40;
    const isHost = !room.hostId;
    if (isHost) room.hostId = socket.id;

    players[socket.id] = {
        id: socket.id,
        username: cleanName,
        skin: cleanSkin,
        room: room.code,
        isHost,
        position: { x: Math.cos(spawnAngle) * spawnDist, y: 26, z: Math.sin(spawnAngle) * spawnDist },
        rotation: { x: 0, y: 0, z: 0 },
        velocity: { x: 0, y: 0, z: 0 },
        health: 100,
        stealth: false,
        shield: false
    };

    if (!room.scores[cleanName]) {
        room.scores[cleanName] = { playerName: cleanName, kills: 0, deaths: 0 };
    }

    socket.join(room.code);

    const roomPlayers = getRoomPlayers(room.code);
    socket.emit('roomJoined', {
        code: room.code,
        mode: room.mode,
        status: room.status,
        hostId: room.hostId,
        youId: socket.id,
        username: cleanName,
        skin: cleanSkin,
        botCount: getBotCountForRoom(room),
        maxPlayers: room.maxPlayers,
        roundTime: room.roundTime,
        world: room.world,
        weather: room.weather,
        wind: room.wind,
        destructibles: room.destructibles
    });

    io.to(room.code).emit('currentPlayers', roomPlayers);
    broadcastRoomState(room.code);
    io.to(room.code).emit('scoresUpdated', getRoomScoresArray(room));
}

// Scoreboard API (isolated per room)
app.get('/api/scores', (req, res) => {
    const roomCode = String(req.query.room || PUBLIC_ROOM_CODE).toUpperCase();
    const room = roomsState[roomCode];
    if (!room) {
        return res.json([]);
    }
    res.json(getRoomScoresArray(room));
});

// ============================================================
// SOCKET.IO HANDLERS
// ============================================================
io.on('connection', (socket) => {
    console.log('a user connected: ' + socket.id);

    // 1. QUICK PLAY -> separate public arenas for Bots ON vs Bots OFF
    socket.on('quickPlay', (data = {}) => {
        const botsEnabled = data.bots !== false;
        const room = ensurePublicRoom(botsEnabled);
        const currentCount = getRoomPlayerCount(room.code);
        // If this socket isn't already in this room, enforce 8-player cap
        if (!players[socket.id] || players[socket.id].room !== room.code) {
            if (currentCount >= room.maxPlayers) {
                socket.emit('roomError', { message: 'Room is full' });
                return;
            }
        }
        addPlayerToRoom(socket, room, data.username, data.skin);
    });

    // 2. CREATE PRIVATE ROOM -> server generates unique 6-char code, NO bots
    socket.on('createRoom', (data = {}) => {
        const code = generateUniqueRoomCode();
        roomsState[code] = {
            code,
            mode: 'private',
            hostId: socket.id,
            status: 'lobby',
            roundTime: ROUND_DURATION,
            roundActive: false,
            maxPlayers: MAX_PLAYERS_PER_ROOM,
            scores: {},
            roundTimerHandle: null,
            weather: 'clear',
            wind: { x: 1.0, z: -0.5 },
            weatherTimer: 40,
            world: sanitizeWorld(data.world, 'festive'),
            destructibles: {}
        };
        console.log(`Created private room: ${code} by ${socket.id} (${roomsState[code].world})`);
        addPlayerToRoom(socket, roomsState[code], data.username, data.skin);
    });

    // Sync world choice across all players in the same room
    socket.on('setRoomWorld', (data = {}) => {
        const p = players[socket.id];
        if (!p) return;
        const room = roomsState[p.room];
        if (!room) return;
        const nextWorld = sanitizeWorld(data.world, room.world);
        if (room.world === nextWorld) return;
        // Private rooms: only host changes the room's world; public: sync to room
        if (room.mode === 'private' && room.hostId && room.hostId !== socket.id) return;
        room.world = nextWorld;
        io.to(room.code).emit('worldUpdate', { world: room.world });
    });

    // 3. JOIN PRIVATE ROOM -> join ONLY if it exists, NEVER create from typed code
    socket.on('joinRoom', (data = {}) => {
        const rawCode = String(data.room || data.code || '').trim().toUpperCase();
        if (!CODE_REGEX.test(rawCode)) {
            socket.emit('roomError', { message: 'Room not found' });
            return;
        }
        const room = roomsState[rawCode];
        if (!room || room.mode !== 'private') {
            socket.emit('roomError', { message: 'Room not found' });
            return;
        }
        const currentCount = getRoomPlayerCount(room.code);
        const alreadyHere = players[socket.id] && players[socket.id].room === room.code;
        if (!alreadyHere && currentCount >= room.maxPlayers) {
            socket.emit('roomError', { message: 'Room is full' });
            return;
        }
        addPlayerToRoom(socket, room, data.username, data.skin);
    });

    // Host starts private match (needs at least 2 players)
    socket.on('startPrivateMatch', () => {
        const p = players[socket.id];
        if (!p) return;
        const room = roomsState[p.room];
        if (!room || room.mode !== 'private') return;
        if (room.hostId !== socket.id) {
            socket.emit('roomError', { message: 'Only the host can start the match' });
            return;
        }
        const count = getRoomPlayerCount(room.code);
        if (count < 2) {
            socket.emit('roomError', { message: 'Need at least 2 players to start' });
            return;
        }
        room.status = 'playing';
        room.roundTime = ROUND_DURATION;
        room.roundActive = true;
        room.scores = {};
        Object.values(getRoomPlayers(room.code)).forEach(pl => {
            room.scores[pl.username] = { playerName: pl.username, kills: 0, deaths: 0 };
        });
        io.to(room.code).emit('matchStarted', {
            code: room.code,
            mode: room.mode,
            botCount: 0,
            roundTime: room.roundTime
        });
        broadcastRoomState(room.code);
        io.to(room.code).emit('scoresUpdated', getRoomScoresArray(room));
    });

    // Explicit leave room
    socket.on('leaveRoom', () => {
        leaveCurrentRoom(socket);
    });

    // Legacy fallback: map joinGame to quickPlay safely (never creates arbitrary private rooms)
    socket.on('joinGame', (data = {}) => {
        const room = ensurePublicRoom();
        if (getRoomPlayerCount(room.code) >= room.maxPlayers) {
            socket.emit('roomError', { message: 'Room is full' });
            return;
        }
        addPlayerToRoom(socket, room, data.username, data.skin);
    });

    // Scoring & Hit processing (strictly isolated to same room!)
    socket.on('registeredHit', (payload) => {
        const attacker = players[socket.id];
        const victimId = typeof payload === 'string' ? payload : payload?.victimId;
        const victim = players[victimId];
        if (!attacker || !victim) return;
        if (attacker.room !== victim.room) return; // Prevent cross-room leaks
        const room = roomsState[attacker.room];
        if (!room || !room.roundActive) return;

        const damage = (typeof payload === 'object' && payload?.damage) ? Math.min(50, Math.max(1, payload.damage)) : 20;
        io.to(victimId).emit('youGotHit', {
            shooterId: socket.id,
            shooterName: attacker.username,
            damage
        });
    });

    socket.on('iDied', (shooterId) => {
        const victim = players[socket.id];
        const shooter = players[shooterId];
        if (!victim || !shooter) return;
        if (victim.room !== shooter.room) return; // Prevent cross-room leaks

        const room = roomsState[victim.room];
        if (!room) return;

        if (!room.scores[shooter.username]) {
            room.scores[shooter.username] = { playerName: shooter.username, kills: 0, deaths: 0 };
        }
        if (!room.scores[victim.username]) {
            room.scores[victim.username] = { playerName: victim.username, kills: 0, deaths: 0 };
        }
        room.scores[shooter.username].kills++;
        room.scores[victim.username].deaths++;

        io.to(room.code).emit('scoresUpdated', getRoomScoresArray(room));
        io.to(room.code).emit('killFeed', {
            killer: shooter.username,
            victim: victim.username,
            position: victim.position
        });
    });

    // Special Move visual sync (strictly scoped to room)
    socket.on('specialFX', (data) => {
        const p = players[socket.id];
        if (!p) return;
        socket.to(p.room).emit('specialFX', {
            playerId: socket.id,
            ...data
        });
    });

    // Destructible towers, bridges & rocks (synced per room, respawn 30s)
    socket.on('structDamage', (data = {}) => {
        const p = players[socket.id];
        if (!p) return;
        const room = roomsState[p.room];
        if (!room || !room.roundActive) return;
        const id = String(data.id || '');
        if (!id || id.length > 32) return;
        const dmg = Math.min(40, Math.max(1, Number(data.damage) || 20));
        const maxHp = Math.min(150, Math.max(20, Number(data.maxHp) || 80));

        if (!room.destructibles) room.destructibles = {};
        if (!room.destructibles[id]) {
            room.destructibles[id] = { hp: maxHp, maxHp, alive: true };
        }
        const st = room.destructibles[id];
        if (!st.alive) return;

        st.hp -= dmg;
        if (st.hp <= 0) {
            st.hp = 0;
            st.alive = false;
            io.to(room.code).emit('structUpdate', { id, hp: 0, alive: false });
            setTimeout(() => {
                if (!roomsState[room.code] || !roomsState[room.code].destructibles) return;
                const cur = roomsState[room.code].destructibles[id];
                if (!cur) return;
                cur.hp = cur.maxHp;
                cur.alive = true;
                io.to(room.code).emit('structUpdate', { id, hp: cur.maxHp, alive: true });
            }, STRUCT_RESPAWN_MS);
        } else {
            io.to(room.code).emit('structUpdate', { id, hp: st.hp, alive: true });
        }
    });

    // Optional room chat (isolated)
    socket.on('chatMessage', (text) => {
        const p = players[socket.id];
        if (!p) return;
        const clean = String(text || '').trim().slice(0, 120);
        if (!clean) return;
        io.to(p.room).emit('chatMessage', {
            sender: p.username,
            text: clean
        });
    });

    // Ping
    socket.on('ping', (timestamp) => {
        socket.emit('pong', timestamp);
    });

    // Movement updates (strictly scoped to room)
    socket.on('playerMovement', (movementData) => {
        const p = players[socket.id];
        if (!p || !movementData?.position) return;
        p.position = movementData.position;
        p.rotation = movementData.rotation || p.rotation;
        p.velocity = movementData.velocity || { x: 0, y: 0, z: 0 };
        p.health = typeof movementData.health === 'number' ? movementData.health : 100;
        p.stealth = !!movementData.stealth;
        p.shield = !!movementData.shield;
        socket.to(p.room).emit('playerMoved', p);
    });

    socket.on('disconnect', () => {
        console.log('user disconnected: ' + socket.id);
        leaveCurrentRoom(socket);
    });
});

// Per-room isolated round timer
setInterval(() => {
    Object.keys(roomsState).forEach(code => {
        const room = roomsState[code];
        if (!room || room.status !== 'playing' || !room.roundActive) return;
        if (getRoomPlayerCount(code) === 0) return;

        room.roundTime--;
        io.to(code).emit('timeUpdate', room.roundTime);

        // Per-room synced weather cycle
        room.weatherTimer = (room.weatherTimer ?? 40) - 1;
        if (room.weatherTimer <= 0) {
            const idx = WEATHER_MODES.indexOf(room.weather || 'clear');
            room.weather = WEATHER_MODES[(idx + 1) % WEATHER_MODES.length];
            room.wind = randomWindForWeather(room.weather);
            room.weatherTimer = 38 + Math.floor(Math.random() * 14);
            io.to(code).emit('weatherUpdate', { weather: room.weather, wind: room.wind });
        }

        if (room.roundTime <= 0) {
            room.roundActive = false;
            io.to(code).emit('roundEnd', { scores: getRoomScoresArray(room) });

            room.roundTimerHandle = setTimeout(() => {
                if (!roomsState[code]) return;
                room.scores = {};
                Object.values(getRoomPlayers(code)).forEach(pl => {
                    room.scores[pl.username] = { playerName: pl.username, kills: 0, deaths: 0 };
                });
                io.to(code).emit('scoresUpdated', getRoomScoresArray(room));
                room.roundTime = ROUND_DURATION;
                room.roundActive = true;
                io.to(code).emit('roundStart');
            }, 8000);
        }
    });
}, 1000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server is running on port:${PORT}`);
});
