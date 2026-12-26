import * as THREE from 'three';

function createSeededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

// Deterministic 2D value noise + fBM + ridged noise
function hash2(ix, iy, seed) {
    let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >> 13)) * 1274126177;
    n = n ^ (n >> 16);
    return ((n >>> 0) % 100000) / 100000;
}

function smoothstep(t) {
    return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function valueNoise2D(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix);
    const fy = smoothstep(y - iy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

function fbm2D(x, y, seed, octaves = 5) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        value += amp * valueNoise2D(x * freq, y * freq, seed + i * 31);
        norm += amp;
        amp *= 0.5;
        freq *= 2.04;
    }
    return value / norm;
}

function ridgedFbm2D(x, y, seed, octaves = 4) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(valueNoise2D(x * freq, y * freq, seed + i * 57) * 2 - 1);
        value += amp * n * n;
        norm += amp;
        amp *= 0.52;
        freq *= 2.08;
    }
    return value / norm;
}

/**
 * Sample height & gradient of a flat (gridSize x gridSize) heightfield via bilinear interpolation.
 */
function sampleHeightAndGradient(heights, size, px, py) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;

    const i00 = iy * size + ix;
    const h00 = heights[i00];
    const h10 = heights[i00 + 1];
    const h01 = heights[i00 + size];
    const h11 = heights[i00 + size + 1];

    const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy;
    const gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
    const h = h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy;

    return { h, gx, gy };
}

/**
 * Particle-based hydraulic erosion (Beyer / Lague style droplet simulation).
 * Carves realistic dendritic river channels, gullies, and alluvial fans.
 */
function runHydraulicErosion(heights, size, droplets, seed = 9001) {
    const rand = createSeededRandom(seed);
    const inertia = 0.14;
    const sedimentCapacityFactor = 4.2;
    const minSedimentCapacity = 0.015;
    const erodeSpeed = 0.32;
    const depositSpeed = 0.28;
    const evaporateSpeed = 0.025;
    const gravity = 4.0;
    const maxLifetime = 36;
    const erosionRadius = 2;

    // Precompute brush weights for fast droplet erosion
    const brushOffsets = [];
    const brushWeights = [];
    let weightSum = 0;
    for (let dy = -erosionRadius; dy <= erosionRadius; dy++) {
        for (let dx = -erosionRadius; dx <= erosionRadius; dx++) {
            const dist = Math.hypot(dx, dy);
            if (dist <= erosionRadius) {
                const w = Math.max(0, erosionRadius - dist);
                brushOffsets.push([dx, dy]);
                brushWeights.push(w);
                weightSum += w;
            }
        }
    }
    for (let i = 0; i < brushWeights.length; i++) {
        brushWeights[i] /= weightSum;
    }

    for (let d = 0; d < droplets; d++) {
        let px = 1 + rand() * (size - 3);
        let py = 1 + rand() * (size - 3);
        let dirX = 0;
        let dirY = 0;
        let speed = 1;
        let water = 1;
        let sediment = 0;

        for (let step = 0; step < maxLifetime; step++) {
            const nodeX = Math.floor(px);
            const nodeY = Math.floor(py);
            const cellOffsetX = px - nodeX;
            const cellOffsetY = py - nodeY;

            if (nodeX < 1 || nodeX >= size - 2 || nodeY < 1 || nodeY >= size - 2) break;

            const old = sampleHeightAndGradient(heights, size, px, py);

            // Update droplet direction with inertia + terrain gradient
            dirX = dirX * inertia - old.gx * (1 - inertia);
            dirY = dirY * inertia - old.gy * (1 - inertia);

            const len = Math.hypot(dirX, dirY);
            if (len < 1e-6) {
                const angle = rand() * Math.PI * 2;
                dirX = Math.cos(angle);
                dirY = Math.sin(angle);
            } else {
                dirX /= len;
                dirY /= len;
            }

            px += dirX;
            py += dirY;

            if (px < 1 || px >= size - 2 || py < 1 || py >= size - 2) break;

            const newHeight = sampleHeightAndGradient(heights, size, px, py).h;
            const deltaHeight = newHeight - old.h;

            const capacity = Math.max(-deltaHeight * speed * water * sedimentCapacityFactor, minSedimentCapacity);

            if (sediment > capacity || deltaHeight > 0) {
                const depositAmount = deltaHeight > 0
                    ? Math.min(deltaHeight, sediment)
                    : (sediment - capacity) * depositSpeed;
                sediment -= depositAmount;

                // Bilinear deposit at previous node
                const idx = nodeY * size + nodeX;
                heights[idx] += depositAmount * (1 - cellOffsetX) * (1 - cellOffsetY);
                heights[idx + 1] += depositAmount * cellOffsetX * (1 - cellOffsetY);
                heights[idx + size] += depositAmount * (1 - cellOffsetX) * cellOffsetY;
                heights[idx + size + 1] += depositAmount * cellOffsetX * cellOffsetY;
            } else {
                const erodeAmount = Math.min((capacity - sediment) * erodeSpeed, -deltaHeight);
                for (let b = 0; b < brushOffsets.length; b++) {
                    const bx = nodeX + brushOffsets[b][0];
                    const by = nodeY + brushOffsets[b][1];
                    if (bx >= 0 && bx < size && by >= 0 && by < size) {
                        const bi = by * size + bx;
                        const delta = erodeAmount * brushWeights[b];
                        const actual = heights[bi] < delta ? heights[bi] : delta;
                        heights[bi] -= actual;
                        sediment += actual;
                    }
                }
            }

            speed = Math.sqrt(Math.max(0.05, speed * speed + deltaHeight * gravity));
            water *= (1 - evaporateSpeed);
            if (water < 0.04) break;
        }
    }
}

/**
 * Generates the eroded mountain basin, cliffs & carved river valleys
 * sitting beneath and around the floating bamboo city.
 */
export function buildErodedTerrainGeometry({
    worldSize = 1180,
    segments = 92,
    waterY = -58,
    droplets = 22000,
    seed = 7731
} = {}) {
    const size = segments + 1;
    const heights = new Float32Array(size * size);

    // Build initial heightfield: sunken river basin in center,
    // dramatic eroded mountain walls & cliff ridges around the arena perimeter
    for (let iy = 0; iy < size; iy++) {
        for (let ix = 0; ix < size; ix++) {
            const u = ix / segments;
            const v = iy / segments;
            const wx = (u - 0.5) * worldSize;
            const wz = (v - 0.5) * worldSize;
            const dist = Math.hypot(wx, wz);

            // Normalized radial distance: 0 at center, ~0.42 near outer spires, 1 at corner
            const rNorm = dist / (worldSize * 0.5);

            // Keep central river basin under floating islands low & navigable
            const basinMask = Math.pow(Math.max(0, Math.min(1, (rNorm - 0.34) / 0.52)), 1.55);

            // Winding river channels carved across the central floor
            const riverWarp = (fbm2D(wx * 0.0045, wz * 0.0045, seed + 19, 3) - 0.5) * 180;
            const mainRiver = Math.abs(Math.sin((wx + riverWarp) * 0.0072)) * Math.abs(Math.cos((wz - riverWarp * 0.6) * 0.0055));
            const riverCarve = Math.pow(1 - Math.min(1, mainRiver * 2.2), 2.2);

            // Base continent shape
            const lowFreq = fbm2D(wx * 0.0034, wz * 0.0034, seed, 5);
            const ridges = ridgedFbm2D(wx * 0.0065, wz * 0.0065, seed + 101, 4);
            const micro = fbm2D(wx * 0.016, wz * 0.016, seed + 211, 3);

            // Outer mountain ring height (0..1.4 normalized)
            let h = 0.06 + lowFreq * 0.14;
            h += basinMask * (0.38 + ridges * 0.72 + micro * 0.14);

            // Subtle submerged sandbars & valley islands inside the basin
            if (rNorm > 0.18 && rNorm < 0.45) {
                const knoll = Math.max(0, ridges - 0.45) * 0.42 * (1 - riverCarve * 0.85);
                h += knoll;
            }

            // Carve riverbeds deeper so animated water fills them naturally
            h -= riverCarve * (0.14 + basinMask * 0.16);

            // Soft outer rim fade near map edge to blend into sky/fog horizon
            const edgeFade = 1 - Math.max(0, (rNorm - 0.88) / 0.28);
            h *= Math.max(0.25, Math.min(1, edgeFade));

            heights[iy * size + ix] = Math.max(0, h);
        }
    }

    // Run real droplet-based hydraulic erosion
    runHydraulicErosion(heights, size, droplets, seed + 555);

    // Convert eroded heightfield into Three.js PlaneGeometry
    const geo = new THREE.PlaneGeometry(worldSize, worldSize, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const minWorldY = waterY - 14;
    const heightScale = 152;

    for (let i = 0; i < pos.count; i++) {
        const h = heights[i];
        // Subtle terrace stepping on higher cliff bands for sedimentary rock feel
        const terrace = h > 0.28 ? Math.floor(h * 18) / 18 : h;
        const blendedH = h * 0.78 + terrace * 0.22;
        pos.setY(i, minWorldY + blendedH * heightScale);
    }

    geo.computeVertexNormals();

    // Vertex coloring from elevation, slope (cliff vs shelf), strata & river wetness
    const normals = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const cRiverbed = new THREE.Color(0x1f3644);   // dark wet slate under river
    const cShore = new THREE.Color(0x4b465c);      // damp pebble shore
    const cMoss = new THREE.Color(0x2f6d61);       // lush valley moss / bamboo floor
    const cCliffDark = new THREE.Color(0x4c405c);  // shaded violet-slate strata
    const cCliffWarm = new THREE.Color(0x8a6970);  // golden-hour lit cliff rock
    const cPeak = new THREE.Color(0xb9968e);       // sunlit eroded ridge crest
    const tmp = new THREE.Color();
    const tmp2 = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const ny = normals.getY(i);
        const slope = 1 - Math.max(0, Math.min(1, ny));

        // Strata banding along cliffs
        const strataNoise = Math.sin(y * 0.28 + fbm2D(x * 0.02, z * 0.02, seed + 303, 2) * 3.0) * 0.5 + 0.5;
        const relY = y - waterY;

        if (relY < -1.5) {
            tmp.copy(cRiverbed);
        } else if (relY < 3.5) {
            const t = (relY + 1.5) / 5.0;
            tmp.copy(cRiverbed).lerp(cShore, t);
        } else if (relY < 26) {
            const t = (relY - 3.5) / 22.5;
            tmp.copy(cShore).lerp(cMoss, Math.min(1, t * 1.4));
        } else {
            const t = Math.min(1, (relY - 26) / 62);
            tmp.copy(cMoss).lerp(cCliffWarm, t * 0.72).lerp(cPeak, Math.pow(t, 1.8) * 0.68);
        }

        // Steep slopes reveal striated eroded cliff rock
        if (slope > 0.14) {
            const cliffBlend = Math.min(1, (slope - 0.14) / 0.34);
            tmp2.copy(cCliffDark).lerp(cCliffWarm, strataNoise);
            tmp.lerp(tmp2, cliffBlend);
        }

        // Darken narrow crevices slightly based on subtle height variation
        const altShade = 0.88 + Math.min(0.22, Math.max(0, relY) * 0.0028);
        colors[i * 3] = Math.min(1, tmp.r * altShade);
        colors[i * 3 + 1] = Math.min(1, tmp.g * altShade);
        colors[i * 3 + 2] = Math.min(1, tmp.b * altShade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Attach fast bilinear world-space height lookup for accurate mountain collisions!
    const finalHeights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) finalHeights[i] = pos.getY(i);
    geo.userData.heightLookup = {
        heights: finalHeights,
        size,
        segments,
        worldSize
    };
    return geo;
}

/**
 * Sample eroded mountain/valley world-space Y at (wx, wz) matching the rendered terrain mesh.
 */
export function sampleErodedTerrainHeight(lookup, wx, wz) {
    if (!lookup) return -999;
    const { heights, size, segments, worldSize } = lookup;
    const half = worldSize * 0.5;
    const u = (wx + half) / worldSize;
    const v = (wz + half) / worldSize;
    if (u < 0 || u > 1 || v < 0 || v > 1) return -999;

    const fx = u * segments;
    const fz = v * segments;
    const ix = Math.min(segments - 1, Math.max(0, Math.floor(fx)));
    const iz = Math.min(segments - 1, Math.max(0, Math.floor(fz)));
    const tx = fx - ix;
    const tz = fz - iz;

    const i00 = iz * size + ix;
    const h00 = heights[i00];
    const h10 = heights[i00 + 1];
    const h01 = heights[i00 + size];
    const h11 = heights[i00 + size + 1];

    return h00 * (1 - tx) * (1 - tz) + h10 * tx * (1 - tz) + h01 * (1 - tx) * tz + h11 * tx * tz;
}

/**
 * Replaces plain inverted cone island bottoms with hydraulically-eroded
 * fluted cliffs, sedimentary ledges, and jagged hanging root spires.
 */
export function buildErodedIslandBottomGeometry(radius, depth, seed = 101, radialSegs = 22, heightSegs = 12) {
    // Open-ended cone tapering downward from radius (top rim) to jagged root (bottom tip)
    const geo = new THREE.CylinderGeometry(radius * 0.98, radius * 0.08, depth, radialSegs, heightSegs, false);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);

        const r = Math.hypot(x, z);
        if (r < 0.001) continue;

        // t = 0 at top rim, t = 1 at bottom spire tip
        const t = Math.max(0, Math.min(1, (depth * 0.5 - y) / depth));
        const angle = Math.atan2(z, x);

        // Keep top rim hugging the grass deck cleanly
        const rimLock = smoothstep(Math.min(1, t / 0.16));

        // Vertical rainwater erosion gullies / flutes running down the cliff face
        const gullyA = Math.sin(angle * 7 + seed * 0.13) * 0.5 + 0.5;
        const gullyB = Math.sin(angle * 13 - seed * 0.27 + t * 2.4) * 0.5 + 0.5;
        const gullyCarve = (gullyA * 0.65 + gullyB * 0.35) * 0.26 * rimLock * (1 - t * 0.3);

        // Sedimentary rock strata ledges (harder rock protrudes outward)
        const strata = Math.sin(t * 22.0 + fbm2D(angle * 1.8, t * 4.0, seed + 17, 2) * 2.6);
        const ledgeOffset = Math.sign(strata) * Math.pow(Math.abs(strata), 0.7) * 0.12 * rimLock;

        // Ridged rock crags
        const crag = (ridgedFbm2D(Math.cos(angle) * 1.8 + seed * 0.07, Math.sin(angle) * 1.8 + t * 2.8, seed + 73, 3) - 0.5) * 0.32 * rimLock;

        // Slight inward waist pinch before flaring to rugged spire bottom
        const profile = 1.0 - Math.pow(t, 1.35) * 0.36;
        const scale = Math.max(0.28, profile - gullyCarve + ledgeOffset + crag);

        x *= scale;
        z *= scale;

        // Jagged stalactite-like bottom tip variation
        if (t > 0.75) {
            const tipNoise = (ridgedFbm2D(angle * 2.1, seed * 0.19, seed + 149, 2) - 0.35) * depth * 0.18;
            y -= tipNoise * ((t - 0.75) / 0.25);
        }

        pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();

    // Vertex colors: damp dark moss overhang at top, warm-violet strata middle, dark basalt spire tip
    const normals = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const cOverhang = new THREE.Color(0x2c4b47);
    const cRockMid = new THREE.Color(0x7c6f94);
    const cStrataWarm = new THREE.Color(0x9a7a82);
    const cBasaltTip = new THREE.Color(0x3a324f);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const ny = normals.getY(i);
        const t = Math.max(0, Math.min(1, (depth * 0.5 - y) / depth));
        const strata = Math.sin(y * 0.65 + (x + z) * 0.08) * 0.5 + 0.5;

        if (t < 0.22) {
            tmp.copy(cOverhang).lerp(cRockMid, t / 0.22);
        } else {
            const midT = (t - 0.22) / 0.78;
            tmp.copy(cRockMid).lerp(cStrataWarm, strata * 0.55).lerp(cBasaltTip, Math.pow(midT, 1.4));
        }

        // Subtle crevice darkening on downward-facing eroded ledges
        const ao = 0.78 + Math.max(0, ny + 0.6) * 0.22;
        colors[i * 3] = Math.min(1, tmp.r * ao);
        colors[i * 3 + 1] = Math.min(1, tmp.g * ao);
        colors[i * 3 + 2] = Math.min(1, tmp.b * ao);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
}
