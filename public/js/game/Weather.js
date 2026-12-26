import * as THREE from 'three';

export class WeatherSystem {
    constructor(scene, lights = {}) {
        this.scene = scene;
        this.lights = lights;
        this.mode = 'clear'; // clear | rain | thunderstorm | fog
        this.wind = new THREE.Vector3(0, 0, 0);
        this.targetFogDensity = 0.0017;
        this.targetFogColor = new THREE.Color(0x6b4266);
        this.lightningTimer = 4;
        this.lightningFlash = 0;
        this.quality = 'high';
        this.world = 'dark';

        // Pooled rain streak particle system
        this.rainCount = 650;
        const rainGeo = new THREE.BufferGeometry();
        this.rainPositions = new Float32Array(this.rainCount * 3);
        for (let i = 0; i < this.rainCount; i++) {
            this.rainPositions[i * 3] = (Math.random() - 0.5) * 260;
            this.rainPositions[i * 3 + 1] = Math.random() * 140;
            this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 260;
        }
        rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
        this.rainMat = new THREE.PointsMaterial({
            color: 0xaaddff,
            size: 0.7,
            transparent: true,
            opacity: 0.0,
            depthWrite: false
        });
        this.rainPoints = new THREE.Points(rainGeo, this.rainMat);
        this.scene.add(this.rainPoints);

        this.lightningLight = new THREE.DirectionalLight(0xddeeff, 0);
        this.lightningLight.position.set(-80, 220, -60);
        this.scene.add(this.lightningLight);
    }

    setQuality(quality) {
        this.quality = quality;
        if (quality === 'low') {
            this.rainPoints.geometry.setDrawRange(0, 180);
        } else if (quality === 'medium') {
            this.rainPoints.geometry.setDrawRange(0, 420);
        } else {
            this.rainPoints.geometry.setDrawRange(0, this.rainCount);
        }
    }

    setWorld(world = 'dark') {
        this.world = world === 'festive' ? 'festive' : 'dark';
        this.setWeather(this.mode, { x: this.wind.x, z: this.wind.z });
    }

    setWeather(mode, wind = { x: 0, z: 0 }) {
        this.mode = mode || 'clear';
        this.wind.set(wind.x || 0, 0, wind.z || 0);

        const isDark = this.world === 'dark';
        if (this.mode === 'clear') {
            this.targetFogDensity = isDark ? 0.0017 : 0.0014;
            this.targetFogColor.set(isDark ? 0x2d0a12 : 0x7c4b68);
        } else if (this.mode === 'rain') {
            this.targetFogDensity = isDark ? 0.0026 : 0.0020;
            this.targetFogColor.set(isDark ? 0x240b14 : 0x5c5b82);
        } else if (this.mode === 'thunderstorm') {
            this.targetFogDensity = 0.0032;
            this.targetFogColor.set(isDark ? 0x1a060d : 0x3b3d66);
        } else if (this.mode === 'fog') {
            this.targetFogDensity = isDark ? 0.0052 : 0.0030;
            this.targetFogColor.set(isDark ? 0x421420 : 0x9b89aa);
        }

        const badge = document.getElementById('weather-badge');
        if (badge) {
            const labels = {
                clear: '☀ CLEAR',
                rain: '🌧 RAIN',
                thunderstorm: '⛈ STORM',
                fog: '🌫 FOG'
            };
            badge.innerText = labels[this.mode] || '☀ CLEAR';
        }
    }

    update(dt, player, audio) {
        // Smooth fog transition
        if (this.scene.fog) {
            this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, this.targetFogDensity, Math.min(1, dt * 0.8));
            this.scene.fog.color.lerp(this.targetFogColor, Math.min(1, dt * 0.8));
        }

        // Rain particles
        const raining = this.mode === 'rain' || this.mode === 'thunderstorm';
        const targetOpacity = this.mode === 'thunderstorm' ? 0.72 : this.mode === 'rain' ? 0.5 : 0.0;
        this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, targetOpacity, Math.min(1, dt * 1.5));

        if (this.rainMat.opacity > 0.02) {
            const posAttr = this.rainPoints.geometry.getAttribute('position');
            const arr = posAttr.array;
            const center = player ? player.mesh.position : new THREE.Vector3(0, 30, 0);
            const fallSpeed = this.mode === 'thunderstorm' ? 115 : 80;

            for (let i = 0; i < this.rainCount; i++) {
                const idx = i * 3;
                arr[idx] += this.wind.x * 2.2 * dt;
                arr[idx + 1] -= fallSpeed * dt;
                arr[idx + 2] += this.wind.z * 2.2 * dt;

                if (arr[idx + 1] < -20 || Math.abs(arr[idx] - center.x) > 140 || Math.abs(arr[idx + 2] - center.z) > 140) {
                    arr[idx] = center.x + (Math.random() - 0.5) * 240;
                    arr[idx + 1] = center.y + 70 + Math.random() * 55;
                    arr[idx + 2] = center.z + (Math.random() - 0.5) * 240;
                }
            }
            posAttr.needsUpdate = true;
        }

        // Thunderstorm lightning flash + thunder audio
        if (this.mode === 'thunderstorm') {
            this.lightningTimer -= dt;
            if (this.lightningTimer <= 0) {
                this.lightningTimer = 4.5 + Math.random() * 7;
                this.lightningFlash = 1.0;
                if (audio) audio.playThunder();
            }
        }
        if (this.lightningFlash > 0) {
            this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
            this.lightningLight.intensity = this.lightningFlash * 3.2;
        } else {
            this.lightningLight.intensity = 0;
        }

        // Gentle wind push on player (never fights controls!)
        if (player && (Math.abs(this.wind.x) > 0.1 || Math.abs(this.wind.z) > 0.1)) {
            player.mesh.position.x += this.wind.x * 0.45 * dt;
            player.mesh.position.z += this.wind.z * 0.45 * dt;
        }
    }
}
