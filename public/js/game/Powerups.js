import * as THREE from 'three';

export class PowerupSystem {
    constructor(scene) {
        this.scene = scene;
        this.powerups = [];
        this.time = 0;

        this.healMat = new THREE.MeshStandardMaterial({
            color: 0x33ff88,
            emissive: 0x11cc55,
            emissiveIntensity: 0.9,
            roughness: 0.25,
            flatShading: true
        });
        this.energyMat = new THREE.MeshStandardMaterial({
            color: 0xffd740,
            emissive: 0xff9900,
            emissiveIntensity: 0.9,
            roughness: 0.2,
            flatShading: true
        });
        this.speedMat = new THREE.MeshStandardMaterial({
            color: 0x00f2fe,
            emissive: 0x0099cc,
            emissiveIntensity: 0.9,
            roughness: 0.2,
            flatShading: true
        });

        this.ringGeo = new THREE.TorusGeometry(2.0, 0.14, 6, 16);
        this.spawnPowerups();
    }

    spawnPowerups() {
        const types = ['heal', 'energy', 'speed'];
        for (let i = 0; i < 24; i++) {
            const type = types[i % types.length];
            const group = new THREE.Group();

            let core;
            if (type === 'heal') {
                const bar1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.7), this.healMat);
                const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.2, 0.7), this.healMat);
                core = new THREE.Group();
                core.add(bar1, bar2);
            } else if (type === 'energy') {
                core = new THREE.Mesh(new THREE.OctahedronGeometry(1.35, 0), this.energyMat);
            } else {
                core = new THREE.Mesh(new THREE.TetrahedronGeometry(1.5, 0), this.speedMat);
            }

            const ringColor = type === 'heal' ? 0x33ff88 : type === 'energy' ? 0xffd740 : 0x00f2fe;
            const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
                color: ringColor,
                transparent: true,
                opacity: 0.7
            }));
            ring.rotation.x = Math.PI / 2;

            group.add(core, ring);

            const angle = (i / 24) * Math.PI * 2;
            const radius = 38 + (i % 4) * 38;
            const y = 14 + (i % 5) * 9;
            group.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

            this.scene.add(group);
            this.powerups.push({
                mesh: group,
                core,
                ring,
                type,
                active: true,
                baseY: y,
                phase: i * 0.7
            });
        }
    }

    update(dt) {
        this.time += dt;
        for (const p of this.powerups) {
            if (!p.active) continue;
            p.core.rotation.y += 2.1 * dt;
            p.core.rotation.x += 0.9 * dt;
            p.ring.rotation.z -= 1.6 * dt;
            p.mesh.position.y = p.baseY + Math.sin(this.time * 2.4 + p.phase) * 1.4;
        }
    }

    checkCollision(droneMesh, onPickup) {
        const pos = droneMesh.position;
        for (const p of this.powerups) {
            if (!p.active) continue;
            if (p.mesh.position.distanceTo(pos) < 5.2) {
                p.active = false;
                p.mesh.visible = false;
                onPickup(p.type, p.mesh.position.clone());

                setTimeout(() => {
                    p.active = true;
                    p.mesh.visible = true;
                }, 10000);
            }
        }
    }
}
