import * as THREE from 'three';

export class AudioManager {
    constructor() {
        this.ctx = null;
        this.muted = false;
        this.unlocked = false;
    }

    unlock() {
        if (this.unlocked) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            this.unlocked = true;
        } catch (e) {}
    }

    toggleMute() {
        this.muted = !this.muted;
        return this.muted;
    }

    _ready() {
        if (this.muted || !this.ctx) return false;
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return true;
    }

    /** Compute distance gain (0..1) and stereo pan (-1..1) relative to camera */
    _spatialGainPan(worldPos, camera, maxDist = 260) {
        if (!worldPos || !camera) return { gain: 1, pan: 0 };
        const dx = worldPos.x - camera.position.x;
        const dy = worldPos.y - camera.position.y;
        const dz = worldPos.z - camera.position.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist >= maxDist) return { gain: 0, pan: 0 };
        const gain = Math.pow(1 - dist / maxDist, 1.4);

        let pan = 0;
        if (camera.quaternion) {
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
            const dir = new THREE.Vector3(dx, dy, dz).normalize();
            pan = Math.max(-1, Math.min(1, dir.dot(right)));
        }
        return { gain, pan };
    }

    _connectOut(node, volume = 0.1, pan = 0) {
        const gain = this.ctx.createGain();
        gain.gain.value = Math.max(0.0001, volume);
        node.connect(gain);

        if (typeof this.ctx.createStereoPanner === 'function') {
            const panner = this.ctx.createStereoPanner();
            panner.pan.value = Math.max(-1, Math.min(1, pan));
            gain.connect(panner);
            panner.connect(this.ctx.destination);
        } else {
            gain.connect(this.ctx.destination);
        }
        return gain;
    }

    playShoot(skin = 'drone', worldPos = null, camera = null) {
        if (!this._ready()) return;
        const sp = this._spatialGainPan(worldPos, camera, 180);
        if (sp.gain <= 0.02) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.08 * sp.gain, sp.pan);

        const baseFreq = skin === 'jet' ? 520 : skin === 'bat' ? 780 : skin === 'bamboo' ? 660 : 620;
        osc.type = skin === 'bat' ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);

        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.095);
        osc.start(now);
        osc.stop(now + 0.1);
    }

    playHit(worldPos = null, camera = null) {
        if (!this._ready()) return;
        const sp = this._spatialGainPan(worldPos, camera, 180);
        if (sp.gain <= 0.02) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.11 * sp.gain, sp.pan);

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1100, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);

        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
    }

    playDamage() {
        if (!this._ready()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.12, 0);

        osc.type = 'square';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);

        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.22);
    }

    playExplosion(worldPos = null, camera = null) {
        if (!this._ready()) return;
        const sp = this._spatialGainPan(worldPos, camera, 280);
        if (sp.gain <= 0.02) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const oscGain = this._connectOut(osc, 0.24 * sp.gain, sp.pan);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(130, now);
        osc.frequency.exponentialRampToValueAtTime(26, now + 0.5);
        oscGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.52);
        osc.start(now);
        osc.stop(now + 0.54);

        const bufferSize = Math.floor(this.ctx.sampleRate * 0.4);
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(920, now);
        filter.frequency.exponentialRampToValueAtTime(110, now + 0.38);
        noise.connect(filter);
        const noiseGain = this._connectOut(filter, 0.18 * sp.gain, sp.pan);
        noiseGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.4);
        noise.start(now);
    }

    playThunder() {
        if (!this._ready()) return;
        const now = this.ctx.currentTime;
        const bufferSize = Math.floor(this.ctx.sampleRate * 1.1);
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(240, now);
        filter.frequency.exponentialRampToValueAtTime(55, now + 1.0);
        noise.connect(filter);
        const g = this._connectOut(filter, 0.22, (Math.random() - 0.5) * 0.8);
        g.gain.exponentialRampToValueAtTime(0.0005, now + 1.08);
        noise.start(now);
    }

    playPickup(type = 'heal') {
        if (!this._ready()) return;
        const now = this.ctx.currentTime;
        const notes = type === 'heal' ? [523, 659, 784] : type === 'energy' ? [587, 880, 1175] : [440, 660, 990];
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this._connectOut(osc, 0.08, 0);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.055);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.055 + 0.14);
            osc.start(now + idx * 0.055);
            osc.stop(now + idx * 0.055 + 0.15);
        });
    }

    playWindTunnel() {
        if (!this._ready()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.09, 0);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.3);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
        osc.start(now);
        osc.stop(now + 0.35);
    }

    playSpecial(type, worldPos = null, camera = null) {
        if (!this._ready()) return;
        const sp = this._spatialGainPan(worldPos, camera, 240);
        if (sp.gain <= 0.02) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.14 * sp.gain, sp.pan);

        if (type === 'emp') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(900, now);
            osc.frequency.exponentialRampToValueAtTime(60, now + 0.45);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.48);
            osc.start(now);
            osc.stop(now + 0.5);
        } else if (type === 'shield') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(320, now);
            osc.frequency.exponentialRampToValueAtTime(640, now + 0.25);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
            osc.start(now);
            osc.stop(now + 0.35);
        } else if (type === 'screech') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(1400, now);
            osc.frequency.exponentialRampToValueAtTime(280, now + 0.4);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.42);
            osc.start(now);
            osc.stop(now + 0.45);
        } else {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(240, now);
            osc.frequency.exponentialRampToValueAtTime(760, now + 0.22);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
            osc.start(now);
            osc.stop(now + 0.3);
        }
    }

    playBreak(worldPos = null, camera = null) {
        if (!this._ready()) return;
        const sp = this._spatialGainPan(worldPos, camera, 240);
        if (sp.gain <= 0.02) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this._connectOut(osc, 0.14 * sp.gain, sp.pan);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.22);
    }
}

export const audio = new AudioManager();
