export const SKIN_CONFIGS = {
    drone: {
        id: 'drone',
        name: 'DRONE',
        archetype: 'Balanced',
        speed: 48,
        boostSpeed: 88,
        turnSpeed: 2.3,
        accel: 7.5,
        maxHealth: 100,
        fireRate: 0.14,
        damage: 20,
        accentColor: 0x00f2fe,
        trailColor: 0x00f2fe,
        special: {
            id: 'emp',
            name: 'EMP BLAST',
            short: 'EMP',
            cost: 45,
            cooldown: 6.0,
            radius: 46,
            damage: 28,
            color: 0x00f2fe
        },
        stats: { speed: 68, agility: 72, armor: 75 }
    },
    bamboo: {
        id: 'bamboo',
        name: 'BAMBOO COPTER',
        archetype: 'Agile',
        speed: 50,
        boostSpeed: 92,
        turnSpeed: 3.1,
        accel: 9.5,
        maxHealth: 95,
        fireRate: 0.13,
        damage: 18,
        accentColor: 0x55ff88,
        trailColor: 0xffd75e,
        special: {
            id: 'shield',
            name: 'BLADE SHIELD',
            short: 'SHLD',
            cost: 40,
            cooldown: 7.0,
            duration: 4.0,
            radius: 9,
            damage: 22,
            color: 0x55ff88
        },
        stats: { speed: 74, agility: 98, armor: 65 }
    },
    bat: {
        id: 'bat',
        name: 'ROYAL BAT',
        archetype: 'Stealth',
        speed: 52,
        boostSpeed: 96,
        turnSpeed: 2.75,
        accel: 8.2,
        maxHealth: 90,
        fireRate: 0.14,
        damage: 20,
        accentColor: 0xc055ff,
        trailColor: 0xc055ff,
        special: {
            id: 'screech',
            name: 'SONIC SCREECH',
            short: 'SONIC',
            cost: 40,
            cooldown: 6.5,
            duration: 3.5,
            range: 65,
            damage: 26,
            color: 0xc055ff
        },
        stats: { speed: 80, agility: 84, armor: 60 }
    },
    jet: {
        id: 'jet',
        name: 'FIGHTER JET',
        archetype: 'Fastest',
        speed: 62,
        boostSpeed: 112,
        turnSpeed: 2.15,
        accel: 6.8,
        maxHealth: 110,
        fireRate: 0.16,
        damage: 22,
        accentColor: 0xffaa33,
        trailColor: 0xff5522,
        special: {
            id: 'missiles',
            name: 'HOMING MISSILES',
            short: 'MSL',
            cost: 50,
            cooldown: 7.0,
            damage: 32,
            count: 2,
            color: 0xff5522
        },
        stats: { speed: 98, agility: 64, armor: 82 }
    }
};

export function getSkinConfig(skinId) {
    return SKIN_CONFIGS[skinId] || SKIN_CONFIGS.drone;
}
