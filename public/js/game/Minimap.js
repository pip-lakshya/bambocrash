export class Minimap {
    constructor(canvasId = 'minimap-canvas') {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this.range = 240;
    }

    render(player, arena, otherPlayers = {}, bots = [], powerups = []) {
        if (!this.ctx || !this.canvas || !player) return;
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const cx = w * 0.5;
        const cy = h * 0.5;
        const scale = (w * 0.46) / this.range;

        ctx.clearRect(0, 0, w, h);

        // Radar background
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
        ctx.clip();

        ctx.fillStyle = 'rgba(8, 12, 28, 0.72)';
        ctx.fillRect(0, 0, w, h);

        // Grid rings
        ctx.strokeStyle = 'rgba(0, 242, 254, 0.16)';
        ctx.lineWidth = 1;
        [0.33, 0.66, 0.96].forEach(f => {
            ctx.beginPath();
            ctx.arc(cx, cy, w * 0.48 * f, 0, Math.PI * 2);
            ctx.stroke();
        });

        const toMap = (x, z) => ({
            mx: cx + x * scale,
            my: cy + z * scale
        });

        // Towers / islands
        if (arena && arena.obstacles) {
            for (const obs of arena.obstacles) {
                if (obs.type !== 'tower') continue;
                const { mx, my } = toMap(obs.x, obs.z);
                ctx.fillStyle = 'rgba(130, 150, 200, 0.45)';
                ctx.beginPath();
                ctx.arc(mx, my, Math.max(2.5, obs.r * scale), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Wind tunnels
        if (arena && arena.windTunnels) {
            ctx.strokeStyle = 'rgba(0, 242, 254, 0.75)';
            ctx.lineWidth = 2;
            for (const wt of arena.windTunnels) {
                const { mx, my } = toMap(wt.pos.x, wt.pos.z);
                ctx.beginPath();
                ctx.moveTo(mx - wt.dir.x * 5, my - wt.dir.z * 5);
                ctx.lineTo(mx + wt.dir.x * 5, my + wt.dir.z * 5);
                ctx.stroke();
            }
        }

        // Powerups
        for (const p of powerups) {
            if (!p.active) continue;
            const { mx, my } = toMap(p.mesh.position.x, p.mesh.position.z);
            ctx.fillStyle = p.type === 'heal' ? '#33ff88' : p.type === 'energy' ? '#ffd740' : '#00f2fe';
            ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
        }

        // Remote players
        Object.values(otherPlayers).forEach(op => {
            if (!op.mesh || op.stealth) return;
            const { mx, my } = toMap(op.mesh.position.x, op.mesh.position.z);
            ctx.fillStyle = '#ff3366';
            ctx.beginPath();
            ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
            ctx.fill();
        });

        // AI Bots
        for (const b of bots) {
            if (!b.active) continue;
            const { mx, my } = toMap(b.mesh.position.x, b.mesh.position.z);
            ctx.fillStyle = '#ffaa00';
            ctx.beginPath();
            ctx.arc(mx, my, 3.0, 0, Math.PI * 2);
            ctx.fill();
        }

        // Local player arrow
        const { mx, my } = toMap(player.mesh.position.x, player.mesh.position.z);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(-player.mesh.rotation.y);
        ctx.fillStyle = '#00f2fe';
        ctx.beginPath();
        ctx.moveTo(0, -5.5);
        ctx.lineTo(4, 4.5);
        ctx.lineTo(0, 2);
        ctx.lineTo(-4, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.restore();

        // Outer border ring
        ctx.strokeStyle = 'rgba(0, 242, 254, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
        ctx.stroke();
    }
}
