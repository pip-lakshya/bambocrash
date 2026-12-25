const SETTINGS_KEY = 'bambocrash_control_settings_v1';

function loadSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : 1.0,
                buttonSize: typeof parsed.buttonSize === 'number' ? parsed.buttonSize : 1.0,
                invertY: !!parsed.invertY
            };
        }
    } catch (e) {}
    return { sensitivity: 1.0, buttonSize: 1.0, invertY: false };
}

export class InputManager {
    constructor() {
        this.keys = {};
        this.mouseDown = false;

        this.joystick = { x: 0, y: 0 };
        this.mobileButtons = {
            ascend: false,
            descend: false,
            shoot: false,
            boost: false,
            special: false
        };

        this.settings = loadSettings();
        this.applyButtonScale();

        this.mouseDelta = { x: 0, y: 0 };
        this._cameraPointerId = null;
        this._lastCamX = 0;
        this._lastCamY = 0;

        // Keyboard
        window.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;
            if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.code)) {
                e.preventDefault();
            }
        }, { passive: false });
        window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

        // Desktop mouse fire & pointer lock look
        window.addEventListener('mousedown', (e) => {
            if (e.button === 0 && e.target.tagName === 'CANVAS') this.mouseDown = true;
        });
        window.addEventListener('mouseup', (e) => {
            if (e.button === 0) this.mouseDown = false;
        });
        document.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement) {
                this.mouseDelta.x += e.movementX;
                this.mouseDelta.y += e.movementY;
            }
        });
        document.addEventListener('click', (e) => {
            if (e.target.tagName === 'CANVAS' && !document.pointerLockElement && window.matchMedia('(pointer: fine)').matches) {
                document.body.requestPointerLock().catch(() => {});
            }
        });

        // Disable long-press context menu and pinch/gesture zoom
        document.addEventListener('contextmenu', (e) => {
            if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
                e.preventDefault();
            }
        });
        document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
        document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

        // Safety reset so controls never get stuck on blur / app switch
        const resetAll = () => {
            this.keys = {};
            this.mouseDown = false;
            this.joystick.x = 0;
            this.joystick.y = 0;
            Object.keys(this.mobileButtons).forEach(k => this.mobileButtons[k] = false);
            this._cameraPointerId = null;
        };
        window.addEventListener('blur', resetAll);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) resetAll();
        });

        // Attach Pointer Events camera drag on the right empty area
        this.bindCameraDragArea();
    }

    saveSettings() {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
        } catch (e) {}
        this.applyButtonScale();
    }

    applyButtonScale() {
        document.documentElement.style.setProperty('--btn-scale', String(this.settings.buttonSize));
    }

    bindCameraDragArea() {
        const attach = () => {
            const area = document.getElementById('camera-drag-area');
            if (!area) return;

            const onDown = (e) => {
                if (this._cameraPointerId !== null) return;
                if (e.button && e.button !== 0) return;
                e.preventDefault();
                this._cameraPointerId = e.pointerId;
                this._lastCamX = e.clientX;
                this._lastCamY = e.clientY;
                try { area.setPointerCapture(e.pointerId); } catch (_) {}
            };

            const onMove = (e) => {
                if (e.pointerId !== this._cameraPointerId) return;
                e.preventDefault();
                const dx = e.clientX - this._lastCamX;
                const dy = e.clientY - this._lastCamY;
                this._lastCamX = e.clientX;
                this._lastCamY = e.clientY;
                this.mouseDelta.x += dx * 2.2;
                this.mouseDelta.y += dy * 2.2;
            };

            const onUp = (e) => {
                if (e.pointerId !== this._cameraPointerId) return;
                this._cameraPointerId = null;
                try { area.releasePointerCapture(e.pointerId); } catch (_) {}
            };

            area.addEventListener('pointerdown', onDown, { passive: false });
            area.addEventListener('pointermove', onMove, { passive: false });
            area.addEventListener('pointerup', onUp);
            area.addEventListener('pointercancel', onUp);
            area.addEventListener('lostpointercapture', onUp);
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', attach);
        } else {
            attach();
        }
    }

    isPressed(keyCode) {
        return !!this.keys[keyCode];
    }
}

export const input = new InputManager();
