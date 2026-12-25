import * as THREE from 'three';

export class EffectsSystem {
    constructor(scene) {
        this.scene = scene;
        this.quality = 'high';

        // Object pools (reused meshes -> zero GC stutter!)
        this.poolSize = 220;
        this.particlePool = [];
        this.activeParticles = [];

        this.ringPool = [];
        this.activeRings = [];

        this.fireballPool = [];
        this.activeFireballs = [];

        this.flashes = [];

        const sparkGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
        const debrisGeo = new THREE.DodecahedronGeometry(0.75, 0);
        const smokeGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const ringGeo = new THREE.TorusGeometry(1, 0.12, 8, 28);
        const fireballGeo = new THREE.SphereGeometry(1, 10, 8);

        for (let i = 0; i < this.poolSize; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 1,
                depthWrite: false
            });
            const geo = i % 3 === 0 ? debrisGeo : i % 3 === 1 ? smokeGeo : sparkGeo;
            const mesh = new THREE.Mesh(geo, mat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.particlePool.push({
                mesh,
                velocity: new THREE.Vector3(),
                life: 0,
                maxLife: 1,
                shrink: 0.94,
                grow: 0,
                gravity: 0,
                spin: 0,
                baseScale: 1
            });
        }

        for (let i = 0; i < 18; i++) {
            const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.9,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            }));
            mesh.visible = false;
            this.scene.add(mesh);
            this.ringPool.push({ mesh, startScale: 1, endScale: 20, life: 0, maxLife: 0.5 });
        }

        for (let i = 0; i < 8; i++) {
            const mesh = new THREE.Mesh(fireballGeo, new THREE.MeshBasicMaterial({
                color: 0xffaa33,
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            }));
            mesh.visible = false;
            this.scene.add(mesh);
            this.fireballPool.push({ mesh, maxScale: 10, life: 0, maxLife: 0.4 });
        }

        // Speed lines overlay canvas
        this.speedCanvas = document.getElementById('speed-lines-canvas');
        this.speedCtx = this.speedCanvas ? this.speedCanvas.getContext('2d') : null;
        this.speedLines = [];
        for (let i = 0; i < 36; i++) {
            this.speedLines.push({
                angle: Math.random() * Math.PI * 2,
                radius: 0.3 + Math.random() * 0.45,
                length: 0.12 + Math.random() * 0.22,
                speed: 0.6 + Math.random() * 1.1,
                alpha: 0.25 + Math.random() * 0.55
            });
        }
        this.resizeSpeedCanvas();
    }

    setQuality(quality) {
        this.quality = quality;
    }

    resizeSpeedCanvas() {
        if (!this.speedCanvas) return;
        this.speedCanvas.width = window.innerWidth;
        this.speedCanvas.height = window.innerHeight;
    }

    _acquireParticle() {
        if (this.particlePool.length > 0) return this.particlePool.pop();
        return null;
    }

    _spawnPooled(position, opts) {
        const p = this._acquireParticle();
        if (!p) return;
        p.mesh.visible = true;
        p.mesh.position.copy(position);
        p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        p.baseScale = opts.scale || 1;
        p.mesh.scale.setScalar(p.baseScale);
        p.mesh.material.color.setHex(opts.color !== undefined ? opts.color : 0xffffff);
        p.mesh.material.opacity = opts.opacity !== undefined ? opts.opacity : 1;
        p.mesh.material.blending = opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
        p.velocity.copy(opts.velocity);
        p.life = opts.life || 0.5;
        p.maxLife = p.life;
        p.shrink = opts.shrink !== undefined ? opts.shrink : 0.94;
        p.grow = opts.grow || 0;
        p.gravity = opts.gravity || 0;
        p.spin = opts.spin || 0;
        this.activeParticles.push(p);
    }

    spawnTrail(position, color = 0x00f2fe, scale = 0.7) {
        if (this.quality === 'low' && Math.random() < 0.5) return;
        this._spawnPooled(position, {
            color,
            scale,
            opacity: 0.72,
            additive: true,
            velocity: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2),
            life: 0.3,
            shrink: 0.88
        });
    }

    spawnSmoke(position, count = 1, scale = 1.4) {
        const n = this.quality === 'low' ? Math.max(1, Math.floor(count * 0.5)) : count;
        for (let i = 0; i < n; i++) {
            this._spawnPooled(position, {
                color: i % 2 === 0 ? 0x3b3545 : 0x564d60,
                scale: scale * (0.8 + Math.random() * 0.5),
                opacity: 0.65,
                additive: false,
                velocity: new THREE.Vector3((Math.random() - 0.5) * 6, 4 + Math.random() * 6, (Math.random() - 0.5) * 6),
                life: 0.75 + Math.random() * 0.5,
                shrink: 1.0,
                grow: 1.8,
                gravity: 2
            });
        }
    }

    spawnHitSparks(position, color = 0xffcc44, count = 10) {
        const n = this.quality === 'low' ? Math.ceil(count * 0.5) : count;
        for (let i = 0; i < n; i++) {
            const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
            this._spawnPooled(position, {
                color: i % 3 === 0 ? 0xffffff : color,
                scale: 0.7 + Math.random() * 0.5,
                additive: true,
                velocity: dir.multiplyScalar(14 + Math.random() * 24),
                life: 0.28 + Math.random() * 0.22,
                shrink: 0.9,
                gravity: -20
            });
        }
        this.spawnFlash(position, color, 22, 0.1);
    }

    /** Layered explosion: flash + fireball + smoke + sparks + shockwave ring */
    spawnExplosion(position, color = 0xff7722, count = 26) {
        const mul = this.quality === 'low' ? 0.5 : this.quality === 'medium' ? 0.75 : 1.0;

        // 1. Flash light
        this.spawnFlash(position, 0xffeeaa, 60, 0.26);

        // 2. Expanding glowing fireball
        if (this.fireballPool.length > 0) {
            const fb = this.fireballPool.pop();
            fb.mesh.visible = true;
            fb.mesh.position.copy(position);
            fb.mesh.scale.setScalar(1.2);
            fb.mesh.material.color.setHex(color);
            fb.mesh.material.opacity = 0.92;
            fb.maxScale = 8.5 + Math.random() * 3.5;
            fb.life = 0.38;
            fb.maxLife = 0.38;
            this.activeFireballs.push(fb);
        }

        // 3. Shockwave rings
        this.spawnRing(position, color, 1.5, 22, 0.48);
        this.spawnRing(position, 0xffffff, 0.8, 14, 0.3);

        // 4. Sparks & debris
        const sparkN = Math.ceil(count * mul);
        for (let i = 0; i < sparkN; i++) {
            const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
            const isDebris = i % 4 === 0;
            this._spawnPooled(position, {
                color: isDebris ? 0x5c4033 : i % 2 === 0 ? 0xffcc44 : color,
                scale: isDebris ? 1.2 + Math.random() * 0.9 : 0.75 + Math.random() * 0.6,
                additive: !isDebris,
                velocity: dir.multiplyScalar(14 + Math.random() * 38),
                life: (isDebris ? 0.85 : 0.48) + Math.random() * 0.35,
                shrink: isDebris ? 0.96 : 0.92,
                gravity: isDebris ? -32 : -14,
                spin: isDebris ? 9 : 0
            });
        }

        // 5. Rising smoke puffs
        this.spawnSmoke(position, Math.ceil(8 * mul), 2.2);
    }

    spawnBreakDebris(position, color = 0x55cc66, count = 16) {
        const mul = this.quality === 'low' ? 0.5 : 1.0;
        const n = Math.ceil(count * mul);
        for (let i = 0; i < n; i++) {
            const dir = new THREE.Vector3((Math.random() - 0.5) * 34, 6 + Math.random() * 20, (Math.random() - 0.5) * 34);
            this._spawnPooled(position, {
                color: i % 3 === 0 ? 0xffcc44 : color,
                scale: 1.1 + Math.random() * 1.1,
                additive: false,
                velocity: dir,
                life: 0.9 + Math.random() * 0.6,
                shrink: 0.97,
                gravity: -30,
                spin: 10
            });
        }
        this.spawnSmoke(position, Math.ceil(5 * mul), 2.0);
        this.spawnRing(position, 0xffd740, 1.2, 11, 0.35);
    }

    spawnRing(position, color = 0x00f2fe, startScale = 1, endScale = 28, duration = 0.5, quaternion = null) {
        if (this.ringPool.length === 0) return;
        const r = this.ringPool.pop();
        r.mesh.visible = true;
        r.mesh.position.copy(position);
        r.mesh.material.color.setHex(color);
        r.mesh.material.opacity = 0.9;
        if (quaternion) r.mesh.quaternion.copy(quaternion);
        else r.mesh.rotation.set(Math.PI / 2, 0, 0);
        r.mesh.scale.setScalar(startScale);
        r.startScale = startScale;
        r.endScale = endScale;
        r.life = duration;
        r.maxLife = duration;
        this.activeRings.push(r);
    }

    spawnEMP(position, radius = 46) {
        this.spawnRing(position, 0x00f2fe, 2, radius, 0.58);
        const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
        this.spawnRing(position, 0x88ffff, 1.5, radius * 0.85, 0.48, q2);
        this.spawnFlash(position, 0x00f2fe, 70, 0.32);
    }

    spawnSonicScreech(position, direction) {
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.clone().normalize());
        for (let i = 0; i < 4; i++) {
            const p = position.clone().addScaledVector(direction, 4 + i * 7);
            this.spawnRing(p, 0xc055ff, 1.2 + i * 0.8, 12 + i * 4, 0.38 + i * 0.08, q);
        }
        this.spawnFlash(position, 0xc055ff, 40, 0.25);
    }

    spawnFlash(position, color = 0xffffff, distance = 25, duration = 0.14) {
        if (this.quality === 'low' || this.flashes.length > 6) return;
        const light = new THREE.PointLight(color, 5, distance);
        light.position.copy(position);
        this.scene.add(light);
        this.flashes.push({ light, life: duration, maxLife: duration });
    }

    update(dt, speedLineIntensity = 0, tintColor = '#00f2fe') {
        for (let i = this.activeParticles.length - 1; i >= 0; i--) {
            const p = this.activeParticles[i];
            p.life -= dt;
            if (p.life <= 0) {
                p.mesh.visible = false;
                this.activeParticles.splice(i, 1);
                this.particlePool.push(p);
                continue;
            }
            p.velocity.y += p.gravity * dt;
            p.mesh.position.addScaledVector(p.velocity, dt);
            if (p.grow > 0) {
                p.mesh.scale.addScalar(p.grow * dt);
            } else {
                p.mesh.scale.multiplyScalar(Math.pow(p.shrink, dt * 60));
            }
            if (p.spin > 0) {
                p.mesh.rotation.x += p.spin * dt;
                p.mesh.rotation.y += p.spin * 0.8 * dt;
            }
            p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.9);
        }

        for (let i = this.activeRings.length - 1; i >= 0; i--) {
            const r = this.activeRings[i];
            r.life -= dt;
            if (r.life <= 0) {
                r.mesh.visible = false;
                this.activeRings.splice(i, 1);
                this.ringPool.push(r);
                continue;
            }
            const t = 1 - r.life / r.maxLife;
            const easeOut = 1 - Math.pow(1 - t, 3);
            r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, easeOut));
            r.mesh.material.opacity = (1 - t) * 0.85;
        }

        for (let i = this.activeFireballs.length - 1; i >= 0; i--) {
            const fb = this.activeFireballs[i];
            fb.life -= dt;
            if (fb.life <= 0) {
                fb.mesh.visible = false;
                this.activeFireballs.splice(i, 1);
                this.fireballPool.push(fb);
                continue;
            }
            const t = 1 - fb.life / fb.maxLife;
            fb.mesh.scale.setScalar(THREE.MathUtils.lerp(1.2, fb.maxScale, 1 - Math.pow(1 - t, 2)));
            fb.mesh.material.opacity = (1 - t) * 0.9;
        }

        for (let i = this.flashes.length - 1; i >= 0; i--) {
            const f = this.flashes[i];
            f.life -= dt;
            if (f.life <= 0) {
                this.scene.remove(f.light);
                this.flashes.splice(i, 1);
                continue;
            }
            f.light.intensity = 5 * (f.life / f.maxLife);
        }

        this.updateSpeedLines(dt, speedLineIntensity, tintColor);
    }

    updateSpeedLines(dt, intensity, tintColor) {
        if (!this.speedCtx || !this.speedCanvas) return;
        const w = this.speedCanvas.width;
        const h = this.speedCanvas.height;
        this.speedCtx.clearRect(0, 0, w, h);
        if (intensity <= 0.04) return;

        const cx = w * 0.5;
        const cy = h * 0.5;
        const maxR = Math.hypot(cx, cy);

        this.speedCtx.save();
        this.speedCtx.lineCap = 'round';
        this.speedCtx.strokeStyle = tintColor;

        for (const line of this.speedLines) {
            line.radius += line.speed * intensity * dt * 1.4;
            if (line.radius > 1.05) {
                line.radius = 0.28 + Math.random() * 0.16;
                line.angle = Math.random() * Math.PI * 2;
            }
            const r1 = line.radius * maxR;
            const r2 = (line.radius + line.length * (0.6 + intensity * 0.8)) * maxR;
            this.speedCtx.globalAlpha = line.alpha * intensity * 0.5;
            this.speedCtx.lineWidth = 1.5 + intensity * 2.0;
            this.speedCtx.beginPath();
            this.speedCtx.moveTo(cx + Math.cos(line.angle) * r1, cy + Math.sin(line.angle) * r1);
            this.speedCtx.lineTo(cx + Math.cos(line.angle) * r2, cy + Math.sin(line.angle) * r2);
            this.speedCtx.stroke();
        }
        this.speedCtx.restore();
    }
}
