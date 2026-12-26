import * as THREE from 'three';

/**
 * Soft Volumetric Clouds you can fly through.
 * Uses layered crossed billboard planes with a procedural fBM noise shader,
 * golden-hour forward sun scattering (silver lining), and smooth camera
 * proximity fade so flying inside a cloud envelops the view softly with zero clipping.
 */
export class VolumetricClouds {
    constructor(scene, sunDir = new THREE.Vector3(0.45, 0.24, -0.86).normalize()) {
        this.scene = scene;
        this.clouds = [];
        this.time = 0;
        this.quality = 'high';

        this.cloudMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
                uTime: { value: 0 },
                uSunDir: { value: sunDir.clone().normalize() },
                uBaseColor: { value: new THREE.Color(0x6e5c82) },
                uLitColor: { value: new THREE.Color(0xffd2a6) },
                uOpacity: { value: 0.56 },
                uDetail: { value: 1.0 }
            },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                varying vec3 vWorldPos;
                varying float vCamDist;
                void main() {
                    vUv = uv;
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldPos = wp.xyz;
                    vCamDist = distance(cameraPosition, wp.xyz);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform float uTime;
                uniform vec3 uSunDir;
                uniform vec3 uBaseColor;
                uniform vec3 uLitColor;
                uniform float uOpacity;
                uniform float uDetail;

                varying vec2 vUv;
                varying vec3 vWorldPos;
                varying float vCamDist;

                float hash(vec2 p) {
                    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
                }
                float noise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    vec2 u = f * f * (3.0 - 2.0 * f);
                    return mix(
                        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                        u.y
                    );
                }
                float fbm(vec2 p) {
                    float v = 0.0;
                    float a = 0.52;
                    v += a * noise(p); p *= 2.05; a *= 0.5;
                    v += a * noise(p); p *= 2.05; a *= 0.5;
                    if (uDetail > 0.5) {
                        v += a * noise(p); p *= 2.05; a *= 0.5;
                        v += a * noise(p);
                    }
                    return v;
                }

                void main() {
                    vec2 centered = (vUv - 0.5) * 2.0;
                    float r = length(centered);
                    if (r > 1.0) discard;

                    // Procedural billowing cloud density
                    vec2 p = centered * 2.1 + vWorldPos.xz * 0.015 + vec2(uTime * 0.03, 0.0);
                    float n = fbm(p);
                    float softEdge = smoothstep(1.0, 0.25, r);
                    float density = smoothstep(0.28, 0.78, n * 0.85 + softEdge * 0.55) * softEdge;

                    if (density < 0.02) discard;

                    // Forward Henyey-Greenstein-inspired sun scattering + vertical lighting
                    vec3 viewDir = normalize(vWorldPos - cameraPosition);
                    float sunDot = max(dot(viewDir, uSunDir), 0.0);
                    float silverLining = pow(sunDot, 5.0) * 0.85 * (1.0 - density * 0.55);
                    float topLight = smoothstep(-0.6, 0.85, centered.y + (n - 0.45) * 0.5);

                    vec3 col = mix(uBaseColor, uLitColor, clamp(topLight * 0.78 + silverLining, 0.0, 1.0));

                    // Smooth fade when camera flies straight inside the cloud
                    float flyFade = smoothstep(4.5, 22.0, vCamDist);
                    float alpha = density * uOpacity * mix(0.22, 1.0, flyFade);

                    gl_FragColor = vec4(col, alpha);
                }
            `
        });

        this.planeGeo = new THREE.PlaneGeometry(1, 1);
        this.buildClouds(28);
    }

    buildClouds(count) {
        let seed = 31415;
        const rand = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };

        for (let i = 0; i < count; i++) {
            const g = new THREE.Group();
            const isPlayZone = i < 12; // Fly-through clouds right inside the arena airspace!
            const dist = isPlayZone ? 35 + rand() * 145 : 195 + rand() * 165;
            const ang = (i / count) * Math.PI * 2 + rand() * 0.5;
            const y = isPlayZone ? 28 + rand() * 48 : 48 + rand() * 68;
            const baseSize = isPlayZone ? 26 + rand() * 22 : 42 + rand() * 34;

            // 3-4 layered volumetric slices oriented at varied angles for true 3D volume
            const layers = isPlayZone ? 4 : 3;
            for (let l = 0; l < layers; l++) {
                const slice = new THREE.Mesh(this.planeGeo, this.cloudMat);
                const w = baseSize * (0.85 + rand() * 0.55);
                const h = baseSize * (0.48 + rand() * 0.32);
                slice.scale.set(w, h, 1);
                slice.position.set(
                    (rand() - 0.5) * baseSize * 0.45,
                    (l - (layers - 1) * 0.5) * (baseSize * 0.14),
                    (rand() - 0.5) * baseSize * 0.45
                );
                slice.rotation.y = (l / layers) * Math.PI + rand() * 0.4;
                slice.rotation.x = (rand() - 0.5) * 0.25;
                g.add(slice);
            }

            g.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
            this.scene.add(g);
            this.clouds.push({
                group: g,
                speed: 1.4 + rand() * 2.8,
                radius: baseSize * 0.55,
                index: i
            });
        }
    }

    setQuality(quality) {
        this.quality = quality;
        // Disable volumetric clouds completely on Low for smooth 30+ FPS on phones
        const maxVisible = quality === 'low' ? 0 : quality === 'medium' ? 14 : this.clouds.length;
        this.cloudMat.uniforms.uDetail.value = quality === 'low' ? 0.0 : 1.0;
        this.cloudMat.uniforms.uOpacity.value = quality === 'low' ? 0.0 : 0.56;
        for (const c of this.clouds) {
            c.group.visible = c.index < maxVisible;
        }
    }

    update(dt, camera) {
        this.time += dt;
        this.cloudMat.uniforms.uTime.value = this.time;

        for (const c of this.clouds) {
            if (!c.group.visible) continue;
            c.group.position.x += c.speed * dt;
            if (c.group.position.x > 380) c.group.position.x = -380;

            // Keep outer cloud slices softly aligned horizontally with camera on high/med for plush depth
            if (this.quality !== 'low' && camera) {
                const dx = camera.position.x - c.group.position.x;
                const dz = camera.position.z - c.group.position.z;
                const targetYaw = Math.atan2(dx, dz);
                c.group.rotation.y = THREE.MathUtils.lerp(c.group.rotation.y, targetYaw * 0.15, Math.min(1, dt * 0.5));
            }
        }
    }

    /** Returns 0..1 mist intensity when the camera is flying inside any volumetric cloud. */
    getCameraDensity(camPos) {
        let best = 0;
        for (const c of this.clouds) {
            if (!c.group.visible) continue;
            const d = camPos.distanceTo(c.group.position);
            if (d < c.radius) {
                const t = 1 - d / c.radius;
                if (t > best) best = t;
            }
        }
        return best;
    }
}
