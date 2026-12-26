import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createDroneMesh } from './Drone.js';

export class SkinPreview {
    constructor(canvasId = 'skin-preview-canvas') {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) return;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        this.camera.position.set(0, 3.2, 10.5);
        this.camera.lookAt(0, 0.4, 0);

        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.3;

        // Environment map so metallic Fighter Jet & glass cockpit show real reflections in menu preview!
        try {
            const pmrem = new THREE.PMREMGenerator(this.renderer);
            this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
            pmrem.dispose();
        } catch (_) {}

        const hemi = new THREE.HemisphereLight(0xffcf99, 0x2f3b6e, 1.4);
        this.scene.add(hemi);
        const key = new THREE.DirectionalLight(0xffe0b2, 1.8);
        key.position.set(6, 10, 8);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x00f2fe, 0.9);
        rim.position.set(-7, 3, -6);
        this.scene.add(rim);

        this.current = null;
        this.active = true;
        this.setSkin('drone');
        this.resize();
    }

    resize() {
        if (!this.canvas || !this.renderer) return;
        const rect = this.canvas.getBoundingClientRect();
        const w = Math.max(80, Math.round(rect.width || 160));
        const h = Math.max(80, Math.round(rect.height || 110));
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h, false);
    }

    setSkin(skinId) {
        if (!this.scene) return;
        if (this.current) {
            this.scene.remove(this.current.mesh);
        }
        this.current = createDroneMesh(skinId);
        this.current.mesh.scale.set(1.15, 1.15, 1.15);
        this.scene.add(this.current.mesh);
    }

    update(dt) {
        if (!this.active || !this.current || !this.renderer) return;
        const t = performance.now() / 1000;
        this.current.mesh.rotation.y += 0.95 * dt;
        this.current.mesh.position.y = Math.sin(t * 2.6) * 0.25;
        this.current.rotors.forEach(r => r.rotation.y += 18 * dt);
        if (this.current.wings && this.current.wings.length === 2) {
            this.current.wings[0].rotation.z = Math.sin(t * 10) * 0.52;
            this.current.wings[1].rotation.z = -Math.sin(t * 10) * 0.52;
        }
        if (this.current.batController) {
            this.current.batController.update(dt, { isBoosting: false, isGliding: false, bankZ: 0, hitAmount: 0 });
        }
        if (this.current.jetController) {
            this.current.jetController.update(dt, { isBoosting: false, turn: Math.sin(t * 1.4) * 0.65, pitch: Math.cos(t * 1.1) * 0.35, specialCooldown: 0 });
        }
        if (this.current.droneController) {
            this.current.droneController.update(dt, { turn: Math.sin(t * 1.2) * 0.5, pitch: Math.cos(t * 1.0) * 0.25, specialCooldown: 0 });
        }
        this.renderer.render(this.scene, this.camera);
    }
}
