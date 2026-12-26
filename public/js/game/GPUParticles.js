import * as THREE from 'three';

/**
 * GPU-driven particle system (1 draw call, zero per-frame CPU physics loop!).
 * Handles fire, smoke, sparks, and glowing debris completely inside the vertex shader.
 */
export class GPUParticleSystem {
    constructor(scene, maxParticles = 1600) {
        this.scene = scene;
        this.maxParticles = maxParticles;
        this.activeLimit = maxParticles;
        this.cursor = 0;
        this.time = 0;

        this.origins = new Float32Array(maxParticles * 3);
        this.velocities = new Float32Array(maxParticles * 3);
        this.meta = new Float32Array(maxParticles * 4); // x: startTime, y: life, z: size, w: gravity
        this.colorsA = new Float32Array(maxParticles * 3); // birth color
        this.colorsB = new Float32Array(maxParticles * 3); // fade/death color
        this.types = new Float32Array(maxParticles); // 0 = fire/spark, 1 = smoke, 2 = debris

        // Initialize all particles expired in the past
        for (let i = 0; i < maxParticles; i++) {
            this.meta[i * 4] = -1000;
            this.meta[i * 4 + 1] = 1;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(this.origins, 3));
        geo.setAttribute('aVel', new THREE.BufferAttribute(this.velocities, 3));
        geo.setAttribute('aMeta', new THREE.BufferAttribute(this.meta, 4));
        geo.setAttribute('aColorA', new THREE.BufferAttribute(this.colorsA, 3));
        geo.setAttribute('aColorB', new THREE.BufferAttribute(this.colorsB, 3));
        geo.setAttribute('aType', new THREE.BufferAttribute(this.types, 1));
        this.geometry = geo;

        this.material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) }
            },
            vertexShader: /* glsl */ `
                attribute vec3 aVel;
                attribute vec4 aMeta; // startTime, life, size, gravity
                attribute vec3 aColorA;
                attribute vec3 aColorB;
                attribute float aType;

                uniform float uTime;
                uniform float uPixelRatio;

                varying vec3 vColor;
                varying float vAlpha;
                varying float vType;

                void main() {
                    float age = uTime - aMeta.x;
                    float life = max(aMeta.y, 0.001);
                    float t = age / life;

                    if (t < 0.0 || t > 1.0) {
                        gl_Position = vec4(2.0, 2.0, 2.0, 0.0);
                        gl_PointSize = 0.0;
                        vAlpha = 0.0;
                        return;
                    }

                    // GPU physics: ballistic drag + gravity + gentle upward smoke curl
                    float drag = aType > 0.5 && aType < 1.5 ? 1.8 : 0.75;
                    float effT = (1.0 - exp(-drag * age)) / max(drag, 0.01);
                    vec3 pos = position + aVel * effT;
                    pos.y += 0.5 * aMeta.w * age * age;

                    if (aType > 0.5 && aType < 1.5) {
                        // Rising turbulent smoke swirl
                        pos.x += sin(age * 3.5 + position.y * 0.4) * age * 1.4;
                        pos.z += cos(age * 3.1 + position.x * 0.4) * age * 1.4;
                    }

                    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                    gl_Position = projectionMatrix * mvPosition;

                    float sizeFactor = aType > 0.5 && aType < 1.5
                        ? mix(0.8, 2.8, t)        // smoke expands
                        : mix(1.0, 0.15, t * t);  // fire/sparks/debris taper
                    gl_PointSize = clamp(aMeta.z * sizeFactor * uPixelRatio * (260.0 / max(1.0, -mvPosition.z)), 1.0, 96.0);

                    vColor = mix(aColorA, aColorB, smoothstep(0.0, 0.9, t));
                    vAlpha = (1.0 - t) * (1.0 - t) * (aType > 0.5 && aType < 1.5 ? 0.52 : 0.95);
                    vType = aType;
                }
            `,
            fragmentShader: /* glsl */ `
                varying vec3 vColor;
                varying float vAlpha;
                varying float vType;

                void main() {
                    if (vAlpha <= 0.01) discard;
                    vec2 c = gl_PointCoord - 0.5;
                    float r = length(c) * 2.0;
                    if (r > 1.0) discard;

                    float shape;
                    if (vType > 1.5) {
                        // Sharp faceted debris ember
                        shape = smoothstep(1.0, 0.55, max(abs(c.x), abs(c.y)) * 2.0);
                    } else if (vType > 0.5) {
                        // Soft cloudy smoke puff
                        shape = pow(1.0 - r, 1.8);
                    } else {
                        // Bright hot fire / spark core
                        shape = pow(1.0 - r, 2.4);
                    }
                    gl_FragColor = vec4(vColor, vAlpha * shape);
                }
            `
        });

        this.points = new THREE.Points(geo, this.material);
        this.points.frustumCulled = false;
        this.scene.add(this.points);

        this._dirty = false;
        this._tmpColorA = new THREE.Color();
        this._tmpColorB = new THREE.Color();
    }

    setQuality(quality) {
        this.activeLimit = quality === 'low' ? 300 : quality === 'medium' ? 850 : this.maxParticles;
        this.material.uniforms.uPixelRatio.value = quality === 'low' ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    }

    emit(pos, vel, {
        colorA = 0xffffff,
        colorB = 0xff4411,
        life = 0.65,
        size = 3.0,
        gravity = -12,
        type = 0 // 0=fire/spark, 1=smoke, 2=debris
    } = {}) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.activeLimit;

        const i3 = i * 3;
        const i4 = i * 4;
        this.origins[i3] = pos.x;
        this.origins[i3 + 1] = pos.y;
        this.origins[i3 + 2] = pos.z;

        this.velocities[i3] = vel.x;
        this.velocities[i3 + 1] = vel.y;
        this.velocities[i3 + 2] = vel.z;

        this.meta[i4] = this.time;
        this.meta[i4 + 1] = life;
        this.meta[i4 + 2] = size;
        this.meta[i4 + 3] = gravity;

        this._tmpColorA.setHex(colorA);
        this._tmpColorB.setHex(colorB);
        this.colorsA[i3] = this._tmpColorA.r;
        this.colorsA[i3 + 1] = this._tmpColorA.g;
        this.colorsA[i3 + 2] = this._tmpColorA.b;
        this.colorsB[i3] = this._tmpColorB.r;
        this.colorsB[i3 + 1] = this._tmpColorB.g;
        this.colorsB[i3 + 2] = this._tmpColorB.b;

        this.types[i] = type;
        this._dirty = true;
    }

    burstExplosion(origin, colorHex = 0xff8822, scale = 1.0) {
        const mul = this.activeLimit < 600 ? 0.5 : this.activeLimit < 1100 ? 0.78 : 1.0;
        const fireN = Math.ceil(28 * mul);
        const sparkN = Math.ceil(36 * mul);
        const smokeN = Math.ceil(18 * mul);
        const debrisN = Math.ceil(16 * mul);

        const v = new THREE.Vector3();
        for (let i = 0; i < fireN; i++) {
            v.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize()
                .multiplyScalar((8 + Math.random() * 20) * scale);
            this.emit(origin, v, {
                colorA: 0xfff5cc,
                colorB: colorHex,
                life: 0.45 + Math.random() * 0.35,
                size: (4.5 + Math.random() * 3.5) * scale,
                gravity: 6,
                type: 0
            });
        }
        for (let i = 0; i < sparkN; i++) {
            v.set(Math.random() - 0.5, Math.random() - 0.25, Math.random() - 0.5).normalize()
                .multiplyScalar((22 + Math.random() * 44) * scale);
            this.emit(origin, v, {
                colorA: 0xffffff,
                colorB: 0xffaa22,
                life: 0.38 + Math.random() * 0.45,
                size: (1.8 + Math.random() * 1.4) * scale,
                gravity: -26,
                type: 0
            });
        }
        for (let i = 0; i < smokeN; i++) {
            v.set((Math.random() - 0.5) * 14, 6 + Math.random() * 12, (Math.random() - 0.5) * 14);
            this.emit(origin, v, {
                colorA: 0x6b586e,
                colorB: 0x261f2e,
                life: 1.2 + Math.random() * 0.9,
                size: (6.0 + Math.random() * 4.0) * scale,
                gravity: 4.5,
                type: 1
            });
        }
        for (let i = 0; i < debrisN; i++) {
            v.set(Math.random() - 0.5, 0.2 + Math.random() * 0.8, Math.random() - 0.5).normalize()
                .multiplyScalar((16 + Math.random() * 32) * scale);
            this.emit(origin, v, {
                colorA: 0xffcc66,
                colorB: 0x4d3a35,
                life: 0.9 + Math.random() * 0.7,
                size: (2.6 + Math.random() * 1.8) * scale,
                gravity: -38,
                type: 2
            });
        }
    }

    burstSparks(origin, colorHex = 0xffcc44, count = 14) {
        const v = new THREE.Vector3();
        for (let i = 0; i < count; i++) {
            v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
                .multiplyScalar(14 + Math.random() * 26);
            this.emit(origin, v, {
                colorA: 0xffffff,
                colorB: colorHex,
                life: 0.28 + Math.random() * 0.26,
                size: 1.8 + Math.random() * 1.2,
                gravity: -22,
                type: 0
            });
        }
    }

    update(dt) {
        this.time += dt;
        this.material.uniforms.uTime.value = this.time;

        if (this._dirty) {
            this.geometry.attributes.position.needsUpdate = true;
            this.geometry.attributes.aVel.needsUpdate = true;
            this.geometry.attributes.aMeta.needsUpdate = true;
            this.geometry.attributes.aColorA.needsUpdate = true;
            this.geometry.attributes.aColorB.needsUpdate = true;
            this.geometry.attributes.aType.needsUpdate = true;
            this._dirty = false;
        }
    }
}
