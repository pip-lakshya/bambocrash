import * as THREE from 'three';

/**
 * Procedural Voronoi Fracture system for destructible pagoda towers & spires.
 * Generates irregular faceted masonry/bamboo/neon chunks derived from local
 * Voronoi cell perturbations so destroyed towers shatter into realistic pieces
 * that tumble outward, bounce off the deck, spin, and dissolve.
 */
export class VoronoiFractureSystem {
    constructor(scene) {
        this.scene = scene;
        this.activeChunks = [];
        this.quality = 'high';

        // Precompute 6 distinct irregular Voronoi-style faceted shard geometries
        this.chunkGeos = [];
        for (let i = 0; i < 6; i++) {
            this.chunkGeos.push(this._buildVoronoiChunkGeo(100 + i * 37));
        }
    }

    _buildVoronoiChunkGeo(seed) {
        let s = seed;
        const rand = () => {
            s = (s * 16807) % 2147483647;
            return (s - 1) / 2147483646;
        };

        // Start from a subdivided box/convex proxy and clip/flatten vertices toward
        // random fracture planes (approximating a 3D Voronoi cell polytope cleanly).
        const geo = new THREE.BoxGeometry(2.8, 3.0, 2.2, 2, 2, 2);
        const pos = geo.attributes.position;
        const planeCount = 5;
        const planes = [];
        for (let p = 0; p < planeCount; p++) {
            const n = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
            const d = 0.75 + rand() * 0.65;
            planes.push({ n, d });
        }

        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            v.x *= 0.85 + rand() * 0.35;
            v.y *= 0.8 + rand() * 0.4;
            v.z *= 0.85 + rand() * 0.35;
            // Slice against Voronoi neighbor half-spaces
            for (const pl of planes) {
                const dist = v.dot(pl.n) - pl.d;
                if (dist > 0) {
                    v.addScaledVector(pl.n, -dist * 0.82);
                }
            }
            pos.setXYZ(i, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        return geo;
    }

    setQuality(quality) {
        this.quality = quality;
    }

    shatterTower(origin, height = 48, accentColor = 0x00f2fe, baseColor = 0x86c982, deckY = origin.y - height * 0.45) {
        const count = this.quality === 'low' ? 8 : this.quality === 'medium' ? 14 : 22;

        // Seed Voronoi cell centroids evenly through the tower volume
        for (let i = 0; i < count; i++) {
            const fracY = i / count;
            const localY = (fracY - 0.45) * height * 0.85;
            const angle = i * 2.39996 + Math.random() * 0.5; // golden angle spread
            const radius = 1.5 + Math.random() * 4.8 * (1 - fracY * 0.35);

            const isNeon = i % 5 === 0;
            const isRoof = i % 4 === 1;
            const col = isNeon ? accentColor : isRoof ? 0x4b426b : (i % 2 === 0 ? baseColor : 0xc2926d);

            const mat = new THREE.MeshStandardMaterial({
                color: col,
                emissive: isNeon ? accentColor : 0x221822,
                emissiveIntensity: isNeon ? 0.65 : 0.08,
                roughness: isRoof ? 0.45 : 0.78,
                metalness: isRoof ? 0.42 : 0.08,
                flatShading: true,
                transparent: true,
                opacity: 1.0
            });

            const geo = this.chunkGeos[i % this.chunkGeos.length];
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(
                origin.x + Math.cos(angle) * radius,
                origin.y + localY,
                origin.z + Math.sin(angle) * radius
            );
            const sx = 0.75 + Math.random() * 1.15;
            const sy = 0.8 + Math.random() * 1.3;
            const sz = 0.7 + Math.random() * 1.1;
            mesh.scale.set(sx, sy, sz);
            mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            this.scene.add(mesh);

            const outSpeed = 12 + Math.random() * 24;
            const velocity = new THREE.Vector3(
                Math.cos(angle) * outSpeed,
                8 + Math.random() * 18 + fracY * 10,
                Math.sin(angle) * outSpeed
            );
            const rotVel = new THREE.Vector3(
                (Math.random() - 0.5) * 6.5,
                (Math.random() - 0.5) * 6.5,
                (Math.random() - 0.5) * 6.5
            );

            this.activeChunks.push({
                mesh,
                velocity,
                rotVel,
                deckY: deckY + 1.5,
                life: 3.1 + Math.random() * 1.1,
                maxLife: 3.8,
                bounced: false
            });
        }
    }

    update(dt) {
        for (let i = this.activeChunks.length - 1; i >= 0; i--) {
            const c = this.activeChunks[i];
            c.life -= dt;
            if (c.life <= 0) {
                this.scene.remove(c.mesh);
                c.mesh.material.dispose();
                this.activeChunks.splice(i, 1);
                continue;
            }

            c.velocity.y -= 36 * dt;
            c.mesh.position.addScaledVector(c.velocity, dt);
            c.mesh.rotation.x += c.rotVel.x * dt;
            c.mesh.rotation.y += c.rotVel.y * dt;
            c.mesh.rotation.z += c.rotVel.z * dt;

            // Bounce once off the island deck for realistic weight
            if (!c.bounced && c.mesh.position.y < c.deckY && c.velocity.y < 0) {
                c.mesh.position.y = c.deckY;
                c.velocity.y *= -0.35;
                c.velocity.x *= 0.65;
                c.velocity.z *= 0.65;
                c.rotVel.multiplyScalar(0.5);
                c.bounced = true;
            }

            // Smooth shrink & fade near end of life
            const fadeT = Math.min(1, c.life / 1.0);
            c.mesh.material.opacity = fadeT;
            if (fadeT < 0.85) {
                c.mesh.scale.multiplyScalar(0.985);
            }
        }
    }
}
