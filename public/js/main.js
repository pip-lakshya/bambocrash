import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GodRaysShader, ShockwaveShader } from './game/PostFXShaders.js';

import { Drone } from './game/Drone.js';
import { Arena } from './game/Arena.js';
import { ProjectileSystem } from './game/Projectiles.js';
import { PowerupSystem } from './game/Powerups.js';
import { AIBotSystem } from './game/AIBots.js';
import { EffectsSystem } from './game/Effects.js';
import { WeatherSystem } from './game/Weather.js';
import { WorldProps } from './game/WorldProps.js';
import { SkinPreview } from './game/SkinPreview.js';
import { Minimap } from './game/Minimap.js';
import { audio } from './game/Audio.js';
import { input } from './game/Input.js';
import { SocketManager } from './network/SocketManager.js';
import { MobileJoystick } from './game/MobileJoystick.js';
import { HudEditor } from './game/HudEditor.js';

// SCENE & GOLDEN HOUR ATMOSPHERE
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x52345d);
scene.fog = new THREE.FogExp2(0x7c4b68, 0.0014);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.32;

// Environment map so metallic Fighter Jet & reflective glass canopy show crisp highlights!
try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
} catch (_) {}

// TONED-DOWN BLOOM + CREPUSCULAR GOD RAYS + SHOCKWAVE DISTORTION (with safe fallback)
let composer = null;
let bloomPass = null;
let godRaysPass = null;
let shockwavePass = null;
let useBloom = true;
const activeShockwaves = [
    { x: 0.5, y: 0.5, progress: 2.0, strength: 0.0 },
    { x: 0.5, y: 0.5, progress: 2.0, strength: 0.0 },
    { x: 0.5, y: 0.5, progress: 2.0, strength: 0.0 }
];
let shockwaveCursor = 0;

try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.28, // gentle bloom so sun & neon stay crisp, never blown out
        0.35,
        0.86
    );
    composer.addPass(bloomPass);

    godRaysPass = new ShaderPass(GodRaysShader);
    godRaysPass.uniforms.uSunPos.value = new THREE.Vector2(0.65, 0.72);
    godRaysPass.uniforms.uRayColor.value = new THREE.Vector3(1.0, 0.78, 0.45);
    composer.addPass(godRaysPass);

    shockwavePass = new ShaderPass(ShockwaveShader);
    shockwavePass.uniforms.uAspect.value = window.innerWidth / Math.max(1, window.innerHeight);
    shockwavePass.uniforms.uWave0.value = new THREE.Vector4(0.5, 0.5, 2.0, 0.0);
    shockwavePass.uniforms.uWave1.value = new THREE.Vector4(0.5, 0.5, 2.0, 0.0);
    shockwavePass.uniforms.uWave2.value = new THREE.Vector4(0.5, 0.5, 2.0, 0.0);
    composer.addPass(shockwavePass);

    // OutputPass restores ACESFilmic tone mapping + linear-to-sRGB gamma!
    // Fixes dark/crushed bamboo, pagodas, and sky inside EffectComposer.
    composer.addPass(new OutputPass());
} catch (e) {
    composer = null;
    useBloom = false;
}

function triggerShockwave(worldPos, strength = 0.036) {
    if (!shockwavePass || !useBloom) return;
    const proj = worldPos.clone().project(camera);
    if (proj.z > 1.0) return; // behind camera
    const w = activeShockwaves[shockwaveCursor];
    shockwaveCursor = (shockwaveCursor + 1) % activeShockwaves.length;
    w.x = proj.x * 0.5 + 0.5;
    w.y = proj.y * 0.5 + 0.5;
    w.progress = 0.0;
    w.strength = strength;
}

// BRIGHT HEMISPHERE FILL + GOLDEN KEY + COOL RIM (no pure black silhouettes!)
const hemiLight = new THREE.HemisphereLight(0xffd0a0, 0x4b5188, 1.45);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffd099, 1.35);
sunLight.position.set(190, 180, -240);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera.left = -200;
sunLight.shadow.camera.right = 200;
sunLight.shadow.camera.top = 200;
sunLight.shadow.camera.bottom = -200;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const cyanRimLight = new THREE.DirectionalLight(0x66e8ff, 0.72);
cyanRimLight.position.set(-180, 100, 200);
scene.add(cyanRimLight);

// GAME SYSTEMS
const arena = new Arena(scene);
const projectiles = new ProjectileSystem(scene);
const powerups = new PowerupSystem(scene);
const bots = new AIBotSystem(scene);
const effects = new EffectsSystem(scene);
effects.onExplosion = (pos) => triggerShockwave(pos, 0.04);
const weather = new WeatherSystem(scene, { hemiLight, sunLight });
const worldProps = new WorldProps(scene, effects);
const skinPreview = new SkinPreview('skin-preview-canvas');
const minimap = new Minimap('minimap-canvas');
const mobileJoystick = new MobileJoystick();

let player = null;
let socketManager = null;
let timeSinceLastShot = 0;
let screenShakeTime = 0;
let screenShakePower = 0.8;
let gamePaused = false;
let roundActive = true;
let camPitch = 0.08;
let trailAccum = 0;
let localKills = 0;
let localDeaths = 0;
let windAudioCooldown = 0;
let minimapAccum = 0;

const clock = new THREE.Clock();
const lookAtTarget = new THREE.Vector3();

// Preview camera slowly orbits the floating bamboo city behind the menu
let menuOrbitAngle = 0;

// UI ELEMENTS
const speedText = document.getElementById('speed-text');
const thrustBar = document.getElementById('thrust-bar');
const healthText = document.getElementById('health-text');
const healthBar = document.getElementById('health-bar');
const energyText = document.getElementById('energy-text');
const energyBar = document.getElementById('energy-bar');
const specialStatusEl = document.getElementById('special-hud-status');
const btnSpecialMobile = document.getElementById('btn-special');
const scoreboard = document.getElementById('scoreboard');
const scoreList = document.getElementById('score-list');
const btnScoresMobile = document.getElementById('btn-scores-mobile');

// HOW TO PLAY OVERLAY
const tutorialOverlay = document.getElementById('tutorial-overlay');
const btnSkipTutorial = document.getElementById('btn-skip-tutorial');
if (tutorialOverlay && btnSkipTutorial) {
    btnSkipTutorial.addEventListener('click', () => {
        audio.unlock();
        tutorialOverlay.style.opacity = '0';
        setTimeout(() => tutorialOverlay.remove(), 400);
    });
}

// SUPPORT QR TOGGLE
const btnToggleSupport = document.getElementById('btn-toggle-support');
const supportCard = document.getElementById('support-card');
if (btnToggleSupport && supportCard) {
    btnToggleSupport.addEventListener('click', () => {
        supportCard.classList.toggle('visible');
    });
}

// ROOM INPUT CLEAR
const roomInputUI = document.getElementById('room-input');
const btnClearRoom = document.getElementById('btn-clear-room');
if (roomInputUI && btnClearRoom) {
    roomInputUI.addEventListener('input', () => {
        roomInputUI.value = roomInputUI.value.toUpperCase();
        btnClearRoom.style.display = roomInputUI.value.length > 0 ? 'inline' : 'none';
    });
    btnClearRoom.addEventListener('click', () => {
        roomInputUI.value = '';
        btnClearRoom.style.display = 'none';
        roomInputUI.focus();
    });
}

// SOUND MUTE TOGGLE
const btnMute = document.getElementById('btn-mute-ui');
if (btnMute) {
    btnMute.addEventListener('click', () => {
        audio.unlock();
        const muted = audio.toggleMute();
        btnMute.innerText = muted ? '🔇' : '🔊';
    });
}

// SCORES MOBILE TOGGLE
let scoreToggled = false;
if (btnScoresMobile) {
    const toggle = (e) => {
        e.preventDefault();
        e.stopPropagation();
        scoreToggled = !scoreToggled;
    };
    btnScoresMobile.addEventListener('touchstart', toggle, { passive: false });
    btnScoresMobile.addEventListener('click', toggle);
}

// SKIN SELECTION (fixed bug: use currentTarget btn, not e.target child SVG!)
document.querySelectorAll('.skin-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.skin-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (skinPreview && btn.dataset?.skin) {
            skinPreview.setSkin(btn.dataset.skin);
        }
    });
});

// PAUSE / RESUME / EXIT
if (document.getElementById('btn-pause-ui')) {
    document.getElementById('btn-pause-ui').addEventListener('click', () => {
        gamePaused = !gamePaused;
        document.getElementById('pause-menu').classList.toggle('hidden', !gamePaused);
    });
}
if (document.getElementById('btn-resume')) {
    document.getElementById('btn-resume').addEventListener('click', () => {
        gamePaused = false;
        document.getElementById('pause-menu').classList.add('hidden');
    });
}
if (document.getElementById('btn-exit-game')) {
    document.getElementById('btn-exit-game').addEventListener('click', () => {
        window.location.reload();
    });
}

// FULLSCREEN
const btnFullscreen = document.getElementById('btn-fullscreen');
if (btnFullscreen) {
    btnFullscreen.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    });
}

// CUSTOMIZABLE MOBILE HUD (9 independent controls: drag, size, opacity, save, cancel, reset)
const hudEditor = new HudEditor();
let isEditingHUD = false;

// SETTINGS PANEL (Sensitivity, Button Size, Invert Up/Down)
const settingSens = document.getElementById('setting-sensitivity');
const valSens = document.getElementById('val-sensitivity');
const settingBtnSize = document.getElementById('setting-btn-size');
const valBtnSize = document.getElementById('val-btn-size');
const settingInvertY = document.getElementById('setting-invert-y');

if (settingSens && valSens) {
    settingSens.value = String(input.settings.sensitivity);
    valSens.innerText = `${input.settings.sensitivity.toFixed(1)}×`;
    settingSens.addEventListener('input', () => {
        input.settings.sensitivity = parseFloat(settingSens.value);
        valSens.innerText = `${input.settings.sensitivity.toFixed(1)}×`;
        input.saveSettings();
    });
}
if (settingBtnSize && valBtnSize) {
    settingBtnSize.value = String(input.settings.buttonSize);
    valBtnSize.innerText = `${Math.round(input.settings.buttonSize * 100)}%`;
    settingBtnSize.addEventListener('input', () => {
        input.settings.buttonSize = parseFloat(settingBtnSize.value);
        valBtnSize.innerText = `${Math.round(input.settings.buttonSize * 100)}%`;
        input.saveSettings();
    });
}
if (settingInvertY) {
    settingInvertY.checked = !!input.settings.invertY;
    settingInvertY.addEventListener('change', () => {
        input.settings.invertY = settingInvertY.checked;
        input.saveSettings();
    });
}

// GRAPHICS QUALITY SETTING (Low / Medium / High)
const settingGraphics = document.getElementById('setting-graphics');
const filmGrainEl = document.getElementById('film-grain');
function applyGraphicsQuality(q) {
    const quality = ['low', 'medium', 'high'].includes(q) ? q : 'medium';
    localStorage.setItem('bambocrash_graphics', quality);
    if (settingGraphics) settingGraphics.value = quality;
    arena.setQuality(quality);
    effects.setQuality(quality);
    weather.setQuality(quality);
    worldProps.setQuality(quality);

    if (quality === 'low') {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        useBloom = false;
        if (godRaysPass) {
            godRaysPass.enabled = false;
            godRaysPass.uniforms.uSamples.value = 0;
        }
        if (shockwavePass) shockwavePass.enabled = false;
        camera.far = 420;
        camera.updateProjectionMatrix();
        filmGrainEl?.classList.add('disabled');
    } else if (quality === 'medium') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
        renderer.shadowMap.enabled = false;
        useBloom = !!composer;
        if (bloomPass) bloomPass.strength = 0.22;
        if (godRaysPass) {
            godRaysPass.enabled = true;
            godRaysPass.uniforms.uSamples.value = 16;
        }
        if (shockwavePass) shockwavePass.enabled = true;
        camera.far = 680;
        camera.updateProjectionMatrix();
        filmGrainEl?.classList.remove('disabled');
    } else {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.shadowMap.enabled = true;
        useBloom = !!composer;
        if (bloomPass) bloomPass.strength = 0.28;
        if (godRaysPass) {
            godRaysPass.enabled = true;
            godRaysPass.uniforms.uSamples.value = 28;
        }
        if (shockwavePass) shockwavePass.enabled = true;
        camera.far = 1000;
        camera.updateProjectionMatrix();
        filmGrainEl?.classList.remove('disabled');
    }
}
// WORLD SELECTOR: 'festive' (The Festive Village) vs 'dark' (The World of Dark)
const settingWorld = document.getElementById('setting-world');
const worldBtns = document.querySelectorAll('.world-btn');
let currentWorld = 'dark';

function applyWorld(worldName, emitToRoom = false) {
    currentWorld = worldName === 'festive' ? 'festive' : 'dark';
    localStorage.setItem('bambocrash_world', currentWorld);
    if (emitToRoom && socketManager?.roomCode) {
        socketManager.setRoomWorld(currentWorld);
    }

    worldBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.world === currentWorld);
    });
    if (settingWorld) settingWorld.value = currentWorld;

    arena.setWorld(currentWorld);
    weather.setWorld(currentWorld);
    worldProps.setWorld(currentWorld);

    if (currentWorld === 'festive') {
        // Exact bright, cheerful classic golden-hour atmosphere + lanterns & fireworks!
        scene.background.setHex(0x52345d);
        if (scene.fog) {
            scene.fog.color.setHex(0x7c4b68);
            scene.fog.density = 0.0014;
        }
        hemiLight.color.setHex(0xffd0a0);
        hemiLight.groundColor.setHex(0x4b5188);
        hemiLight.intensity = 1.55;
        sunLight.color.setHex(0xffd099);
        sunLight.intensity = 1.42;
        cyanRimLight.color.setHex(0x66e8ff);
        cyanRimLight.intensity = 0.78;
        renderer.toneMappingExposure = 1.38;
        if (godRaysPass) {
            godRaysPass.uniforms.uExposure.value = 0.0;
        }
        if (bloomPass) bloomPass.strength = 0.28;
    } else {
        // Dark-reddish crimson blood-sky atmosphere
        scene.background.setHex(0x16040a);
        if (scene.fog) {
            scene.fog.color.setHex(0x2d0a12);
            scene.fog.density = 0.0017;
        }
        hemiLight.color.setHex(0xff5238);
        hemiLight.groundColor.setHex(0x2b0a14);
        hemiLight.intensity = 0.82;
        sunLight.color.setHex(0xff4a2b);
        sunLight.intensity = 1.24;
        cyanRimLight.color.setHex(0xff3838);
        cyanRimLight.intensity = 0.72;
        renderer.toneMappingExposure = 1.22;
        if (godRaysPass) {
            godRaysPass.uniforms.uExposure.value = 0.30;
            godRaysPass.uniforms.uRayColor.value.set(1.0, 0.34, 0.18);
        }
    }
}

worldBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        audio.unlock();
        applyWorld(btn.dataset.world, true);
    });
});
if (settingWorld) {
    settingWorld.addEventListener('change', () => applyWorld(settingWorld.value, true));
}

const savedWorld = localStorage.getItem('bambocrash_world') || 'dark';
applyWorld(savedWorld);

const isPhoneOrTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const defaultGfx = localStorage.getItem('bambocrash_graphics') || (isPhoneOrTouch ? 'low' : 'high');
applyGraphicsQuality(defaultGfx);
if (settingGraphics) {
    settingGraphics.addEventListener('change', () => applyGraphicsQuality(settingGraphics.value));
}

const btnEditHud = document.getElementById('btn-edit-hud');
if (btnEditHud) {
    btnEditHud.addEventListener('click', () => {
        if (isEditingHUD) return;
        isEditingHUD = true;
        hudEditor.enter(() => {
            isEditingHUD = false;
        });
    });
}

function pushKillFeed(killer, victim, pos = null) {
    const kfc = document.getElementById('kill-feed-container');
    if (kfc) {
        const entry = document.createElement('div');
        entry.className = 'kill-feed-entry';
        entry.innerHTML = `<span style="color:#00f2fe">${killer}</span> DESTROYED <span style="color:#ff2a85">${victim}</span>`;
        kfc.appendChild(entry);
        setTimeout(() => entry.remove(), 4000);
    }
    if (pos) {
        effects.spawnExplosion(new THREE.Vector3(pos.x, pos.y, pos.z), 0xff7722, 36);
        audio.playExplosion();
    }
}

function renderScoreboardRows(serverScores) {
    let rows = Array.isArray(serverScores) ? [...serverScores] : [];
    // Bots only appear in public rooms when active
    if (bots.enabled && socketManager?.roomMode === 'public') {
        const myName = socketManager ? socketManager.username : 'You';
        if (!rows.find(r => r.playerName === myName)) {
            rows.push({ playerName: myName, kills: localKills, deaths: localDeaths });
        }
        Object.values(bots.botScores).forEach(bs => rows.push(bs));
    }
    rows.sort((a, b) => b.kills - a.kills);
    if (rows.length === 0) {
        scoreList.innerHTML = '<li>Fly &amp; engage to score!</li>';
        return;
    }
    scoreList.innerHTML = rows.slice(0, 10).map((s, idx) =>
        `<li><span>#${idx + 1} ${s.playerName}</span><span class="score-stats">${s.kills}K / ${s.deaths}D</span></li>`
    ).join('');
}

function refreshScoreboard() {
    if (!socketManager || !socketManager.roomCode) {
        scoreList.innerHTML = '<li>Join a match to see scores</li>';
        return;
    }
    fetch(`/api/scores?room=${socketManager.roomCode}`)
        .then(r => r.json())
        .then(renderScoreboardRows)
        .catch(() => {
            scoreList.innerHTML = '<li>Unable to load scores</li>';
        });
}

function findNearestTargetPos(origin) {
    let best = null;
    let bestDist = 200;

    if (socketManager) {
        Object.values(socketManager.otherPlayers).forEach(op => {
            if (op.stealth) return;
            const d = op.mesh.position.distanceTo(origin);
            if (d < bestDist) {
                bestDist = d;
                best = op.mesh.position;
            }
        });
    }
    bots.bots.forEach(b => {
        if (!b.active) return;
        const d = b.mesh.position.distanceTo(origin);
        if (d < bestDist) {
            bestDist = d;
            best = b.mesh.position;
        }
    });
    return best;
}

function triggerDamageFlash(shake = 0.35) {
    const flash = document.getElementById('crash-flash');
    if (flash) {
        flash.style.opacity = 0.9;
        setTimeout(() => { flash.style.opacity = 0; }, 220);
    }
    screenShakeTime = Math.max(screenShakeTime, shake);
    screenShakePower = 1.2;
}

function respawnPlayer() {
    player.health = player.maxHealth;
    player.energy = player.maxEnergy;
    player.velocity.set(0, 0, 0);
    const angle = Math.random() * Math.PI * 2;
    const dist = 35 + Math.random() * 55;
    player.mesh.position.set(Math.cos(angle) * dist, 38, Math.sin(angle) * dist);
}

function activateSpecial() {
    if (!player || !roundActive) return;
    const sp = player.config.special;
    if (player.specialCooldown > 0 || player.energy < sp.cost) return;

    player.energy -= sp.cost;
    player.specialCooldown = sp.cooldown;
    audio.playSpecial(sp.id);

    const pos = player.mesh.position.clone();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.mesh.quaternion).normalize();

    if (sp.id === 'emp') {
        effects.spawnEMP(pos, sp.radius);
        screenShakeTime = 0.3;
        screenShakePower = 1.1;
        if (socketManager) socketManager.emitSpecial('emp', pos, forward);

        // Hit nearby remote players
        if (socketManager) {
            Object.entries(socketManager.otherPlayers).forEach(([id, op]) => {
                if (op.mesh.position.distanceTo(pos) <= sp.radius) {
                    socketManager.socket.emit('registeredHit', { victimId: id, damage: sp.damage });
                }
            });
        }
        // Hit & stun nearby AI bots
        bots.bots.forEach(b => {
            if (!b.active) return;
            if (b.mesh.position.distanceTo(pos) <= sp.radius) {
                b.stunTime = 2.6;
                const push = b.mesh.position.clone().sub(pos).normalize().multiplyScalar(55);
                b.velocity.add(push);
                if (bots.damageBot(b, sp.damage, socketManager?.username || 'You', effects, (k, v, p) => {
                    localKills++;
                    pushKillFeed(k, v, p);
                    refreshScoreboard();
                })) {
                    audio.playHit();
                }
            }
        });
    } else if (sp.id === 'shield') {
        player.shieldTime = sp.duration;
        effects.spawnRing(pos, 0x55ff88, 2, 12, 0.4);
        if (socketManager) socketManager.emitSpecial('shield', pos, forward);
    } else if (sp.id === 'screech') {
        player.stealthTime = sp.duration;
        effects.spawnSonicScreech(pos, forward);
        screenShakeTime = 0.25;
        if (socketManager) socketManager.emitSpecial('screech', pos, forward);

        // Cone check in front of Royal Bat
        const hitCheck = (targetPos) => {
            const toT = targetPos.clone().sub(pos);
            const dist = toT.length();
            if (dist < sp.range && forward.angleTo(toT.normalize()) < 0.55) return true;
            return false;
        };
        if (socketManager) {
            Object.entries(socketManager.otherPlayers).forEach(([id, op]) => {
                if (hitCheck(op.mesh.position)) {
                    socketManager.socket.emit('registeredHit', { victimId: id, damage: sp.damage });
                }
            });
        }
        bots.bots.forEach(b => {
            if (b.active && hitCheck(b.mesh.position)) {
                b.stunTime = 1.8;
                bots.damageBot(b, sp.damage, socketManager?.username || 'You', effects, (k, v, p) => {
                    localKills++;
                    pushKillFeed(k, v, p);
                    refreshScoreboard();
                });
            }
        });
    } else if (sp.id === 'missiles') {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(player.mesh.quaternion);
        [-2.8, 2.8].forEach(offset => {
            const spawnPos = pos.clone().addScaledVector(right, offset);
            projectiles.shoot(spawnPos, forward, {
                homing: true,
                owner: 'player',
                color: 0xff5522,
                damage: sp.damage,
                speed: 120,
                targetGetter: findNearestTargetPos
            });
        });
        screenShakeTime = 0.2;
        if (socketManager) socketManager.emitSpecial('missiles', pos, forward);
    }
}

// ============================================================
// AUTHORITATIVE ROOM FLOW (QUICK PLAY / CREATE / JOIN / LOBBY)
// ============================================================
const menuEl = document.getElementById('main-menu');
const joinPanelEl = document.getElementById('join-room-panel');
const roomErrorEl = document.getElementById('room-error');
const lobbyEl = document.getElementById('private-lobby');
const lobbyCodeEl = document.getElementById('lobby-code');
const lobbyStatusEl = document.getElementById('lobby-status');
const lobbyErrorEl = document.getElementById('lobby-error');
const lobbyListEl = document.getElementById('lobby-player-list');
const lobbyCountEl = document.getElementById('lobby-player-count');
const btnLobbyStart = document.getElementById('btn-lobby-start');
const btnLobbyLeave = document.getElementById('btn-lobby-leave');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnShareCode = document.getElementById('btn-share-code');

function getMenuIdentity() {
    const inputName = document.getElementById('username-input').value.trim();
    const username = inputName || 'Pilot_' + Math.floor(Math.random() * 1000);
    const activeBtn = document.querySelector('.skin-btn.active');
    const skin = activeBtn?.dataset?.skin || 'drone';
    return { username, skin };
}

function showRoomError(msg) {
    if (roomErrorEl) roomErrorEl.innerText = msg || '';
    if (lobbyErrorEl) lobbyErrorEl.innerText = msg || '';
}

function enterGameplay(skin) {
    if (document.documentElement.requestFullscreen && window.innerWidth <= 950) {
        document.documentElement.requestFullscreen().catch(() => {});
    }
    if (menuEl) menuEl.classList.add('hidden');
    if (lobbyEl) lobbyEl.classList.add('hidden');
    showRoomError('');

    if (player) {
        scene.remove(player.mesh);
    }
    player = new Drone(scene, skin);
    player.mesh.position.set(0, 26, 18);
    localKills = 0;
    localDeaths = 0;
    roundActive = true;
    gamePaused = false;
    document.getElementById('pause-menu')?.classList.add('hidden');

    if (btnSpecialMobile) {
        btnSpecialMobile.innerText = player.config.special.short;
    }
    refreshScoreboard();
}

function renderLobby(state) {
    if (!lobbyEl) return;
    if (lobbyCodeEl) lobbyCodeEl.innerText = state.code;
    if (lobbyCountEl) lobbyCountEl.innerText = String(state.humanCount);

    if (lobbyListEl) {
        lobbyListEl.innerHTML = (state.players || []).map(p => {
            const youTag = p.id === socketManager.socket.id ? ' (YOU)' : '';
            const hostTag = p.isHost ? '<span class="lobby-tag-host">HOST</span>' : '';
            return `<li><span>${p.username}${youTag}${hostTag}</span><span class="lobby-tag-skin">${p.skin}</span></li>`;
        }).join('');
    }

    const isHost = state.hostId === socketManager.socket.id;
    if (btnLobbyStart) {
        btnLobbyStart.style.display = isHost ? 'inline-block' : 'none';
        btnLobbyStart.disabled = state.humanCount < 2;
    }
    if (lobbyStatusEl) {
        if (state.humanCount < 2) {
            lobbyStatusEl.innerText = isHost
                ? 'Share the code — need at least 2 players'
                : 'Waiting for more players…';
        } else {
            lobbyStatusEl.innerText = isHost
                ? 'Ready! Press Start Match'
                : 'Waiting for host to start…';
        }
    }
}

// Create SocketManager once and bind authoritative room events
socketManager = new SocketManager(scene);

socketManager.socket.on('roomError', (err) => {
    showRoomError(err?.message || 'Room error');
});

socketManager.socket.on('roomJoined', (data) => {
    showRoomError('');
    // Server is the sole authority: bots ONLY allowed in public rooms
    bots.setTargetCount(data.mode === 'public' ? (data.botCount || 0) : 0);

    // Sync world, weather & destructibles from server (resetting stale towers from prior room)
    arena.resetDestructibles();
    if (data.world) applyWorld(data.world, false);
    if (data.weather) weather.setWeather(data.weather, data.wind);
    if (data.destructibles) {
        Object.entries(data.destructibles).forEach(([id, st]) => {
            arena.applyStructState(id, st, null, null, camera);
        });
    }

    if (data.mode === 'private' && data.status === 'lobby') {
        if (menuEl) menuEl.classList.add('hidden');
        if (lobbyEl) lobbyEl.classList.remove('hidden');
    } else {
        enterGameplay(data.skin || 'drone');
    }
});

socketManager.socket.on('worldUpdate', (data) => {
    if (data?.world) applyWorld(data.world, false);
});

socketManager.socket.on('weatherUpdate', (data) => {
    if (data?.weather) weather.setWeather(data.weather, data.wind);
});

socketManager.socket.on('structUpdate', (data) => {
    if (data?.id) {
        arena.applyStructState(data.id, data, effects, audio, camera);
        if (data.alive === false && player) {
            const st = arena.destructibles.get(data.id);
            if (st) {
                player.applyKnockback(st.pos, 52, 55);
                screenShakeTime = Math.max(screenShakeTime, 0.25);
            }
        }
    }
});

socketManager.socket.on('roomState', (state) => {
    // Strictly enforce server bot authority
    bots.setTargetCount(state.mode === 'public' ? (state.botCount || 0) : 0);

    if (state.mode === 'private' && state.status === 'lobby') {
        renderLobby(state);
    }
    refreshScoreboard();
});

socketManager.socket.on('matchStarted', (data) => {
    bots.setTargetCount(data.mode === 'public' ? (data.botCount || 0) : 0);
    const { skin } = getMenuIdentity();
    enterGameplay(socketManager.skin || skin);
});

socketManager.socket.on('youGotHit', (data) => {
    if (!player) return;
    if (player.shieldTime > 0) {
        effects.spawnHitSparks(player.mesh.position, 0x55ff88, 8);
        audio.playHit();
        return;
    }
    const dmg = data.damage || 20;
    player.health -= dmg;
    audio.playDamage();
    triggerDamageFlash(0.42);
    effects.spawnHitSparks(player.mesh.position, 0xff2a85, 10);

    if (player.health <= 0) {
        localDeaths++;
        socketManager.socket.emit('iDied', data.shooterId);
        effects.spawnExplosion(player.mesh.position.clone(), 0xff2a85, 34);
        audio.playExplosion(player.mesh.position, camera);
        respawnPlayer();
    } else if (data.shooterId && socketManager?.otherPlayers[data.shooterId]) {
        player.applyKnockback(socketManager.otherPlayers[data.shooterId].mesh.position, 28, 120);
    }
});

socketManager.socket.on('specialFX', (data) => {
    const p = new THREE.Vector3(data.position.x, data.position.y, data.position.z);
    if (data.type === 'emp') effects.spawnEMP(p, 46);
    else if (data.type === 'shield') effects.spawnRing(p, 0x55ff88, 2, 12, 0.4);
    else if (data.type === 'screech' && data.direction) {
        effects.spawnSonicScreech(p, new THREE.Vector3(data.direction.x, data.direction.y, data.direction.z));
    }
});

socketManager.socket.on('scoresUpdated', (serverScores) => {
    if (Array.isArray(serverScores)) {
        renderScoreboardRows(serverScores);
    } else {
        refreshScoreboard();
    }
});

socketManager.socket.on('killFeed', (data) => {
    pushKillFeed(data.killer, data.victim, data.position);
});

socketManager.socket.on('timeUpdate', (time) => {
    const mins = Math.floor(time / 60);
    const secs = (time % 60).toString().padStart(2, '0');
    const el = document.getElementById('timer-text');
    if (el) el.innerText = `${mins}:${secs}`;
});

socketManager.socket.on('roundEnd', () => {
    roundActive = false;
    scoreToggled = true;
    scoreboard.classList.remove('hidden');
    document.getElementById('pause-title').innerText = 'ROUND OVER';
    document.getElementById('pause-desc').innerText = 'Next round starting shortly...';
    document.getElementById('btn-resume').style.display = 'none';
    document.getElementById('pause-menu').classList.remove('hidden');
});

socketManager.socket.on('roundStart', () => {
    if (!player) return;
    roundActive = true;
    scoreToggled = false;
    scoreboard.classList.add('hidden');
    document.getElementById('pause-title').innerText = 'PAUSED';
    document.getElementById('pause-desc').innerText = 'Adjust controls or resume flight';
    document.getElementById('btn-resume').style.display = 'inline-block';
    if (!gamePaused) document.getElementById('pause-menu').classList.add('hidden');
    respawnPlayer();
    refreshScoreboard();
});

// Bots ON/OFF toggle under Quick Play (separate public arenas, remembered in localStorage)
const btnToggleBots = document.getElementById('btn-toggle-bots');
const botsToggleLabel = document.getElementById('bots-toggle-label');
let botsEnabled = localStorage.getItem('bambocrash_bots') !== 'off';
function applyBotsUI() {
    if (btnToggleBots) {
        btnToggleBots.classList.toggle('on', botsEnabled);
        btnToggleBots.setAttribute('aria-pressed', botsEnabled ? 'true' : 'false');
    }
    if (botsToggleLabel) {
        botsToggleLabel.innerText = botsEnabled ? 'BOTS: ON' : 'BOTS: OFF';
    }
}
applyBotsUI();
btnToggleBots?.addEventListener('click', () => {
    audio.unlock();
    botsEnabled = !botsEnabled;
    localStorage.setItem('bambocrash_bots', botsEnabled ? 'on' : 'off');
    applyBotsUI();
});

// Menu Buttons
document.getElementById('btn-quick-play')?.addEventListener('click', () => {
    audio.unlock();
    showRoomError('');
    const { username, skin } = getMenuIdentity();
    socketManager.quickPlay(username, skin, currentWorld, botsEnabled);
});

document.getElementById('btn-create-room')?.addEventListener('click', () => {
    audio.unlock();
    showRoomError('');
    const { username, skin } = getMenuIdentity();
    socketManager.createRoom(username, skin, currentWorld);
});

document.getElementById('btn-show-join')?.addEventListener('click', () => {
    audio.unlock();
    showRoomError('');
    joinPanelEl?.classList.toggle('hidden');
    document.getElementById('room-input')?.focus();
});

document.getElementById('btn-join-room')?.addEventListener('click', () => {
    audio.unlock();
    showRoomError('');
    const code = (document.getElementById('room-input')?.value || '').trim().toUpperCase();
    if (code.length !== 6) {
        showRoomError('Room not found');
        return;
    }
    const { username, skin } = getMenuIdentity();
    socketManager.joinRoom(code, username, skin);
});

// Lobby Buttons
btnLobbyStart?.addEventListener('click', () => {
    audio.unlock();
    socketManager.startPrivateMatch();
});

btnLobbyLeave?.addEventListener('click', () => {
    socketManager.leaveRoom();
    bots.setTargetCount(0);
    lobbyEl?.classList.add('hidden');
    menuEl?.classList.remove('hidden');
    showRoomError('');
});

btnCopyCode?.addEventListener('click', async () => {
    const code = lobbyCodeEl?.innerText || '';
    if (!code || code === '------') return;
    try {
        await navigator.clipboard.writeText(code);
        btnCopyCode.innerText = 'COPIED!';
        setTimeout(() => { btnCopyCode.innerText = 'COPY'; }, 1400);
    } catch (_) {
        showRoomError(`Code: ${code}`);
    }
});

btnShareCode?.addEventListener('click', async () => {
    const code = lobbyCodeEl?.innerText || '';
    if (!code || code === '------') return;
    const shareText = `Join my BambooCrash private room! Code: ${code}`;
    if (navigator.share) {
        try {
            await navigator.share({ title: 'BambooCrash', text: shareText, url: window.location.href });
            return;
        } catch (_) {}
    }
    try {
        await navigator.clipboard.writeText(shareText);
        btnShareCode.innerText = 'COPIED!';
        setTimeout(() => { btnShareCode.innerText = 'SHARE'; }, 1400);
    } catch (_) {
        showRoomError(shareText);
    }
});

// RESIZE
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    if (bloomPass) bloomPass.setSize(window.innerWidth, window.innerHeight);
    if (shockwavePass) shockwavePass.uniforms.uAspect.value = window.innerWidth / Math.max(1, window.innerHeight);
    effects.resizeSpeedCanvas();
});

const _sunWorld = new THREE.Vector3();
const _camForward = new THREE.Vector3();

// MAIN LOOP (also renders cinematic menu background!)
function renderScene(dt = 0.016) {
    if (useBloom && composer) {
        // Project sun into screen space for crepuscular god rays
        if (godRaysPass && arena.sunDir) {
            _sunWorld.copy(camera.position).addScaledVector(arena.sunDir, 500);
            _camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
            const facingSun = _camForward.dot(arena.sunDir);
            const projected = _sunWorld.project(camera);
            godRaysPass.uniforms.uSunPos.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
            const vis = Math.max(0, Math.min(1, (facingSun + 0.12) * 1.35));
            godRaysPass.uniforms.uVisibility.value = vis;
        }
        // Advance active screen-space shockwave distortion ripples
        if (shockwavePass) {
            for (let i = 0; i < activeShockwaves.length; i++) {
                const w = activeShockwaves[i];
                if (w.progress < 1.0) {
                    w.progress += dt * 1.85;
                }
                const key = i === 0 ? 'uWave0' : i === 1 ? 'uWave1' : 'uWave2';
                shockwavePass.uniforms[key].value.set(w.x, w.y, w.progress, w.strength);
            }
        }
        composer.render();
    } else {
        renderer.render(scene, camera);
    }
}

// Auto-FPS quality watchdog + live FPS readout next to ping
const fpsTextEl = document.getElementById('fps-text');
let fpsDisplayAccum = 0;
let fpsDisplayFrames = 0;
let fpsSampleAccum = 0;
let fpsSampleFrames = 0;
let fpsAutoCheckCooldown = 4.0;

function animate() {
    requestAnimationFrame(animate);
    let rawDt = clock.getDelta();
    const dt = rawDt > 0.08 ? 0.08 : rawDt;

    if (rawDt > 0 && rawDt < 0.5) {
        fpsDisplayAccum += rawDt;
        fpsDisplayFrames++;
        if (fpsDisplayAccum >= 0.5) {
            const fps = Math.round(fpsDisplayFrames / fpsDisplayAccum);
            if (fpsTextEl) fpsTextEl.innerText = `${fps} FPS`;
            fpsDisplayAccum = 0;
            fpsDisplayFrames = 0;
        }
    }

    if (player && !gamePaused && rawDt > 0 && rawDt < 0.25) {
        if (fpsAutoCheckCooldown > 0) {
            fpsAutoCheckCooldown -= rawDt;
        } else {
            fpsSampleAccum += rawDt;
            fpsSampleFrames++;
            if (fpsSampleAccum >= 2.5) {
                const avgFps = fpsSampleFrames / fpsSampleAccum;
                fpsSampleAccum = 0;
                fpsSampleFrames = 0;
                const currentQ = localStorage.getItem('bambocrash_graphics') || 'low';
                if (avgFps < 30 && currentQ !== 'low') {
                    const nextQ = currentQ === 'high' ? 'medium' : 'low';
                    applyGraphicsQuality(nextQ);
                    fpsAutoCheckCooldown = 5.0;
                    console.log(`[AutoGfx] Avg ${avgFps.toFixed(1)} FPS -> switched quality to ${nextQ}`);
                }
            }
        }
    }

    arena.update(dt, camera);
    powerups.update(dt);
    weather.update(dt, player, audio);
    worldProps.update(dt);

    // Pause key handling
    if (input.isPressed('KeyP')) {
        if (!input.keys['_pLock'] && player) {
            gamePaused = !gamePaused;
            input.keys['_pLock'] = true;
            document.getElementById('pause-menu').classList.toggle('hidden', !gamePaused);
        }
    } else {
        input.keys['_pLock'] = false;
    }

    // Menu live flyover preview + rotating 3D skin preview
    if (!player) {
        menuOrbitAngle += dt * 0.14;
        camera.position.set(
            Math.cos(menuOrbitAngle) * 145,
            46 + Math.sin(menuOrbitAngle * 1.5) * 10,
            Math.sin(menuOrbitAngle) * 145
        );
        camera.lookAt(0, 12, 0);
        if (skinPreview) skinPreview.update(dt);
        renderScene();
        return;
    }

    if (gamePaused) {
        renderScene();
        return;
    }

    const oldPos = player.mesh.position.clone();
    player.update(dt);
    window.localPlayerHealth = player.health;

    // World bounds
    const bounds = 235;
    if (Math.abs(player.mesh.position.x) > bounds) player.mesh.position.x = Math.sign(player.mesh.position.x) * bounds;
    if (Math.abs(player.mesh.position.z) > bounds) player.mesh.position.z = Math.sign(player.mesh.position.z) * bounds;
    if (player.mesh.position.y < -12) player.mesh.position.y = -12;
    if (player.mesh.position.y > 105) player.mesh.position.y = 105;

    // Wind tunnel check
    const wtDir = arena.checkWindTunnel(player.mesh.position);
    if (wtDir) {
        player.windBoostTime = 1.4;
        player.windDir.copy(wtDir);
        player.energy = Math.min(player.maxEnergy, player.energy + 22 * dt);
        if (windAudioCooldown <= 0) {
            audio.playWindTunnel();
            windAudioCooldown = 1.2;
        }
    }
    if (windAudioCooldown > 0) windAudioCooldown -= dt;

    // Breakable obstacles (fly through!)
    arena.checkBreakableHit(player.mesh.position, 3.2, (bPos, bColor) => {
        effects.spawnBreakDebris(bPos, bColor);
        audio.playBreak();
        player.energy = Math.min(player.maxEnergy, player.energy + 18);
        screenShakeTime = Math.max(screenShakeTime, 0.14);
    });

    // Swept normal-based tower, pillar, island & mountain collisions (no sticking or boost tunneling!)
    const hitInfo = arena.resolveSweptCollision(oldPos, player.mesh.position, player.velocity, 2.4, 0.30);
    if (hitInfo) {
        const impactSpd = hitInfo.impactSpeed;
        const now = performance.now() / 1000;
        const cooldownOk = (now - player.lastHit) > 0.85;

        // Visible obstacle cracks & chips where hit
        arena.spawnCrackMark(hitInfo.point, hitInfo.normal);

        if (impactSpd >= 58) {
            // HARD CRASH: spin out, smoke, broken pieces, big shake, HP damage, vibration, auto-stabilize <= 1.5s
            effects.spawnHitSparks(hitInfo.point, 0xffaa33, 18);
            effects.spawnBreakDebris(hitInfo.point, 0x7c6a58, 12);
            effects.spawnSmoke(hitInfo.point, 3, 1.8);
            screenShakeTime = Math.max(screenShakeTime, 0.42);
            screenShakePower = 0.95;
            if (cooldownOk) {
                player.lastHit = now;
                player.triggerCrashFeedback('hard');
                if (navigator.vibrate) navigator.vibrate([70, 35, 110]);
                if (player.shieldTime <= 0) {
                    const dmg = Math.min(24, Math.round(10 + (impactSpd - 58) * 0.25));
                    player.health -= dmg;
                    audio.playDamage();
                    triggerDamageFlash(0.45);
                    if (player.health <= 0) {
                        localDeaths++;
                        effects.spawnExplosion(player.mesh.position.clone(), 0xff5522, 30);
                        respawnPlayer();
                    }
                }
            }
        } else if (impactSpd >= 28) {
            // MEDIUM HIT: bounce, debris, wobble, 0.5s reduced control
            effects.spawnHitSparks(hitInfo.point, 0xff9922, 12);
            effects.spawnBreakDebris(hitInfo.point, 0x7c6a58, 6);
            screenShakeTime = Math.max(screenShakeTime, 0.20);
            screenShakePower = 0.48;
            if (cooldownOk) {
                player.lastHit = now;
                player.triggerCrashFeedback('medium');
                audio.playHit(hitInfo.point, camera);
                if (player.shieldTime <= 0) {
                    player.health -= 5;
                    triggerDamageFlash(0.2);
                    if (player.health <= 0) {
                        localDeaths++;
                        effects.spawnExplosion(player.mesh.position.clone(), 0xff5522, 30);
                        respawnPlayer();
                    }
                }
            }
        } else {
            // LIGHT TOUCH: sparks, scrape sound, tiny shake (no HP loss)
            effects.spawnHitSparks(hitInfo.point, 0xffe082, 6);
            screenShakeTime = Math.max(screenShakeTime, 0.08);
            screenShakePower = 0.16;
            if (cooldownOk) {
                player.lastHit = now;
                player.triggerCrashFeedback('light');
                audio.playHit(hitInfo.point, camera);
            }
        }
    }

    // Blade shield ramming damage against bots
    if (player.shieldTime > 0) {
        bots.bots.forEach(b => {
            if (b.active && b.mesh.position.distanceTo(player.mesh.position) < 9.5) {
                bots.damageBot(b, 45 * dt, socketManager?.username || 'You', effects, (k, v, p) => {
                    localKills++;
                    pushKillFeed(k, v, p);
                    refreshScoreboard();
                });
            }
        });
    }

    // Powerup pickups
    powerups.checkCollision(player.mesh, (type, pos) => {
        audio.playPickup(type);
        if (type === 'heal') {
            player.health = Math.min(player.maxHealth, player.health + 40);
            effects.spawnRing(pos, 0x33ff88, 1, 9, 0.35);
        } else if (type === 'energy') {
            player.energy = Math.min(player.maxEnergy, player.energy + 55);
            effects.spawnRing(pos, 0xffd740, 1, 9, 0.35);
        } else if (type === 'speed') {
            player.speedBuffTime = 4.0;
            effects.spawnRing(pos, 0x00f2fe, 1, 10, 0.35);
        }
    });

    // Networking: throttled send + smooth interpolated remote players
    if (socketManager) {
        socketManager.emitMovement(player);
        socketManager.updateRemotePlayers(dt, camera);
    }

    // AI Bots
    bots.update(dt, player, arena, projectiles, camera, effects);

    // Special Move input (E / Q / mobile SPECIAL)
    if (input.isPressed('KeyE') || input.isPressed('KeyQ') || input.mobileButtons.special) {
        activateSpecial();
        input.mobileButtons.special = false;
    }

    // Shooting input
    timeSinceLastShot += dt;
    if (roundActive && (input.isPressed('Enter') || input.mouseDown || input.mobileButtons.shoot) && timeSinceLastShot > player.config.fireRate) {
        let forward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.mesh.quaternion);

        // Light aim assist (slightly wider subtle cone on touch/mobile)
        const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
        let bestTarget = null;
        let bestAngle = isTouch ? 0.30 : 0.22;
        const forwardNormal = forward.clone().normalize();
        const tryAim = (targetPos) => {
            const dir = targetPos.clone().sub(player.mesh.position);
            const dist = dir.length();
            if (dist < 155 && dist > 6) {
                dir.normalize();
                const ang = forwardNormal.angleTo(dir);
                if (ang < bestAngle) {
                    bestAngle = ang;
                    bestTarget = dir;
                }
            }
        };
        if (socketManager) {
            Object.values(socketManager.otherPlayers).forEach(op => {
                if (!op.stealth) tryAim(op.mesh.position);
            });
        }
        bots.bots.forEach(b => {
            if (b.active) tryAim(b.mesh.position);
        });

        if (bestTarget) forward = bestTarget;
        const spawnPos = player.mesh.position.clone().addScaledVector(forward, 3.8);
        projectiles.shoot(spawnPos, forward, {
            owner: 'player',
            color: player.config.accentColor,
            damage: player.config.damage
        });
        audio.playShoot(player.skin);
        timeSinceLastShot = 0;
    }

    // Update projectiles & check hits
    projectiles.update(dt, effects);
    projectiles.projectiles.forEach(p => {
        if (!p.mesh.visible) return;

        // Breakable crate hits
        if (arena.checkBreakableHit(p.mesh.position, 2.0, (bPos, bColor) => {
            effects.spawnBreakDebris(bPos, bColor);
            audio.playBreak(bPos, camera);
            if (p.owner === 'player') {
                player.energy = Math.min(player.maxEnergy, player.energy + 12);
            }
        })) {
            p.mesh.visible = false;
            return;
        }

        // Destructible towers, bridges & rocks (synced per room via server!)
        const hitStruct = arena.findDestructibleAt(p.mesh.position, 1.8);
        if (hitStruct) {
            p.mesh.visible = false;
            effects.spawnHitSparks(p.mesh.position, 0xffcc66, 8);
            audio.playHit(p.mesh.position, camera);
            if (p.owner === 'player' && socketManager) {
                socketManager.socket.emit('structDamage', {
                    id: hitStruct.id,
                    damage: p.damage,
                    maxHp: hitStruct.maxHp
                });
            }
            return;
        }

        if (p.owner === 'player') {
            // Remote player hits
            if (socketManager) {
                Object.entries(socketManager.otherPlayers).forEach(([id, other]) => {
                    if (p.mesh.visible && p.mesh.position.distanceTo(other.mesh.position) < 5.2) {
                        p.mesh.visible = false;
                        socketManager.socket.emit('registeredHit', { victimId: id, damage: p.damage });
                        effects.spawnHitSparks(p.mesh.position, p.color, 12);
                        audio.playHit();
                    }
                });
            }
            // AI Bot hits
            bots.bots.forEach(b => {
                if (p.mesh.visible && b.active && p.mesh.position.distanceTo(b.mesh.position) < 5.4) {
                    p.mesh.visible = false;
                    audio.playHit();
                    bots.damageBot(b, p.damage, socketManager?.username || 'You', effects, (k, v, pos) => {
                        localKills++;
                        pushKillFeed(k, v, pos);
                        refreshScoreboard();
                    });
                }
            });
        } else {
            // Bot projectile hitting local player
            if (p.mesh.position.distanceTo(player.mesh.position) < 4.5) {
                p.mesh.visible = false;
                if (player.shieldTime > 0) {
                    effects.spawnHitSparks(p.mesh.position, 0x55ff88, 8);
                } else {
                    player.health -= p.damage;
                    audio.playDamage();
                    triggerDamageFlash(0.28);
                    effects.spawnHitSparks(p.mesh.position, 0xff2a85, 9);
                    if (player.health <= 0) {
                        localDeaths++;
                        if (bots.botScores[p.owner]) bots.botScores[p.owner].kills++;
                        pushKillFeed(p.ownerName || 'BOT', socketManager?.username || 'You', player.mesh.position.clone());
                        refreshScoreboard();
                        respawnPlayer();
                    }
                }
            }
        }
    });

    // Engine trails + Low-HP smoke & fire trail!
    trailAccum += dt;
    const speedMag = player.velocity.length();
    if (trailAccum > (player.isBoosting ? 0.025 : 0.055) && speedMag > 8) {
        trailAccum = 0;
        const backOffset = new THREE.Vector3(0, 0, 2.8).applyQuaternion(player.mesh.quaternion);
        const tailPos = player.mesh.position.clone().add(backOffset);
        effects.spawnTrail(
            tailPos,
            player.isBoosting ? 0xffd740 : player.config.trailColor,
            player.isBoosting ? 1.25 : 0.78
        );
        if (player.health / player.maxHealth < 0.45) {
            effects.spawnSmoke(tailPos, 1, 1.3);
            if (Math.random() < 0.55) {
                effects.spawnTrail(tailPos, 0xff4411, 1.0);
            }
        }
    }

    // Effects + speed lines
    const speedIntensity = Math.max(0, Math.min(1,
        (player.isBoosting ? 0.85 : 0) +
        (player.windBoostTime > 0 ? 1.0 : 0) +
        (speedMag > 62 ? (speedMag - 62) / 55 : 0)
    ));
    effects.update(dt, speedIntensity, player.windBoostTime > 0 ? '#00f2fe' : '#ffd740');

    // Camera follow with FOV boost warp
    if (input.mouseDelta.y !== 0) {
        const sens = input.settings?.sensitivity || 1.0;
        const inv = input.settings?.invertY ? -1 : 1;
        camPitch += input.mouseDelta.y * 0.0022 * sens * inv;
        camPitch = Math.max(-Math.PI / 3.2, Math.min(Math.PI / 3.2, camPitch));
        input.mouseDelta.y = 0;
    }

    // Speed-based FOV kick (smooth spring-damped warp up to 98° on boost/wind tunnel)
    const speedRatio = Math.max(0, Math.min(1, speedMag / Math.max(1, player.boostSpeed)));
    const desiredFov = player.windBoostTime > 0
        ? 98
        : player.isBoosting
            ? 88 + speedRatio * 7
            : 75 + speedRatio * 9;
    if (Math.abs(camera.fov - desiredFov) > 0.08) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, Math.min(1, 7.5 * dt));
        camera.updateProjectionMatrix();
    }

    const orbitRadius = player.isBoosting ? 17.5 : 15;
    const dy = Math.sin(camPitch) * orbitRadius;
    const dz = Math.cos(camPitch) * orbitRadius;

    const cameraOffset = new THREE.Vector3(0, dy + 4.6, dz).applyQuaternion(player.mesh.quaternion);
    const desiredCamPos = player.mesh.position.clone().add(cameraOffset);
    camera.position.lerp(desiredCamPos, Math.min(1, 14 * dt));

    const lookAhead = new THREE.Vector3(0, -dy * 0.45, -26).applyQuaternion(player.mesh.quaternion).add(player.mesh.position);
    lookAtTarget.lerp(lookAhead, Math.min(1, 14 * dt));
    camera.lookAt(lookAtTarget);

    if (screenShakeTime > 0) {
        screenShakeTime -= dt;
        camera.position.x += (Math.random() - 0.5) * screenShakePower;
        camera.position.y += (Math.random() - 0.5) * screenShakePower;
    }

    // HUD UPDATES (THRUST NEVER STUCK AT 0 WHEN FLYING)
    const displaySpeed = Math.max(Math.round(speedMag), Math.round(Math.abs(player.currentThrustInput) * player.speed));
    const thrustPct = Math.min(100, (displaySpeed / player.boostSpeed) * 100);
    if (speedText) speedText.innerText = `${displaySpeed}`;
    if (thrustBar) thrustBar.style.width = `${Math.max(4, thrustPct)}%`;

    const hpPct = Math.max(0, Math.round((player.health / player.maxHealth) * 100));
    if (healthText) healthText.innerText = `${hpPct}%`;
    if (healthBar) healthBar.style.width = `${hpPct}%`;

    const enPct = Math.max(0, Math.round((player.energy / player.maxEnergy) * 100));
    if (energyText) energyText.innerText = `${enPct}%`;
    if (energyBar) energyBar.style.width = `${enPct}%`;

    const sp = player.config.special;
    if (specialStatusEl) {
        if (player.specialCooldown > 0) {
            specialStatusEl.innerText = `${sp.short} ${player.specialCooldown.toFixed(1)}s`;
            specialStatusEl.style.color = '#999';
            if (btnSpecialMobile) btnSpecialMobile.classList.add('on-cooldown');
        } else if (player.energy < sp.cost) {
            specialStatusEl.innerText = `LOW EN (${sp.cost})`;
            specialStatusEl.style.color = '#ffaa44';
            if (btnSpecialMobile) btnSpecialMobile.classList.add('on-cooldown');
        } else {
            specialStatusEl.innerText = `${sp.name} [E]`;
            specialStatusEl.style.color = '#00f2fe';
            if (btnSpecialMobile) btnSpecialMobile.classList.remove('on-cooldown');
        }
    }

    // Leaderboard toggle
    if (input.isPressed('Tab') || scoreToggled) {
        scoreboard.classList.remove('hidden');
    } else {
        scoreboard.classList.add('hidden');
    }

    // Minimap update (~15Hz for great mobile FPS)
    minimapAccum += dt;
    if (minimapAccum > 0.066) {
        minimapAccum = 0;
        minimap.render(player, arena, socketManager ? socketManager.otherPlayers : {}, bots.bots, powerups.powerups);
    }

    renderScene(dt);
}

animate();
