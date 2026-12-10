// Every tunable number lives here.
export const CFG = {
  world: { size: 70, trees: 46, bushes: 14, creatures: 9 },
  player: { speed: 6.2, radius: 0.5, creepFrac: 0.55 }, // below creepFrac of full speed = creeping
  berry: { start: 3, perBush: 2, regrow: 22, pickRadius: 1.6, throwRange: 7, max: 12 },
  creature: {
    wanderSpeed: 1.3, fleeSpeed: 6.4, eatSpeed: 2.6,
    noticeRadius: 6.5,      // running inside this scares shy ones
    smellRadius: 9,         // will walk to a berry within this
    eatTime: 1.4,
    trustDecay: 0.012,      // per second when player is far
    farRadius: 16,
    catchRadius: 6, followDist: 3.2,
    respawn: 14,
  },
  // personality -> trust per berry, and whether running scares it
  personality: {
    shy:     { trust: 0.26, skittish: 1.0, scareLoss: 0.25 },
    curious: { trust: 0.36, skittish: 0.5, scareLoss: 0.12 },
    bold:    { trust: 0.52, skittish: 0.0, scareLoss: 0.0 },
  },
  families: {
    elemental: { species: ['Emberpup', 'Tidewisp', 'Stormkit', 'Pebblorn'], hue: [0.03, 0.55, 0.14, 0.09] },
    critter:   { species: ['Mopfox', 'Bumblehare', 'Quillduck'], hue: [0.07, 0.12, 0.47] },
    alien:     { species: ['Glorp', 'Zenyth', 'Oculon'], hue: [0.78, 0.5, 0.88] },
    fungus:    { species: ['Sporeling', 'Capkin', 'Mycel'], hue: [0.0, 0.1, 0.33] },
  },
  pen: { radius: 7.5, active: 14, selectTime: 10, hut: { x: 4.8, z: -4.6 }, followMax: 3, walkSpeed: 1.4, chaseSpeed: 3.6, followGap: 1.7 },
  camera: { height: 17, back: 11, fov: 46 },
  fx: { maxParticles: 420, maxSprites: 36, motes: 46, moteBox: 34, butterflies: 5, clouds: 3, cloudShade: 0.16, grass: 1100, flowers: 150, rocks: 26, reduced: 0.35 },
  perf: { frames: 150, slowMs: 22 },   // median frame time above this = phone is struggling
  toastTime: 3.2,
  cardRepeatMs: 1800,   // ignore the same real card read again within this time
};
