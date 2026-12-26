import * as THREE from 'three';

/**
 * Interior Mapping shader for pagoda tower windows.
 * Renders fake 3D furnished rooms with warm lamps, ceiling light strips,
 * blinds/mullions, and randomized occupancy behind every window tile using
 * a single quad per face (very fast on mobile GPUs!).
 */
export function createInteriorWindowMaterial(accentColor = 0xffb703, opts = {}) {
    const roomsX = opts.roomsX || 3.0;
    const roomsY = opts.roomsY || 2.0;
    const depth = opts.depth || 0.85;

    return new THREE.ShaderMaterial({
        uniforms: {
            uGrid: { value: new THREE.Vector2(roomsX, roomsY) },
            uDepth: { value: depth },
            uAccent: { value: new THREE.Color(accentColor) },
            uWarm: { value: new THREE.Color(0xffd28e) },
            uCool: { value: new THREE.Color(0x6bdcff) },
            uRoomDark: { value: new THREE.Color(0x1b1528) },
            uTime: { value: 0.0 }
        },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vObjPos;
            varying vec3 vObjCam;
            varying vec3 vNormal;

            void main() {
                vUv = uv;
                vNormal = normalize(normal);
                vObjPos = position;
                // Transform camera into object space for parallax ray-box intersection
                vObjCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec2 uGrid;
            uniform float uDepth;
            uniform vec3 uAccent;
            uniform vec3 uWarm;
            uniform vec3 uCool;
            uniform vec3 uRoomDark;
            uniform float uTime;

            varying vec2 vUv;
            varying vec3 vObjPos;
            varying vec3 vObjCam;
            varying vec3 vNormal;

            float hash21(vec2 p) {
                p = fract(p * vec2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return fract(p.x * p.y);
            }

            void main() {
                vec2 tiled = vUv * uGrid;
                vec2 cell = floor(tiled);
                vec2 f = fract(tiled);

                // Window mullion frame border
                float frameX = smoothstep(0.0, 0.08, f.x) * smoothstep(1.0, 0.92, f.x);
                float frameY = smoothstep(0.0, 0.1, f.y) * smoothstep(1.0, 0.9, f.y);
                float innerBar = smoothstep(0.02, 0.05, abs(f.x - 0.5));
                float windowMask = frameX * frameY * mix(0.28, 1.0, innerBar);

                if (windowMask < 0.02) {
                    gl_FragColor = vec4(0.11, 0.09, 0.15, 1.0);
                    return;
                }

                // Approximate tangent-space view ray into the fake 3D room box
                vec3 rayWorld = normalize(vObjPos - vObjCam);
                // Flip ray based on face normal orientation
                float backFace = dot(vNormal, vec3(0.0, 0.0, 1.0));
                vec3 dir = vec3(
                    rayWorld.x * (abs(backFace) > 0.5 ? sign(backFace) : 1.0),
                    rayWorld.y,
                    max(0.25, abs(rayWorld.z))
                );
                // Handle side-facing quads smoothly
                if (abs(vNormal.x) > 0.5) {
                    dir.x = rayWorld.z * -sign(vNormal.x);
                    dir.z = max(0.25, abs(rayWorld.x));
                }

                // Ray-box intersection inside unit cube [-0.5..0.5] x [-0.5..0.5] x [0..uDepth]
                vec2 p = f - 0.5;
                vec3 invDir = 1.0 / max(abs(dir), vec3(0.0001));
                float tx = ((dir.x > 0.0 ? 0.5 : -0.5) - p.x) / (dir.x + 0.00001);
                float ty = ((dir.y > 0.0 ? 0.5 : -0.5) - p.y) / (dir.y + 0.00001);
                float tz = uDepth / max(0.22, dir.z);

                float t = min(min(max(tx, 0.0), max(ty, 0.0)), tz);
                vec2 hitXY = p + dir.xy * t;
                float depthFrac = clamp(t / uDepth, 0.0, 1.0);

                // Per-room deterministic variety
                float rnd = hash21(cell + uAccent.rg * 17.0);
                bool lit = rnd > 0.24;
                vec3 lampColor = rnd > 0.72 ? uAccent : (rnd > 0.45 ? uWarm : mix(uWarm, uCool, 0.55));

                vec3 col = uRoomDark;
                if (lit) {
                    // Determine which fake interior wall was hit
                    bool hitFloor = abs(t - ty) < 0.002 && dir.y < 0.0;
                    bool hitCeiling = abs(t - ty) < 0.002 && dir.y > 0.0;
                    bool hitBack = abs(t - tz) < 0.002;

                    // Soft corner & depth ambient occlusion
                    float ao = mix(0.95, 0.42, depthFrac) * (1.0 - smoothstep(0.32, 0.52, max(abs(hitXY.x), abs(hitXY.y))));
                    col = mix(uRoomDark, lampColor * 0.65, 0.55) * ao;

                    if (hitCeiling) {
                        // Glowing recessed ceiling light panel
                        float panel = smoothstep(0.24, 0.12, abs(hitXY.x)) * smoothstep(0.3, 0.12, depthFrac - 0.35);
                        col += lampColor * (0.95 + panel * 0.85);
                    } else if (hitBack) {
                        // Back wall screen / shoji paper glow + subtle silhouette furniture
                        float screenGlow = smoothstep(0.24, 0.16, abs(hitXY.x - (rnd - 0.5) * 0.25)) *
                                           smoothstep(0.18, 0.08, abs(hitXY.y + 0.06));
                        float floorBand = smoothstep(-0.18, -0.35, hitXY.y);
                        col = mix(col, col * 0.52, floorBand);
                        col += lampColor * screenGlow * (0.6 + 0.1 * sin(uTime * 2.0 + rnd * 12.0));
                    } else if (hitFloor) {
                        // Warm reflected wood floor inside room
                        col = mix(uRoomDark, lampColor * 0.45, 0.48) * ao;
                    }
                } else {
                    // Unlit room with subtle sky reflection on glass
                    float sheen = smoothstep(0.85, 0.15, f.y) * 0.16;
                    col = uRoomDark + vec3(0.22, 0.18, 0.32) * sheen;
                }

                // Subtle exterior glass reflection highlight
                float glassSpec = pow(max(0.0, 1.0 - abs(f.x - 0.22) * 3.2), 2.0) * 0.14;
                col += vec3(0.8, 0.72, 0.9) * glassSpec;

                gl_FragColor = vec4(col * windowMask, 1.0);
            }
        `
    });
}
