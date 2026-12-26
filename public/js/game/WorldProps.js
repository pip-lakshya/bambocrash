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

            // Sweeping two-joint articulated dragon wings (shoulder + outer flapping wingtip)
            const buildDragonWing = (side) => {
                const wPivot = new THREE.Group();
                wPivot.position.set(side * 1.15, 0.55, 5.2);

                const innerArm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.48, 0.72), hornMat);
                innerArm.position.set(side * 3.1, 0, -0.35);
                const innerMembrane = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 5.8), wingMat);
                innerMembrane.position.set(side * 3.3, 0, 2.2);
                innerMembrane.rotation.x = -Math.PI / 2;

                const outerPivot = new THREE.Group();
                outerPivot.position.set(side * 6.0, 0, -0.2);
                const outerArm = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 0.54), hornMat);
                outerArm.position.set(side * 3.6, 0, -0.4);
                outerArm.rotation.y = side * -0.18;
                const outerMembrane = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4.9), wingMat);
                outerMembrane.position.set(side * 3.8, 0, 1.8);
                outerMembrane.rotation.x = -Math.PI / 2;
                outerMembrane.rotation.z = side * -0.18;
                const tip = new THREE.Mesh(new THREE.ConeGeometry(1.4, 4.8, 4).rotateZ(side * -Math.PI / 2), wingMat);
                tip.position.set(side * 7.8, 0.05, 0.25);

                outerPivot.add(outerArm, outerMembrane, tip);
                wPivot.add(innerArm, innerMembrane, outerPivot);
                wPivot.userData.outerPivot = outerPivot;
                return wPivot;
            };

            const wingL = buildDragonWing(-1);
            const wingR = buildDragonWing(1);
            root.add(wingL, wingR);

            // ONE continuous connected serpentine body + tapering tail (zero gaps!)
            const bodyLen = 36;
            const bodyGeo = new THREE.CylinderGeometry(1.0, 1.0, bodyLen, 10, 22, false);
            bodyGeo.rotateX(Math.PI / 2); // Align along +Z (head at z=0, tail at z=+36)
            bodyGeo.translate(0, 0, bodyLen * 0.5);

            const bPos = bodyGeo.attributes.position;
            const basePositions = Float32Array.from(bPos.array);
            for (let i = 0; i < bPos.count; i++) {
                const z = basePositions[i * 3 + 2];
                const t = Math.max(0, Math.min(1, z / bodyLen));
                // Muscular neck -> wide chest around wings -> sleek tapering tail
                const chestBulge = Math.exp(-Math.pow((t - 0.16) / 0.12, 2)) * 1.45;
                const radius = Math.max(0.18, 1.55 * (1 - Math.pow(t, 0.85)) + chestBulge);
                const x = basePositions[i * 3] * radius;
                const y = basePositions[i * 3 + 1] * radius * 0.92;
                basePositions[i * 3] = x;
                basePositions[i * 3 + 1] = y;
                bPos.setXYZ(i, x, y, z);
            }
            bodyGeo.computeVertexNormals();

            const bodyMesh = new THREE.Mesh(bodyGeo, scaleMat);
            root.add(bodyMesh);

            // Dorsal glowing ember spine fins hugging the continuous body
            const spineMeshes = [];
            for (let s = 1; s < 10; s++) {
                const t = s / 10;
                const z = t * (bodyLen - 3);
                const size = THREE.MathUtils.lerp(1.35, 0.42, t);
                const fin = new THREE.Mesh(new THREE.ConeGeometry(size * 0.42, size * 1.85, 4), eyeMat);
                fin.position.set(0, size * 1.25 + (t < 0.28 ? 0.6 : 0.1), z);
                fin.rotation.x = -0.35;
                root.add(fin);
                spineMeshes.push({ mesh: fin, baseZ: z, baseY: fin.position.y, t });
            }

            // Glowing barbed tail spade smoothly attached to the end of the body
            const tail = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.0, 4).rotateX(Math.PI / 2), eyeMat);
            tail.position.z = bodyLen + 1.4;
            root.add(tail);

            root.scale.setScalar(cfg.scale);
            this.darkGroup.add(root);
            this.dragons.push({
                root,
                wingL,
                wingR,
                headGroup,
                bodyMesh,
                basePositions,
                bodyLen,
                spineMeshes,
                tail,
                cfg
            });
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
        const maxLanterns = quality === 'low' ? 12 : quality === 'medium' ? 28 : this.lanterns.length;
        for (const l of this.lanterns) {
            l.mesh.visible = l.index < maxLanterns;
        }
        const maxDragons = quality === 'low' ? 1 : quality === 'medium' ? 2 : this.dragons.length;
        this.dragons.forEach((d, i) => { d.root.visible = i < maxDragons; });
        const maxWyverns = quality === 'low' ? 2 : quality === 'medium' ? 4 : this.wyverns.length;
        this.wyverns.forEach((w, i) => { w.root.visible = i < maxWyverns; });
    }

    update(dt) {
        this.time += dt;

        if (this.world === 'dark') {
            // Animate soaring Shadow Sky Dragons (skip hidden ones on Low/Med!)
            for (const d of this.dragons) {
                if (!d.root.visible) continue;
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

                // Two-joint smooth dragon wingbeat (outer wingtip lags naturally behind shoulder)
                const wingPhase = this.time * 2.9 + phase;
                const flap = Math.sin(wingPhase) * 0.52;
                const outerLag = Math.sin(wingPhase - 0.85) * 0.46;
                d.wingL.rotation.z = flap;
                d.wingR.rotation.z = -flap;
                d.wingL.userData.outerPivot.rotation.z = outerLag;
                d.wingR.userData.outerPivot.rotation.z = -outerLag;

                // Continuous sinusoidal slither wave along the single connected body & tail
                const attr = d.bodyMesh.geometry.attributes.position;
                const arr = attr.array;
                const base = d.basePositions;
                const invLen = 1 / d.bodyLen;
                for (let i = 0; i < arr.length; i += 3) {
                    const bz = base[i + 2];
                    const t = Math.max(0, Math.min(1, bz * invLen));
                    const waveAmp = t * 3.2;
                    arr[i] = base[i] + Math.sin(this.time * 3.4 - t * 6.2 + phase) * waveAmp;
                    arr[i + 1] = base[i + 1] + Math.cos(this.time * 2.6 - t * 5.0 + phase) * (waveAmp * 0.45);
                }
                attr.needsUpdate = true;

                // Move dorsal spines & barbed tail tip cleanly along the exact same curve
                for (const sp of d.spineMeshes) {
                    const amp = sp.t * 3.2;
                    sp.mesh.position.x = Math.sin(this.time * 3.4 - sp.t * 6.2 + phase) * amp;
                    sp.mesh.position.y = sp.baseY + Math.cos(this.time * 2.6 - sp.t * 5.0 + phase) * (amp * 0.45);
                }
                d.tail.position.x = Math.sin(this.time * 3.4 - 6.2 + phase) * 3.2;
                d.tail.position.y = Math.cos(this.time * 2.6 - 5.0 + phase) * 1.44;
                d.tail.rotation.y = Math.cos(this.time * 3.4 - 6.2 + phase) * 0.35;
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
