import * as THREE from 'three';
import { createDroneMesh } from './Drone.js';
import { getSkinConfig } from './skins.js';

const BOT_NAMES = ['RONIN-X', 'JADE-07', 'KITSUNE', 'VIPER-9', 'SHOGUN'];
const BOT_SKINS = ['drone', 'bamboo', 'bat', 'jet'];

export class AIBotSystem {
    constructor(scene) {
        this.scene = scene;
        this.bots = [];
        this.enabled = false;
        this.botScores = {};
    }

    setEnabled(enabled) {
        this.setTargetCount(enabled ? 4 : 0);
    }

    setTargetCount(targetCount) {
        const count = Math.max(0, Math.floor(targetCount || 0));
        this.enabled = count > 0;

        if (count === 0) {
            this.clearBots();
            return;
        }

        // Remove excess bots when real players join a public room
        while (this.bots.length > count) {
            const removed = this.bots.pop();
            if (removed) {
                this.scene.remove(removed.mesh);
                delete this.botScores[removed.username];
            }
        }

        // Add bots up to targetCount
        while (this.bots.length < count) {
            this._spawnSingleBot(this.bots.length);
        }
    }

    spawnBots(count = 4) {
        this.setTargetCount(count);
    }

    _spawnSingleBot(index) {
        const skin = BOT_SKINS[index % BOT_SKINS.length];
        const name = BOT_NAMES[index % BOT_NAMES.length];
        const cfg = getSkinConfig(skin);
        const graphics = createDroneMesh(skin);
        const mesh = graphics.mesh;

        const angle = (index / 4) * Math.PI * 2 + Math.random() * 0.4;
        const spawn = new THREE.Vector3(Math.cos(angle) * 95, 28 + (index % 4) * 5, Math.sin(angle) * 95);
        mesh.position.copy(spawn);
        this.scene.add(mesh);

        // Overhead name tag
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        ctx.font = 'Bold 30px Inter, Arial';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffcc44';
        ctx.fillText(`[BOT] ${name}`, 128, 42);
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sprite.position.set(0, 3.2, 0);
        sprite.scale.set(7.5, 1.9, 1);
        mesh.add(sprite);

        // Health bar
        const bgMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(5, 0.42),
            new THREE.MeshBasicMaterial({ color: 0x330011, side: THREE.DoubleSide })
        );
        bgMesh.position.set(0, 4.3, 0);
        mesh.add(bgMesh);

        const fillMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(5, 0.42),
            new THREE.MeshBasicMaterial({ color: 0xffaa00, side: THREE.DoubleSide })
        );
        fillMesh.position.set(0, 4.3, 0.02);
        mesh.add(fillMesh);

        const id = `bot_${index}_${Date.now()}`;
        this.botScores[name] = { playerName: `${name} (AI)`, kills: 0, deaths: 0, isBot: true };

        this.bots.push({
            id,
            username: name,
            skin,
            config: cfg,
            mesh,
            visualGroup: graphics.visualGroup,
            rotors: graphics.rotors,
            wings: graphics.wings,
            thrusters: graphics.thrusters,
            healthBar: fillMesh,
            healthBg: bgMesh,
            health: cfg.maxHealth,
            maxHealth: cfg.maxHealth,
            velocity: new THREE.Vector3(),
            fireCooldown: 1.0 + Math.random() * 1.5,
            strafePhase: Math.random() * Math.PI * 2,
            stunTime: 0,
            active: true,
            respawnTimer: 0
        });
    }

    clearBots() {
        for (const b of this.bots) {
            this.scene.remove(b.mesh);
        }
        this.bots = [];
        this.botScores = {};
    }

    damageBot(bot, amount, killerName, effects, onKill) {
        if (!bot.active) return false;
        bot.health -= amount;
        if (effects) effects.spawnHitSparks(bot.mesh.position, 0xffaa33, 10);

        if (bot.health <= 0) {
            bot.active = false;
            bot.mesh.visible = false;
            bot.respawnTimer = 4.0;
            if (this.botScores[bot.username]) {
                this.botScores[bot.username].deaths++;
            }
            if (effects) effects.spawnExplosion(bot.mesh.position.clone(), 0xff5522, 34);
            if (onKill) onKill(killerName, `${bot.username} (AI)`, bot.mesh.position.clone());
            return true;
        }
        return false;
    }

    update(dt, player, arena, projectiles, camera, effects) {
        if (!this.enabled || !player) return;

        const now = performance.now() / 1000;

        for (const b of this.bots) {
            if (!b.active) {
                b.respawnTimer -= dt;
                if (b.respawnTimer <= 0) {
                    const ang = Math.random() * Math.PI * 2;
                    const dist = 70 + Math.random() * 90;
                    b.mesh.position.set(Math.cos(ang) * dist, 22 + Math.random() * 35, Math.sin(ang) * dist);
                    b.health = b.maxHealth;
                    b.velocity.set(0, 0, 0);
                    b.mesh.visible = true;
                    b.active = true;
                }
                continue;
            }

            if (b.stunTime > 0) b.stunTime = Math.max(0, b.stunTime - dt);

            // Animate rotors & wings
            b.rotors.forEach(r => r.rotation.y += 18 * dt);
            if (b.wings && b.wings.length === 2) {
                b.wings[0].rotation.z = Math.sin(now * 14 + b.strafePhase) * 0.58;
                b.wings[1].rotation.z = -Math.sin(now * 14 + b.strafePhase) * 0.58;
            }

            // Billboard health bar toward camera
            b.healthBar.lookAt(camera.position);
            b.healthBg.lookAt(camera.position);
            const hpRatio = Math.max(0.01, b.health / b.maxHealth);
            b.healthBar.scale.x = hpRatio;
            b.healthBar.position.x = -2.5 * (1 - hpRatio);

            // Target player (unless player is stealthed & far away)
            const toPlayer = player.mesh.position.clone().sub(b.mesh.position);
            const dist = toPlayer.length();
            const canSee = !(player.stealthTime > 0 && dist > 30);

            const desiredDir = new THREE.Vector3();
            if (canSee && dist > 35) {
                desiredDir.copy(toPlayer).normalize();
            } else {
                // Orbit gracefully around the arena
                const orbitAngle = now * 0.45 + b.strafePhase;
                const orbitTarget = new THREE.Vector3(
                    Math.cos(orbitAngle) * 85,
                    28 + Math.sin(now * 0.9 + b.strafePhase) * 14,
                    Math.sin(orbitAngle) * 85
                );
                desiredDir.copy(orbitTarget.sub(b.mesh.position)).normalize();
            }

            // Simple lateral strafe so bots look lively
            const side = new THREE.Vector3(-desiredDir.z, 0, desiredDir.x).multiplyScalar(Math.sin(now * 1.4 + b.strafePhase) * 0.45);
            desiredDir.add(side).normalize();

            // Smooth yaw toward desiredDir
            const targetYaw = Math.atan2(-desiredDir.x, -desiredDir.z);
            let diff = targetYaw - b.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            b.mesh.rotation.y += diff * Math.min(1, 2.8 * dt);

            const speed = b.config.speed * (b.stunTime > 0 ? 0.35 : 0.62);
            const targetVel = desiredDir.multiplyScalar(speed);
            b.velocity.lerp(targetVel, Math.min(1, 3.5 * dt));

            const oldPos = b.mesh.position.clone();
            b.mesh.position.addScaledVector(b.velocity, dt);

            // Swept normal-based obstacle collisions + crash feedback (same physics as player!)
            const botHit = arena.resolveSweptCollision(oldPos, b.mesh.position, b.velocity, 2.4, 0.30);
            if (botHit) {
                const spd = botHit.impactSpeed;
                arena.spawnCrackMark(botHit.point, botHit.normal);
                if (effects) {
                    if (spd >= 58) {
                        effects.spawnHitSparks(botHit.point, 0xffaa33, 12);
                        effects.spawnSmoke(botHit.point, 2, 1.5);
                        b.stunTime = Math.max(b.stunTime, 1.1);
                        b.health -= 10;
                    } else if (spd >= 28) {
                        effects.spawnHitSparks(botHit.point, 0xff9922, 8);
                        b.stunTime = Math.max(b.stunTime, 0.45);
                    } else {
                        effects.spawnHitSparks(botHit.point, 0xffe082, 4);
                    }
                }
            }

            // Banking
            b.visualGroup.rotation.z = THREE.MathUtils.lerp(b.visualGroup.rotation.z, Math.max(-0.5, Math.min(0.5, -diff * 0.8)), dt * 5);

            // Keep inside bounds (obstacles already handled via swept normal push-out & slide above!)
            const bounds = 215;
            if (Math.abs(b.mesh.position.x) > bounds) b.mesh.position.x = Math.sign(b.mesh.position.x) * bounds;
            if (Math.abs(b.mesh.position.z) > bounds) b.mesh.position.z = Math.sign(b.mesh.position.z) * bounds;
            b.mesh.position.y = Math.max(10, Math.min(82, b.mesh.position.y));

            // Occasional trail
            if (effects && Math.random() < 0.12) {
                effects.spawnTrail(b.mesh.position, b.config.trailColor, 0.55);
            }

            // Shoot at player when in range
            b.fireCooldown -= dt;
            if (canSee && b.stunTime <= 0 && dist < 130 && dist > 14 && b.fireCooldown <= 0) {
                const aim = toPlayer.clone().normalize();
                // Slight inaccuracy so combat feels fair & fun
                aim.x += (Math.random() - 0.5) * 0.09;
                aim.y += (Math.random() - 0.5) * 0.07;
                aim.z += (Math.random() - 0.5) * 0.09;
                aim.normalize();
                projectiles.shoot(b.mesh.position.clone(), aim, {
                    owner: b.id,
                    ownerName: `${b.username} (AI)`,
                    color: 0xff3366,
                    speed: 120,
                    damage: 10
                });
                b.fireCooldown = 1.6 + Math.random() * 1.4;
            }
        }
    }
}
