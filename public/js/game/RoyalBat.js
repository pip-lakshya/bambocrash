import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();
let cachedBatGltf = null;
let batGltfChecked = false;
let batGltfPromise = null;

function createBatWingTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Deep translucent royal-plum leather base gradient
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0.0, '#2a1238');
    grad.addColorStop(0.45, '#461a5c');
    grad.addColorStop(0.85, '#311142');
    grad.addColorStop(1.0, '#220b2e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle organic leather micro-grain
    for (let i = 0; i < 900; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const a = 0.03 + Math.random() * 0.06;
        ctx.fillStyle = i % 2 === 0 ? `rgba(190,130,255,${a})` : `rgba(12,4,20,${a})`;
        ctx.fillRect(x, y, 2, 2);
    }

    // Subtle gold royal filigree edge along the leading membrane
    ctx.strokeStyle = 'rgba(218, 178, 86, 0.36)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.quadraticCurveTo(size * 0.5, 22, size, 10);
    ctx.stroke();

    // Organic branching veins radiating across the leathery membrane
    const veins = [
        [[10, 18], [55, 85], [32, 235]],
        [[48, 22], [115, 110], [108, 240]],
        [[100, 20], [175, 120], [192, 238]],
        [[155, 18], [218, 118], [244, 215]]
    ];
    ctx.lineCap = 'round';
    for (const [p0, p1, p2] of veins) {
        ctx.strokeStyle = 'rgba(18, 5, 26, 0.58)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
        ctx.stroke();

        // Fine purple capillary sub-veins
        ctx.strokeStyle = 'rgba(130, 58, 175, 0.32)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.quadraticCurveTo(p1[0] + 18, p1[1] + 28, p1[0] + 32, p1[1] + 62);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.quadraticCurveTo(p1[0] - 16, p1[1] + 34, p1[0] - 26, p1[1] + 74);
        ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createBatFurTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#241432';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1200; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const len = 3 + Math.random() * 6;
        ctx.strokeStyle = i % 5 === 0
            ? 'rgba(188, 146, 78, 0.22)' // subtle royal gold fur flecks
            : i % 2 === 0
                ? 'rgba(98, 52, 134, 0.38)'
                : 'rgba(16, 7, 26, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random() - 0.5) * 1.5, y + len);
        ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

function applySoftRimLight(material, rimColor = 0xb97dff, strength = 0.55) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uRimColor = { value: new THREE.Color(rimColor) };
        shader.uniforms.uRimStrength = { value: strength };
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform vec3 uRimColor;
                uniform float uRimStrength;`
            )
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                float _rim = pow(1.0 - max(0.0, abs(dot(normalize(vNormal), normalize(vViewPosition)))), 2.4);
                totalEmissiveRadiance += uRimColor * _rim * uRimStrength;`
            );
    };
    material.customProgramCacheKey = () => `bat_rim_${rimColor}_${strength}`;
    return material;
}

/**
 * Builds one connected skinned mesh for the Royal Bat:
 * - Hierarchical skeleton (root -> body -> head, left/right shoulder -> elbow -> wrist, tail)
 * - Continuous torso + scalloped membrane wings stretched smoothly over articulated finger ribs
 * - Furry sculpted body, large cupped ears, small glowing eyes, subtle purple & gold royal markings
 */
function buildProceduralRoyalBat() {
    const group = new THREE.Group();
    const wingTex = createBatWingTexture();
    const furTex = createBatFurTexture();

    const membraneMat = applySoftRimLight(new THREE.MeshStandardMaterial({
        map: wingTex,
        color: 0x6b2f94,
        emissive: 0x26093a,
        emissiveIntensity: 0.35,
        roughness: 0.58,
        metalness: 0.12,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide
    }), 0xc07dff, 0.58);

    const furMat = applySoftRimLight(new THREE.MeshStandardMaterial({
        map: furTex,
        color: 0x361c4c,
        roughness: 0.9,
        metalness: 0.08
    }), 0xb784ff, 0.42);

    const goldMat = new THREE.MeshStandardMaterial({
        color: 0xd9b252,
        emissive: 0x3f2a06,
        emissiveIntensity: 0.25,
        metalness: 0.78,
        roughness: 0.28
    });

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });
    const innerEarMat = new THREE.MeshStandardMaterial({
        color: 0x5f2d78,
        roughness: 0.72,
        metalness: 0.06,
        side: THREE.DoubleSide
    });

    // Build Skeleton bones:
    // 0: root, 1: leftShoulder, 2: leftElbow, 3: rightShoulder, 4: rightElbow
    const rootBone = new THREE.Bone();
    const lShoulder = new THREE.Bone();
    lShoulder.position.set(-0.46, 0.08, -0.2);
    const lElbow = new THREE.Bone();
    lElbow.position.set(-1.75, 0.12, -0.18);

    const rShoulder = new THREE.Bone();
    rShoulder.position.set(0.46, 0.08, -0.2);
    const rElbow = new THREE.Bone();
    rElbow.position.set(1.75, 0.12, -0.18);

    lShoulder.add(lElbow);
    rShoulder.add(rElbow);
    rootBone.add(lShoulder, rShoulder);

    // Build ONE continuous scalloped wing-membrane BufferGeometry spanning left tip -> torso -> right tip
    // X spans [-4.25 .. +4.25], Z spans leading edge (~ -0.8) to scalloped trailing edge (~ +1.35)
    const segX = 28;
    const segZ = 8;
    const positions = [];
    const uvs = [];
    const skinIndices = [];
    const skinWeights = [];
    const indices = [];

    for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX; // 0 = left tip, 0.5 = spine, 1 = right tip
        const s = (u - 0.5) * 2.0; // -1 .. +1
        const absS = Math.abs(s);
        const x = s * 4.25;

        // Swept leading-edge bat arm curve
        const leadZ = -0.35 - Math.sin(Math.min(1, absS * 1.15) * Math.PI) * 0.58 + Math.pow(absS, 2.0) * 0.36;
        // Scalloped bat trailing membrane arcs between finger bone tips!
        const fingerScallop = absS < 0.14
            ? 0.0
            : Math.pow(Math.sin((absS - 0.14) * 3.45 * Math.PI), 2.0) * 0.42;
        const trailBase = absS < 0.14
            ? 1.15 * (1 - absS * 1.4) // uropatagium tail membrane near body
            : THREE.MathUtils.lerp(1.18, 0.42, (absS - 0.14) / 0.86);
        const trailZ = trailBase - fingerScallop;

        // Subtle anatomical arch along the forearm/wrist
        const archY = Math.sin(Math.min(1, absS * 1.2) * Math.PI) * 0.28 * (1 - absS * 0.35);

        for (let iz = 0; iz <= segZ; iz++) {
            const v = iz / segZ; // 0 = leading edge, 1 = trailing edge
            const z = THREE.MathUtils.lerp(leadZ, trailZ, v);
            const camber = Math.sin(v * Math.PI) * 0.12 * (1 - absS * 0.5);
            const y = archY + camber;
            positions.push(x, y, z);
            uvs.push(absS, v);

            // Smooth skinning weights across root (0), shoulder (1/3), elbow/outer (2/4)
            if (absS < 0.12) {
                skinIndices.push(0, 0, 0, 0);
                skinWeights.push(1, 0, 0, 0);
            } else {
                const isRight = s > 0;
                const shIdx = isRight ? 3 : 1;
                const elIdx = isRight ? 4 : 2;
                const innerT = Math.min(1, Math.max(0, (absS - 0.12) / 0.35));
                const outerT = Math.min(1, Math.max(0, (absS - 0.46) / 0.44));
                const wRoot = 1 - innerT;
                const wShoulder = innerT * (1 - outerT);
                const wElbow = innerT * outerT;
                skinIndices.push(0, shIdx, elIdx, 0);
                skinWeights.push(wRoot, wShoulder, wElbow, 0);
            }
        }
    }

    const row = segZ + 1;
    for (let ix = 0; ix < segX; ix++) {
        for (let iz = 0; iz < segZ; iz++) {
            const a = ix * row + iz;
            const b = (ix + 1) * row + iz;
            const c = a + 1;
            const d = b + 1;
            indices.push(a, c, b, b, c, d);
        }
    }

    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    wingGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    wingGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    wingGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    wingGeo.setIndex(indices);
    wingGeo.computeVertexNormals();

    const skinnedWingMesh = new THREE.SkinnedMesh(wingGeo, membraneMat);
    skinnedWingMesh.castShadow = true;
    const skeleton = new THREE.Skeleton([rootBone, lShoulder, lElbow, rShoulder, rElbow]);
    skinnedWingMesh.add(rootBone);
    skinnedWingMesh.bind(skeleton);
    group.add(skinnedWingMesh);

    // Subtle anatomical finger bone ribs attached directly to the skeleton bones
    const attachFingerBones = (bone, side) => {
        const leadingBone = new THREE.Mesh(
            new THREE.CylinderGeometry(0.055, 0.045, 2.05, 6).rotateZ(Math.PI / 2),
            furMat
        );
        leadingBone.position.set(side * 0.95, 0.06, -0.35);
        leadingBone.rotation.y = side * -0.18;
        bone.add(leadingBone);

        // Delicate gold royal crest clasp at the thumb/wrist joint
        const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5).rotateX(-Math.PI / 2), goldMat);
        thumbClaw.position.set(side * 1.65, 0.14, -0.68);
        bone.add(thumbClaw);
    };
    attachFingerBones(lShoulder, -1);
    attachFingerBones(rShoulder, 1);

    // Outer fanning finger bones on elbow joints
    const attachOuterFingers = (bone, side) => {
        [
            { ang: -0.05, len: 2.05 },
            { ang: 0.42, len: 1.72 },
            { ang: 0.92, len: 1.38 }
        ].forEach(f => {
            const fMesh = new THREE.Mesh(
                new THREE.CylinderGeometry(0.032, 0.018, f.len, 5).rotateZ(Math.PI / 2),
                furMat
            );
            fMesh.position.set(
                side * Math.cos(f.ang) * f.len * 0.46,
                0.03,
                -0.18 + Math.sin(f.ang) * f.len * 0.46
            );
            fMesh.rotation.y = side * -f.ang;
            bone.add(fMesh);
        });
    };
    attachOuterFingers(lElbow, -1);
    attachOuterFingers(rElbow, 1);

    // Furry sculpted torso, chest ruff, neck & head connected on rootBone
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), furMat);
    torso.scale.set(0.88, 0.72, 1.85);
    torso.position.set(0, 0.04, 0.06);
    torso.castShadow = true;
    rootBone.add(torso);

    // Subtle royal gold chest collar marking
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 6, 16), goldMat);
    collar.position.set(0, 0.08, -0.68);
    collar.rotation.x = Math.PI / 2.2;
    rootBone.add(collar);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.18, -1.18);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), furMat);
    skull.scale.set(0.95, 0.88, 1.12);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.46, 8).rotateX(-Math.PI / 2), furMat);
    snout.position.set(0, -0.06, -0.48);
    headGroup.add(skull, snout);

    // Small glowing amber-gold eyes
    const eyeGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.22, 0.12, -0.38);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.22, 0.12, -0.38);
    headGroup.add(eyeL, eyeR);

    // Large sculpted cupped ears with subtle purple inner membrane & gold tip trim
    [-1, 1].forEach(side => {
        const ear = new THREE.Group();
        ear.position.set(side * 0.28, 0.36, -0.04);
        ear.rotation.set(-0.22, side * 0.18, side * -0.34);
        const outerEar = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 6), furMat);
        outerEar.position.y = 0.26;
        const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 5), innerEarMat);
        innerEar.position.set(0, 0.22, -0.055);
        const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.016, 5, 10), goldMat);
        earRing.position.set(side * 0.11, 0.26, -0.04);
        ear.add(outerEar, innerEar, earRing);
        headGroup.add(ear);
    });

    rootBone.add(headGroup);

    // Subtle procedural animation controller matching flap / glide / banking / hit
    let animPhase = 0;
    const batController = {
        type: 'procedural',
        mixer: null,
        update(dt, state = {}) {
            const isBoosting = !!state.isBoosting;
            const isGliding = !!state.isGliding;
            const bankZ = state.bankZ || 0;
            const hitAmount = state.hitAmount || 0;

            const freq = isBoosting ? 18.0 : isGliding ? 2.2 : 10.5;
            const amp = isGliding ? 0.14 : isBoosting ? 0.68 : 0.52;
            animPhase += dt * freq;

            const primary = Math.sin(animPhase) * amp;
            const wristLag = Math.sin(animPhase - 0.82) * (amp * 0.78);
            const hitTuck = hitAmount * 0.42;

            // Asymmetric tilt during turns for crisp banking!
            lShoulder.rotation.z = primary - hitTuck + bankZ * 0.18;
            rShoulder.rotation.z = -primary + hitTuck + bankZ * 0.18;
            lElbow.rotation.z = wristLag - hitTuck * 0.8;
            rElbow.rotation.z = -wristLag + hitTuck * 0.8;

            // Gentle body heave countering the downstroke
            rootBone.position.y = -Math.sin(animPhase) * (isGliding ? 0.04 : 0.16);
            headGroup.rotation.x = -Math.sin(animPhase) * 0.06 + hitAmount * 0.3;
        }
    };

    return { group, batController };
}

/**
 * Loads `public/models/bat.glb` via GLTFLoader if present; otherwise falls back seamlessly
 * to the realistic connected SkinnedMesh procedural Royal Bat.
 */
export function createRoyalBat() {
    const container = new THREE.Group();
    const { group: procGroup, batController } = buildProceduralRoyalBat();
    container.add(procGroup);

    const activeState = { controller: batController };

    const applyGltf = (gltf) => {
        const clone = gltf.scene.clone(true);
        clone.traverse(obj => {
            if (obj.isMesh) {
                obj.castShadow = true;
                if (obj.material) {
                    obj.material.side = THREE.DoubleSide;
                }
            }
        });
        container.remove(procGroup);
        container.add(clone);

        if (gltf.animations && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(clone);
            const clip = gltf.animations.find(c => /flap|fly|wing/i.test(c.name)) || gltf.animations[0];
            const action = mixer.clipAction(clip);
            action.play();
            activeState.controller = {
                type: 'gltf',
                mixer,
                update(dt, state = {}) {
                    action.timeScale = state.isBoosting ? 1.85 : state.isGliding ? 0.3 : 1.0;
                    mixer.update(dt);
                }
            };
        }
    };

    if (cachedBatGltf) {
        applyGltf(cachedBatGltf);
    } else if (!batGltfChecked) {
        if (!batGltfPromise) {
            batGltfPromise = new Promise((resolve) => {
                gltfLoader.load(
                    'models/bat.glb',
                    (gltf) => {
                        cachedBatGltf = gltf;
                        batGltfChecked = true;
                        resolve(gltf);
                    },
                    undefined,
                    () => {
                        batGltfChecked = true;
                        resolve(null);
                    }
                );
            });
        }
        batGltfPromise.then((gltf) => {
            if (gltf) applyGltf(gltf);
        });
    }

    return {
        group: container,
        batController: {
            update(dt, state) {
                activeState.controller.update(dt, state);
            }
        }
    };
}
