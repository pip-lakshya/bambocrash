import * as THREE from 'three';
import { createDroneMesh } from '../game/Drone.js';
import { getSkinConfig } from '../game/skins.js';

export class SocketManager {
    constructor(scene) {
        this.scene = scene;
        this.socket = io();
        this.otherPlayers = {};

        this.username = '';
        this.skin = 'drone';
        this.roomCode = null;
        this.roomMode = null; // 'public' | 'private'
        this.hostId = null;
        this.humanCount = 1;
        this.botCount = 0;

        this.lastEmitTime = 0;
        this.emitInterval = 50; // Fixed 20Hz network updates (20 per second)
        this.inputSeq = 0;
        this.lastServerAck = 0;
        this.pendingInputs = [];
        this.interpolationDelay = 100; // ms smooth remote player buffer
        this._lastSentState = null;

        this.setupEvents();

        this._pingInterval = setInterval(() => {
            this.socket.emit('ping', Date.now());
        }, 2000);
    }

    quickPlay(username, skin, world = 'festive', botsEnabled = true) {
        this.username = username;
        this.skin = skin;
        this.socket.emit('quickPlay', { username, skin, world, bots: !!botsEnabled });
    }

    createRoom(username, skin, world = 'festive') {
        this.username = username;
        this.skin = skin;
        this.socket.emit('createRoom', { username, skin, world });
    }

    joinRoom(roomCode, username, skin) {
        this.username = username;
        this.skin = skin;
        this.socket.emit('joinRoom', { room: roomCode, username, skin });
    }

    setRoomWorld(world) {
        this.socket.emit('setRoomWorld', { world });
    }

    startPrivateMatch() {
        this.socket.emit('startPrivateMatch');
    }

    leaveRoom() {
        this.socket.emit('leaveRoom');
        this.clearOtherPlayers();
        this.roomCode = null;
        this.roomMode = null;
        this.hostId = null;
        this.botCount = 0;
    }

    clearOtherPlayers() {
        Object.keys(this.otherPlayers).forEach(id => {
            this.scene.remove(this.otherPlayers[id].mesh);
            delete this.otherPlayers[id];
        });
    }

    setupEvents() {
        this.socket.on('pong', (timestamp) => {
            const latency = Date.now() - timestamp;
            const pingText = document.getElementById('ping-text');
            if (pingText) pingText.innerText = `${latency}ms`;
        });

        this.socket.on('roomJoined', (data) => {
            this.clearOtherPlayers();
            this.roomCode = data.code;
            this.roomMode = data.mode;
            this.hostId = data.hostId;
            this.username = data.username || this.username;
            this.skin = data.skin || this.skin;
            this.botCount = data.mode === 'public' ? (data.botCount || 0) : 0;
        });

        this.socket.on('roomState', (state) => {
            this.roomCode = state.code;
            this.roomMode = state.mode;
            this.hostId = state.hostId;
            this.humanCount = state.humanCount;
            this.botCount = state.mode === 'public' ? (state.botCount || 0) : 0;

            const countText = document.getElementById('player-count');
            if (countText) {
                if (state.mode === 'public') {
                    countText.innerText = this.botCount > 0
                        ? `Pub ${state.humanCount}+${this.botCount}B`
                        : `Pub ${state.humanCount}/${state.maxPlayers}`;
                } else {
                    countText.innerText = `${state.code} ${state.humanCount}/${state.maxPlayers}`;
                }
            }
        });

        this.socket.on('currentPlayers', (players) => {
            Object.keys(players).forEach(id => {
                if (id !== this.socket.id && !this.otherPlayers[id]) {
                    this.addOtherPlayer(players[id]);
                }
            });
        });

        this.socket.on('newPlayer', (playerInfo) => {
            if (playerInfo.id !== this.socket.id && !this.otherPlayers[playerInfo.id]) {
                this.addOtherPlayer(playerInfo);
            }
        });

        this.socket.on('playerDisconnect', (playerId) => {
            if (this.otherPlayers[playerId]) {
                this.scene.remove(this.otherPlayers[playerId].mesh);
                delete this.otherPlayers[playerId];
            }
        });

        this.socket.on('playerMoved', (playerInfo) => {
            const pInfo = this.otherPlayers[playerInfo.id];
            if (!pInfo) {
                if (playerInfo.id !== this.socket.id) {
                    this.addOtherPlayer(playerInfo);
                }
                return;
            }

            const now = performance.now();
            const pos = playerInfo.position || { x: 0, y: 20, z: 0 };
            const rot = playerInfo.rotation || { x: 0, y: 0, z: 0 };
            const vel = playerInfo.velocity || { x: 0, y: 0, z: 0 };

            pInfo.snapshots.push({
                time: now,
                pos: new THREE.Vector3(pos.x, pos.y, pos.z),
                rotY: rot.y || 0,
                pitchX: rot.x || 0,
                bankZ: rot.z || 0,
                vel: new THREE.Vector3(vel.x, vel.y, vel.z)
            });

            if (pInfo.snapshots.length > 10) pInfo.snapshots.shift();

            pInfo.health = typeof playerInfo.health === 'number' ? playerInfo.health : 100;
            pInfo.maxHealth = pInfo.config.maxHealth || 100;
            pInfo.stealth = !!playerInfo.stealth;
            pInfo.shield = !!playerInfo.shield;
        });

        this.socket.on('moveAck', (seq) => {
            this.lastServerAck = seq;
            // Drop acknowledged client-side prediction entries
            while (this.pendingInputs.length > 0 && this.pendingInputs[0].seq <= seq) {
                this.pendingInputs.shift();
            }
        });
    }

    addOtherPlayer(playerInfo) {
        const config = getSkinConfig(playerInfo.skin);
        const graphics = createDroneMesh(playerInfo.skin);
        const mesh = graphics.mesh;

        const pos = playerInfo.position || { x: 0, y: 20, z: 0 };
        mesh.position.set(pos.x, pos.y, pos.z);
        this.scene.add(mesh);

        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const context = canvas.getContext('2d');
        context.font = 'Bold 34px Inter, Arial';
        context.textAlign = 'center';
        context.fillStyle = '#ffffff';
        context.shadowColor = '#00f2fe';
        context.shadowBlur = 8;
        context.fillText(playerInfo.username || 'Pilot', 128, 42);

        const texture = new THREE.CanvasTexture(canvas);
        const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.position.set(0, 3.2, 0);
        sprite.scale.set(7.2, 1.8, 1);
        mesh.add(sprite);

        const bgMat = new THREE.MeshBasicMaterial({ color: 0x330011, side: THREE.DoubleSide });
        const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.42), bgMat);
        bgMesh.position.set(0, 4.3, 0);
        mesh.add(bgMesh);

        const fillMat = new THREE.MeshBasicMaterial({ color: 0x33ff88, side: THREE.DoubleSide });
        const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.42), fillMat);
        fillMesh.position.set(0, 4.3, 0.02);
        mesh.add(fillMesh);

        this.otherPlayers[playerInfo.id] = {
            mesh,
            visualGroup: graphics.visualGroup,
            rotors: graphics.rotors,
            wings: graphics.wings,
            batController: graphics.batController || null,
            jetController: graphics.jetController || null,
            droneController: graphics.droneController || null,
            shieldRing: graphics.shieldRing,
            config,
            username: playerInfo.username,
            healthBar: fillMesh,
            healthBg: bgMesh,
            health: config.maxHealth,
            maxHealth: config.maxHealth,
            stealth: false,
            shield: false,
            snapshots: [{
                time: performance.now(),
                pos: new THREE.Vector3(pos.x, pos.y, pos.z),
                rotY: playerInfo.rotation?.y || 0,
                pitchX: 0,
                bankZ: 0,
                vel: new THREE.Vector3()
            }]
        };
    }

    updateRemotePlayers(dt, camera) {
        const renderTime = performance.now() - this.interpolationDelay;
        const animTime = performance.now() / 1000;

        Object.values(this.otherPlayers).forEach(pInfo => {
            const snaps = pInfo.snapshots;
            if (snaps.length >= 2) {
                let older = snaps[0];
                let newer = snaps[snaps.length - 1];

                if (renderTime <= older.time) {
                    pInfo.mesh.position.lerp(older.pos, Math.min(1, 14 * dt));
                    pInfo.mesh.rotation.y = this._lerpAngle(pInfo.mesh.rotation.y, older.rotY, Math.min(1, 14 * dt));
                } else if (renderTime >= newer.time) {
                    const extraSec = Math.min(0.18, (renderTime - newer.time) / 1000);
                    const predicted = newer.pos.clone().addScaledVector(newer.vel, extraSec);
                    pInfo.mesh.position.lerp(predicted, Math.min(1, 14 * dt));
                    pInfo.mesh.rotation.y = this._lerpAngle(pInfo.mesh.rotation.y, newer.rotY, Math.min(1, 14 * dt));
                    pInfo.visualGroup.rotation.x = THREE.MathUtils.lerp(pInfo.visualGroup.rotation.x, newer.pitchX, Math.min(1, 12 * dt));
                    pInfo.visualGroup.rotation.z = THREE.MathUtils.lerp(pInfo.visualGroup.rotation.z, newer.bankZ, Math.min(1, 12 * dt));
                } else {
                    for (let i = 0; i < snaps.length - 1; i++) {
                        if (snaps[i].time <= renderTime && snaps[i + 1].time >= renderTime) {
                            older = snaps[i];
                            newer = snaps[i + 1];
                            break;
                        }
                    }
                    const span = Math.max(1, newer.time - older.time);
                    const alpha = (renderTime - older.time) / span;
                    pInfo.mesh.position.lerpVectors(older.pos, newer.pos, alpha);
                    pInfo.mesh.rotation.y = this._lerpAngle(older.rotY, newer.rotY, alpha);
                    pInfo.visualGroup.rotation.x = THREE.MathUtils.lerp(older.pitchX, newer.pitchX, alpha);
                    pInfo.visualGroup.rotation.z = THREE.MathUtils.lerp(older.bankZ, newer.bankZ, alpha);
                }
            }

            pInfo.rotors.forEach(r => r.rotation.y += 20 * dt);
            if (pInfo.wings && pInfo.wings.length === 2) {
                pInfo.wings[0].rotation.z = Math.sin(animTime * 15) * 0.6;
                pInfo.wings[1].rotation.z = -Math.sin(animTime * 15) * 0.6;
            }
            if (pInfo.batController) {
                const spd = pInfo.snapshots.length > 0 ? pInfo.snapshots[pInfo.snapshots.length - 1].vel.length() : 0;
                const bank = pInfo.snapshots.length > 0 ? pInfo.snapshots[pInfo.snapshots.length - 1].bankZ : 0;
                pInfo.batController.update(dt, {
                    isBoosting: spd > 58,
                    isGliding: false,
                    bankZ: bank,
                    hitAmount: 0
                });
            }
            if (pInfo.jetController) {
                const snap = pInfo.snapshots.length > 0 ? pInfo.snapshots[pInfo.snapshots.length - 1] : null;
                const spd = snap ? snap.vel.length() : 0;
                pInfo.jetController.update(dt, {
                    isBoosting: spd > 58,
                    turn: snap ? -snap.bankZ * 1.4 : 0,
                    pitch: snap ? -snap.pitchX * 1.4 : 0,
                    specialCooldown: 0
                });
            }
            if (pInfo.droneController) {
                const snap = pInfo.snapshots.length > 0 ? pInfo.snapshots[pInfo.snapshots.length - 1] : null;
                pInfo.droneController.update(dt, {
                    turn: snap ? -snap.bankZ * 1.2 : 0,
                    pitch: snap ? -snap.pitchX * 1.2 : 0,
                    specialCooldown: 0
                });
            }

            if (pInfo.shieldRing) {
                pInfo.shieldRing.visible = pInfo.shield;
                if (pInfo.shield) pInfo.shieldRing.rotation.y += 7 * dt;
            }

            pInfo.visualGroup.traverse(obj => {
                if (obj.isMesh && obj.material) {
                    obj.visible = !pInfo.stealth || Math.sin(animTime * 20) > 0.7;
                }
            });

            if (pInfo.healthBar && pInfo.healthBg && camera) {
                pInfo.healthBar.lookAt(camera.position);
                pInfo.healthBg.lookAt(camera.position);
                const hp = Math.max(0.01, (pInfo.health || 0) / (pInfo.maxHealth || 100));
                pInfo.healthBar.scale.x = hp;
                pInfo.healthBar.position.x = -2.5 * (1 - hp);
            }
        });
    }

    _lerpAngle(a, b, t) {
        let diff = b - a;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return a + diff * t;
    }

    emitMovement(player) {
        if (!this.roomCode) return;
        const now = performance.now();
        if (now - this.lastEmitTime < this.emitInterval) return;
        this.lastEmitTime += this.emitInterval;
        if (now - this.lastEmitTime > this.emitInterval * 2) {
            this.lastEmitTime = now;
        }

        // Compact fixed-precision payload at 20Hz (smaller packets = less mobile latency/GC)
        const px = Math.round(player.mesh.position.x * 10) / 10;
        const py = Math.round(player.mesh.position.y * 10) / 10;
        const pz = Math.round(player.mesh.position.z * 10) / 10;
        const rx = Math.round(player.pitchX * 100) / 100;
        const ry = Math.round(player.mesh.rotation.y * 100) / 100;
        const rz = Math.round(player.bankZ * 100) / 100;
        const vx = Math.round(player.velocity.x * 10) / 10;
        const vy = Math.round(player.velocity.y * 10) / 10;
        const vz = Math.round(player.velocity.z * 10) / 10;
        const hp = Math.round(player.health);
        const st = player.stealthTime > 0;
        const sh = player.shieldTime > 0;

        // Skip duplicate idle packets when nothing changed
        const prev = this._lastSentState;
        if (prev &&
            prev.px === px && prev.py === py && prev.pz === pz &&
            prev.ry === ry && prev.hp === hp && prev.st === st && prev.sh === sh &&
            vx === 0 && vy === 0 && vz === 0) {
            return;
        }

        this.inputSeq++;
        this._lastSentState = { px, py, pz, ry, hp, st, sh };
        this.pendingInputs.push({ seq: this.inputSeq, px, py, pz, t: now });
        if (this.pendingInputs.length > 30) this.pendingInputs.shift();

        this.socket.emit('playerMovement', {
            id: this.socket.id,
            seq: this.inputSeq,
            health: hp,
            stealth: st,
            shield: sh,
            position: { x: px, y: py, z: pz },
            rotation: { x: rx, y: ry, z: rz },
            velocity: { x: vx, y: vy, z: vz }
        });
    }

    emitSpecial(type, position, direction) {
        if (!this.roomCode) return;
        this.socket.emit('specialFX', {
            type,
            position: { x: position.x, y: position.y, z: position.z },
            direction: direction ? { x: direction.x, y: direction.y, z: direction.z } : null
        });
    }
}
