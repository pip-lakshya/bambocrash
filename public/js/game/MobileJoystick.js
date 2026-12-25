import { input } from './Input.js';

export class MobileJoystick {
    constructor() {
        this.area = document.getElementById('joystick-area');
        this.zone = document.getElementById('joystick-zone');
        this.knob = document.getElementById('joystick-knob');

        this.btnUp = document.getElementById('btn-ascend');
        this.btnDown = document.getElementById('btn-descend');
        this.btnShoot = document.getElementById('btn-shoot');
        this.btnBoost = document.getElementById('btn-boost');
        this.btnSpecial = document.getElementById('btn-special');

        this.pointerId = null;
        this.center = { x: 0, y: 0 };
        this.radius = 42;
        this.deadZone = 0.12;

        if (this.area && this.zone && this.knob) {
            this.setupFloatingJoystick();
        }
        this.setupButtons();
    }

    setupFloatingJoystick() {
        const handleStart = (e) => {
            if (this.pointerId !== null) return;
            if (e.button && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            this.pointerId = e.pointerId;
            this.center = { x: e.clientX, y: e.clientY };

            // Spawn floating joystick base right under the thumb
            this.zone.style.left = `${e.clientX}px`;
            this.zone.style.top = `${e.clientY}px`;
            this.zone.classList.remove('floating-hidden');

            const rect = this.zone.getBoundingClientRect();
            this.radius = Math.max(28, rect.width * 0.42);
            this.knob.style.transform = 'translate(0px, 0px)';

            try { this.area.setPointerCapture(e.pointerId); } catch (_) {}
        };

        const handleMove = (e) => {
            if (e.pointerId !== this.pointerId) return;
            e.preventDefault();
            e.stopPropagation();
            this.updateKnob(e.clientX, e.clientY);
        };

        const handleEnd = (e) => {
            if (e.pointerId !== this.pointerId) return;
            this.reset();
            try { this.area.releasePointerCapture(e.pointerId); } catch (_) {}
        };

        this.area.addEventListener('pointerdown', handleStart, { passive: false });
        this.area.addEventListener('pointermove', handleMove, { passive: false });
        this.area.addEventListener('pointerup', handleEnd);
        this.area.addEventListener('pointercancel', handleEnd);
        this.area.addEventListener('lostpointercapture', handleEnd);

        // Safety reset on window blur / tab switch
        window.addEventListener('blur', () => this.reset());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.reset();
        });
    }

    updateKnob(clientX, clientY) {
        let dx = clientX - this.center.x;
        let dy = clientY - this.center.y;

        const dist = Math.hypot(dx, dy);
        const maxR = this.radius;

        if (dist > maxR && dist > 0) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
        }

        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;

        const norm = Math.min(1, dist / maxR);
        if (norm < this.deadZone) {
            input.joystick.x = 0;
            input.joystick.y = 0;
            return;
        }

        // Smooth rescaled analog curve past dead zone
        const scaled = (norm - this.deadZone) / (1 - this.deadZone);
        const curved = Math.pow(scaled, 1.15);
        const ux = dx / (dist || 1);
        const uy = dy / (dist || 1);

        input.joystick.x = ux * curved;
        input.joystick.y = uy * curved;
    }

    reset() {
        this.pointerId = null;
        if (this.knob) this.knob.style.transform = 'translate(0px, 0px)';
        if (this.zone) this.zone.classList.add('floating-hidden');
        input.joystick.x = 0;
        input.joystick.y = 0;
    }

    setupButtons() {
        const bindBtn = (btn, action) => {
            if (!btn) return;
            const activePointers = new Set();

            const press = (e) => {
                if (e.button && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                activePointers.add(e.pointerId);
                input.mobileButtons[action] = true;
                btn.classList.add('pressed');
                try { btn.setPointerCapture(e.pointerId); } catch (_) {}
            };

            const release = (e) => {
                activePointers.delete(e.pointerId);
                if (activePointers.size === 0) {
                    input.mobileButtons[action] = false;
                    btn.classList.remove('pressed');
                }
                try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
            };

            const forceReset = () => {
                activePointers.clear();
                input.mobileButtons[action] = false;
                btn.classList.remove('pressed');
            };

            btn.addEventListener('pointerdown', press, { passive: false });
            btn.addEventListener('pointerup', release);
            btn.addEventListener('pointercancel', release);
            btn.addEventListener('lostpointercapture', release);
            window.addEventListener('blur', forceReset);
        };

        bindBtn(this.btnUp, 'ascend');
        bindBtn(this.btnDown, 'descend');
        bindBtn(this.btnShoot, 'shoot');
        bindBtn(this.btnBoost, 'boost');
        bindBtn(this.btnSpecial, 'special');
    }
}
