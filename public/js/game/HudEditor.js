const STORAGE_KEY = 'bambocrash_hud_layout_v2';

// Default positions saved as viewport percentages (center X%, center Y%), zero overlap on landscape phones!
export const DEFAULT_HUD_LAYOUT = {
    'joystick-area':     { label: 'Joystick', xPct: 14, yPct: 74, scale: 1.0, opacity: 1.0 },
    'btn-shoot':         { label: 'Fire',     xPct: 89, yPct: 78, scale: 1.0, opacity: 1.0 },
    'btn-ascend':        { label: 'Up',       xPct: 89, yPct: 51, scale: 1.0, opacity: 1.0 },
    'btn-descend':       { label: 'Down',     xPct: 89, yPct: 63, scale: 1.0, opacity: 1.0 },
    'btn-boost':         { label: 'Boost',    xPct: 77, yPct: 69, scale: 1.0, opacity: 1.0 },
    'btn-special':       { label: 'Special',  xPct: 75, yPct: 85, scale: 1.0, opacity: 1.0 },
    'btn-mute-ui':       { label: 'Sound',    xPct: 79, yPct: 9,  scale: 1.0, opacity: 1.0 },
    'btn-scores-mobile': { label: 'Scores',   xPct: 86, yPct: 9,  scale: 1.0, opacity: 1.0 },
    'btn-pause-ui':      { label: 'Pause',    xPct: 93, yPct: 9,  scale: 1.0, opacity: 1.0 }
};

function cloneLayout(src) {
    const out = {};
    for (const [id, cfg] of Object.entries(src)) {
        out[id] = { ...cfg };
    }
    return out;
}

function getSafeAreaInsets() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);pointer-events:none;visibility:hidden;';
    document.body.appendChild(probe);
    const rect = probe.getBoundingClientRect();
    probe.remove();
    return {
        top: Math.max(6, rect.top),
        left: Math.max(6, rect.left),
        right: Math.max(6, window.innerWidth - rect.right),
        bottom: Math.max(6, window.innerHeight - rect.bottom)
    };
}

export class HudEditor {
    constructor() {
        this.isEditing = false;
        this.selectedId = 'btn-shoot';
        this.layout = this._load();
        this.snapshot = null;
        this._dragState = null;

        this.barEl = document.getElementById('hud-editor-bar');
        this.nameEl = document.getElementById('hud-edit-selected');
        this.sizeInput = document.getElementById('hud-edit-size');
        this.sizeVal = document.getElementById('hud-edit-size-val');
        this.opacityInput = document.getElementById('hud-edit-opacity');
        this.opacityVal = document.getElementById('hud-edit-opacity-val');
        this.btnSave = document.getElementById('btn-hud-save');
        this.btnCancel = document.getElementById('btn-hud-cancel');
        this.btnReset = document.getElementById('btn-hud-reset');

        this.controls = Object.keys(DEFAULT_HUD_LAYOUT)
            .map(id => ({ id, el: document.getElementById(id) }))
            .filter(item => !!item.el);

        this._bindEditorUI();
        this._bindControlDrag();
        this.applyAll();

        window.addEventListener('resize', () => this.applyAll());
    }

    _load() {
        const base = cloneLayout(DEFAULT_HUD_LAYOUT);
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            for (const id of Object.keys(DEFAULT_HUD_LAYOUT)) {
                const p = parsed[id];
                if (p && typeof p.xPct === 'number' && typeof p.yPct === 'number') {
                    base[id].xPct = Math.max(2, Math.min(98, p.xPct));
                    base[id].yPct = Math.max(2, Math.min(98, p.yPct));
                    base[id].scale = typeof p.scale === 'number' ? Math.max(0.6, Math.min(1.8, p.scale)) : 1.0;
                    base[id].opacity = typeof p.opacity === 'number' ? Math.max(0.25, Math.min(1.0, p.opacity)) : 1.0;
                }
            }
        } catch (_) {}
        return base;
    }

    _save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.layout));
        } catch (_) {}
    }

    _clampPct(el, xPct, yPct, scale) {
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        const safe = getSafeAreaInsets();
        const rect = el.getBoundingClientRect();
        const halfW = Math.min(vw * 0.25, (rect.width || 52) * 0.5 * (scale / (el._appliedScale || 1)));
        const halfH = Math.min(vh * 0.25, (rect.height || 52) * 0.5 * (scale / (el._appliedScale || 1)));

        const minX = ((safe.left + halfW) / vw) * 100;
        const maxX = ((vw - safe.right - halfW) / vw) * 100;
        const minY = ((safe.top + halfH) / vh) * 100;
        const maxY = ((vh - safe.bottom - halfH) / vh) * 100;

        return {
            xPct: Math.max(Math.min(minX, 50), Math.min(Math.max(maxX, 50), xPct)),
            yPct: Math.max(Math.min(minY, 50), Math.min(Math.max(maxY, 50), yPct))
        };
    }

    applyControl(id) {
        const el = document.getElementById(id);
        const cfg = this.layout[id];
        if (!el || !cfg) return;

        el.classList.add('hud-free-control');
        el.style.position = 'fixed';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.margin = '0';

        // Apply scale & opacity first so bounds clamp accurately
        const isJoystick = id === 'joystick-area';
        el.style.opacity = String(cfg.opacity);
        el.style.transform = isJoystick
            ? `translate(-50%, -50%) scale(${cfg.scale})`
            : `translate(-50%, -50%) scale(${cfg.scale})`;
        el._appliedScale = cfg.scale;

        const clamped = this._clampPct(el, cfg.xPct, cfg.yPct, cfg.scale);
        cfg.xPct = Math.round(clamped.xPct * 10) / 10;
        cfg.yPct = Math.round(clamped.yPct * 10) / 10;
        el.style.left = `${cfg.xPct}%`;
        el.style.top = `${cfg.yPct}%`;
    }

    applyAll() {
        for (const item of this.controls) {
            this.applyControl(item.id);
        }
    }

    select(id) {
        if (!this.layout[id]) return;
        this.selectedId = id;
        for (const item of this.controls) {
            item.el.classList.toggle('hud-edit-selected', this.isEditing && item.id === id);
        }
        const cfg = this.layout[id];
        if (this.nameEl) this.nameEl.innerText = cfg.label;
        if (this.sizeInput) this.sizeInput.value = String(cfg.scale);
        if (this.sizeVal) this.sizeVal.innerText = `${Math.round(cfg.scale * 100)}%`;
        if (this.opacityInput) this.opacityInput.value = String(cfg.opacity);
        if (this.opacityVal) this.opacityVal.innerText = `${Math.round(cfg.opacity * 100)}%`;
    }

    enter(onExit = null) {
        this._onExit = onExit;
        this.isEditing = true;
        this.snapshot = cloneLayout(this.layout);
        document.body.classList.add('hud-editing');
        this.barEl?.classList.remove('hidden');
        for (const item of this.controls) {
            item.el.classList.add('hud-edit-item');
        }
        this.select(this.selectedId);
    }

    exit(saveChanges) {
        if (saveChanges) {
            this._save();
        } else if (this.snapshot) {
            this.layout = cloneLayout(this.snapshot);
            this.applyAll();
        }
        this.isEditing = false;
        this.snapshot = null;
        this._dragState = null;
        document.body.classList.remove('hud-editing');
        this.barEl?.classList.add('hidden');
        for (const item of this.controls) {
            item.el.classList.remove('hud-edit-item', 'hud-edit-selected');
        }
        if (this._onExit) this._onExit();
    }

    reset() {
        this.layout = cloneLayout(DEFAULT_HUD_LAYOUT);
        this.applyAll();
        this.select(this.selectedId);
    }

    _bindEditorUI() {
        this.sizeInput?.addEventListener('input', () => {
            const cfg = this.layout[this.selectedId];
            if (!cfg) return;
            cfg.scale = parseFloat(this.sizeInput.value) || 1.0;
            if (this.sizeVal) this.sizeVal.innerText = `${Math.round(cfg.scale * 100)}%`;
            this.applyControl(this.selectedId);
        });
        this.opacityInput?.addEventListener('input', () => {
            const cfg = this.layout[this.selectedId];
            if (!cfg) return;
            cfg.opacity = parseFloat(this.opacityInput.value) || 1.0;
            if (this.opacityVal) this.opacityVal.innerText = `${Math.round(cfg.opacity * 100)}%`;
            this.applyControl(this.selectedId);
        });
        this.btnSave?.addEventListener('click', () => this.exit(true));
        this.btnCancel?.addEventListener('click', () => this.exit(false));
        this.btnReset?.addEventListener('click', () => this.reset());
    }

    _bindControlDrag() {
        for (const { id, el } of this.controls) {
            el.addEventListener('pointerdown', (e) => {
                if (!this.isEditing) return;
                e.preventDefault();
                e.stopPropagation();
                this.select(id);
                const rect = el.getBoundingClientRect();
                const centerX = rect.left + rect.width * 0.5;
                const centerY = rect.top + rect.height * 0.5;
                this._dragState = {
                    id,
                    el,
                    pointerId: e.pointerId,
                    offsetX: centerX - e.clientX,
                    offsetY: centerY - e.clientY
                };
                try { el.setPointerCapture(e.pointerId); } catch (_) {}
            }, true); // capture phase prevents firing/muting/pausing while dragging!

            el.addEventListener('pointermove', (e) => {
                if (!this.isEditing || !this._dragState || this._dragState.pointerId !== e.pointerId) return;
                e.preventDefault();
                e.stopPropagation();
                const nx = e.clientX + this._dragState.offsetX;
                const ny = e.clientY + this._dragState.offsetY;
                const xPct = (nx / Math.max(1, window.innerWidth)) * 100;
                const yPct = (ny / Math.max(1, window.innerHeight)) * 100;
                const cfg = this.layout[id];
                cfg.xPct = xPct;
                cfg.yPct = yPct;
                this.applyControl(id);
            }, true);

            const endDrag = (e) => {
                if (!this._dragState || this._dragState.pointerId !== e.pointerId) return;
                e.stopPropagation();
                try { el.releasePointerCapture(e.pointerId); } catch (_) {}
                this._dragState = null;
            };
            el.addEventListener('pointerup', endDrag, true);
            el.addEventListener('pointercancel', endDrag, true);
        }
    }
}
