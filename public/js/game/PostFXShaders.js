/**
 * Post-processing shader definitions for BamboCrash:
 * 1. Crepuscular rays (screen-space radial god rays from the sun)
 * 2. Screen-space shockwave distortion on explosions
 */

export const GodRaysShader = {
    uniforms: {
        tDiffuse: { value: null },
        uSunPos: { value: { x: 0.65, y: 0.72 } },
        uExposure: { value: 0.24 },
        uDecay: { value: 0.94 },
        uDensity: { value: 0.88 },
        uWeight: { value: 0.36 },
        uSamples: { value: 28 },
        uVisibility: { value: 1.0 },
        uRayColor: { value: { r: 1.0, g: 0.78, b: 0.45 } }
    },
    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uSunPos;
        uniform float uExposure;
        uniform float uDecay;
        uniform float uDensity;
        uniform float uWeight;
        uniform int uSamples;
        uniform float uVisibility;
        uniform vec3 uRayColor;
        varying vec2 vUv;

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            if (uVisibility <= 0.005 || uSamples <= 0) {
                gl_FragColor = base;
                return;
            }

            vec2 delta = (vUv - uSunPos) * (1.0 / float(uSamples)) * uDensity;
            vec2 coord = vUv;
            float illumDecay = 1.0;
            vec3 rays = vec3(0.0);

            for (int i = 0; i < 36; i++) {
                if (i >= uSamples) break;
                coord -= delta;
                vec2 clamped = clamp(coord, vec2(0.0), vec2(1.0));
                vec3 s = texture2D(tDiffuse, clamped).rgb;
                // Extract bright sky/horizon light leaking past tower & mountain silhouettes
                float lum = dot(s, vec3(0.299, 0.587, 0.114));
                float skyMask = smoothstep(0.58, 0.98, lum);
                rays += s * skyMask * illumDecay * uWeight;
                illumDecay *= uDecay;
            }

            float sunDistFade = 1.0 - smoothstep(0.05, 1.15, length(vUv - uSunPos));
            vec3 godLight = rays * uExposure * uVisibility * mix(0.35, 1.0, sunDistFade) * uRayColor;
            gl_FragColor = vec4(base.rgb + godLight, base.a);
        }
    `
};

export const ShockwaveShader = {
    uniforms: {
        tDiffuse: { value: null },
        uAspect: { value: 1.77 },
        // Each vec4: (screenX, screenY, progress 0..1, strength)
        uWave0: { value: { x: 0.5, y: 0.5, z: 2.0, w: 0.0 } },
        uWave1: { value: { x: 0.5, y: 0.5, z: 2.0, w: 0.0 } },
        uWave2: { value: { x: 0.5, y: 0.5, z: 2.0, w: 0.0 } }
    },
    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uAspect;
        uniform vec4 uWave0;
        uniform vec4 uWave1;
        uniform vec4 uWave2;
        varying vec2 vUv;

        vec2 applyWave(vec2 uv, vec4 w, out float chroma) {
            chroma = 0.0;
            if (w.z >= 1.0 || w.w <= 0.001) return vec2(0.0);

            vec2 diff = uv - w.xy;
            diff.x *= uAspect;
            float dist = length(diff);
            float radius = 0.02 + w.z * 0.42;
            float thickness = 0.045 + w.z * 0.06;

            float ring = smoothstep(radius - thickness, radius, dist) *
                         (1.0 - smoothstep(radius, radius + thickness, dist));
            float fade = (1.0 - w.z) * (1.0 - w.z);
            float disp = ring * fade * w.w;

            vec2 dir = dist > 0.0001 ? (diff / dist) : vec2(0.0);
            dir.x /= uAspect;
            chroma = disp * 0.45;
            return dir * disp;
        }

        void main() {
            float c0 = 0.0, c1 = 0.0, c2 = 0.0;
            vec2 offset = applyWave(vUv, uWave0, c0)
                        + applyWave(vUv, uWave1, c1)
                        + applyWave(vUv, uWave2, c2);
            float chroma = c0 + c1 + c2;

            vec2 baseUv = clamp(vUv - offset, vec2(0.001), vec2(0.999));
            if (chroma > 0.0005) {
                // Subtle RGB refraction split on the shockwave crest
                vec2 ca = normalize(offset + vec2(0.00001)) * chroma * 0.65;
                float r = texture2D(tDiffuse, clamp(baseUv + ca, 0.0, 1.0)).r;
                float g = texture2D(tDiffuse, baseUv).g;
                float b = texture2D(tDiffuse, clamp(baseUv - ca, 0.0, 1.0)).b;
                gl_FragColor = vec4(r, g, b, 1.0);
            } else {
                gl_FragColor = texture2D(tDiffuse, baseUv);
            }
        }
    `
};
