import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();
let cachedDroneGltf = null;
let droneGltfChecked = false;
let droneGltfPromise = null;
let sharedDroneTex = null;

function getDroneTextures() {
    if (sharedDroneTex) return sharedDroneTex;
    const size = 512;

    // 1. Carbon-fibre twill weave + subtle weathering scratches
    const cMap = document.createElement('canvas');
    cMap.width = cMap.height = size;
    const ctx = cMap.getContext('2d');
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, size, size);

    const cell = 16;
    for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
            const odd = ((x / cell) + (y / cell)) % 2 === 0;
            const grad = odd
                ? ctx.createLinearGradient(x, y, x + cell, y + cell)
                : ctx.createLinearGradient(x + cell, y, x, y + cell);
            grad.addColorStop(0, odd ? '#2a3140' : '#171b24');
            grad.addColorStop(0.5, odd ? '#3b4457' : '#252c38');
            grad.addColorStop(1, odd ? '#1a1f29' : '#141820');
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, cell, cell);
        }
    }

    // Subtle micro-scratches on carbon surface
    for (let i = 0; i < 160; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const a = Math.random() * Math.PI * 2;
        const len = 5 + Math.random() * 20;
        ctx.strokeStyle = `rgba(175, 190, 212, ${0.06 + Math.random() * 0.1})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
    }

    const carbonMap = new THREE.CanvasTexture(cMap);
    carbonMap.colorSpace = THREE.SRGBColorSpace;
    carbonMap.wrapS = carbonMap.wrapT = THREE.RepeatWrapping;
    carbonMap.repeat.set(2, 2);

    // 2. Bump map matching twill weave
    const cBump = document.createElement('canvas');
    cBump.width = cBump.height = size;
    const bctx = cBump.getContext('2d');
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
            const odd = ((x / cell) + (y / cell)) % 2 === 0;
            bctx.fillStyle = odd ? '#b8b8b8' : '#4a4a4a';
            bctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
    }
    const carbonBump = new THREE.CanvasTexture(cBump);
    carbonBump.wrapS = carbonBump.wrapT = THREE.RepeatWrapping;
    carbonBump.repeat.set(2, 2);

    // 3. Motion-blurred radial rotor disc texture
    const rSize = 256;
    const cRotor = document.createElement('canvas');
    cRotor.width = cRotor.height = rSize;
    const rctx = cRotor.getContext('2d');
    const half = rSize / 2;
    const rad = rctx.createRadialGradient(half, half, 14, half, half, half - 4);
    rad.addColorStop(0.0, 'rgba(190, 240, 255, 0.05)');
    rad.addColorStop(0.55, 'rgba(180, 232, 255, 0.14)');
    rad.addColorStop(0.86, 'rgba(0, 242, 254, 0.28)');
    rad.addColorStop(1.0, 'rgba(0, 242, 254, 0.0)');
    rctx.fillStyle = rad;
    rctx.fillRect(0, 0, rSize, rSize);

    // Subtle motion-blur arc streaks
    for (let i = 0; i < 6; i++) {
        const start = (i / 6) * Math.PI * 2;
        rctx.strokeStyle = 'rgba(220, 248, 255, 0.24)';
        rctx.lineWidth = 10;
        rctx.beginPath();
        rctx.arc(half, half, half * 0.68, start, start + 0.55);
        rctx.stroke();
    }
    const rotorBlurMap = new THREE.CanvasTexture(cRotor);
    rotorBlurMap.colorSpace = THREE.SRGBColorSpace;

    sharedDroneTex = { carbonMap, carbonBump, rotorBlurMap };
    return sharedDroneTex;
}

function buildAngularChassisGeo() {
    const shape = new THREE.Shape();
    // Angular stealth quadcopter silhouette in XZ plane
    shape.moveTo(-0.56, -1.35);
    shape.lineTo(0.56, -1.35);
    shape.lineTo(1.05, -0.52);
    shape.lineTo(1.05, 0.62);
    shape.lineTo(0.62, 1.38);
    shape.lineTo(-0.62, 1.38);
    shape.lineTo(-1.05, 0.62);
    shape.lineTo(-1.05, -0.52);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.42,
        bevelEnabled: true,
        bevelThickness: 0.11,
        bevelSize: 0.11,
        bevelSegments: 2
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.21, 0);
    geo.computeVertexNormals();
    return geo;
}

function buildTwistedBladeGeo() {
    // Realistic twisted airfoil propeller blade
    const geo = new THREE.BoxGeometry(0.92, 0.028, 0.14, 6, 1, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const t = (x + 0.46) / 0.92; // 0 = hub root, 1 = tip
        // Taper chord near hub & tip
        const chordScale = 0.65 + Math.sin(t * Math.PI) * 0.55;
        const twist = (1 - t) * 0.36; // Pitch twist steepest at root!
        const nz = z * chordScale;
        const ry = y * Math.cos(twist) - nz * Math.sin(twist);
        const rz = y * Math.sin(twist) + nz * Math.cos(twist);
        pos.setXYZ(i, x + 0.48, ry, rz);
    }
    geo.computeVertexNormals();
    return geo;
}

function buildProceduralCombatDrone(quality = 'high') {
    const group = new THREE.Group();
    const tex = getDroneTextures();
    const isLow = quality === 'low';

    const carbonMat = new THREE.MeshStandardMaterial({
        map: tex.carbonMap,
        bumpMap: isLow ? null : tex.carbonBump,
        bumpScale: 0.025,
        color: 0xffffff,
        metalness: 0.42,
        roughness: 0.42,
        envMapIntensity: 1.25
    });

    const brushedMetalMat = new THREE.MeshStandardMaterial({
        color: 0x626c7c,
        metalness: 0.88,
        roughness: 0.26,
        envMapIntensity: 1.4
    });

    const matteBlackMat = new THREE.MeshStandardMaterial({
        color: 0x161920,
        metalness: 0.3,
        roughness: 0.78
    });

    const pinkRedAccentMat = new THREE.MeshStandardMaterial({
        color: 0xff2a6d,
        emissive: 0x5c0a24,
        emissiveIntensity: 0.35,
        metalness: 0.45,
        roughness: 0.35
    });

    const copperMat = new THREE.MeshStandardMaterial({
        color: 0xc97b42,
        metalness: 0.85,
        roughness: 0.28
    });

    const cyanLedMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe });
    const redLedMat = new THREE.MeshBasicMaterial({ color: 0xff2a44 });

    const glassLensMat = isLow
        ? new THREE.MeshStandardMaterial({ color: 0x226688, metalness: 0.9, roughness: 0.1 })
        : new THREE.MeshPhysicalMaterial({
            color: 0x55d8ff,
            metalness: 0.2,
            roughness: 0.05,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            envMapIntensity: 2.0
        });

    // 1. Angular carbon-fibre main body + top avionics pack + pink-red stripes
    const chassis = new THREE.Mesh(buildAngularChassisGeo(), carbonMat);
    chassis.castShadow = true;
    group.add(chassis);

    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.2, 1.72), matteBlackMat);
    topDeck.position.set(0, 0.38, 0.06);
    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.23, 1.88), pinkRedAccentMat);
    accentStripe.position.set(0, 0.39, 0.06);
    group.add(topDeck, accentStripe);

    // Side pink-red tactical trim plates
    [-1.08, 1.08].forEach(x => {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.05), pinkRedAccentMat);
        trim.position.set(x, 0.06, 0.05);
        group.add(trim);
    });

    // 2. Orientation LEDs: Bright CYAN in FRONT (-Z), Bright RED at BACK (+Z)
    [-0.42, 0.42].forEach(x => {
        const frontLed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.08), cyanLedMat);
        frontLed.position.set(x, 0.05, -1.46);
        const rearLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.08), redLedMat);
        rearLed.position.set(x, 0.05, 1.49);
        group.add(frontLed, rearLed);
    });

    // 3. Four tapered arms, brushless motors, twisted 3-blade props, guard rings & blur discs
    const rotors = [];
    const bladeGeo = buildTwistedBladeGeo();
    const blurGeo = new THREE.CircleGeometry(1.02, 24);
    blurGeo.rotateX(-Math.PI / 2);
    const blurMat = new THREE.MeshBasicMaterial({
        map: tex.rotorBlurMap,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const guardGeo = new THREE.TorusGeometry(1.12, 0.055, 8, 28);
    guardGeo.rotateX(Math.PI / 2);

    const motorSpots = [
        { x: -1.68, z: -1.42, front: true },
        { x:  1.68, z: -1.42, front: true },
        { x: -1.68, z:  1.42, front: false },
        { x:  1.68, z:  1.42, front: false }
    ];

    for (const m of motorSpots) {
        const dist = Math.hypot(m.x, m.z);
        const ang = Math.atan2(m.x, m.z);

        // Tapered carbon arm connecting body to motor mount
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, dist - 0.5, 6), carbonMat);
        arm.position.set(m.x * 0.52, 0.04, m.z * 0.52);
        arm.rotation.x = Math.PI / 2;
        arm.rotation.z = -ang;
        group.add(arm);

        // Motor pod & guard ring assembly
        const pod = new THREE.Group();
        pod.position.set(m.x, 0.14, m.z);

        // Brushless motor bell housing + copper stator coil + titanium spinner nut
        const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.18, 12), matteBlackMat);
        mount.position.y = -0.1;
        const stator = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 12), copperMat);
        stator.position.y = 0.03;
        const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.15, 14), brushedMetalMat);
        bell.position.y = 0.12;
        const propNut = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 8), brushedMetalMat);
        propNut.position.y = 0.27;
        pod.add(mount, stator, bell, propNut);

        // Under-arm orientation LED dot (cyan front / red rear)
        const navLed = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), m.front ? cyanLedMat : redLedMat);
        navLed.position.y = -0.22;
        pod.add(navLed);

        // Protective carbon guard ring + 2 support spokes
        const guard = new THREE.Mesh(guardGeo, matteBlackMat);
        guard.position.y = 0.2;
        const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.04, 0.06), brushedMetalMat);
        spoke1.position.y = 0.06;
        const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 2.22), brushedMetalMat);
        spoke2.position.y = 0.06;
        pod.add(guard, spoke1, spoke2);

        // Spinning 3-blade twisted propeller + radial motion blur disc
        const rotorSpin = new THREE.Group();
        rotorSpin.position.y = 0.22;
        for (let b = 0; b < 3; b++) {
            const blade = new THREE.Mesh(bladeGeo, matteBlackMat);
            blade.rotation.y = (b / 3) * Math.PI * 2;
            rotorSpin.add(blade);
        }
        const blurDisc = new THREE.Mesh(blurGeo, blurMat);
        blurDisc.position.y = 0.01;
        rotorSpin.add(blurDisc);
        pod.add(rotorSpin);
        rotors.push(rotorSpin);

        group.add(pod);
    }

    // 4. Twin rear telemetry/FPV antennas angled backward
    [-0.42, 0.42].forEach(x => {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.95, 6), brushedMetalMat);
        ant.position.set(x, 0.78, 0.78);
        ant.rotation.x = 0.48;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), pinkRedAccentMat);
        tip.position.set(x, 1.2, 1.0);
        group.add(ant, tip);
    });

    // 5. Lightweight tubular landing skids
    [-0.86, 0.86].forEach(x => {
        const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 2.05, 8).rotateX(Math.PI / 2), brushedMetalMat);
        skid.position.set(x, -0.68, 0.05);
        const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.65, 6), matteBlackMat);
        legF.position.set(x * 0.85, -0.39, -0.58);
        legF.rotation.z = x > 0 ? 0.35 : -0.35;
        const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.65, 6), matteBlackMat);
        legR.position.set(x * 0.85, -0.39, 0.68);
        legR.rotation.z = x > 0 ? 0.35 : -0.35;
        group.add(skid, legF, legR);
    });

    // 6. Articulated front camera gimbal with reflective glass lens
    const gimbalGroup = new THREE.Group();
    gimbalGroup.position.set(0, -0.36, -0.95);
    const camBracket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.28), brushedMetalMat);
    camBracket.position.y = 0.18;
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.34), matteBlackMat);
    const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.16, 14).rotateX(Math.PI / 2), brushedMetalMat);
    lensBarrel.position.z = -0.18;
    const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), glassLensMat);
    lensGlass.position.z = -0.265;
    lensGlass.rotation.y = Math.PI;
    gimbalGroup.add(camBracket, camBody, lensBarrel, lensGlass);
    group.add(gimbalGroup);

    // 7. Underside EMP Emitter coil (charges brightly & releases blue electric ring!)
    const empGroup = new THREE.Group();
    empGroup.position.set(0, -0.32, 0.22);
    const empHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.30, 0.16, 14), brushedMetalMat);
    const empCoil = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 18).rotateX(Math.PI / 2), copperMat);
    empCoil.position.y = -0.09;
    const empCoreMat = new THREE.MeshBasicMaterial({
        color: 0x00f2fe,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending
    });
    const empCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), empCoreMat);
    empCore.position.y = -0.12;
    empGroup.add(empHousing, empCoil, empCore);
    group.add(empGroup);

    // Animation controller (gimbal tracking + EMP emitter glow charge)
    let animT = 0;
    const droneController = {
        update(dt, state = {}) {
            animT += dt;
            const turn = state.turn || 0;
            const pitch = state.pitch || 0;
            const cooldown = state.specialCooldown || 0;

            // Subtle stabilized camera gimbal tracking
            gimbalGroup.rotation.y = THREE.MathUtils.lerp(
                gimbalGroup.rotation.y,
                -turn * 0.38 + Math.sin(animT * 1.4) * 0.12,
                Math.min(1, dt * 8)
            );
            gimbalGroup.rotation.x = THREE.MathUtils.lerp(
                gimbalGroup.rotation.x,
                -pitch * 0.25,
                Math.min(1, dt * 8)
            );

            // EMP emitter pulses warmly when ready, brightens during charge/cooldown recovery
            const ready = cooldown <= 0.1;
            const pulse = ready ? 0.85 + Math.sin(animT * 5.0) * 0.15 : 0.25 + (1 - Math.min(1, cooldown / 8)) * 0.45;
            empCoreMat.opacity = Math.min(1, pulse);
            empCore.scale.setScalar(ready ? 1.0 + Math.sin(animT * 5.0) * 0.12 : 0.72);
        }
    };

    return { group, rotors, droneController };
}

/**
 * Loads `public/models/drone.glb` via GLTFLoader if present; otherwise renders the sculpted
 * procedural PBR Combat Drone (< 5k triangles, lighter path on Low).
 */
export function createCombatDrone(quality = 'high') {
    const container = new THREE.Group();
    const { group: procGroup, rotors, droneController } = buildProceduralCombatDrone(quality);
    container.add(procGroup);

    const activeState = { controller: droneController };

    const applyGltf = (gltf) => {
        const clone = gltf.scene.clone(true);
        clone.traverse(obj => {
            if (obj.isMesh) obj.castShadow = true;
        });
        container.remove(procGroup);
        container.add(clone);
    };

    if (cachedDroneGltf) {
        applyGltf(cachedDroneGltf);
    } else if (!droneGltfChecked) {
        if (!droneGltfPromise) {
            droneGltfPromise = new Promise((resolve) => {
                gltfLoader.load(
                    'models/drone.glb',
                    (gltf) => {
                        cachedDroneGltf = gltf;
                        droneGltfChecked = true;
                        resolve(gltf);
                    },
                    undefined,
                    () => {
                        droneGltfChecked = true;
                        resolve(null);
                    }
                );
            });
        }
        droneGltfPromise.then((gltf) => {
            if (gltf) applyGltf(gltf);
        });
    }

    return {
        group: container,
        rotors,
        droneController: {
            update(dt, state) {
                activeState.controller.update(dt, state);
            }
        }
    };
}
