import * as THREE from 'three';
import { input } from './Input.js';
import { getSkinConfig } from './skins.js';
import { getPBRTextures } from './Textures.js';

export function createDroneMesh(skin = 'drone') {
    const pbr = getPBRTextures();
    const mesh = new THREE.Group();
    const visualGroup = new THREE.Group();
    mesh.add(visualGroup);

    const rotors = [];
    const wings = [];
    const thrusters = [];

    if (skin === 'bamboo') {
        const bambooMat = new THREE.MeshStandardMaterial({
            map: pbr.bamboo.map,
            normalMap: pbr.bamboo.normalMap,
            roughnessMap: pbr.bamboo.roughnessMap,
            color: 0xaad97a,
            roughness: 0.55
        });
        const woodBladeMat = new THREE.MeshStandardMaterial({
            map: pbr.wood.map,
            normalMap: pbr.wood.normalMap,
            roughnessMap: pbr.wood.roughnessMap,
            color: 0xdfb27c,
            roughness: 0.65
        });
        const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc2934e, roughness: 0.92 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xefc958, metalness: 0.72, roughness: 0.28 });
        const neonMat = new THREE.MeshBasicMaterial({ color: 0x55ff88 });

        // Carved bamboo dome base
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.38, 0.9, 10), bambooMat);
        base.castShadow = true;
        visualGroup.add(base);

        // Glowing jade rim ring
        const trim = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.11, 6, 18).rotateX(Math.PI / 2), neonMat);
        trim.position.y = -0.22;
        visualGroup.add(trim);

        // Textured bamboo shaft
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 3.0, 8), bambooMat);
        stick.position.y = 1.6;
        visualGroup.add(stick);

        // Rope binding wraps around the shaft
        [0.8, 1.0, 2.55, 2.75].forEach(ry => {
            const rope = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.06, 6, 14).rotateX(Math.PI / 2), ropeMat);
            rope.position.y = ry;
            visualGroup.add(rope);
        });

        // Brass rotor hub
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 0.48, 10), goldMat);
        head.position.y = 3.1;
        visualGroup.add(head);

        // Twin carved wooden blades + soft blurred spin disc
        const rotor = new THREE.Group();
        rotor.position.y = 3.38;
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 0.48), woodBladeMat);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 0.48), woodBladeMat);
        b2.rotation.y = Math.PI / 2;
        const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), goldMat);
        hubCap.position.y = 0.14;
        rotor.add(b1, b2, hubCap);
        const blurDisc = new THREE.Mesh(
            new THREE.CylinderGeometry(2.9, 2.9, 0.03, 24),
            new THREE.MeshBasicMaterial({ color: 0xffe4aa, transparent: true, opacity: 0.22 })
        );
        rotor.add(blurDisc);
        visualGroup.add(rotor);
        rotors.push(rotor);

        // Bamboo node ribs & brass decorative skirt ring
        const brassRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.07, 6, 20).rotateX(Math.PI / 2), goldMat);
        brassRing.position.y = -0.4;
        visualGroup.add(brassRing);
        [-0.75, 0.75].forEach(x => {
            const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), new THREE.MeshStandardMaterial({ color: 0xff5544, emissive: 0xff2211, emissiveIntensity: 0.4, roughness: 0.35 }));
            charm.position.set(x, -0.58, 0.65);
            visualGroup.add(charm);
        });

        // Forward neon visor
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.26, 0.28), neonMat);
        visor.position.set(0, 0.16, -1.16);
        visualGroup.add(visor);

        const thr = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.35, 6).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.85 }));
        thr.position.set(0, -0.08, 1.65);
        visualGroup.add(thr);
        thrusters.push(thr);

    } else if (skin === 'bat') {
        const furMat = new THREE.MeshStandardMaterial({
            map: pbr.stone.map,
            roughnessMap: pbr.stone.roughnessMap,
            color: 0x5c268e,
            roughness: 0.88,
            metalness: 0.12
        });
        const membraneMat = new THREE.MeshStandardMaterial({
            color: 0x451672,
            roughness: 0.62,
            metalness: 0.22,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide
        });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xefc958, metalness: 0.85, roughness: 0.22 });
        const neonMat = new THREE.MeshBasicMaterial({ color: 0xd966ff });

        // Furred torso & chest ruff
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.92, 3.2, 10).rotateX(Math.PI / 2), furMat);
        body.castShadow = true;
        visualGroup.add(body);

        const chestRuff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), furMat);
        chestRuff.position.set(0, 0.05, -0.95);
        visualGroup.add(chestRuff);

        const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76, 0), furMat);
        head.position.set(0, 0.26, -1.85);
        visualGroup.add(head);

        // Glowing eyes
        const eyeGeo = new THREE.SphereGeometry(0.14, 8, 8);
        const eyeL = new THREE.Mesh(eyeGeo, neonMat);
        eyeL.position.set(-0.28, 0.36, -2.42);
        const eyeR = new THREE.Mesh(eyeGeo, neonMat);
        eyeR.position.set(0.28, 0.36, -2.42);
        visualGroup.add(eyeL, eyeR);

        // Royal gold-rimmed ears
        const earGeo = new THREE.ConeGeometry(0.24, 0.85, 5);
        const ear1 = new THREE.Mesh(earGeo, goldMat);
        ear1.position.set(0.42, 0.98, -1.8);
        ear1.rotation.z = -0.28;
        const ear2 = new THREE.Mesh(earGeo, goldMat);
        ear2.position.set(-0.42, 0.98, -1.8);
        ear2.rotation.z = 0.28;
        visualGroup.add(ear1, ear2);

        // Flapping sculpted membrane wings with glowing bone edge
        const buildWing = (side) => {
            const wGroup = new THREE.Group();
            wGroup.position.set(side * 0.45, 0.06, 0);
            const membrane = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.07, 1.9), membraneMat);
            membrane.position.set(side * 1.8, 0, 0.12);
            const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.8, 6).rotateZ(Math.PI / 2), goldMat);
            bone.position.set(side * 1.85, 0.04, -0.82);
            const trim = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.09, 0.14), neonMat);
            trim.position.set(side * 1.8, 0.02, -0.78);
            const tip = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.25, 4).rotateZ(side * -Math.PI / 2), goldMat);
            tip.position.set(side * 3.85, 0, 0.12);
            // Fanning articulated wing finger ribs for richer PBR silhouette
            const ribGeo = new THREE.CylinderGeometry(0.04, 0.055, 1.9, 5).rotateX(Math.PI / 2);
            [1.0, 2.0, 3.0].forEach((rx, idx) => {
                const rib = new THREE.Mesh(ribGeo, goldMat);
                rib.position.set(side * rx, 0.04, 0.12);
                rib.rotation.y = side * (-0.18 + idx * 0.16);
                wGroup.add(rib);
            });
            wGroup.add(membrane, bone, trim, tip);
            return wGroup;
        };

        const wing1 = buildWing(1);
        const wing2 = buildWing(-1);
        visualGroup.add(wing1, wing2);
        wings.push(wing1, wing2);

        const thr = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.7, 6).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xc055ff, transparent: true, opacity: 0.85 }));
        thr.position.set(0, 0, 2.2);
        visualGroup.add(thr);
        thrusters.push(thr);

    } else if (skin === 'jet') {
        const panelMat = new THREE.MeshStandardMaterial({
            map: pbr.metal.map,
            normalMap: pbr.metal.normalMap,
            roughnessMap: pbr.metal.roughnessMap,
            color: 0x70809c,
            metalness: 0.78,
            roughness: 0.3
        });
        const accentMat = new THREE.MeshStandardMaterial({ color: 0xffb347, metalness: 0.55, roughness: 0.32 });
        const glassMat = new THREE.MeshStandardMaterial({
            color: 0x22d3ee,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.55,
            roughness: 0.08,
            metalness: 0.9,
            transparent: true,
            opacity: 0.86
        });
        const neonMat = new THREE.MeshBasicMaterial({ color: 0xff6622 });

        const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 5.2), panelMat);
        fuselage.castShadow = true;
        visualGroup.add(fuselage);

        // Side air intakes + forward canards for aggressive supersonic silhouette
        [-0.82, 0.82].forEach(x => {
            const intake = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 2.1), panelMat);
            intake.position.set(x, -0.05, -0.4);
            const canard = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, 0.75), accentMat);
            canard.position.set(x * 1.45, 0.02, -1.9);
            canard.rotation.y = x > 0 ? -0.35 : 0.35;
            const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.55, 10).rotateX(Math.PI / 2),
                new THREE.MeshStandardMaterial({ color: 0x262c38, metalness: 0.92, roughness: 0.25 }));
            nozzle.position.set(x * 0.44, 0, 2.65);
            visualGroup.add(intake, canard, nozzle);
        });

        // Glass cockpit canopy
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.5, 1.9), glassMat);
        canopy.position.set(0, 0.44, -0.85);
        visualGroup.add(canopy);

        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.9, 6).rotateX(-Math.PI / 2), accentMat);
        nose.position.z = -3.45;
        visualGroup.add(nose);

        const wing = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.18, 2.6), panelMat);
        wing.position.z = 0.55;
        wing.castShadow = true;
        visualGroup.add(wing);

        [-3.15, 3.15].forEach(x => {
            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 2.4), neonMat);
            strip.position.set(x, 0.06, 0.55);
            visualGroup.add(strip);
        });

        const tailGeo = new THREE.BoxGeometry(0.2, 1.45, 1.3);
        const tail1 = new THREE.Mesh(tailGeo, accentMat);
        tail1.position.set(0.56, 0.74, 2.0);
        tail1.rotation.z = -0.28;
        const tail2 = new THREE.Mesh(tailGeo, accentMat);
        tail2.position.set(-0.56, 0.74, 2.0);
        tail2.rotation.z = 0.28;
        visualGroup.add(tail1, tail2);

        const rotorGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.06, 14);
        [[1.9, 0.2, 0.2], [-1.9, 0.2, 0.2]].forEach(pos => {
            const rotor = new THREE.Mesh(rotorGeo, new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.48 }));
            rotor.position.set(pos[0], pos[1], pos[2]);
            visualGroup.add(rotor);
            rotors.push(rotor);
        });

        // Twin afterburner cones
        [-0.36, 0.36].forEach(x => {
            const thr = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.3, 8).rotateX(Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: 0xff6622, transparent: true, opacity: 0.92 }));
            thr.position.set(x, 0, 3.5);
            visualGroup.add(thr);
            thrusters.push(thr);
        });

        // Supersonic vapor cone (Prandtl-Glauert condensation cloud) around fuselage
        const vaporGeo = new THREE.ConeGeometry(3.4, 5.2, 24, 4, true).rotateX(Math.PI / 2);
        const vaporMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uIntensity: { value: 0.0 },
                uTime: { value: 0.0 }
            },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                void main() {
                    vUv = uv;
                    vNormalView = normalize(normalMatrix * normal);
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    vViewPos = -mv.xyz;
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform float uIntensity;
                uniform float uTime;
                varying vec2 vUv;
                varying vec3 vNormalView;
                varying vec3 vViewPos;
                void main() {
                    if (uIntensity <= 0.01) discard;
                    float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.4);
                    float edge = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
                    float shock = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 22.0);
                    float alpha = edge * (0.4 + fresnel * 0.85) * shock * uIntensity * 0.72;
                    vec3 col = mix(vec3(0.75, 0.93, 1.0), vec3(1.0, 0.96, 0.92), vUv.y);
                    gl_FragColor = vec4(col, alpha);
                }
            `
        });
        const vaporCone = new THREE.Mesh(vaporGeo, vaporMat);
        vaporCone.position.set(0, 0.05, 0.35);
        vaporCone.visible = false;
        visualGroup.add(vaporCone);
        visualGroup.userData.vaporCone = vaporCone;

    } else {
        // Drone: Carbon fibre body, spinning blurred rotors, glowing LEDs
        const carbonMat = new THREE.MeshStandardMaterial({
            map: pbr.carbon.map,
            normalMap: pbr.carbon.normalMap,
            roughnessMap: pbr.carbon.roughnessMap,
            color: 0x5c6680,
            metalness: 0.65,
            roughness: 0.38
        });
        const ledCyan = new THREE.MeshBasicMaterial({ color: 0x00f2fe });
        const ledRed = new THREE.MeshBasicMaterial({ color: 0xff3366 });

        const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.6, 2.25), carbonMat);
        body.castShadow = true;
        visualGroup.add(body);

        const core = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 2.48), ledRed);
        visualGroup.add(core);

        const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.8), ledCyan);
        canopy.position.set(0, 0.38, -0.58);
        visualGroup.add(canopy);

        const armGeo = new THREE.BoxGeometry(3.35, 0.2, 0.26);
        const arm1 = new THREE.Mesh(armGeo, carbonMat);
        arm1.rotation.y = Math.PI / 4;
        const arm2 = new THREE.Mesh(armGeo, carbonMat);
        arm2.rotation.y = -Math.PI / 4;
        visualGroup.add(arm1, arm2);

        const rotorGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.04, 16);
        const bladeGeo = new THREE.BoxGeometry(1.75, 0.05, 0.14);
        const discMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.24 });
        const bladeMat = new THREE.MeshBasicMaterial({ color: 0xd9f9ff, transparent: true, opacity: 0.78 });

        const shroudGeo = new THREE.TorusGeometry(0.96, 0.075, 6, 18).rotateX(Math.PI / 2);
        const shroudMat = new THREE.MeshStandardMaterial({ color: 0x3b455e, metalness: 0.8, roughness: 0.3 });
        [[1.25, 0.3, 1.25], [-1.25, 0.3, 1.25], [1.25, 0.3, -1.25], [-1.25, 0.3, -1.25]].forEach(pos => {
            const rGroup = new THREE.Group();
            rGroup.position.set(pos[0], pos[1], pos[2]);
            rGroup.add(new THREE.Mesh(rotorGeo, discMat));
            rGroup.add(new THREE.Mesh(bladeGeo, bladeMat));
            rGroup.add(new THREE.Mesh(shroudGeo, shroudMat));
            visualGroup.add(rGroup);
            rotors.push(rGroup);
        });

        // Forward gimbal camera pod & twin rear stabilizer fins
        const camPod = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), shroudMat);
        camPod.position.set(0, -0.2, -1.18);
        const camLens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), ledCyan);
        camLens.position.set(0, -0.2, -1.45);
        camLens.rotation.y = Math.PI;
        visualGroup.add(camPod, camLens);
        [-0.78, 0.78].forEach(x => {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.9), carbonMat);
            fin.position.set(x, 0.42, 0.85);
            fin.rotation.z = x > 0 ? -0.25 : 0.25;
            visualGroup.add(fin);
        });

        const thr = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 6).rotateX(Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: 0.88 }));
        thr.position.set(0, 0, 1.9);
        visualGroup.add(thr);
        thrusters.push(thr);
    }

    // Blade shield rings (Bamboo Copter special)
    const shieldRing = new THREE.Group();
    const sMat = new THREE.MeshBasicMaterial({ color: 0x55ff88, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending });
    shieldRing.add(new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.18, 6, 24).rotateX(Math.PI / 2), sMat));
    shieldRing.add(new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.14, 6, 20).rotateY(Math.PI / 2), sMat));
    shieldRing.visible = false;
    mesh.add(shieldRing);

    mesh.scale.set(1.4, 1.4, 1.4);
    return { mesh, visualGroup, rotors, wings, thrusters, shieldRing };
}

export class Drone {
    constructor(scene, skin = 'drone') {
        this.scene = scene;
        this.skin = skin;
        this.config = getSkinConfig(skin);

        const graphics = createDroneMesh(skin);
        this.mesh = graphics.mesh;
        this.visualGroup = graphics.visualGroup;
        this.rotors = graphics.rotors;
        this.wings = graphics.wings;
        this.thrusters = graphics.thrusters;
        this.shieldRing = graphics.shieldRing;

        this.scene.add(this.mesh);

        this.velocity = new THREE.Vector3();
        this.speed = this.config.speed;
        this.baseSpeed = this.config.speed;
        this.boostSpeed = this.config.boostSpeed;
        this.turnSpeed = this.config.turnSpeed;

        this.maxHealth = this.config.maxHealth;
        this.health = this.maxHealth;
        this.energy = 100;
        this.maxEnergy = 100;

        this.isBoosting = false;
        this.speedBuffTime = 0;
        this.windBoostTime = 0;
        this.windDir = new THREE.Vector3();

        this.specialCooldown = 0;
        this.shieldTime = 0;
        this.stealthTime = 0;
        this.stunTime = 0;
        this.damageAnimTime = 0;
        this.crashingTime = 0;

        this.currentThrustInput = 0;
        this.lastHit = 0;
        this.bankZ = 0;
        this.pitchX = 0;

        // Quaternion flight state (smooth banking & barrel rolls without gimbal lock)
        this.visualQuat = new THREE.Quaternion();
        this.rollAngle = 0;
        this._qYaw = new THREE.Quaternion();
        this._qPitch = new THREE.Quaternion();
        this._qRoll = new THREE.Quaternion();
        this._axisY = new THREE.Vector3(0, 1, 0);
        this._axisX = new THREE.Vector3(1, 0, 0);
        this._axisZ = new THREE.Vector3(0, 0, 1);

        // Vapor cone reference (Fighter Jet)
        this.vaporCone = this.visualGroup.userData.vaporCone || null;
        this.vaporAmount = 0;

        // Dual wingtip ribbon contrails
        this.contrailSegments = 22;
        this.contrails = [];
        const wingX = skin === 'jet' ? 3.15 : skin === 'bat' ? 3.7 : skin === 'bamboo' ? 2.4 : 1.75;
        const wingZ = skin === 'jet' ? 1.45 : skin === 'bat' ? 0.25 : 1.1;
        this._buildWingtipContrail(new THREE.Vector3(-wingX, 0.05, wingZ));
        this._buildWingtipContrail(new THREE.Vector3(wingX, 0.05, wingZ));
    }

    _buildWingtipContrail(localOffset) {
        const segs = this.contrailSegments;
        const positions = new Float32Array((segs + 1) * 2 * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        const indices = [];
        for (let i = 0; i < segs; i++) {
            const a = i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            indices.push(a, b, c, b, d, c);
        }
        geo.setIndex(indices);

        const mat = new THREE.MeshBasicMaterial({
            color: this.skin === 'jet' ? 0xe0f7ff : this.config.trailColor,
            transparent: true,
            opacity: 0.0,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const ribbon = new THREE.Mesh(geo, mat);
        ribbon.frustumCulled = false;
        this.scene.add(ribbon);

        const history = [];
        for (let i = 0; i <= segs; i++) {
            history.push(new THREE.Vector3());
        }
        this.contrails.push({ localOffset, ribbon, mat, geo, history, initialized: false });
    }

    _updateContrails(dt, speedMag) {
        const intensity = Math.max(0, Math.min(1,
            (this.isBoosting ? 0.92 : 0) +
            (this.windBoostTime > 0 ? 0.85 : 0) +
            (speedMag > 26 ? (speedMag - 26) / 68 : 0) * 0.52
        ));
        const halfWidthBase = this.isBoosting ? 0.42 : 0.22;

        const worldTip = new THREE.Vector3();
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.mesh.quaternion).applyQuaternion(this.visualGroup.quaternion);

        for (const c of this.contrails) {
            c.mat.opacity = THREE.MathUtils.lerp(c.mat.opacity, intensity * 0.58, Math.min(1, dt * 8));
            worldTip.copy(c.localOffset)
                .multiplyScalar(1.4)
                .applyQuaternion(this.visualGroup.quaternion)
                .add(this.visualGroup.position)
                .applyQuaternion(this.mesh.quaternion)
                .add(this.mesh.position);

            if (!c.initialized) {
                for (let i = 0; i < c.history.length; i++) c.history[i].copy(worldTip);
                c.initialized = true;
            } else {
                for (let i = c.history.length - 1; i > 0; i--) {
                    c.history[i].copy(c.history[i - 1]);
                }
                c.history[0].copy(worldTip);
            }

            const posAttr = c.geo.attributes.position;
            const arr = posAttr.array;
            for (let i = 0; i < c.history.length; i++) {
                const t = i / (c.history.length - 1);
                const w = halfWidthBase * (1 - t * 0.88);
                const p = c.history[i];
                const idx = i * 6;
                arr[idx] = p.x - right.x * w;
                arr[idx + 1] = p.y - right.y * w;
                arr[idx + 2] = p.z - right.z * w;
                arr[idx + 3] = p.x + right.x * w;
                arr[idx + 4] = p.y + right.y * w;
                arr[idx + 5] = p.z + right.z * w;
            }
            posAttr.needsUpdate = true;
        }
    }

    applyKnockback(origin, strength = 45, maxDist = 60) {
        const dir = this.mesh.position.clone().sub(origin);
        const dist = dir.length();
        if (dist >= maxDist || dist < 0.01) return;
        const falloff = 1 - dist / maxDist;
        dir.normalize();
        this.velocity.addScaledVector(dir, strength * falloff);
        this.damageAnimTime = Math.max(this.damageAnimTime, 0.28);
    }

    triggerDamageAnim() {
        this.damageAnimTime = 0.28;
    }

    setStealth(active) {
        this.visualGroup.traverse(obj => {
            if (obj.isMesh && obj.material) {
                if (active) {
                    if (obj.userData._origOpacity === undefined) {
                        obj.userData._origOpacity = obj.material.opacity;
                        obj.userData._origTrans = obj.material.transparent;
                    }
                    obj.material.transparent = true;
                    obj.material.opacity = 0.28;
                } else if (obj.userData._origOpacity !== undefined) {
                    obj.material.opacity = obj.userData._origOpacity;
                    obj.material.transparent = obj.userData._origTrans;
                }
            }
        });
    }

    update(dt) {
        const nowSec = performance.now() / 1000;

        // Spinning rotors & flapping wings
        const rotorMul = this.isBoosting ? 2.4 : 1.0;
        this.rotors.forEach(rotor => { rotor.rotation.y += 24 * rotorMul * dt; });

        if (this.wings && this.wings.length === 2) {
            const flapForce = this.isBoosting ? 24 : 15;
            this.wings[0].rotation.z = Math.sin(nowSec * flapForce) * 0.62;
            this.wings[1].rotation.z = -Math.sin(nowSec * flapForce) * 0.62;
        }

        if (this.specialCooldown > 0) this.specialCooldown = Math.max(0, this.specialCooldown - dt);
        if (this.speedBuffTime > 0) this.speedBuffTime = Math.max(0, this.speedBuffTime - dt);
        if (this.windBoostTime > 0) this.windBoostTime = Math.max(0, this.windBoostTime - dt);
        if (this.stunTime > 0) this.stunTime = Math.max(0, this.stunTime - dt);
        if (this.damageAnimTime > 0) this.damageAnimTime = Math.max(0, this.damageAnimTime - dt);

        if (this.shieldTime > 0) {
            this.shieldTime = Math.max(0, this.shieldTime - dt);
            this.shieldRing.visible = true;
            this.shieldRing.rotation.y += 7 * dt;
            this.shieldRing.rotation.x += 2.5 * dt;
        } else {
            this.shieldRing.visible = false;
        }

        if (this.stealthTime > 0) {
            this.stealthTime = Math.max(0, this.stealthTime - dt);
            this.setStealth(true);
        } else {
            this.setStealth(false);
        }

        let thrust = -input.joystick.y;
        if (input.isPressed('KeyW')) thrust = 1;
        if (input.isPressed('KeyS')) thrust = -1;
        this.currentThrustInput = thrust;

        let lift = 0;
        if (input.isPressed('ArrowUp') || input.isPressed('Space') || input.mobileButtons.ascend) lift = 1;
        if (input.isPressed('ArrowDown') || input.mobileButtons.descend) lift = -1;
        if (input.settings?.invertY) lift = -lift;

        let turn = input.joystick.x;
        if (input.isPressed('KeyA') || input.isPressed('ArrowLeft')) turn = -1;
        if (input.isPressed('KeyD') || input.isPressed('ArrowRight')) turn = 1;

        const wantBoost = (input.isPressed('ShiftLeft') || input.isPressed('ShiftRight') || input.mobileButtons.boost) && this.stunTime <= 0;
        if (wantBoost && this.energy > 3) {
            this.isBoosting = true;
            this.energy = Math.max(0, this.energy - 34 * dt);
            if (Math.abs(thrust) < 0.2) thrust = 1;
            this.currentThrustInput = Math.max(this.currentThrustInput, 1);
        } else {
            this.isBoosting = false;
            this.energy = Math.min(this.maxEnergy, this.energy + 12 * dt);
        }

        let effectiveSpeed = this.baseSpeed;
        if (this.isBoosting) effectiveSpeed = this.boostSpeed;
        if (this.speedBuffTime > 0) effectiveSpeed *= 1.38;
        if (this.windBoostTime > 0) effectiveSpeed = Math.max(effectiveSpeed, this.boostSpeed * 1.15);
        if (this.stunTime > 0) effectiveSpeed *= 0.45;
        this.speed = effectiveSpeed;

        const sens = input.settings?.sensitivity || 1.0;
        let dYaw = turn * this.turnSpeed * (this.stunTime > 0 ? 0.5 : 1) * dt;
        if (input.mouseDelta.x !== 0) {
            dYaw += input.mouseDelta.x * 0.0024 * sens;
            input.mouseDelta.x = 0;
        }
        // Quaternion yaw update (avoids Euler gimbal lock)
        this._qYaw.setFromAxisAngle(this._axisY, -dYaw);
        this.mesh.quaternion.multiply(this._qYaw).normalize();

        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);
        const targetVelocity = forward.clone().multiplyScalar(thrust * effectiveSpeed);
        targetVelocity.y = lift * (effectiveSpeed * 0.62);
        if (this.windBoostTime > 0) targetVelocity.addScaledVector(this.windDir, 55);

        const accelFactor = 1 - Math.exp(-this.config.accel * dt);
        this.velocity.lerp(targetVelocity, accelFactor);
        this.mesh.position.addScaledVector(this.velocity, dt);

        // Idle hover bob + quaternion banking/pitching/barrel-roll without gimbal lock
        const idleBob = Math.sin(nowSec * 3.1) * 0.12;
        const dmgWobble = this.damageAnimTime > 0 ? Math.sin(nowSec * 45) * 0.22 : 0;
        const rotFactor = 1 - Math.exp(-8.5 * dt);
        const targetPitch = -thrust * 0.26 - lift * 0.18;
        // Deep agile bank while turning; full smooth roll when boosting & turning hard!
        const targetBank = -turn * (this.isBoosting ? 1.18 : 0.62);
        this.pitchX = THREE.MathUtils.lerp(this.pitchX, targetPitch, rotFactor);
        this.bankZ = THREE.MathUtils.lerp(this.bankZ, targetBank, rotFactor);

        if (this.isBoosting && Math.abs(turn) > 0.85) {
            this.rollAngle += -turn * 4.4 * dt; // Silky quaternion barrel roll to slip through narrow gaps
        } else {
            // Smoothly unwind excess 2π turns back toward neutral bank
            const wrapped = ((this.rollAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
            this.rollAngle = THREE.MathUtils.lerp(wrapped, 0, Math.min(1, 5.5 * dt));
        }

        this._qPitch.setFromAxisAngle(this._axisX, this.pitchX + dmgWobble * 0.5);
        this._qRoll.setFromAxisAngle(this._axisZ, this.bankZ + this.rollAngle + dmgWobble);
        this.visualQuat.copy(this._qRoll).multiply(this._qPitch).normalize();
        this.visualGroup.position.y = idleBob;
        this.visualGroup.quaternion.slerp(this.visualQuat, Math.min(1, 14 * dt));

        // Fighter Jet vapor cone snaps in at top boost speed
        const speedMag = this.velocity.length();
        if (this.vaporCone) {
            const wantVapor = this.isBoosting || this.windBoostTime > 0 || speedMag > this.boostSpeed * 0.88;
            this.vaporAmount = THREE.MathUtils.lerp(this.vaporAmount, wantVapor ? 1.0 : 0.0, Math.min(1, dt * (wantVapor ? 14 : 6)));
            this.vaporCone.visible = this.vaporAmount > 0.02;
            if (this.vaporCone.visible) {
                this.vaporCone.material.uniforms.uIntensity.value = this.vaporAmount;
                this.vaporCone.material.uniforms.uTime.value = nowSec;
                const s = 0.85 + this.vaporAmount * 0.25 + Math.sin(nowSec * 36) * 0.04;
                this.vaporCone.scale.set(s, s, 0.9 + this.vaporAmount * 0.3);
            }
        }

        // Wingtip ribbon contrails
        this._updateContrails(dt, speedMag);

        const thrScale = 0.65 + (speedMag / this.boostSpeed) * 1.15 + (this.isBoosting ? 0.55 : 0);
        this.thrusters.forEach(t => {
            t.scale.set(1, thrScale + Math.sin(performance.now() * 0.05) * 0.12, 1);
        });
    }
}
