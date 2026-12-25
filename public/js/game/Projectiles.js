import * as THREE from 'three';

export class ProjectileSystem {
    constructor(scene) {
        this.scene = scene;
        this.projectiles = [];
        this.laserGeo = new THREE.CylinderGeometry(0.16, 0.16, 3.6, 6);
        this.laserGeo.rotateX(Math.PI / 2);
        this.missileGeo = new THREE.ConeGeometry(0.38, 1.8, 6);
        this.missileGeo.rotateX(-Math.PI / 2);
    }

    shoot(origin, direction, opts = {}) {
        const isMissile = !!opts.homing;
        const color = opts.color || (isMissile ? 0xff5522 : 0xffcc33);
        const owner = opts.owner || 'player';
        const damage = opts.damage || (isMissile ? 32 : 20);
        const speed = opts.speed || (isMissile ? 115 : 175);

        const mat = new THREE.MeshBasicMaterial({
            color,
            blending: THREE.AdditiveBlending
        });
        const mesh = new THREE.Mesh(isMissile ? this.missileGeo : this.laserGeo, mat);
        mesh.position.copy(origin);

        const dir = direction.clone().normalize();
        mesh.position.addScaledVector(dir, 3.2);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);

        this.scene.add(mesh);

        this.projectiles.push({
            mesh,
            direction: dir,
            speed,
            life: isMissile ? 3.2 : 1.7,
            damage,
            owner,
            homing: isMissile,
            targetGetter: opts.targetGetter || null,
            color,
            visible: true
        });
    }

    update(dt, effects = null) {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];

            if (!p.mesh.visible) {
                this.scene.remove(p.mesh);
                p.mesh.material.dispose();
                this.projectiles.splice(i, 1);
                continue;
            }

            if (p.homing && p.targetGetter) {
                const targetPos = p.targetGetter(p.mesh.position);
                if (targetPos) {
                    const desired = targetPos.clone().sub(p.mesh.position).normalize();
                    p.direction.lerp(desired, Math.min(1, 5.2 * dt)).normalize();
                    p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), p.direction);
                }
                if (effects && Math.random() < 0.65) {
                    effects.spawnTrail(p.mesh.position, 0xff7733, 0.75);
                }
            }

            p.mesh.position.addScaledVector(p.direction, p.speed * dt);
            p.life -= dt;

            if (p.life <= 0) {
                this.scene.remove(p.mesh);
                p.mesh.material.dispose();
                this.projectiles.splice(i, 1);
            }
        }
    }
}
