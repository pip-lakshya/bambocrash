import * as THREE from 'three';
import { getPBRTextures } from './Textures.js';
import { buildErodedTerrainGeometry, buildErodedIslandBottomGeometry, sampleErodedTerrainHeight } from './HydraulicErosion.js';
import { applyTriplanarMapping } from './TriplanarMaterial.js';
import { createInteriorWindowMaterial } from './InteriorMapping.js';
import { VolumetricClouds } from './VolumetricClouds.js';
import { VoronoiFractureSystem } from './VoronoiFracture.js';

function seededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function() {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

export class Arena {
    constructor(scene) {
        this.scene = scene;
        this.obstacles = [];
        this.destructibles = new Map(); // structId -> { id, mesh, group, hp, maxHp, pos, radius, type, alive, color }
        this.breakables = [];
        this.windTunnels = [];
        this.waterfalls = [];
        this.clouds = [];
        this.classicClouds = [];
        this.islandRocks = [];
        this.classicIslandRocks = [];
        this.interiorMeshes = [];
        this.interiorMats = [];
        this.quality = 'high';
        this.world = 'dark';
        this.time = 0;

        this.pbr = getPBRTextures();
        this.rand = seededRandom(42077);
        this.sunDir = new THREE.Vector3(0.45, 0.24, -0.86).normalize();
        this.voronoiFracture = new VoronoiFractureSystem(scene);

        this.generateSky();
        this.generateWaterSea();
        this.generateErodedTerrain();
        this.generateCity();
        this.generateClouds();
    }

    generateSky() {
        const skyGeo = new THREE.SphereGeometry(720, 32, 24);
        const skyMat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
                topColor: { value: new THREE.Color(0x232056) },
                midColor: { value: new THREE.Color(0x7c4678) },
                horizonColor: { value: new THREE.Color(0xffaa66) },
                lowColor: { value: new THREE.Color(0x3b2c5c) },
                sunDir: { value: new THREE.Vector3(0.45, 0.24, -0.86).normalize() }
            },
            vertexShader: `
                varying vec3 vWorldPos;
                void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldPos = wp.xyz;
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                uniform vec3 topColor;
                uniform vec3 midColor;
                uniform vec3 horizonColor;
                uniform vec3 lowColor;
                uniform vec3 sunDir;
                varying vec3 vWorldPos;
                void main() {
                    vec3 dir = normalize(vWorldPos);
                    float h = dir.y;
                    vec3 col;
                    if (h >= 0.0) {
                        vec3 lower = mix(horizonColor, midColor, smoothstep(0.0, 0.3, h));
                        col = mix(lower, topColor, smoothstep(0.24, 0.85, h));
                    } else {
                        col = mix(horizonColor, lowColor, smoothstep(0.0, -0.35, h));
                    }
                    // Soft toned-down golden sun disc (no blinding bloom!)
                    float sunAmt = max(dot(dir, sunDir), 0.0);
                    col += vec3(1.0, 0.65, 0.3) * pow(sunAmt, 14.0) * 0.32;
                    col += vec3(1.0, 0.9, 0.72) * smoothstep(0.994, 0.998, sunAmt) * 0.65;
                    gl_FragColor = vec4(col, 1.0);
                }
            `
        });
        this.skyMat = skyMat;
        this.scene.add(new THREE.Mesh(skyGeo, skyMat));
    }

    generateWaterSea() {
        // Animated shimmering sea below the floating city
        const seaGeo = new THREE.PlaneGeometry(1400, 1400, 42, 42);
        seaGeo.rotateX(-Math.PI / 2);
        this.seaGeo = seaGeo;
        this.seaBaseY = Float32Array.from(seaGeo.attributes.position.array);

        const seaMat = new THREE.MeshStandardMaterial({
            color: 0x265c7a,
            emissive: 0x163858,
            emissiveIntensity: 0.42,
            roughness: 0.28,
            metalness: 0.45,
            flatShading: true
        });
        this.waterMesh = new THREE.Mesh(seaGeo, seaMat);
        this.waterMesh.position.y = -58;
        this.waterMesh.receiveShadow = true;
        this.scene.add(this.waterMesh);

        // Soft animated drifting cloud-sea above the shimmering ocean (The Festive Village — replaces flat rings!)
        this.classicMistGroup = new THREE.Group();
        this.cloudSeaMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: {
                uTime: { value: 0 },
                uColorA: { value: new THREE.Color(0xffe7d4) },
                uColorB: { value: new THREE.Color(0xd2b7e6) }
            },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                varying vec3 vWorldPos;
                void main() {
                    vUv = uv;
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldPos = wp.xyz;
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform float uTime;
                uniform vec3 uColorA;
                uniform vec3 uColorB;
                varying vec2 vUv;
                varying vec3 vWorldPos;

                float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
                float noise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    vec2 u = f * f * (3.0 - 2.0 * f);
                    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
                }
                void main() {
                    vec2 p = vWorldPos.xz * 0.011 + vec2(uTime * 0.035, uTime * 0.015);
                    float n = noise(p) * 0.58 + noise(p * 2.1 - uTime * 0.025) * 0.30 + noise(p * 4.2) * 0.12;
                    float distFade = 1.0 - smoothstep(140.0, 520.0, length(vWorldPos.xz));
                    float wisps = smoothstep(0.36, 0.78, n);
                    vec3 col = mix(uColorB, uColorA, n);
                    gl_FragColor = vec4(col, wisps * distFade * 0.42);
                }
            `
        });
        const cloudSeaPlane = new THREE.Mesh(new THREE.PlaneGeometry(1150, 1150).rotateX(-Math.PI / 2), this.cloudSeaMat);
        cloudSeaPlane.position.y = -48;
        this.classicMistGroup.add(cloudSeaPlane);
        this.scene.add(this.classicMistGroup);
    }

    generateErodedTerrain() {
        // Particle-based hydraulic erosion heightfield: river valleys, cliffs & surrounding mountains
        const terrainGeo = buildErodedTerrainGeometry({
            worldSize: 1180,
            segments: 84,
            waterY: -58,
            droplets: 20000,
            seed: 7731
        });

        this.terrainMatLow = new THREE.MeshLambertMaterial({
            vertexColors: true,
            flatShading: true
        });
        this.terrainMatMed = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.9,
            metalness: 0.04,
            flatShading: false
        });
        this.terrainMatHigh = applyTriplanarMapping(new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: this.pbr.stone.map,
            normalMap: this.pbr.stone.normalMap,
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughnessMap: this.pbr.stone.roughnessMap,
            roughness: 0.88,
            metalness: 0.06
        }), { scale: 0.045, sharpness: 4.0 });

        this.terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMatHigh);
        this.terrainMesh.receiveShadow = true;
        this.terrainHeightLookup = terrainGeo.userData.heightLookup || null;
        this.scene.add(this.terrainMesh);

        // Eroded island cliff materials for Low / Medium / High
        this.islandRockMatLow = new THREE.MeshLambertMaterial({
            vertexColors: true,
            flatShading: true
        });
        this.islandRockMatHigh = applyTriplanarMapping(new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: this.pbr.stone.map,
            normalMap: this.pbr.stone.normalMap,
            normalScale: new THREE.Vector2(0.6, 0.6),
            roughnessMap: this.pbr.stone.roughnessMap,
            roughness: 0.86,
            metalness: 0.08
        }), { scale: 0.08, sharpness: 4.0 });
    }

    setQuality(quality) {
        this.quality = quality;
        if (this.terrainMesh) {
            if (quality === 'low') {
                this.terrainMesh.material = this.terrainMatLow;
                this.terrainMesh.receiveShadow = false;
            } else if (quality === 'medium') {
                this.terrainMesh.material = this.terrainMatMed;
                this.terrainMesh.receiveShadow = false;
            } else {
                this.terrainMesh.material = this.terrainMatHigh;
                this.terrainMesh.receiveShadow = true;
            }
        }
        const rockMat = quality === 'low' ? this.islandRockMatLow : this.islandRockMatHigh;
        for (const rock of this.islandRocks) {
            rock.material = rockMat;
            rock.receiveShadow = quality === 'high';
        }
        if (this.volumetricClouds) {
            this.volumetricClouds.setQuality(quality);
        }
        if (this.voronoiFracture) {
            this.voronoiFracture.setQuality(quality);
        }
        // Hide interior mapping quads on Low quality for smooth mobile FPS
        const showInterior = this.world === 'dark' && quality !== 'low';
        for (const wm of this.interiorMeshes) wm.visible = showInterior;
    }

    /** Switch between 'festive' (The Festive Village) and 'dark' (The World of Dark) instantaneously. */
    setWorld(world = 'dark') {
        this.world = world === 'festive' ? 'festive' : 'dark';
        const isDark = this.world === 'dark';

        if (this.terrainMesh) this.terrainMesh.visible = isDark;
        if (this.classicMistGroup) this.classicMistGroup.visible = !isDark;
        if (this.classicCloudGroup) this.classicCloudGroup.visible = !isDark;
        if (this.volumetricClouds) {
            const vcMax = (isDark && this.quality !== 'low')
                ? (this.quality === 'medium' ? 14 : this.volumetricClouds.clouds.length)
                : 0;
            this.volumetricClouds.clouds.forEach(c => {
                c.group.visible = c.index < vcMax;
            });
        }
        for (const rock of this.islandRocks) rock.visible = isDark;
        for (const crocks of this.classicIslandRocks) crocks.visible = !isDark;
        const showInterior = isDark && this.quality !== 'low';
        for (const wm of this.interiorMeshes) wm.visible = showInterior;

        // Restore crisp bright classic bamboo/rock materials in The Festive Village
        const targetBamboo = isDark ? this.bambooMat : this.classicBambooMat;
        const targetRock = isDark ? this.rockMat : this.classicRockMat;
        if (this.bambooMeshes && targetBamboo) {
            for (const bm of this.bambooMeshes) bm.material = targetBamboo;
        }
        if (this.rockMeshes && targetRock) {
            for (const rm of this.rockMeshes) rm.material = targetRock;
        }
        if (this.classicIslandRocks && targetRock) {
            for (const cr of this.classicIslandRocks) cr.material = targetRock;
        }

        if (this.skyMat) {
            if (isDark) {
                // Dark-reddish crimson blood-sky for The World of Dark
                this.skyMat.uniforms.topColor.value.setHex(0x0b030c);
                this.skyMat.uniforms.midColor.value.setHex(0x470d19);
                this.skyMat.uniforms.horizonColor.value.setHex(0xd42d22);
                this.skyMat.uniforms.lowColor.value.setHex(0x16040a);
            } else {
                // Exact cheerful classic golden-hour sky for The Festive Village
                this.skyMat.uniforms.topColor.value.setHex(0x232056);
                this.skyMat.uniforms.midColor.value.setHex(0x7c4678);
                this.skyMat.uniforms.horizonColor.value.setHex(0xffaa66);
                this.skyMat.uniforms.lowColor.value.setHex(0x3b2c5c);
            }
        }
        // Tint volumetric cloud shader warmly crimson in The World of Dark
        if (this.volumetricClouds?.cloudMat) {
            this.volumetricClouds.cloudMat.uniforms.uBaseColor.value.setHex(isDark ? 0x3b141c : 0x6e5c82);
            this.volumetricClouds.cloudMat.uniforms.uLitColor.value.setHex(isDark ? 0xff5a36 : 0xffd2a6);
        }
    }

    generateCity() {
        const rand = this.rand;

        // Classic bright materials (The Festive Village — crisp sunlit green bamboo & stone!)
        this.classicRockMat = new THREE.MeshStandardMaterial({
            map: this.pbr.stone.map,
            normalMap: this.pbr.stone.normalMap,
            roughnessMap: this.pbr.stone.roughnessMap,
            color: 0x9b92b8,
            roughness: 0.88,
            metalness: 0.08
        });
        this.classicBambooMat = new THREE.MeshStandardMaterial({
            map: this.pbr.bamboo.map,
            normalMap: this.pbr.bamboo.normalMap,
            roughnessMap: this.pbr.bamboo.roughnessMap,
            color: 0x86c982,
            roughness: 0.58,
            metalness: 0.08
        });
        this.bambooMeshes = [];
        this.bambooMatrices = [];
        this.rockMeshes = [];

        // Grainy triplanar PBR materials (The World of Dark — subtle rim emissive keeps pillars readable!)
        this.rockMat = applyTriplanarMapping(new THREE.MeshStandardMaterial({
            map: this.pbr.stone.map,
            normalMap: this.pbr.stone.normalMap,
            roughnessMap: this.pbr.stone.roughnessMap,
            color: 0x9b92b8,
            emissive: 0x3b1824,
            emissiveIntensity: 0.42,
            roughness: 0.88,
            metalness: 0.08
        }), { scale: 0.09, sharpness: 4.0 });
        this.grassMat = new THREE.MeshStandardMaterial({
            map: this.pbr.stone.map,
            roughnessMap: this.pbr.stone.roughnessMap,
            color: 0x3b8a78,
            roughness: 0.72,
            metalness: 0.05
        });
        this.bambooMat = applyTriplanarMapping(new THREE.MeshStandardMaterial({
            map: this.pbr.bamboo.map,
            normalMap: this.pbr.bamboo.normalMap,
            roughnessMap: this.pbr.bamboo.roughnessMap,
            color: 0x86c982,
            emissive: 0x24483a,
            emissiveIntensity: 0.58,
            roughness: 0.55,
            metalness: 0.12
        }), { scale: 0.12, sharpness: 3.5 });
        this.woodMat = new THREE.MeshStandardMaterial({
            map: this.pbr.wood.map,
            normalMap: this.pbr.wood.normalMap,
            roughnessMap: this.pbr.wood.roughnessMap,
            color: 0xc2926d,
            roughness: 0.75,
            metalness: 0.05
        });
        this.roofMat = new THREE.MeshStandardMaterial({
            map: this.pbr.metal.map,
            normalMap: this.pbr.metal.normalMap,
            roughnessMap: this.pbr.metal.roughnessMap,
            color: 0x4b426b,
            roughness: 0.45,
            metalness: 0.45
        });
        this.ropeMat = new THREE.MeshStandardMaterial({
            color: 0xc99c5e,
            roughness: 0.9
        });
        this.neonColors = [0x00f2fe, 0xff2a85, 0xffb703, 0x55ff99];

        const islands = [
            { x: 0,    y: -14, z: 0,    r: 22, towerH: 0,  waterfall: false, accent: 0x00f2fe },
            { x: 75,   y: -6,  z: -55,  r: 20, towerH: 52, waterfall: true,  accent: 0xff2a85 },
            { x: -80,  y: -8,  z: -50,  r: 18, towerH: 46, waterfall: true,  accent: 0x00f2fe },
            { x: 82,   y: -10, z: 68,   r: 21, towerH: 58, waterfall: true,  accent: 0xffb703 },
            { x: -78,  y: -4,  z: 70,   r: 19, towerH: 44, waterfall: false, accent: 0x55ff99 },
            { x: 0,    y: -2,  z: -125, r: 24, towerH: 72, waterfall: true,  accent: 0xff2a85 },
            { x: 0,    y: -12, z: 130,  r: 20, towerH: 50, waterfall: false, accent: 0x00f2fe },
            { x: 155,  y: -8,  z: 0,    r: 21, towerH: 62, waterfall: true,  accent: 0x55ff99 },
            { x: -155, y: -10, z: 0,    r: 22, towerH: 64, waterfall: true,  accent: 0xffb703 },
            { x: 145,  y: -14, z: -135, r: 16, towerH: 38, waterfall: false, accent: 0x00f2fe },
            { x: -145, y: -14, z: -135, r: 16, towerH: 40, waterfall: false, accent: 0xff2a85 },
            { x: 145,  y: -12, z: 135,  r: 17, towerH: 42, waterfall: false, accent: 0xffb703 },
            { x: -145, y: -12, z: 135,  r: 17, towerH: 40, waterfall: false, accent: 0x00f2fe }
        ];

        islands.forEach((cfg, idx) => this.buildFloatingIsland(cfg, idx));

        // Merge all repeated island bamboo stalks into ONE InstancedMesh (78 draw calls -> 1!)
        if (this.bambooMatrices.length > 0) {
            const instGeo = new THREE.CylinderGeometry(0.45, 0.6, 1.0, 6);
            this.bambooInstancedMesh = new THREE.InstancedMesh(instGeo, this.bambooMat, this.bambooMatrices.length);
            this.bambooMatrices.forEach((m, i) => this.bambooInstancedMesh.setMatrixAt(i, m));
            this.bambooInstancedMesh.instanceMatrix.needsUpdate = true;
            this.scene.add(this.bambooInstancedMesh);
            this.bambooMeshes.push(this.bambooInstancedMesh);
        }

        const bridgePairs = [
            [0, 1], [0, 2], [0, 3], [0, 4],
            [1, 5], [2, 5], [3, 6], [4, 6],
            [1, 7], [3, 7], [2, 8], [4, 8],
            [5, 9], [5, 10], [6, 11], [6, 12]
        ];
        bridgePairs.forEach(([a, b], idx) => this.buildRopeBridge(islands[a], islands[b], `bridge_${idx}`));

        // Destructible outer bamboo rock spires
        for (let i = 0; i < 16; i++) {
            const angle = (i / 16) * Math.PI * 2;
            const dist = 198 + rand() * 32;
            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;
            const h = 38 + rand() * 52;
            const color = this.neonColors[i % this.neonColors.length];
            this.buildNeonSpire(x, -18, z, 4.8 + rand() * 2.4, h, color, `rock_${i}`);
        }

        const tunnelConfigs = [
            { pos: new THREE.Vector3(0, 26, -65),   dir: new THREE.Vector3(0, 0.08, -1), color: 0x00f2fe },
            { pos: new THREE.Vector3(0, 28, 68),    dir: new THREE.Vector3(0, 0.05, 1),  color: 0xffb703 },
            { pos: new THREE.Vector3(85, 32, 0),    dir: new THREE.Vector3(1, 0, 0.15),  color: 0x55ff99 },
            { pos: new THREE.Vector3(-85, 30, 0),   dir: new THREE.Vector3(-1, 0, -0.15),color: 0xff2a85 },
            { pos: new THREE.Vector3(110, 40, -90), dir: new THREE.Vector3(-0.7, 0, -0.7), color: 0x00f2fe },
            { pos: new THREE.Vector3(-110, 38, 90), dir: new THREE.Vector3(0.7, 0, 0.7), color: 0xffb703 }
        ];
        tunnelConfigs.forEach(tc => this.buildWindTunnel(tc.pos, tc.dir.normalize(), tc.color));

        const breakableSpots = [
            [35, 18, -28], [-35, 22, -25], [38, 16, 32], [-40, 24, 30],
            [0, 34, -40], [0, 22, 42], [60, 26, 20], [-62, 24, -15],
            [115, 20, -45], [-118, 22, -40], [118, 24, 48], [-115, 18, 52],
            [48, 38, -90], [-48, 36, -90], [45, 30, 95], [-45, 28, 95]
        ];
        breakableSpots.forEach(([x, y, z], i) => this.buildBreakable(x, y, z, this.neonColors[i % this.neonColors.length]));
    }

    buildFloatingIsland(cfg, idx) {
        const group = new THREE.Group();
        group.position.set(cfg.x, cfg.y, cfg.z);

        const rockDepth = cfg.r * 1.55;
        const rockGeo = buildErodedIslandBottomGeometry(cfg.r, rockDepth, 1000 + idx * 73, 22, 12);
        const rock = new THREE.Mesh(rockGeo, this.islandRockMatHigh || this.rockMat);
        rock.position.y = -rockDepth * 0.5 - 1.2;
        rock.receiveShadow = true;
        group.add(rock);
        this.islandRocks.push(rock);

        // Classic inverted cone bottom for The Festive Village
        const classicRock = new THREE.Mesh(new THREE.ConeGeometry(cfg.r, cfg.r * 1.45, 7).rotateX(Math.PI), this.rockMat);
        classicRock.position.y = -cfg.r * 0.72;
        classicRock.receiveShadow = true;
        classicRock.visible = false;
        group.add(classicRock);
        this.classicIslandRocks.push(classicRock);

        const deck = new THREE.Mesh(new THREE.CylinderGeometry(cfg.r, cfg.r * 0.92, 3.2, 8), this.grassMat);
        deck.receiveShadow = true;
        deck.castShadow = true;
        group.add(deck);

        const rim = new THREE.Mesh(
            new THREE.TorusGeometry(cfg.r * 0.94, 0.42, 6, 24).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: cfg.accent })
        );
        rim.position.y = -1.6;
        group.add(rim);

        if (idx === 0) {
            const pad = new THREE.Mesh(
                new THREE.TorusGeometry(11, 0.32, 6, 32).rotateX(Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: 0x00f2fe })
            );
            pad.position.y = 1.7;
            group.add(pad);
        }

        // Collect repeated bamboo stalk transforms for single-draw-call InstancedMesh
        const dummy = new THREE.Object3D();
        for (let i = 0; i < 5 + (idx % 3); i++) {
            const ang = (i / (5 + (idx % 3))) * Math.PI * 2 + this.rand() * 0.4;
            const d = cfg.r * (0.68 + this.rand() * 0.16);
            const sh = 6 + this.rand() * 10;
            dummy.position.set(cfg.x + Math.cos(ang) * d, cfg.y + 1.5 + sh * 0.5, cfg.z + Math.sin(ang) * d);
            dummy.scale.set(1, sh, 1);
            dummy.updateMatrix();
            this.bambooMatrices.push(dummy.matrix.clone());
        }

        // Destructible Pagoda Tower
        if (cfg.towerH > 0) {
            const towerId = `tower_${idx}`;
            const towerGroup = this.buildPagodaTower(cfg.towerH, cfg.accent);
            group.add(towerGroup);
            const towerBox = new THREE.Box3(
                new THREE.Vector3(cfg.x - 8.5, cfg.y, cfg.z - 8.5),
                new THREE.Vector3(cfg.x + 8.5, cfg.y + cfg.towerH + 6, cfg.z + 8.5)
            );
            this.obstacles.push({
            mesh: towerGroup,
            box: towerBox,
            x: cfg.x,
            y: cfg.y,
            z: cfg.z,
            r: 6.8, // Matches visible tapered pagoda base half-width
            height: cfg.towerH + 4,
            type: 'tower',
            structId: towerId
        });
            this.destructibles.set(towerId, {
                id: towerId,
                group: towerGroup,
                hp: 100,
                maxHp: 100,
                pos: new THREE.Vector3(cfg.x, cfg.y + cfg.towerH * 0.45, cfg.z),
                radius: 11.5,
                type: 'tower',
                alive: true,
                color: 0x86c982
            });
        }

        if (cfg.waterfall) {
            const wfGroup = new THREE.Group();
            const ang = Math.atan2(-cfg.z, -cfg.x);
            wfGroup.position.set(Math.cos(ang) * (cfg.r - 1.2), -26, Math.sin(ang) * (cfg.r - 1.2));
            wfGroup.rotation.y = -ang + Math.PI / 2;

            const wfMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(7.5, 56),
                new THREE.MeshBasicMaterial({ color: 0x6eeeff, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
            );
            const foam = new THREE.Mesh(
                new THREE.PlaneGeometry(2.6, 56),
                new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
            );
            foam.position.z = 0.12;
            const mist = new THREE.Mesh(
                new THREE.TorusGeometry(4.8, 0.9, 6, 16).rotateX(Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: 0xbef8ff, transparent: true, opacity: 0.35 })
            );
            mist.position.y = -28;
            wfGroup.add(wfMesh, foam, mist);
            group.add(wfGroup);
            this.waterfalls.push({ foam, mist, phase: idx * 1.3 });
        }

        this.scene.add(group);

        const deckBox = new THREE.Box3(
            new THREE.Vector3(cfg.x - cfg.r * 0.92, cfg.y - cfg.r * 1.48, cfg.z - cfg.r * 0.92),
            new THREE.Vector3(cfg.x + cfg.r * 0.92, cfg.y + 1.5, cfg.z + cfg.r * 0.92)
        );
        this.obstacles.push({
            mesh: group,
            box: deckBox,
            x: cfg.x,
            y: cfg.y,
            z: cfg.z,
            r: cfg.r * 0.92,
            rockDepth: cfg.r * 1.55,
            type: 'island'
        });
    }

    buildPagodaTower(height, accentColor) {
        const towerGroup = new THREE.Group();
        const tiers = Math.max(3, Math.floor(height / 14));
        const tierH = height / tiers;
        const neonMat = new THREE.MeshBasicMaterial({ color: accentColor });
        const windowMat = createInteriorWindowMaterial(accentColor, { roomsX: 3.0, roomsY: 2.0, depth: 0.9 });
        this.interiorMats.push(windowMat);

        for (let t = 0; t < tiers; t++) {
            const shrink = 1 - t * 0.13;
            const w = 13 * shrink;
            const yBase = 1.6 + t * tierH;

            // Clone base material so crack/damage tinting affects only this tower
            const baseMat = t % 2 === 0 ? this.woodMat : this.bambooMat;
            const body = new THREE.Mesh(new THREE.BoxGeometry(w, tierH * 0.82, w), baseMat);
            body.position.y = yBase + tierH * 0.41;
            body.castShadow = true;
            body.receiveShadow = true;
            towerGroup.add(body);
            if (baseMat === this.bambooMat) this.bambooMeshes.push(body);

            // Interior-mapped fake 3D glowing rooms behind windows on all 4 sides
            const winW = w * 0.84;
            const winH = tierH * 0.56;
            const winGeo = new THREE.PlaneGeometry(winW, winH);
            const winY = yBase + tierH * 0.41;
            const half = w * 0.5 + 0.08;
            const sides = [
                { pos: [0, winY, half], rotY: 0 },
                { pos: [0, winY, -half], rotY: Math.PI },
                { pos: [half, winY, 0], rotY: Math.PI / 2 },
                { pos: [-half, winY, 0], rotY: -Math.PI / 2 }
            ];
            for (const s of sides) {
                const winMesh = new THREE.Mesh(winGeo, windowMat);
                winMesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
                winMesh.rotation.y = s.rotY;
                towerGroup.add(winMesh);
                this.interiorMeshes.push(winMesh);
            }

            const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.65, w + 0.3), neonMat);
            strip.position.y = yBase + tierH * 0.45;
            towerGroup.add(strip);

            const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.96, 3.8, 4), this.roofMat);
            roof.rotation.y = Math.PI / 4;
            roof.position.y = yBase + tierH * 0.88;
            roof.castShadow = true;
            towerGroup.add(roof);

            const eave = new THREE.Mesh(new THREE.BoxGeometry(w * 1.24, 0.32, w * 1.24), neonMat);
            eave.position.y = yBase + tierH * 0.78;
            towerGroup.add(eave);
        }

        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.6, 12, 6), neonMat);
        spire.position.y = 1.6 + height + 5;
        towerGroup.add(spire);
        return towerGroup;
    }

    buildNeonSpire(x, y, z, radius, height, color, structId) {
        const group = new THREE.Group();
        group.position.set(x, y, z);

        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.65, radius, height, 6), this.bambooMat);
        this.bambooMeshes.push(stalk);
        stalk.position.y = height * 0.5;
        stalk.castShadow = true;
        group.add(stalk);

        const bandMat = new THREE.MeshBasicMaterial({ color });
        for (let h = 10; h < height; h += 12) {
            const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.88, 0.35, 6, 12).rotateX(Math.PI / 2), bandMat);
            band.position.y = h;
            group.add(band);
        }

        this.scene.add(group);
        this.obstacles.push({
            mesh: group,
            box: new THREE.Box3(
                new THREE.Vector3(x - radius, y, z - radius),
                new THREE.Vector3(x + radius, y + height, z + radius)
            ),
            x,
            z,
            r: radius,
            type: 'spire',
            structId
        });
        this.destructibles.set(structId, {
            id: structId,
            group,
            hp: 60,
            maxHp: 60,
            pos: new THREE.Vector3(x, y + height * 0.45, z),
            radius: radius + 2.5,
            type: 'rock',
            alive: true,
            color: 0x9b92b8
        });
    }

    buildRopeBridge(a, b, structId) {
        const start = new THREE.Vector3(a.x, a.y + 1.8, a.z);
        const end = new THREE.Vector3(b.x, b.y + 1.8, b.z);
        const dir = end.clone().sub(start);
        if (dir.length() < a.r + b.r + 4) return;
        dir.normalize();

        const p1 = start.clone().addScaledVector(dir, a.r * 0.9);
        const p2 = end.clone().addScaledVector(dir, -b.r * 0.9);
        const span = p1.distanceTo(p2);
        const segments = Math.max(8, Math.floor(span / 4.5));
        const right = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
        const plankGeo = new THREE.BoxGeometry(3.8, 0.35, 1.8);
        const angleY = Math.atan2(dir.x, dir.z);

        const group = new THREE.Group();
        for (let i = 0; i <= segments; i++) {
            const t = i / segments;
            const pos = p1.clone().lerp(p2, t);
            pos.y -= Math.sin(t * Math.PI) * 5.2;
            const plank = new THREE.Mesh(plankGeo, this.woodMat);
            plank.position.copy(pos);
            plank.rotation.y = angleY;
            group.add(plank);
        }

        [-1.95, 1.95].forEach(offset => {
            const mid = p1.clone().lerp(p2, 0.5).addScaledVector(right, offset);
            mid.y -= 3.8;
            const curve = new THREE.QuadraticBezierCurve3(
                p1.clone().addScaledVector(right, offset).add(new THREE.Vector3(0, 1.8, 0)),
                mid,
                p2.clone().addScaledVector(right, offset).add(new THREE.Vector3(0, 1.8, 0))
            );
            group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.18, 4, false), this.ropeMat));
        });

        this.scene.add(group);
        const midPos = p1.clone().lerp(p2, 0.5);
        midPos.y -= 3.0;
        this.destructibles.set(structId, {
            id: structId,
            group,
            hp: 45,
            maxHp: 45,
            pos: midPos,
            radius: 10,
            type: 'bridge',
            alive: true,
            color: 0xc2926d
        });
    }

    buildWindTunnel(pos, dir, color) {
        const rings = [];
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        for (let i = 0; i < 4; i++) {
            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(9.5, 0.45, 6, 20),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
            );
            ring.position.copy(pos).addScaledVector(dir, (i - 1.5) * 9);
            ring.quaternion.copy(q);
            this.scene.add(ring);
            rings.push(ring);
        }
        this.windTunnels.push({ pos: pos.clone(), dir: dir.clone().normalize(), radius: 11.5, length: 20, color, rings, phase: this.rand() * Math.PI * 2 });
    }

    buildBreakable(x, y, z, color) {
        const group = new THREE.Group();
        group.position.set(x, y, z);
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), new THREE.MeshStandardMaterial({
            color: 0x5fb878,
            emissive: color,
            emissiveIntensity: 0.5,
            roughness: 0.35
        }));
        const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 3.4), new THREE.MeshBasicMaterial({ color, wireframe: true }));
        group.add(body, frame);
        this.scene.add(group);
        this.breakables.push({ mesh: group, body, frame, color, active: true, radius: 3.4, baseY: y, phase: this.rand() * Math.PI * 2 });
    }

    generateClouds() {
        this.volumetricClouds = new VolumetricClouds(this.scene, this.sunDir);
        this.volumetricClouds.setQuality(this.quality);

        // Classic bright low-poly clouds for The Festive Village
        this.classicCloudGroup = new THREE.Group();
        const cloudMat = new THREE.MeshStandardMaterial({
            color: 0xffe4cc,
            emissive: 0x7d4c68,
            emissiveIntensity: 0.32,
            roughness: 1.0,
            flatShading: true,
            transparent: true,
            opacity: 0.68
        });
        for (let i = 0; i < 22; i++) {
            const g = new THREE.Group();
            const puffs = 3 + (i % 3);
            for (let p = 0; p < puffs; p++) {
                const m = new THREE.Mesh(new THREE.DodecahedronGeometry(9 + this.rand() * 10, 0), cloudMat);
                m.position.set((p - 1) * 11, (this.rand() - 0.5) * 4, (this.rand() - 0.5) * 6);
                m.scale.y = 0.55;
                g.add(m);
            }
            const ang = (i / 22) * Math.PI * 2;
            const dist = 210 + this.rand() * 135;
            g.position.set(Math.cos(ang) * dist, 52 + this.rand() * 65, Math.sin(ang) * dist);
            this.classicCloudGroup.add(g);
            this.classicClouds.push({ mesh: g, speed: 1.5 + this.rand() * 2.5 });
        }
        this.classicCloudGroup.visible = false;
        this.scene.add(this.classicCloudGroup);
    }

    /** Check if a projectile hits a destructible tower/bridge/rock */
    findDestructibleAt(position, radius = 2.0) {
        for (const s of this.destructibles.values()) {
            if (!s.alive) continue;
            if (s.pos.distanceTo(position) < s.radius + radius) {
                return s;
            }
        }
        return null;
    }

    applyStructState(id, state, effects, audio, camera) {
        const s = this.destructibles.get(id);
        if (!s) return;
        if (state.alive === false && s.alive) {
            s.alive = false;
            s.group.visible = false;
            // Voronoi fracture shatter for destroyed towers & spires
            if (this.voronoiFracture) {
                const towerH = s.type === 'tower' ? 54 : 36;
                this.voronoiFracture.shatterTower(s.pos, towerH, s.color || 0x00f2fe, s.color || 0x86c982, s.pos.y - towerH * 0.45);
            }
            if (effects) {
                effects.spawnExplosion(s.pos, 0xffaa33, 24);
                effects.spawnBreakDebris(s.pos, s.color, 18);
            }
            if (audio) audio.playExplosion(s.pos, camera);
        } else if (state.alive === true && !s.alive) {
            s.alive = true;
            s.hp = s.maxHp;
            s.group.visible = true;
        } else if (typeof state.hp === 'number') {
            s.hp = state.hp;
            // Subtle shake/crack feedback via scale wobble
            if (s.group.visible) {
                s.group.scale.setScalar(0.97);
                setTimeout(() => { if (s.group) s.group.scale.setScalar(1); }, 80);
            }
        }
    }

    resetDestructibles() {
        for (const s of this.destructibles.values()) {
            s.alive = true;
            s.hp = s.maxHp;
            if (s.group) s.group.visible = true;
        }
    }

    /** Spawn a visible crack/chip mark on an obstacle surface at the crash point. */
    spawnCrackMark(point, normal) {
        if (!this._crackDecals) this._crackDecals = [];
        if (!this._crackGeo) {
            this._crackGeo = new THREE.RingGeometry(0.35, 1.35, 7);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 128;
            const ctx = canvas.getContext('2d');
            ctx.strokeStyle = 'rgba(18, 12, 22, 0.92)';
            ctx.lineWidth = 4;
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
                ctx.beginPath();
                ctx.moveTo(64, 64);
                ctx.lineTo(64 + Math.cos(a) * 28, 64 + Math.sin(a) * 28);
                ctx.lineTo(64 + Math.cos(a + 0.25) * 56, 64 + Math.sin(a + 0.25) * 56);
                ctx.stroke();
            }
            this._crackTex = new THREE.CanvasTexture(canvas);
        }
        const mat = new THREE.MeshBasicMaterial({
            map: this._crackTex,
            color: 0xffaa66,
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), mat);
        mesh.position.copy(point).addScaledVector(normal, 0.22);
        mesh.lookAt(point.clone().add(normal));
        mesh.rotation.z = Math.random() * Math.PI * 2;
        this.scene.add(mesh);
        this._crackDecals.push({ mesh, life: 10.0, maxLife: 10.0 });
        if (this._crackDecals.length > 24) {
            const old = this._crackDecals.shift();
            this.scene.remove(old.mesh);
            old.mesh.material.dispose();
        }
    }

    update(dt, camera = null) {
        this.time += dt;

        if (this._crackDecals) {
            for (let i = this._crackDecals.length - 1; i >= 0; i--) {
                const c = this._crackDecals[i];
                c.life -= dt;
                if (c.life <= 0) {
                    this.scene.remove(c.mesh);
                    c.mesh.material.dispose();
                    this._crackDecals.splice(i, 1);
                } else {
                    c.mesh.material.opacity = Math.min(0.95, (c.life / 2.0));
                }
            }
        }

        if (this.cloudSeaMat && this.world === 'festive') {
            this.cloudSeaMat.uniforms.uTime.value = this.time;
        }

        for (const m of this.interiorMats) {
            m.uniforms.uTime.value = this.time;
        }
        if (this.volumetricClouds && this.world === 'dark') {
            this.volumetricClouds.update(dt, camera);
        }
        if (this.world === 'festive') {
            for (const c of this.classicClouds) {
                c.mesh.position.x += c.speed * dt;
                if (c.mesh.position.x > 360) c.mesh.position.x = -360;
            }
        }
        if (this.voronoiFracture) {
            this.voronoiFracture.update(dt);
        }

        // Animate ocean waves smoothly
        if (this.seaGeo) {
            const attr = this.seaGeo.attributes.position;
            const arr = attr.array;
            const base = this.seaBaseY;
            const t = this.time * 1.1;
            for (let i = 0; i < arr.length; i += 3) {
                const bx = base[i];
                const bz = base[i + 2];
                arr[i + 1] = Math.sin(bx * 0.025 + t) * 2.1 + Math.cos(bz * 0.022 + t * 0.9) * 1.8;
            }
            attr.needsUpdate = true;
        }

        for (const wt of this.windTunnels) {
            wt.rings.forEach((ring, i) => {
                ring.rotation.z += (i % 2 === 0 ? 1.8 : -1.8) * dt;
                ring.scale.setScalar(1 + Math.sin(this.time * 4 + wt.phase + i * 0.9) * 0.06);
            });
        }

        for (const wf of this.waterfalls) {
            const s = 1 + Math.sin(this.time * 5 + wf.phase) * 0.14;
            wf.mist.scale.set(s, s, 1);
            wf.foam.material.opacity = 0.35 + Math.abs(Math.sin(this.time * 6 + wf.phase)) * 0.3;
        }

        const cullDistSq = this.quality === 'low' ? 280 * 280 : this.quality === 'medium' ? 420 * 420 : Infinity;
        for (const b of this.breakables) {
            if (!b.active) continue;
            if (camera) {
                const far = b.mesh.position.distanceToSquared(camera.position) > cullDistSq;
                b.mesh.visible = !far;
                if (far) continue;
            }
            b.body.rotation.y += 1.4 * dt;
            b.frame.rotation.x += 0.9 * dt;
            b.mesh.position.y = b.baseY + Math.sin(this.time * 2.2 + b.phase) * 1.1;
        }

        for (const c of this.clouds) {
            c.mesh.position.x += c.speed * dt;
            if (c.mesh.position.x > 360) c.mesh.position.x = -360;
        }
    }

    /**
     * Swept collision resolution with outward surface normal push-out,
     * normal velocity removal, tangential sliding, and crisp bounce!
     * Prevents sticking to towers/pillars/islands AND stops boost tunneling.
     */
    resolveSweptCollision(prevPos, currPos, velocity, radius = 2.4, restitution = 0.28) {
        const delta = currPos.clone().sub(prevPos);
        const dist = delta.length();
        const steps = Math.max(1, Math.min(6, Math.ceil(dist / 1.2)));
        const testPos = new THREE.Vector3();

        let bestHit = null;
        for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            testPos.lerpVectors(prevPos, currPos, t);
            const hit = this._findDeepestContact(testPos, radius);
            if (hit) {
                bestHit = hit;
                currPos.copy(testPos);
                break;
            }
        }
        if (!bestHit) return null;

        // Run up to 2 push-out passes so corner wedges resolve cleanly
        let finalNormal = bestHit.normal.clone();
        let maxImpactSpeed = 0;
        let hitRef = bestHit;

        for (let iter = 0; iter < 2; iter++) {
            const h = iter === 0 ? bestHit : this._findDeepestContact(currPos, radius);
            if (!h) break;
            hitRef = h;
            finalNormal.copy(h.normal);

            // Push craft completely outside the surface along the outward normal
            currPos.addScaledVector(h.normal, h.penetration + 0.18);

            // Split velocity into normal (into surface) & tangent (sideways slide!)
            const vDotN = velocity.dot(h.normal);
            if (vDotN < 0) {
                const impactSpd = -vDotN;
                if (impactSpd > maxImpactSpeed) maxImpactSpeed = impactSpd;

                // Remove inward normal velocity, add small bounce, keep 92% of sideways slide!
                const vnVec = h.normal.clone().multiplyScalar(vDotN);
                velocity.sub(vnVec);             // pure tangential slide
                velocity.multiplyScalar(0.92);   // tiny friction
                velocity.addScaledVector(h.normal, impactSpd * restitution);
            }
        }

        const impactSpeed = Math.max(maxImpactSpeed, velocity.length() * 0.25);
        return {
            hit: true,
            point: hitRef.point,
            normal: finalNormal,
            impactSpeed,
            obstacle: hitRef.obstacle || null,
            structId: hitRef.obstacle?.structId || null,
            type: hitRef.type || 'obstacle'
        };
    }

    _findDeepestContact(p, radius = 2.4) {
        let best = null;
        const consider = (penetration, normal, point, obstacle, type) => {
            if (penetration <= 0) return;
            if (!best || penetration > best.penetration) {
                best = { penetration, normal, point, obstacle, type };
            }
        };

        // 1. Eroded mountains & river valleys (Dark world) with true finite-difference normal
        if (this.world === 'dark' && this.terrainHeightLookup) {
            const hC = sampleErodedTerrainHeight(this.terrainHeightLookup, p.x, p.z);
            const pen = (hC + radius * 0.72) - p.y;
            if (pen > 0) {
                const eps = 2.5;
                const hx = sampleErodedTerrainHeight(this.terrainHeightLookup, p.x + eps, p.z)
                         - sampleErodedTerrainHeight(this.terrainHeightLookup, p.x - eps, p.z);
                const hz = sampleErodedTerrainHeight(this.terrainHeightLookup, p.x, p.z + eps)
                         - sampleErodedTerrainHeight(this.terrainHeightLookup, p.x, p.z - eps);
                const normal = new THREE.Vector3(-hx, eps * 2, -hz).normalize();
                consider(pen, normal, new THREE.Vector3(p.x, hC, p.z), null, 'terrain');
            }
        }

        // 2. Islands, Pagoda Towers, Outer Bamboo Spires & Bridges
        for (const obs of this.obstacles) {
            if (obs.structId) {
                const d = this.destructibles.get(obs.structId);
                if (d && !d.alive) continue;
            }

            if (obs.type === 'island' && obs.rockDepth) {
                const dy = obs.y - p.y;
                if (dy >= -1.8 - radius && dy <= obs.rockDepth + radius * 0.4) {
                    const dx = p.x - obs.x;
                    const dz = p.z - obs.z;
                    const distXZ = Math.hypot(dx, dz);
                    const t = Math.max(0, Math.min(1, dy / obs.rockDepth));
                    const localR = obs.r * (1.0 - t * 0.86);

                    if (dy < 1.2 && distXZ < obs.r + radius * 0.6) {
                        // Top deck collision (push straight up!)
                        const penTop = (obs.y + 1.5 + radius * 0.7) - p.y;
                        if (penTop > 0) {
                            consider(penTop, new THREE.Vector3(0, 1, 0), new THREE.Vector3(p.x, obs.y + 1.5, p.z), obs, 'island');
                        }
                    } else if (distXZ < localR + radius) {
                        const penSide = (localR + radius) - distXZ;
                        const nx = distXZ > 0.001 ? dx / distXZ : 1;
                        const nz = distXZ > 0.001 ? dz / distXZ : 0;
                        // Slightly downward-angled cliff normal so craft slides away cleanly
                        const n = new THREE.Vector3(nx, -0.32, nz).normalize();
                        consider(penSide, n, new THREE.Vector3(obs.x + nx * localR, p.y, obs.z + nz * localR), obs, 'island');
                    }
                }
                continue;
            }

            if (obs.type === 'tower' && obs.height) {
                const baseY = obs.y ?? obs.box.min.y;
                const topY = baseY + obs.height;
                if (p.y + radius > baseY && p.y - radius < topY) {
                    const hFrac = Math.max(0, Math.min(1, (p.y - baseY) / obs.height));
                    const taperedR = obs.r * (1.0 - hFrac * 0.34);
                    const dx = p.x - obs.x;
                    const dz = p.z - obs.z;
                    const distXZ = Math.hypot(dx, dz);
                    if (distXZ < taperedR + radius) {
                        const pen = (taperedR + radius) - distXZ;
                        const nx = distXZ > 0.001 ? dx / distXZ : 1;
                        const nz = distXZ > 0.001 ? dz / distXZ : 0;
                        consider(pen, new THREE.Vector3(nx, 0, nz), new THREE.Vector3(obs.x + nx * taperedR, p.y, obs.z + nz * taperedR), obs, 'tower');
                    }
                }
                continue;
            }

            // Default: exact AABB closest-point push-out normal
            const box = obs.box;
            const cx = Math.max(box.min.x, Math.min(p.x, box.max.x));
            const cy = Math.max(box.min.y, Math.min(p.y, box.max.y));
            const cz = Math.max(box.min.z, Math.min(p.z, box.max.z));
            const dx = p.x - cx;
            const dy = p.y - cy;
            const dz = p.z - cz;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < radius * radius) {
                const d = Math.sqrt(dSq);
                let n;
                if (d > 0.001) {
                    n = new THREE.Vector3(dx / d, dy / d, dz / d);
                } else {
                    // Inside box center fallback: pick shallowest face normal
                    const toMinX = Math.abs(p.x - box.min.x);
                    const toMaxX = Math.abs(box.max.x - p.x);
                    const toMinZ = Math.abs(p.z - box.min.z);
                    const toMaxZ = Math.abs(box.max.z - p.z);
                    const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
                    if (m === toMinX) n = new THREE.Vector3(-1, 0, 0);
                    else if (m === toMaxX) n = new THREE.Vector3(1, 0, 0);
                    else if (m === toMinZ) n = new THREE.Vector3(0, 0, -1);
                    else n = new THREE.Vector3(0, 0, 1);
                }
                consider(radius - d, n, new THREE.Vector3(cx, cy, cz), obs, obs.type || 'pillar');
            }
        }
        return best;
    }

    checkWindTunnel(position) {
        for (const wt of this.windTunnels) {
            const rel = position.clone().sub(wt.pos);
            const proj = rel.dot(wt.dir);
            if (Math.abs(proj) < wt.length) {
                const perp = rel.sub(wt.dir.clone().multiplyScalar(proj));
                if (perp.length() < wt.radius) return wt.dir;
            }
        }
        return null;
    }

    checkBreakableHit(position, radius = 3.2, onBreak = null) {
        for (const b of this.breakables) {
            if (!b.active) continue;
            if (b.mesh.position.distanceTo(position) < b.radius + radius) {
                b.active = false;
                b.mesh.visible = false;
                if (onBreak) onBreak(b.mesh.position.clone(), b.color);
                setTimeout(() => { b.active = true; b.mesh.visible = true; }, 14000);
                return true;
            }
        }
        return false;
    }
}
