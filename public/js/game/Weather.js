import * as THREE from 'three';

export class WeatherSystem {
    constructor(scene, lights = {}) {
        this.scene = scene;
        this.lights = lights;
        this.mode = 'clear'; // clear | rain | thunderstorm | fog
        this.wind = new THREE.Vector3(0, 0, 0);
        this.targetFogDensity = 0.0014;
        this.targetFogColor = new THREE.Color(0x7c4b68);
        this.lightningTimer = 3.2;
        this.lightningFlash = 0;
        this.quality = 'high';
        this.world = 'festive';
        this.activeCount = 520;

        // Thin slanted rain streaks using LineSegments (1 draw call, zero square dots!)
        this.rainCount = 520;
        const rainGeo = new THREE.BufferGeometry();
        this.rainPositions = new Float32Array(this.rainCount * 2 * 3);
        this.rainOrigins = new Float32Array(this.rainCount * 3);
        this.rainSpeeds = new Float32Array(this.rainCount);
        for (let i = 0; i < this.rainCount; i++) {
            const x = (Math.random() - 0.5) * 260;
            const y = Math.random() * 140;
            const z = (Math.random() - 0.5) * 260;
            this.rainOrigins[i * 3] = x;
            this.rainOrigins[i * 3 + 1] = y;
            this.rainOrigins[i * 3 + 2] = z;
            this.rainSpeeds[i] = 0.85 + Math.random() * 0.35;
        }
        rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
        this.rainMat = new THREE.LineBasicMaterial({
            color: 0xc2e4ff,
            transparent: true,
            opacity: 0.0,
            depthWrite: false
        });
        this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
        this.rainLines.frustumCulled = false;
        this.scene.add(this.rainLines);

        // Dramatic lightning flash light + forked sky bolt mesh
        this.lightningLight = new THREE.DirectionalLight(0xe6f2ff, 0);
        this.lightningLight.position.set(-80, 220, -60);
        this.scene.add(this.lightningLight);

        this.boltMat = new THREE.LineBasicMaterial({
            color: 0xeef8ff,
            transparent: true,
            opacity: 0.0
        });
        this.boltGeo = new THREE.BufferGeometry();
        this.boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
        this.boltLine = new THREE.Line(this.boltGeo, this.boltMat);
        this.boltLine.visible = false;
        this.scene.add(this.boltLine);

        this.baseHemiIntensity = lights.hemiLight?.intensity ?? 1.45;
        this.baseSunIntensity = lights.sunLight?.intensity ?? 1.35;
    }

    setQuality(quality) {
        this.quality = quality;
        this.activeCount = quality === 'low' ? 120 : quality === 'medium' ? 300 : this.rainCount;
        this.rainLines.geometry.setDrawRange(0, this.activeCount * 2);
    }

    setWorld(world = 'festive') {
        this.world = world === 'dark' ? 'dark' : 'festive';
        this.baseHemiIntensity = this.world === 'dark' ? 0.82 : 1.55;
        this.baseSunIntensity = this.world === 'dark' ? 1.24 : 1.42;
        this.setWeather(this.mode, { x: this.wind.x, z: this.wind.z });
    }

    setWeather(mode, wind = { x: 0, z: 0 }) {
        this.mode = mode || 'clear';
        this.wind.set(wind.x || 0, 0, wind.z || 0);

        const isDark = this.world === 'dark';
        if (this.mode === 'clear') {
            this.targetFogDensity = isDark ? 0.0016 : 0.0013;
            this.targetFogColor.set(isDark ? 0x2d0a12 : 0x7c4b68);
        } else if (this.mode === 'rain') {
            this.targetFogDensity = isDark ? 0.0026 : 0.0020;
            this.targetFogColor.set(isDark ? 0x220a13 : 0x565a80);
        } else if (this.mode === 'thunderstorm') {
            // Darker dramatic storm atmosphere in both worlds!
            this.targetFogDensity = isDark ? 0.0038 : 0.0030;
            this.targetFogColor.set(isDark ? 0x11050c : 0x1e223d);
        } else if (this.mode === 'fog') {
            this.targetFogDensity = isDark ? 0.0052 : 0.0028;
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

    _spawnLightningBolt(center) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 110 + Math.random() * 140;
        let x = center.x + Math.cos(ang) * dist;
        let z = center.z + Math.sin(ang) * dist;
        let y = 185;
        const arr = this.boltGeo.attributes.position.array;
        for (let i = 0; i < 12; i++) {
            arr[i * 3] = x;
            arr[i * 3 + 1] = y;
            arr[i * 3 + 2] = z;
            x += (Math.random() - 0.5) * 22;
            z += (Math.random() - 0.5) * 18;
            y -= 20 + Math.random() * 8;
        }
        this.boltGeo.attributes.position.needsUpdate = true;
        this.boltLine.visible = true;
    }

    update(dt, player, audio) {
        const isStorm = this.mode === 'thunderstorm';

        // Smooth fog transition
        if (this.scene.fog) {
            this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, this.targetFogDensity, Math.min(1, dt * 0.9));
            this.scene.fog.color.lerp(this.targetFogColor, Math.min(1, dt * 0.9));
        }

        // Smoothly darken ambient/sun light during thunderstorms
        const dimMul = isStorm ? 0.48 : this.mode === 'rain' ? 0.78 : 1.0;
        if (this.lights.hemiLight) {
            this.lights.hemiLight.intensity = THREE.MathUtils.lerp(
                this.lights.hemiLight.intensity,
                this.baseHemiIntensity * dimMul,
                Math.min(1, dt * 1.2)
            );
        }
        if (this.lights.sunLight) {
            this.lights.sunLight.intensity = THREE.MathUtils.lerp(
                this.lights.sunLight.intensity,
                this.baseSunIntensity * (isStorm ? 0.35 : dimMul),
                Math.min(1, dt * 1.2)
            );
        }

        // Thin wind-slanted rain streaks
        const targetOpacity = isStorm ? 0.62 : this.mode === 'rain' ? 0.42 : 0.0;
        this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, targetOpacity, Math.min(1, dt * 1.8));
        this.rainLines.visible = this.rainMat.opacity > 0.015;

        if (this.rainLines.visible) {
            const center = player ? player.mesh.position : new THREE.Vector3(0, 30, 0);
            const fallSpeed = isStorm ? 155 : 108;
            const slantX = (this.wind.x * 0.55) + (isStorm ? 3.2 : 1.4);
            const slantZ = (this.wind.z * 0.55) + (isStorm ? 1.8 : 0.6);
            const streakLen = isStorm ? 8.5 : 5.8;

            const orig = this.rainOrigins;
            const pos = this.rainPositions;
            const count = this.activeCount;

            for (let i = 0; i < count; i++) {
                const i3 = i * 3;
                const sp = this.rainSpeeds[i];
                orig[i3] += slantX * 4.5 * sp * dt;
                orig[i3 + 1] -= fallSpeed * sp * dt;
                orig[i3 + 2] += slantZ * 4.5 * sp * dt;

                if (orig[i3 + 1] < -25 || Math.abs(orig[i3] - center.x) > 135 || Math.abs(orig[i3 + 2] - center.z) > 135) {
                    orig[i3] = center.x + (Math.random() - 0.5) * 230;
                    orig[i3 + 1] = center.y + 68 + Math.random() * 65;
                    orig[i3 + 2] = center.z + (Math.random() - 0.5) * 230;
                }

                const l6 = i * 6;
                pos[l6] = orig[i3];
                pos[l6 + 1] = orig[i3 + 1];
                pos[l6 + 2] = orig[i3 + 2];
                pos[l6 + 3] = orig[i3] - slantX * 0.42;
                pos[l6 + 4] = orig[i3 + 1] + streakLen * sp;
                pos[l6 + 5] = orig[i3 + 2] - slantZ * 0.42;
            }
            this.rainLines.geometry.attributes.position.needsUpdate = true;
        }

        // Thunderstorm lightning flash + forked sky bolt + thunder audio
        if (isStorm) {
            this.lightningTimer -= dt;
            if (this.lightningTimer <= 0) {
                this.lightningTimer = 3.6 + Math.random() * 6.0;
                this.lightningFlash = 1.0;
                const center = player ? player.mesh.position : new THREE.Vector3(0, 30, 0);
                this._spawnLightningBolt(center);
                if (audio) audio.playThunder();
            }
        }
        if (this.lightningFlash > 0) {
            this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.4);
            // Double-flicker lightning effect
            const flicker = this.lightningFlash > 0.55 ? 1.0 : (this.lightningFlash > 0.35 ? 0.25 : this.lightningFlash * 1.4);
            this.lightningLight.intensity = flicker * 4.5;
            this.boltMat.opacity = Math.min(1, flicker * 1.2);
        } else {
            this.lightningLight.intensity = 0;
            this.boltMat.opacity = 0;
            this.boltLine.visible = false;
        }

        // Gentle wind push on player (never fights controls!)
        if (player && (Math.abs(this.wind.x) > 0.1 || Math.abs(this.wind.z) > 0.1)) {
            player.mesh.position.x += this.wind.x * 0.45 * dt;
            player.mesh.position.z += this.wind.z * 0.45 * dt;
        }
    }
}
