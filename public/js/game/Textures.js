import * as THREE from 'three';

function createCanvas(size = 256) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
}

function makeNormalFromHeight(heightCanvas, strength = 2.0) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const outCanvas = createCanvas(w);
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x, y) => {
        const cx = (x + w) % w;
        const cy = (y + h) % h;
        return src[(cy * w + cx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
            const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
            const dz = 1.0;
            const len = Math.hypot(dx, dy, dz);
            const i = (y * w + x) * 4;
            dst[i] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
            dst[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
            dst[i + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
            dst[i + 3] = 255;
        }
    }
    outCtx.putImageData(outImg, 0, 0);
    const tex = new THREE.CanvasTexture(outCanvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

function wrapTex(canvas, isColor = true) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function buildBambooSet() {
    const size = 256;
    const color = createCanvas(size);
    const rough = createCanvas(size);
    const height = createCanvas(size);
    const cc = color.getContext('2d');
    const rc = rough.getContext('2d');
    const hc = height.getContext('2d');

    cc.fillStyle = '#4c8f52';
    cc.fillRect(0, 0, size, size);
    rc.fillStyle = '#888888';
    rc.fillRect(0, 0, size, size);
    hc.fillStyle = '#808080';
    hc.fillRect(0, 0, size, size);

    // Vertical bamboo fibres
    for (let x = 0; x < size; x += 2) {
        const tone = (Math.random() - 0.5) * 32;
        cc.fillStyle = `rgb(${70 + tone}, ${140 + tone * 1.2}, ${74 + tone * 0.7})`;
        cc.fillRect(x, 0, 2, size);
        const rv = Math.round(115 + Math.random() * 55);
        rc.fillStyle = `rgb(${rv},${rv},${rv})`;
        rc.fillRect(x, 0, 2, size);
        const hv = Math.round(120 + (Math.random() - 0.5) * 40);
        hc.fillStyle = `rgb(${hv},${hv},${hv})`;
        hc.fillRect(x, 0, 2, size);
    }

    // Horizontal bamboo node joints
    [64, 128, 192].forEach(y => {
        cc.fillStyle = 'rgba(30, 58, 28, 0.75)';
        cc.fillRect(0, y - 4, size, 8);
        cc.fillStyle = 'rgba(155, 200, 110, 0.55)';
        cc.fillRect(0, y - 7, size, 3);
        hc.fillStyle = '#e5e5e5';
        hc.fillRect(0, y - 5, size, 10);
        rc.fillStyle = '#c8c8c8';
        rc.fillRect(0, y - 5, size, 10);
    });

    return {
        map: wrapTex(color, true),
        roughnessMap: wrapTex(rough, false),
        normalMap: makeNormalFromHeight(height, 2.2)
    };
}

function buildStoneSet() {
    const size = 256;
    const color = createCanvas(size);
    const rough = createCanvas(size);
    const height = createCanvas(size);
    const cc = color.getContext('2d');
    const rc = rough.getContext('2d');
    const hc = height.getContext('2d');

    cc.fillStyle = '#625b78';
    cc.fillRect(0, 0, size, size);
    rc.fillStyle = '#d4d4d4';
    rc.fillRect(0, 0, size, size);
    hc.fillStyle = '#7f7f7f';
    hc.fillRect(0, 0, size, size);

    // Grainy mineral speckles
    for (let i = 0; i < 4200; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 1 + Math.random() * 4;
        const d = (Math.random() - 0.5) * 44;
        cc.fillStyle = `rgb(${98 + d}, ${90 + d}, ${118 + d})`;
        cc.fillRect(x, y, r, r);
        const hv = Math.max(0, Math.min(255, Math.round(128 + d * 2.2)));
        hc.fillStyle = `rgb(${hv},${hv},${hv})`;
        hc.fillRect(x, y, r, r);
    }

    // Subtle rock fracture lines
    cc.strokeStyle = 'rgba(28, 24, 42, 0.5)';
    hc.strokeStyle = '#202020';
    for (let c = 0; c < 12; c++) {
        cc.lineWidth = 1.5;
        hc.lineWidth = 2;
        cc.beginPath();
        hc.beginPath();
        let px = Math.random() * size;
        let py = Math.random() * size;
        cc.moveTo(px, py);
        hc.moveTo(px, py);
        for (let s = 0; s < 5; s++) {
            px += (Math.random() - 0.5) * 52;
            py += (Math.random() - 0.5) * 52;
            cc.lineTo(px, py);
            hc.lineTo(px, py);
        }
        cc.stroke();
        hc.stroke();
    }

    return {
        map: wrapTex(color, true),
        roughnessMap: wrapTex(rough, false),
        normalMap: makeNormalFromHeight(height, 2.8)
    };
}

function buildWoodSet() {
    const size = 256;
    const color = createCanvas(size);
    const rough = createCanvas(size);
    const height = createCanvas(size);
    const cc = color.getContext('2d');
    const rc = rough.getContext('2d');
    const hc = height.getContext('2d');

    cc.fillStyle = '#7c5338';
    cc.fillRect(0, 0, size, size);
    rc.fillStyle = '#bcbcbc';
    rc.fillRect(0, 0, size, size);
    hc.fillStyle = '#808080';
    hc.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
        const d = Math.sin(y * 0.14) * 14 + (Math.random() - 0.5) * 18;
        cc.fillStyle = `rgb(${124 + d}, ${83 + d * 0.7}, ${56 + d * 0.5})`;
        cc.fillRect(0, y, size, 2);
        const hv = Math.round(128 + d * 1.8);
        hc.fillStyle = `rgb(${hv},${hv},${hv})`;
        hc.fillRect(0, y, size, 2);
    }

    // Plank seams
    [64, 128, 192].forEach(y => {
        cc.fillStyle = 'rgba(35, 20, 12, 0.72)';
        cc.fillRect(0, y, size, 3);
        hc.fillStyle = '#181818';
        hc.fillRect(0, y, size, 4);
    });

    return {
        map: wrapTex(color, true),
        roughnessMap: wrapTex(rough, false),
        normalMap: makeNormalFromHeight(height, 2.0)
    };
}

function buildMetalSet() {
    const size = 256;
    const color = createCanvas(size);
    const rough = createCanvas(size);
    const height = createCanvas(size);
    const cc = color.getContext('2d');
    const rc = rough.getContext('2d');
    const hc = height.getContext('2d');

    cc.fillStyle = '#8894a8';
    cc.fillRect(0, 0, size, size);
    rc.fillStyle = '#555555';
    rc.fillRect(0, 0, size, size);
    hc.fillStyle = '#808080';
    hc.fillRect(0, 0, size, size);

    // Brushed horizontal streaks
    for (let y = 0; y < size; y++) {
        const d = (Math.random() - 0.5) * 26;
        cc.fillStyle = `rgb(${136 + d}, ${148 + d}, ${168 + d})`;
        cc.fillRect(0, y, size, 1);
        const rv = Math.round(75 + Math.random() * 55);
        rc.fillStyle = `rgb(${rv},${rv},${rv})`;
        rc.fillRect(0, y, size, 1);
        const hv = Math.round(128 + d * 1.4);
        hc.fillStyle = `rgb(${hv},${hv},${hv})`;
        hc.fillRect(0, y, size, 1);
    }

    // Subtle panel lines & rivets
    cc.strokeStyle = 'rgba(30, 38, 52, 0.55)';
    cc.lineWidth = 2;
    cc.strokeRect(4, 4, size - 8, size - 8);
    cc.beginPath();
    cc.moveTo(0, size / 2);
    cc.lineTo(size, size / 2);
    cc.stroke();

    return {
        map: wrapTex(color, true),
        roughnessMap: wrapTex(rough, false),
        normalMap: makeNormalFromHeight(height, 1.5)
    };
}

function buildCarbonSet() {
    const size = 128;
    const color = createCanvas(size);
    const rough = createCanvas(size);
    const height = createCanvas(size);
    const cc = color.getContext('2d');
    const rc = rough.getContext('2d');
    const hc = height.getContext('2d');

    const step = 8;
    for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
            const alt = ((x / step) + (y / step)) % 2 === 0;
            cc.fillStyle = alt ? '#232836' : '#323a4d';
            cc.fillRect(x, y, step, step);
            rc.fillStyle = alt ? '#606060' : '#969696';
            rc.fillRect(x, y, step, step);
            hc.fillStyle = alt ? '#555555' : '#b8b8b8';
            hc.fillRect(x, y, step, step);
        }
    }

    return {
        map: wrapTex(color, true),
        roughnessMap: wrapTex(rough, false),
        normalMap: makeNormalFromHeight(height, 1.8)
    };
}

let cached = null;

export function getPBRTextures() {
    if (cached) return cached;
    cached = {
        bamboo: buildBambooSet(),
        stone: buildStoneSet(),
        wood: buildWoodSet(),
        metal: buildMetalSet(),
        carbon: buildCarbonSet()
    };
    return cached;
}
