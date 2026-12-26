import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();
let cachedJetGltf = null;
let jetGltfChecked = false;
let jetGltfPromise = null;

// Cached 1024px procedural PBR textures (shared across all Fighter Jets for great FPS!)
let sharedTextures = null;

function getJetTextures() {
    if (sharedTextures) return sharedTextures;
    const size = 1024;

    // 1. Albedo (gunmetal grey with panel seams, rivets, scratches, orange tactical stripes)
    const cMap = document.createElement('canvas');
    cMap.width = cMap.height = size;
    const ctx = cMap.getContext('2d');

    // Gunmetal base gradient
    const baseGrad = ctx.createLinearGradient(0, 0, size, size);
    baseGrad.addColorStop(0, '#4f5866');
    baseGrad.addColorStop(0.5, '#5d6776');
    baseGrad.addColorStop(1, '#444c59');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle tonal panel patches (stealth RAM coating look)
    const panels = [
        [60, 40, 260, 180, '#555f6e'],
        [340, 60, 310, 220, '#4d5563'],
        [680, 40, 280, 240, '#626d7d'],
        [80, 260, 240, 240, '#4a525f'],
        [350, 310, 290, 220, '#5c6675'],
        [670, 310, 300, 260, '#505968'],
        [90, 540, 360, 220, '#5f6978'],
        [480, 570, 220, 240, '#48505e'],
        [720, 600, 240, 240, '#586270'],
        [100, 790, 400, 180, '#4c5462'],
        [540, 820, 380, 160, '#5b6574']
    ];
    for (const [x, y, w, h, col] of panels) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, w, h);
    }

    // Fine brushed metal grain
    for (let i = 0; i < 3200; i++) {
        const y = Math.random() * size;
        const x = Math.random() * size;
        const len = 18 + Math.random() * 55;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y);
        ctx.stroke();
    }

    // Subtle edge scratches & wear marks
    for (let i = 0; i < 240; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const a = Math.random() * Math.PI * 2;
        const len = 6 + Math.random() * 24;
        ctx.strokeStyle = `rgba(195, 206, 222, ${0.08 + Math.random() * 0.14})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
    }

    // Crisp recessed panel lines & rivet rows
    const drawSeamAndRivets = (x1, y1, x2, y2) => {
        ctx.strokeStyle = 'rgba(20, 24, 30, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(180, 195, 214, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1 + 2, y1 + 2);
        ctx.lineTo(x2 + 2, y2 + 2);
        ctx.stroke();

        const dist = Math.hypot(x2 - x1, y2 - y1);
        const steps = Math.max(2, Math.floor(dist / 24));
        ctx.fillStyle = 'rgba(25, 30, 38, 0.65)';
        for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const rx = x1 + (x2 - x1) * t;
            const ry = y1 + (y2 - y1) * t;
            ctx.beginPath();
            ctx.arc(rx - 4, ry + 5, 1.4, 0, Math.PI * 2);
            ctx.arc(rx + 4, ry - 5, 1.4, 0, Math.PI * 2);
            ctx.fill();
        }
    };

    for (let g = 128; g < size; g += 128) {
        drawSeamAndRivets(0, g, size, g);
        drawSeamAndRivets(g, 0, g, size);
    }

    // Orange tactical stripe accents on leading/wing edge UV region
    ctx.fillStyle = '#e86a24';
    ctx.fillRect(0, size - 96, size, 38);
    ctx.fillStyle = 'rgba(255, 196, 128, 0.35)';
    ctx.fillRect(0, size - 96, size, 6);

    const map = new THREE.CanvasTexture(cMap);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;

    // 2. Bump map (panel seams & rivet recesses)
    const cBump = document.createElement('canvas');
    cBump.width = cBump.height = size;
    const bctx = cBump.getContext('2d');
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    bctx.strokeStyle = '#383838';
    bctx.lineWidth = 3;
    for (let g = 128; g < size; g += 128) {
        bctx.beginPath(); bctx.moveTo(0, g); bctx.lineTo(size, g); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(g, 0); bctx.lineTo(g, size); bctx.stroke();
    }
    bctx.fillStyle = '#404040';
    for (let gx = 128; gx < size; gx += 128) {
        for (let gy = 24; gy < size; gy += 28) {
            bctx.beginPath(); bctx.arc(gx - 5, gy, 1.5, 0, Math.PI * 2); bctx.fill();
            bctx.beginPath(); bctx.arc(gx + 5, gy, 1.5, 0, Math.PI * 2); bctx.fill();
        }
    }
    const bumpMap = new THREE.CanvasTexture(cBump);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

    // 3. Roughness map (subtle worn metallic variation)
    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rctx = cRough.getContext('2d');
    rctx.fillStyle = '#626262';
    rctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i++) {
        const v = 65 + Math.floor(Math.random() * 85);
        rctx.fillStyle = `rgb(${v},${v},${v})`;
        rctx.fillRect(Math.random() * size, Math.random() * size, 24 + Math.random() * 48, 8 + Math.random() * 18);
    }
    const roughnessMap = new THREE.CanvasTexture(cRough);
    roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

    sharedTextures = { map, bumpMap, roughnessMap };
    return sharedTextures;
}

/**
 * Builds a single smooth lofted fuselage BufferGeometry oriented forward along -Z.
 */
function buildSculptedFuselageGeometry() {
    // Stations from pointed radome nose (z = -4.25) to twin-engine rear deck (z = +2.85)
    const stations = [
        { z: -4.25, rx: 0.04, ry: 0.04, cy: -0.02 },
        { z: -3.65, rx: 0.24, ry: 0.21, cy: -0.02 },
        { z: -2.85, rx: 0.44, ry: 0.36, cy: -0.01 },
        { z: -1.95, rx: 0.62, ry: 0.45, cy: 0.02 },
        { z: -0.90, rx: 0.78, ry: 0.48, cy: 0.05 }, // cockpit widest cheek blend
        { z:  0.15, rx: 0.90, ry: 0.46, cy: 0.04 }, // wing root blend
        { z:  1.35, rx: 0.88, ry: 0.43, cy: 0.02 },
        { z:  2.35, rx: 0.80, ry: 0.37, cy: 0.01 },
        { z:  2.85, rx: 0.72, ry: 0.30, cy: 0.00 }
    ];

    const ringSegs = 20;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let s = 0; s < stations.length; s++) {
        const st = stations[s];
        const v = s / (stations.length - 1);
        for (let r = 0; r <= ringSegs; r++) {
            const u = r / ringSegs;
            const ang = u * Math.PI * 2;
            const cos = Math.cos(ang);
            const sin = Math.sin(ang);
            // Flatten bottom slightly & add crisp chine ridge at sides
            const chine = Math.abs(cos) > 0.78 ? 1.12 : 1.0;
            const bellyFlat = sin < 0 ? 0.74 : 1.0;
            const x = cos * st.rx * chine;
            const y = st.cy + sin * st.ry * bellyFlat;
            positions.push(x, y, st.z);
            uvs.push(u, v);
        }
    }

    const row = ringSegs + 1;
    for (let s = 0; s < stations.length - 1; s++) {
        for (let r = 0; r < ringSegs; r++) {
            const a = s * row + r;
            const b = (s + 1) * row + r;
            const c = a + 1;
            const d = b + 1;
            indices.push(a, c, b, b, c, d);
        }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}

/**
 * Builds a sleek swept wing half extruded with gentle bevel so it blends smoothly into the fuselage.
 */
function buildSweptWingHalf(side = 1) {
    const shape = new THREE.Shape();
    // 2D shape in (x, y) -> rotated onto XZ plane so y becomes +z
    shape.moveTo(0.45 * side, -1.65);  // LERX root leading strake
    shape.lineTo(0.95 * side, -0.55);  // Wing root front
    shape.lineTo(3.45 * side, 1.35);   // Swept wingtip front
    shape.lineTo(3.45 * side, 1.98);   // Swept wingtip rear
    shape.lineTo(0.75 * side, 1.68);   // Wing root trailing edge
    shape.lineTo(0.45 * side, 1.45);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.035,
        bevelSegments: 2,
        curveSegments: 4
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.04, 0);
    geo.computeVertexNormals();
    return geo;
}

function buildTailFinGeo() {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(1.45, 0);
    shape.lineTo(1.45, 1.48);
    shape.lineTo(0.88, 1.48);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2
    });
    geo.rotateY(-Math.PI / 2); // +x becomes +z (leading edge forward at -Z, vertical trailing edge at +Z!)
    geo.translate(0.0275, 0, -0.72);
    geo.computeVertexNormals();
    return geo;
}

function buildHorizontalStabHalf(side = 1) {
    const shape = new THREE.Shape();
    shape.moveTo(0.45 * side, 1.55);
    shape.lineTo(1.98 * side, 2.55);
    shape.lineTo(1.98 * side, 2.95);
    shape.lineTo(0.55 * side, 2.75);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 1
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.02, 0);
    geo.computeVertexNormals();
    return geo;
}

function buildProceduralFighterJet(quality = 'high') {
    const group = new THREE.Group();
    const tex = getJetTextures();
    const isLow = quality === 'low';

    const hullMat = new THREE.MeshStandardMaterial({
        map: tex.map,
        bumpMap: isLow ? null : tex.bumpMap,
        bumpScale: 0.035,
        roughnessMap: isLow ? null : tex.roughnessMap,
        color: 0xffffff,
        metalness: 0.78,
        roughness: 0.34,
        envMapIntensity: 1.35
    });

    const accentMat = new THREE.MeshStandardMaterial({
        color: 0xe86a24,
        metalness: 0.42,
        roughness: 0.32,
        envMapIntensity: 1.15
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
        color: 0x222730,
        metalness: 0.9,
        roughness: 0.28,
        envMapIntensity: 1.25
    });

    const canopyMat = isLow
        ? new THREE.MeshStandardMaterial({
            color: 0x62a8d8,
            metalness: 0.82,
            roughness: 0.12,
            transparent: true,
            opacity: 0.62
        })
        : new THREE.MeshPhysicalMaterial({
            color: 0x8bc8ee,
            metalness: 0.15,
            roughness: 0.06,
            transmission: 0.35,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            transparent: true,
            opacity: 0.56,
            envMapIntensity: 1.85
        });

    // 1. Single smooth sculpted fuselage with pointed radome nose
    const fuselage = new THREE.Mesh(buildSculptedFuselageGeometry(), hullMat);
    fuselage.castShadow = true;
    group.add(fuselage);

    // Subtle dark radome tip
    const radome = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 14).rotateX(-Math.PI / 2), darkMetalMat);
    radome.position.set(0, -0.02, -4.08);
    group.add(radome);

    // 2. Reflective glass bubble canopy + sculpted pilot helmet inside!
    const cockpitTub = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 1.45), darkMetalMat);
    cockpitTub.position.set(0, 0.28, -1.25);
    group.add(cockpitTub);

    // Pilot torso + flight helmet + glossy visor
    const pilotBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.32, 10),
        new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.85 }));
    pilotBody.position.set(0, 0.39, -1.16);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 0.35, roughness: 0.28 }));
    helmet.position.set(0, 0.56, -1.16);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8, 0, Math.PI, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: 0x11151c, metalness: 0.95, roughness: 0.08 }));
    visor.position.set(0, 0.56, -1.20);
    visor.rotation.x = Math.PI * 0.38;
    group.add(pilotBody, helmet, visor);

    const canopyGeo = new THREE.SphereGeometry(0.46, 16, 12);
    canopyGeo.scale(0.84, 0.68, 2.35);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.44, -1.18);
    group.add(canopy);

    // Thin canopy frame arc
    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.032, 6, 14, Math.PI), darkMetalMat);
    canopyFrame.position.set(0, 0.38, -0.82);
    group.add(canopyFrame);

    // 3. Blended swept delta wings + orange tactical wingtip stripes
    const wingL = new THREE.Mesh(buildSweptWingHalf(-1), hullMat);
    const wingR = new THREE.Mesh(buildSweptWingHalf(1), hullMat);
    wingL.castShadow = true;
    wingR.castShadow = true;
    group.add(wingL, wingR);

    [-1, 1].forEach(side => {
        const tipRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.78), accentMat);
        tipRail.position.set(side * 3.46, 0.02, 1.66);
        group.add(tipRail);
    });

    // 4. Animated Ailerons (trailing edge flaps deflect asymmetrically when turning)
    const aileronGeo = new THREE.BoxGeometry(1.45, 0.045, 0.32);
    const aileronL = new THREE.Mesh(aileronGeo, accentMat);
    aileronL.position.set(-2.22, 0.02, 1.88);
    aileronL.rotation.y = 0.09;
    const aileronR = new THREE.Mesh(aileronGeo, accentMat);
    aileronR.position.set(2.22, 0.02, 1.88);
    aileronR.rotation.y = -0.09;
    group.add(aileronL, aileronR);

    // 5. Twin tilted canted vertical tail fins + hinged animated rudders (aligned flush at trailing edge!)
    const tailFinGeo = buildTailFinGeo();
    const tailFinL = new THREE.Group();
    tailFinL.position.set(-0.62, 0.22, 2.02);
    tailFinL.rotation.z = 0.42; // tilted outward ~24°
    const finMeshL = new THREE.Mesh(tailFinGeo, hullMat);
    const rudderPivotL = new THREE.Group();
    rudderPivotL.position.set(0, 0.72, 0.72);
    const rudderL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.38, 0.28), accentMat);
    rudderL.position.set(0, 0, 0.14);
    rudderPivotL.add(rudderL);
    tailFinL.add(finMeshL, rudderPivotL);

    const tailFinR = new THREE.Group();
    tailFinR.position.set(0.62, 0.22, 2.02);
    tailFinR.rotation.z = -0.42;
    const finMeshR = new THREE.Mesh(tailFinGeo, hullMat);
    const rudderPivotR = new THREE.Group();
    rudderPivotR.position.set(0, 0.72, 0.72);
    const rudderR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.38, 0.28), accentMat);
    rudderR.position.set(0, 0, 0.14);
    rudderPivotR.add(rudderR);
    tailFinR.add(finMeshR, rudderPivotR);
    group.add(tailFinL, tailFinR);

    // 6. Swept horizontal stabilators (animated elevators!)
    const stabL = new THREE.Mesh(buildHorizontalStabHalf(-1), hullMat);
    const stabR = new THREE.Mesh(buildHorizontalStabHalf(1), hullMat);
    group.add(stabL, stabR);

    // 7. Twin contoured cheek air intakes blended into fuselage sides
    [-1, 1].forEach(side => {
        const intakeGroup = new THREE.Group();
        intakeGroup.position.set(side * 0.78, -0.1, -0.48);
        const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 2.35, 12).rotateX(Math.PI / 2), hullMat);
        cowl.scale.set(0.75, 0.92, 1.0);
        const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.27, 10),
            new THREE.MeshBasicMaterial({ color: 0x090b10 }));
        mouth.scale.set(0.75, 0.92, 1.0);
        mouth.position.z = -1.18;
        mouth.rotation.y = Math.PI;
        const lip = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 6, 12), accentMat);
        lip.scale.set(0.75, 0.92, 1.0);
        lip.position.z = -1.16;
        intakeGroup.add(cowl, mouth, lip);
        group.add(intakeGroup);
    });

    // 8. Two round engine nozzles + glowing interior turbine rings + layered afterburner flames
    const afterburners = [];
    const innerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xbdeeff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });
    const outerFlameMat = new THREE.MeshBasicMaterial({
        color: 0xff6e1f,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });
    const burnerGlowMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });

    [-0.36, 0.36].forEach(x => {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.62, 16).rotateX(Math.PI / 2), darkMetalMat);
        nozzle.position.set(x, -0.01, 2.95);
        const turbineGlow = new THREE.Mesh(new THREE.CircleGeometry(0.21, 14), burnerGlowMat);
        turbineGlow.position.set(x, -0.01, 3.24);
        group.add(nozzle, turbineGlow);

        // Layered afterburner: outer orange cone + inner white-blue shock diamond core
        const flameGroup = new THREE.Group();
        flameGroup.position.set(x, -0.01, 3.25);

        const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.85, 12).rotateX(Math.PI / 2), outerFlameMat);
        outerCone.position.z = 0.92;
        const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.15, 10).rotateX(Math.PI / 2), innerFlameMat);
        innerCone.position.z = 0.56;
        flameGroup.add(outerCone, innerCone);
        group.add(flameGroup);
        afterburners.push(flameGroup);
    });

    // 9. Visible under-wing Homing Missiles (launch/hide when Special [E] fires!)
    const missiles = [];
    const missileBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e6ec, metalness: 0.35, roughness: 0.4 });
    const missileBandMat = new THREE.MeshStandardMaterial({ color: 0xe86a24, roughness: 0.4 });
    [-1.78, 1.78].forEach(x => {
        const mGroup = new THREE.Group();
        mGroup.position.set(x, -0.22, 0.85);
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.9), darkMetalMat);
        pylon.position.y = 0.14;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.95, 10).rotateX(Math.PI / 2), missileBodyMat);
        const seeker = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.34, 10).rotateX(-Math.PI / 2), darkMetalMat);
        seeker.position.z = -1.14;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.16, 10).rotateX(Math.PI / 2), missileBandMat);
        band.position.z = -0.45;
        const fin1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.28), darkMetalMat);
        fin1.position.z = 0.82;
        const fin2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.32, 0.28), darkMetalMat);
        fin2.position.z = 0.82;
        mGroup.add(pylon, body, seeker, band, fin1, fin2);
        group.add(mGroup);
        missiles.push(mGroup);
    });

    // Control surface animation controller
    const jetController = {
        update(dt, state = {}) {
            const isBoosting = !!state.isBoosting;
            const turn = state.turn || 0;      // -1 left .. +1 right
            const pitch = state.pitch || 0;    // -1 down .. +1 up
            const cooldown = state.specialCooldown || 0;
            const now = performance.now() * 0.025;

            // Deflect ailerons asymmetrically during roll/turn
            const targetAil = Math.max(-0.48, Math.min(0.48, turn * 0.45));
            aileronL.rotation.x = THREE.MathUtils.lerp(aileronL.rotation.x, targetAil, Math.min(1, dt * 12));
            aileronR.rotation.x = THREE.MathUtils.lerp(aileronR.rotation.x, -targetAil, Math.min(1, dt * 12));

            // Deflect twin canted rudders when turning
            const targetRud = Math.max(-0.42, Math.min(0.42, -turn * 0.38));
            rudderPivotL.rotation.y = THREE.MathUtils.lerp(rudderPivotL.rotation.y, targetRud, Math.min(1, dt * 12));
            rudderPivotR.rotation.y = THREE.MathUtils.lerp(rudderPivotR.rotation.y, targetRud, Math.min(1, dt * 12));

            // Deflect horizontal stabilators with pitch
            const targetEl = Math.max(-0.32, Math.min(0.32, pitch * 0.28));
            stabL.rotation.x = THREE.MathUtils.lerp(stabL.rotation.x, targetEl, Math.min(1, dt * 10));
            stabR.rotation.x = THREE.MathUtils.lerp(stabR.rotation.x, targetEl, Math.min(1, dt * 10));

            // Layered afterburner flames grow dramatically on boost with subtle flicker
            const flicker = 0.92 + Math.sin(now) * 0.1;
            const lenScale = (isBoosting ? 2.45 : 0.72) * flicker;
            const radScale = (isBoosting ? 1.32 : 0.85);
            for (const f of afterburners) {
                f.scale.set(radScale, radScale, lenScale);
            }

            // Hide under-wing missiles while Homing Missiles [E] is on cooldown; show once reloaded!
            const showMissiles = cooldown <= 0.15;
            for (const m of missiles) {
                m.visible = showMissiles;
            }
        }
    };

    return { group, afterburners, jetController };
}

/**
 * Loads `public/models/jet.glb` via GLTFLoader if present; otherwise renders the sculpted
 * procedural PBR Fighter Jet (< 5k triangles, 1024px textures, lighter path on Low).
 */
export function createFighterJet(quality = 'high') {
    const container = new THREE.Group();
    const { group: procGroup, afterburners, jetController } = buildProceduralFighterJet(quality);
    container.add(procGroup);

    const activeState = { controller: jetController };

    const applyGltf = (gltf) => {
        const clone = gltf.scene.clone(true);
        clone.traverse(obj => {
            if (obj.isMesh) {
                obj.castShadow = true;
            }
        });
        container.remove(procGroup);
        container.add(clone);
    };

    if (cachedJetGltf) {
        applyGltf(cachedJetGltf);
    } else if (!jetGltfChecked) {
        if (!jetGltfPromise) {
            jetGltfPromise = new Promise((resolve) => {
                gltfLoader.load(
                    'models/jet.glb',
                    (gltf) => {
                        cachedJetGltf = gltf;
                        jetGltfChecked = true;
                        resolve(gltf);
                    },
                    undefined,
                    () => {
                        jetGltfChecked = true;
                        resolve(null);
                    }
                );
            });
        }
        jetGltfPromise.then((gltf) => {
            if (gltf) applyGltf(gltf);
        });
    }

    return {
        group: container,
        afterburners,
        jetController: {
            update(dt, state) {
                activeState.controller.update(dt, state);
            }
        }
    };
}
