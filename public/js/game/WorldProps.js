import * as THREE from 'three';

/**
 * World-specific atmospheric life & spectacle:
 * - The World of Dark: articulated soaring Shadow Dragons & Abyssal Wyverns
 *   under a crimson blood-sky.
 * - The Festive Village: glowing drifting Sky Lanterns & periodic aerial
 *   Firecracker / Firework bursts (powered by GPUParticleSystem).
 */
export class WorldProps {
    constructor(scene, effects = null) {
        this.scene = scene;
        this.effects = effects;
        this.world = 'dark';
        this.quality = 'high';
        this.time = 0;

        this.darkGroup = new THREE.Group();
        this.festiveGroup = new THREE.Group();
        this.scene.add(this.darkGroup);
        this.scene.add(this.festiveGroup);

        this.dragons = [];
        this.wyverns = [];
        this.lanterns = [];
        this.fireworkTimer = 1.2;
        this.activeRockets = [];

        this._buildDarkBeasts();
        this._buildFestiveLanterns();
        this.setWorld('dark');
    }

    _buildDarkBeasts() {
        const scaleMat = new THREE.MeshStandardMaterial({
            color: 0x1a0b12,
            emissive: 0x3a070c,
            emissiveIntensity: 0.45,
            roughness: 0.65,
            metalness: 0.35,
            flatShading: true
        });
        const wingMat = new THREE.MeshStandardMaterial({
            color: 0x4d0d16,
            emissive: 0x8f1616,
            emissiveIntensity: 0.52,
            roughness: 0.72,
            side: THREE.DoubleSide
        });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f });
        const hornMat = new THREE.MeshStandardMaterial({ color: 0x3b1a1c, roughness: 0.4, metalness: 0.5 });

        // 3 Massive articulated Shadow Sky Dragons soaring above the floating city
        const dragonConfigs = [
            { radius: 135, height: 68, speed: 0.24, phase: 0.0, scale: 1.45, dir: 1 },
            { radius: 175, height: 92, speed: 0.19, phase: 2.2, scale: 1.75, dir: -1 },
            { radius: 105, height: 112, speed: 0.29, phase: 4.3, scale: 1.25, dir: 1 }
        ];

        for (const cfg of dragonConfigs) {
            const root = new THREE.Group();
            const segments = [];
            const segCount = 9;

            // Dragon head with glowing crimson eyes & swept horns
            const headGroup = new THREE.Group();
            const snout = new THREE.Mesh(new THREE.ConeGeometry(2.1, 6.2, 5).rotateX(-Math.PI / 2), scaleMat);
            snout.position.z = -2.2;
            const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 0), scaleMat);
            headGroup.add(snout, cranium);

            const eyeGeo = new THREE.SphereGeometry(0.42, 6, 6);
            const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
            eyeL.position.set(-1.1, 0.55, -1.6);
            const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
            eyeR.position.set(1.1, 0.55, -1.6);
            headGroup.add(eyeL, eyeR);

            const hornGeo = new THREE.ConeGeometry(0.42, 4.2, 4);
            const hornL = new THREE.Mesh(hornGeo, hornMat);
            hornL.position.set(-1.2, 2.2, 1.4);
            hornL.rotation.set(-0.9, 0, 0.35);
            const hornR = new THREE.Mesh(hornGeo, hornMat);
            hornR.position.set(1.2, 2.2, 1.4);
            hornR.rotation.set(-0.9, 0, -0.35);
            headGroup.add(hornL, hornR);

            root.add(headGroup);
            segments.push(headGroup);

            // Sweeping articulated dragon wings on chest segment
            const buildDragonWing = (side) => {
                const wPivot = new THREE.Group();
                wPivot.position.set(side * 1.4, 0.6, 2.5);

                const arm = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.45, 0.7), hornMat);
                arm.position.set(side * 5.5, 0, -0.6);
                arm.rotation.y = side * -0.18;

                const membrane = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 6.2), wingMat);
                membrane.position.set(side * 6.8, 0, 2.2);
                membrane.rotation.x = -Math.PI / 2;
                membrane.rotation.z = side * -0.22;

                const tip = new THREE.Mesh(new THREE.ConeGeometry(1.6, 5.2, 4).rotateZ(side * -Math.PI / 2), wingMat);
                tip.position.set(side * 13.8, 0.1, 0.2);

                wPivot.add(arm, membrane, tip);
                return wPivot;
            };

            const wingL = buildDragonWing(-1);
            const wingR = buildDragonWing(1);
            root.add(wingL, wingR);

            // Undulating spine segments with glowing ember dorsal spines
            for (let s = 1; s < segCount; s++) {
                const t = s / segCount;
                const r = THREE.MathUtils.lerp(2.2, 0.55, t);
                const body = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), scaleMat);
                const spine = new THREE.Mesh(new THREE.ConeGeometry(r * 0.4, r * 1.7, 4), eyeMat);
                spine.position.y = r * 1.1;
                const segGroup = new THREE.Group();
                segGroup.position.z = s * 3.8;
                segGroup.add(body, spine);
                root.add(segGroup);
                segments.push(segGroup);
            }

            // Glowing barbed tail tip
            const tail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.8, 4).rotateX(Math.PI / 2), eyeMat);
            tail.position.z = segCount * 3.8 + 1.8;
            root.add(tail);
            segments.push(tail);

            root.scale.setScalar(cfg.scale);
            this.darkGroup.add(root);
            this.dragons.push({ root, wingL, wingR, segments, cfg });
        }

        // 7 Smaller circling Abyssal Wyverns / Shadow Phoenixes
        const wyvernGeoBody = new THREE.ConeGeometry(0.95, 4.4, 5).rotateX(-Math.PI / 2);
        const wyvernWingGeo = new THREE.PlaneGeometry(5.8, 2.2);
        for (let i = 0; i < 7; i++) {
            const g = new THREE.Group();
            const body = new THREE.Mesh(wyvernGeoBody, scaleMat);
            const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.32, 5, 5), eyeMat);
            eyeGlow.position.set(0, 0.25, -1.8);

            const wL = new THREE.Group();
            const wLm = new THREE.Mesh(wyvernWingGeo, wingMat);
            wLm.position.set(-2.9, 0, 0.2);
            wLm.rotation.x = -Math.PI / 2;
            wL.add(wLm);

            const wR = new THREE.Group();
            const wRm = new THREE.Mesh(wyvernWingGeo, wingMat);
            wRm.position.set(2.9, 0, 0.2);
            wRm.rotation.x = -Math.PI / 2;
            wR.add(wRm);

            g.add(body, eyeGlow, wL, wR);
            const cfg = {
                radius: 75 + (i % 4) * 38,
                height: 44 + (i % 5) * 18,
                speed: 0.36 + (i % 3) * 0.11,
                phase: (i / 7) * Math.PI * 2,
                dir: i % 2 === 0 ? 1 : -1
            };
            this.darkGroup.add(g);
            this.wyverns.push({ root: g, wL, wR, cfg });
        }
    }

    _buildFestiveLanterns() {
        const lanternColors = [0xffc44d, 0xff7b42, 0xff4f87, 0xffe680, 0xff9a3c];
        const bodyGeo = new THREE.CylinderGeometry(0.95, 0.72, 2.1, 8);
        const capGeo = new THREE.CylinderGeometry(0.58, 0.65, 0.22, 8);
        const flameGeo = new THREE.SphereGeometry(0.45, 6, 6);
        const tasselGeo = new THREE.CylinderGeometry(0.08, 0.18, 0.9, 5);
        const capMat = new THREE.MeshBasicMaterial({ color: 0x5c2b1d });
        const flameMat = new THREE.MeshBasicMaterial({ color: 0xfff8cc });

        for (let i = 0; i < 48; i++) {
            const g = new THREE.Group();
            const color = lanternColors[i % lanternColors.length];
            const paperMat = new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.92
            });
            const body = new THREE.Mesh(bodyGeo, paperMat);
            const topCap = new THREE.Mesh(capGeo, capMat);
            topCap.position.y = 1.08;
            const flame = new THREE.Mesh(flameGeo, flameMat);
            flame.position.y = -0.35;
            const tassel = new THREE.Mesh(tasselGeo, new THREE.MeshBasicMaterial({ color: 0xff3344 }));
            tassel.position.y = -1.45;
            g.add(body, topCap, flame, tassel);

            // Soft additive halo glow around each sky lantern
            const halo = new THREE.Mesh(
                new THREE.SphereGeometry(2.05, 8, 8),
                new THREE.MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity: 0.18,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                })
            );
            g.add(halo);

            const angle = (i / 48) * Math.PI * 2 + Math.random() * 0.4;
            const dist = 18 + Math.random() * 175;
            const y = -8 + Math.random() * 115;
            g.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
            const s = 0.8 + Math.random() * 0.75;
            g.scale.setScalar(s);

            this.festiveGroup.add(g);
            this.lanterns.push({
                mesh: g,
                baseX: g.position.x,
                baseZ: g.position.z,
                riseSpeed: 2.2 + Math.random() * 2.8,
                swayAmp: 2.2 + Math.random() * 3.0,
                swayFreq: 0.7 + Math.random() * 0.7,
                phase: Math.random() * Math.PI * 2,
                index: i
            });
        }
    }

    _launchFirework() {
        const angle = Math.random() * Math.PI * 2;
        const dist = 55 + Math.random() * 135;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const targetY = 58 + Math.random() * 52;
        const palettes = [0xffd740, 0xff2a85, 0x00f2fe, 0x55ff88, 0xff8833];
        const color = palettes[Math.floor(Math.random() * palettes.length)];

        this.activeRockets.push({
            pos: new THREE.Vector3(x, -10, z),
            targetY,
            speed: 55 + Math.random() * 22,
            color,
            trailAccum: 0
        });
    }

    setWorld(world = 'dark') {
        this.world = world === 'festive' ? 'festive' : 'dark';
        this.darkGroup.visible = this.world === 'dark';
        this.festiveGroup.visible = this.world === 'festive';
    }

    setQuality(quality) {
        this.quality = quality;
        const maxLanterns = quality === 'low' ? 18 : quality === 'medium' ? 32 : this.lanterns.length;
        for (const l of this.lanterns) {
            l.mesh.visible = l.index < maxLanterns;
        }
        const maxWyverns = quality === 'low' ? 3 : quality === 'medium' ? 5 : this.wyverns.length;
        this.wyverns.forEach((w, i) => { w.root.visible = i < maxWyverns; });
    }

    update(dt) {
        this.time += dt;

        if (this.world === 'dark') {
            // Animate soaring Shadow Sky Dragons
            for (const d of this.dragons) {
                const { radius, height, speed, phase, dir } = d.cfg;
                const a = this.time * speed * dir + phase;
                const x = Math.cos(a) * radius;
                const z = Math.sin(a) * radius + Math.sin(a * 2.0) * 28;
                const y = height + Math.sin(this.time * 0.7 + phase) * 14;
                d.root.position.set(x, y, z);

                const na = a + 0.04 * dir;
                const nx = Math.cos(na) * radius;
                const nz = Math.sin(na) * radius + Math.sin(na * 2.0) * 28;
                const ny = height + Math.sin((this.time + 0.1) * 0.7 + phase) * 14;
                d.root.lookAt(nx, ny, nz);
                d.root.rotateY(Math.PI);

                // Powerful slow wingbeat
                const flap = Math.sin(this.time * 3.1 + phase) * 0.58;
                d.wingL.rotation.z = flap;
                d.wingR.rotation.z = -flap;

                // Serpentine spine wave
                for (let s = 1; s < d.segments.length; s++) {
                    const seg = d.segments[s];
                    seg.position.x = Math.sin(this.time * 3.8 - s * 0.55 + phase) * (0.45 + s * 0.22);
                    seg.position.y = Math.cos(this.time * 3.0 - s * 0.45 + phase) * (0.35 + s * 0.16);
                }
            }

            // Animate circling Abyssal Wyverns
            for (const w of this.wyverns) {
                if (!w.root.visible) continue;
                const { radius, height, speed, phase, dir } = w.cfg;
                const a = this.time * speed * dir + phase;
                const x = Math.cos(a) * radius;
                const z = Math.sin(a) * radius;
                const y = height + Math.sin(this.time * 1.4 + phase) * 8;
                w.root.position.set(x, y, z);

                const na = a + 0.05 * dir;
                w.root.lookAt(Math.cos(na) * radius, y, Math.sin(na) * radius);
                w.root.rotateY(Math.PI);

                const flap = Math.sin(this.time * 6.5 + phase) * 0.65;
                w.wL.rotation.z = flap;
                w.wR.rotation.z = -flap;
            }
        } else {
            // Animate gently drifting Sky Lanterns
            for (const l of this.lanterns) {
                if (!l.mesh.visible) continue;
                l.mesh.position.y += l.riseSpeed * dt;
                l.mesh.position.x = l.baseX + Math.sin(this.time * l.swayFreq + l.phase) * l.swayAmp;
                l.mesh.position.z = l.baseZ + Math.cos(this.time * l.swayFreq * 0.8 + l.phase) * l.swayAmp;
                l.mesh.rotation.z = Math.sin(this.time * l.swayFreq + l.phase) * 0.1;
                if (l.mesh.position.y > 125) {
                    l.mesh.position.y = -18;
                }
            }

            // Launch periodic Festive Firecrackers / Fireworks over the village
            this.fireworkTimer -= dt;
            if (this.fireworkTimer <= 0) {
                this._launchFirework();
                if (this.quality === 'high' && Math.random() < 0.45) {
                    this._launchFirework();
                }
                this.fireworkTimer = this.quality === 'low' ? 2.6 : 1.5 + Math.random() * 1.2;
            }

            // Update ascending rockets & trigger GPU firework blossom bursts
            const gpu = this.effects?.gpuParticles;
            for (let i = this.activeRockets.length - 1; i >= 0; i--) {
                const r = this.activeRockets[i];
                r.pos.y += r.speed * dt;
                r.trailAccum += dt;
                if (gpu && r.trailAccum > 0.04) {
                    r.trailAccum = 0;
                    gpu.emit(r.pos, new THREE.Vector3((Math.random() - 0.5) * 4, -8, (Math.random() - 0.5) * 4), {
                        colorA: 0xfff5cc,
                        colorB: r.color,
                        life: 0.35,
                        size: 2.4,
                        gravity: -10,
                        type: 0
                    });
                }

                if (r.pos.y >= r.targetY) {
                    if (gpu) {
                        const burstCount = this.quality === 'low' ? 22 : this.quality === 'medium' ? 36 : 52;
                        const v = new THREE.Vector3();
                        for (let b = 0; b < burstCount; b++) {
                            const theta = Math.random() * Math.PI * 2;
                            const phi = Math.acos(2 * Math.random() - 1);
                            const spd = 18 + Math.random() * 26;
                            v.set(
                                Math.sin(phi) * Math.cos(theta) * spd,
                                Math.cos(phi) * spd,
                                Math.sin(phi) * Math.sin(theta) * spd
                            );
                            gpu.emit(r.pos, v, {
                                colorA: 0xffffff,
                                colorB: b % 4 === 0 ? 0xffd740 : r.color,
                                life: 1.0 + Math.random() * 0.75,
                                size: 3.4 + Math.random() * 2.4,
                                gravity: -12,
                                type: 0
                            });
                        }
                    }
                    this.activeRockets.splice(i, 1);
                }
            }
        }
    }
}
