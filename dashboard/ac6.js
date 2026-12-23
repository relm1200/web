/* ac6.js: "All about Armored Core VI", a gamer's guide on the Watch & Play page.
   Text is written in our own words and every diagram is an original SVG: no game art or logos.
   Default controls: Fextralife AC6 wiki (PC key bindings read from the in-game Key Bindings screen).
   Part and arm-weapon numbers: armoredcore6.wikidot.com community tables (CC BY-SA 3.0).
   Melee weapons, back weapons and shields: armoredcore.fandom.com part pages at patch 1.09 (CC BY-SA 3.0).
   Balance patches (latest 1.09) may have moved some numbers: the in-game Assembly screen is the final word. */

const AC6_TABS = [['overview', 'Overview'], ['controls', 'Controls'], ['moves', 'Moves'], ['build', 'Build planner'], ['specs', 'Parts & weapons']];
const AC6_SRC = 'https://armoredcore6.wikidot.com/';
const AC6_KEY = 'secondbrain.ac6Build';

/* ---------------- Controls (defaults; every platform can remap in Settings) ---------------- */
// [id, action, PC, PlayStation, Xbox]
const AC6_CONTROLS = [
  ['move', 'Move', 'W A S D', 'Left stick', 'Left stick'],
  ['camera', 'Camera / aim', 'Mouse', 'Right stick', 'Right stick'],
  ['boost', 'Boost', 'Tab', '○', 'B'],
  ['qb', 'Quick Boost', 'Shift', '□', 'X'],
  ['jump', 'Jump / ascend', 'Space', '✕', 'A'],
  ['ab', 'Assault Boost', 'Ctrl', 'L3 (press left stick)', 'LS (press left stick)'],
  ['lhand', 'Left-hand weapon', 'Left mouse', 'L2', 'LT'],
  ['rhand', 'Right-hand weapon', 'Right mouse', 'R2', 'RT'],
  ['lback', 'Left-shoulder weapon', 'Q', 'L1', 'LB'],
  ['rback', 'Right-shoulder weapon', 'E', 'R1', 'RB'],
  ['lock', 'Target Assist (lock on)', 'Middle mouse (wheel click)', 'R3 (press right stick)', 'RS (press right stick)'],
  ['shift', 'Shift Control (swap weapon bays)', 'R', '△', 'Y'],
  ['access', 'Access (interact)', 'F', '△', 'Y'],
  ['repair', 'Repair Kit', 'C', 'D-pad ↑', 'D-pad ↑'],
  ['scan', 'Scan', 'V', 'D-pad ↓', 'D-pad ↓'],
  ['purge', 'Purge weapon', 'P', 'D-pad ←', 'D-pad ←'],
  ['option', 'Option (L) / (R)', '← / → arrow keys', 'D-pad ← / →', 'D-pad ← / →'],
  ['core', 'Core Expansion', 'Ctrl + R *', 'L3 + △', 'LS + Y'],
  ['menu', 'System / pause menu', 'Esc *', 'Options', 'Menu ≡']
];
const AC6_PADS = [['pc', 'PC (keyboard & mouse)'], ['ps', 'PlayStation'], ['xbox', 'Xbox']];
const AC6_PAD_COL = { pc: 2, ps: 3, xbox: 4 };
function ac6Input(id, pad = ac6Pad) { const r = AC6_CONTROLS.find((c) => c[0] === id); return r ? r[AC6_PAD_COL[pad]].replace(' *', '') : ''; }

/* ---------------- Moves and mechanics (our own words) ---------------- */
// [title, glyph, control ids (shown in the chosen platform), text]
const AC6_MOVES = [
  ['Boost', '»', ['boost'], 'Tap to switch from walking to fast skating along the ground. Boosters list no EN cost for this, so skating is close to free: what drains EN is flying upward, Quick Boosts, Assault Boost and boosted melee lunges.'],
  ['Quick Boost', '⇆', ['qb'], 'A sharp sideways burst: your main dodge. Each one costs EN and has a short reload. If your AC weighs more than the booster\u2019s "QB reload ideal weight", the reload gets slower, which is why heavy builds dodge less often.'],
  ['Assault Boost', '➤', ['ab'], 'A rocket charge straight at the target. Great for closing distance and chasing, and you can still fire while charging. Costs EN for as long as it runs (the booster\u2019s AB EN consumption).'],
  ['Jump and fly', '⤒', ['jump'], 'Tap to jump, hold to rise on your boosters until EN runs low. Reverse-joint legs jump roughly three times farther than bipedal legs; tanks can\u2019t jump at all.'],
  ['Lock on vs manual aim', '◎', ['lock'], 'Target Assist locks the camera onto an enemy, so you can focus on dodging. Your FCS then decides how well shots lead the target at close, medium and long range. Manual aim (lock off) is often better in PvP against fast ACs.'],
  ['Stagger (ACS overload)', '⚡', [], 'Every hit adds impact to the target\u2019s ACS gauge. Fill it and they stagger for a few seconds, taking far more damage: a weapon\u2019s "direct hit adjustment" is that bonus (220 means 220% damage on a staggered target). Build impact with shotguns, bazookas and missiles, then cash in with your hardest hitter.'],
  ['Charge shots', '◉', ['rhand'], 'Hold the trigger on weapons that support it (most laser, plasma and linear weapons, plus some kinetic ones) for a stronger shot or burst. Energy weapons heat up and cool down instead of reloading; kinetic and explosive weapons reload.'],
  ['Melee', '⚔', ['lhand'], 'Melee weapons go in the left arm. The AC lunges at a locked target using the booster\u2019s melee thrust. Arms with higher melee specialization hit harder (each point away from 100 is about \u00b10.5% damage).'],
  ['Repair Kit', '✚', ['repair'], 'Restores a chunk of AP. You get a small fixed number per sortie (three in standard missions), so heal after a fight, not in the middle of a stagger window.'],
  ['Scan', '⌖', ['scan'], 'Pings the area so enemies and items show through walls for a few seconds. Head parts set the scan distance and how long the marks last.'],
  ['Core Expansion', '✺', ['core'], 'A once-per-sortie special unlocked through OS Tuning: Assault Armor (a pulse blast around you), Pulse Armor (a pulse shield on your AC), Pulse Protection (a pulse barrier you deploy) or Terminal Armor (a last stand that heavily cuts incoming damage).'],
  ['Weapon bays and purge', '⇅', ['shift', 'purge'], 'OS Tuning can let a shoulder slot carry a spare arm weapon: Shift Control swaps it into your hand. Purge drops a weapon, for example an empty launcher, to shed its weight mid-fight.']
];

/* ---------------- Part and weapon data (armoredcore6.wikidot.com, CC BY-SA 3.0) ---------------- */
const AC6_WEAPONS = {
  name: 'Arm weapons',
  cols: [['type', 'Type'], ['maker', 'Maker'], ['atk', 'Attack'], ['imp', 'Impact'], ['acc', 'Acc. impact'], ['blast', 'Blast radius'], ['heat', 'Heat build-up'], ['dha', 'Direct hit adj. %'], ['rec', 'Recoil'], ['range', 'Eff. range'], ['rof', 'Rapid fire'], ['rounds', 'Rounds'], ['reload', 'Reload s'], ['cool', 'Cooling'], ['cost', 'Ammo cost'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['VVC-760PR', 'Plasma rifle', 'VCPL', 936, 384, 248, 30, 245, 125, 15, 430, 0.7, 90, null, 254, 360, 3330, 490],
    ['44-141 JVLN ALPHA', 'Detonating bazooka', 'ALLMIND', 1375, 1390, 905, 15, null, 220, 80, 760, null, 44, 4.3, null, 750, 5920, 299],
    ['DF-BA-06 XUAN-GE', 'Bazooka', 'Dafeng', 895, 980, 765, 15, null, 185, 90, 740, null, 78, 3.4, null, 450, 5480, 240],
    ['DF-GA-08 HU-BEN', 'Gatling gun', 'Dafeng', 25, 25, 11, null, 9, 215, 5, 226, 20, 1300, null, 220, 30, 5800, 425],
    ['DF-GR-07 GOU-CHEN', 'Grenade launcher', 'Dafeng', 1450, 1197, 906, 70, null, 140, 100, 625, null, 40, 5.9, null, 1200, 4841, 308],
    ['HG-003 COQUILLETT', 'Handgun', 'Balam', 166, 235, 149, null, null, 125, 32, 167, 2.5, 196, 2.1, null, 100, 1200, 122],
    ['HI-16: GU-Q1', 'Pulse gun', 'Takigawa', 38, 11, 6, null, 35, 140, 5, 250, 20, 560, null, 623, 30, 2110, 368],
    ['IRIDIUM', 'Grenade launcher', 'Melinite', 1090, 991, 845, 60, null, 140, 88, 245, null, 32, 3.8, null, 800, 2020, 290],
    ['LR-036 CURTIS', 'Linear rifle', 'Balam', 142, 135, 52, null, null, 220, 24, 337, 2.5, 420, 2.2, 155, 100, 4150, 289],
    ['MA-E-210 ETSUJIN', 'Burst machine gun', 'BAWS', '45×4', '44×4', '20×4', null, null, 195, 3, 236, 8.1, 700, 1.5, null, 30, 2810, 98],
    ['MA-J-200 RANSETSU-RF', 'Burst rifle', 'BAWS', 224, 245, 91, null, null, 220, 12, 321, 1.5, 375, 1.8, null, 100, 4210, 158],
    ['MA-T-222 KYORAI', 'Napalm bomb launcher', 'BAWS', '383×3', '149×3', '80×3', 20, null, 170, 50, null, null, 90, 2.3, null, 200, 2890, 60],
    ['MG-014 LUDLOW', 'Machine gun', 'Balam', 42, 41, 19, null, null, 195, 4, 249, 10, 720, 1.5, null, 20, 2450, 82],
    ['RF-024 TURNER', 'Assault rifle', 'Balam', 105, 65, 28, null, null, 185, 13, 308, 3.4, 540, 2.2, null, 40, 3560, 102],
    ['RF-025 SCUDDER', 'Assault rifle', 'Balam', 135, 82, 39, null, null, 185, 15, 317, 2.9, 450, 2.4, null, 50, 3830, 153],
    ['SG-026 HALDEMAN', 'Shotgun', 'Balam', 576, 360, 280, null, null, 190, 90, 169, null, 66, 1.3, null, 200, 3660, 185],
    ['VP-66LH', 'Laser handgun', 'Arquebus', 175, 95, 39, null, 90, 140, 17, 247, 2.5, 380, null, 315, null, 2800, 395],
    ['VP-66LR', 'Laser rifle', 'Arquebus', 261, 135, 59, null, 160, 140, 18, 263, 1.7, 280, null, 413, 150, 3560, 480],
    ['VP-66LS', 'Laser shotgun', 'Arquebus', 560, 304, 88, null, 190, 145, 20, 259, 0.8, 60, null, 263, 300, 3540, 510]
  ]
};
const AC6_HEADS = {
  name: 'Heads',
  cols: [['maker', 'Maker'], ['ap', 'AP'], ['kin', 'Anti-kinetic'], ['nrg', 'Anti-energy'], ['exp', 'Anti-explosive'], ['stab', 'Attitude stability'], ['sys', 'System recovery'], ['scan', 'Scan distance'], ['scant', 'Scan duration s'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['LAMMERGEIER/44F', 'Schneider', 300, 130, 153, 130, 305, 121, 360, 6.6, 1050, 220],
    ['IB-C03H: HAL 826', 'RaD Institute', 930, 169, 182, 180, 470, 125, 600, 16.8, 3760, 215],
    ['20-082 MIND BETA', 'ALLMIND', 520, 158, 164, 150, 536, 96, 540, 12, 3460, 128],
    ['20-081 MIND ALPHA', 'ALLMIND', 820, 178, 186, 173, 462, 109, 430, 6, 3350, 142],
    ['HC-2000/BC SHADE EYE', 'RaD', 770, 174, 167, 181, 472, 127, 450, 10.8, 3090, 163],
    ['VE-44A', 'Arquebus ADD', 1060, 179, 188, 178, 423, 138, 490, 12.6, 3640, 182],
    ['VE-44B', 'Arquebus ADD', 1040, 167, 181, 166, 450, 154, 700, 18, 4320, 265],
    ['VP-44D', 'Arquebus', 880, 150, 183, 172, 496, 100, 530, 14.4, 3260, 177],
    ['VP-44S', 'Arquebus', 850, 170, 172, 168, 432, 136, 520, 7.2, 3080, 148],
    ['HD-033M VERRILL', 'Balam', 1080, 188, 185, 185, 469, 112, 510, 7.8, 3830, 240],
    ['HD-012 MELANDER C3', 'Balam', 1070, 175, 177, 169, 436, 115, 580, 12, 3300, 165],
    ['HD-011 MELANDER', 'Balam', 1010, 173, 168, 170, 430, 124, 380, 4.8, 3160, 135],
    ['AH-J-124/RC JAILBREAK', 'BAWS', 1000, 181, 159, 182, 302, 60, 400, 6, 4250, 95],
    ['AH-J-124 BASHO', 'BAWS', 1250, 191, 169, 192, 394, 90, 390, 14.4, 4600, 95],
    ['HS-5000 APPETIZER', 'RaD', 950, 176, 180, 176, 418, 98, 610, 6, 3000, 103],
    ['HC-3000 WRECKER', 'RaD', 1130, 200, 170, 187, 378, 93, 370, 3, 3800, 102],
    ['HC-2000 FINDER EYE', 'RaD', 660, 157, 142, 153, 396, 102, 340, 4.2, 2670, 125],
    ['IA-C01H: EPHEMERA', 'RaD Institute', 990, 160, 189, 186, 480, 132, 550, 4.8, 4330, 233],
    ['EL-PH-00 ALBA', 'Elcano', 600, 171, 171, 171, 465, 129, 500, 3.6, 2800, 205],
    ['EL-TH-10 FIRMEZA', 'Elcano', 620, 156, 158, 154, 421, 104, 440, 15, 2570, 134],
    ['NACHTREIHER/44E', 'Schneider', 590, 153, 155, 152, 463, 107, 420, 13.2, 2320, 210],
    ['KASUAR/44Z', 'Schneider', 480, 149, 157, 151, 498, 108, 620, 5.4, 2590, 254],
    ['DF-HD-08 TIAN-QIANG', 'Dafeng', 420, 142, 140, 184, 267, 79, 300, 7, 1230, 88]
  ]
};
const AC6_CORES = {
  name: 'Cores',
  cols: [['maker', 'Maker'], ['ap', 'AP'], ['kin', 'Anti-kinetic'], ['nrg', 'Anti-energy'], ['exp', 'Anti-explosive'], ['stab', 'Attitude stability'], ['beff', 'Booster efficiency adj.'], ['gout', 'Generator output adj.'], ['gsup', 'Generator supply adj.'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['07-061 MIND ALPHA', 'ALLMIND', 3520, 440, 455, 445, 455, 95, 112, 104, 16510, 364],
    ['VP-40S', 'Arquebus', 3160, 427, 436, 389, 446, 102, 111, 102, 15030, 337],
    ['VE-40A', 'Arquebus ADD', 4320, 447, 495, 458, 521, 81, 122, 95, 21100, 432],
    ['BD-011 MELANDER', 'Balam', 3680, 438, 380, 429, 474, 98, 105, 97, 15800, 304],
    ['BD-012 MELANDER C3', 'Balam', 3010, 425, 377, 428, 433, 107, 102, 106, 14050, 322],
    ['AC-J-120 BASHO', 'BAWS', 3840, 435, 398, 460, 502, 119, 85, 94, 16100, 300],
    ['AC-J-120/RC JAILBREAK', 'BAWS', 2400, 405, 368, 420, 403, 119, 83, 94, 12350, 300],
    ['DF-BD-08 TIAN-QIANG', 'Dafeng', 4100, 473, 438, 478, 629, 76, 114, 70, 20650, 388],
    ['EL-TC-10 FIRMEZA', 'Elcano', 2650, 384, 360, 375, 410, 111, 109, 89, 10890, 351],
    ['EL-PC-00 ALBA', 'Elcano', 2850, 370, 370, 370, 368, 115, 101, 105, 12000, 315],
    ['CC-2000 ORBITER', 'RaD', 2780, 393, 366, 374, 407, 100, 103, 93, 12650, 267],
    ['CC-3000 WRECKER', 'RaD', 3940, 468, 434, 461, 532, 80, 96, 100, 19000, 310],
    ['CS-5000 MAIN DISH', 'RaD', 3890, 476, 489, 469, 641, 79, 97, 112, 23600, 413],
    ['IA-C01C: EPHEMERA', 'RaD Institute', 3110, 335, 382, 250, 353, 101, 126, 96, 13200, 412],
    ['IB-C03C: HAL 826', 'RaD Institute', 3670, 451, 469, 463, 385, 96, 120, 108, 18520, 366],
    ['NACHTREIHER/40E', 'Schneider', 2630, 349, 359, 331, 366, 126, 91, 109, 9820, 330],
    ['LAMMERGEIER/40F', 'Schneider', 2470, 330, 390, 337, 354, 87, 117, 110, 9700, 341]
  ]
};
const AC6_ARMS = {
  name: 'Arms',
  cols: [['maker', 'Maker'], ['ap', 'AP'], ['kin', 'Anti-kinetic'], ['nrg', 'Anti-energy'], ['exp', 'Anti-explosive'], ['aload', 'Arms load limit'], ['rc', 'Recoil control'], ['fs', 'Firearm spec.'], ['ms', 'Melee spec.'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['EL-PA-00 ALBA', 'Elcano', 1750, 205, 205, 205, 11350, 101, 140, 91, 9810, 315],
    ['IB-C03A: HAL 826', 'RaD Institute', 2210, 225, 248, 236, 14000, 125, 123, 114, 14160, 300],
    ['LAMMERGEIER/46F', 'Schneider', 1590, 189, 246, 180, 11970, 134, 87, 115, 9700, 328],
    ['VP-46D', 'Arquebus', 1620, 196, 230, 190, 11800, 105, 133, 139, 10990, 248],
    ['IA-C01A: EPHEMERA', 'RaD Institute', 2380, 219, 263, 256, 12680, 108, 104, 106, 12700, 312],
    ['AS-5000 SALAD', 'RaD', 2600, 258, 271, 255, 18700, 140, 88, 131, 20940, 324],
    ['AA-J-123/RC JAILBREAK', 'BAWS', 1000, 180, 190, 215, 10520, 45, 45, 112, 8480, 210],
    ['VE-46A', 'Arquebus ADD', 2660, 262, 270, 257, 21300, 170, 80, 98, 22210, 380],
    ['VP-46S', 'Arquebus', 2240, 231, 252, 218, 14520, 116, 102, 138, 14020, 278],
    ['NACHTREIHER/46E', 'Schneider', 1860, 204, 213, 195, 12730, 87, 160, 95, 11420, 290],
    ['EL-TA-10 FIRMEZA', 'Elcano', 1900, 210, 214, 187, 13540, 111, 122, 120, 11220, 270],
    ['DF-AR-09 TIAN-LAO', 'Dafeng', 2970, 305, 251, 277, 17200, 145, 76, 81, 26740, 266],
    ['DF-AR-08 TIAN-QIANG', 'Dafeng', 2480, 260, 250, 251, 19500, 155, 92, 94, 20020, 295],
    ['AR-012 MELANDER C3', 'Balam', 2010, 239, 212, 233, 12000, 102, 135, 110, 12000, 232],
    ['AR-011 MELANDER', 'Balam', 2260, 247, 217, 234, 15100, 128, 100, 124, 13650, 265],
    ['AC-3000 WRECKER', 'RaD', 2030, 232, 170, 237, 15800, 232, 26, 72, 14150, 220],
    ['AC-2000 TOOL ARM', 'RaD', 1990, 207, 204, 209, 13300, 110, 96, 100, 11300, 216],
    ['AA-J-123 BASHO', 'BAWS', 2430, 208, 191, 225, 10520, 66, 53, 158, 10480, 210],
    ['04-101 MIND ALPHA', 'ALLMIND', 2300, 245, 260, 246, 15550, 142, 103, 88, 16960, 358]
  ]
};
const AC6_LEGS = {
  name: 'Legs',
  cols: [['type', 'Type'], ['maker', 'Maker'], ['ap', 'AP'], ['kin', 'Anti-kinetic'], ['nrg', 'Anti-energy'], ['exp', 'Anti-explosive'], ['stab', 'Attitude stability'], ['load', 'Load limit'], ['jd', 'Jump distance'], ['jh', 'Jump height'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['DF-LG-08 TIAN-QIANG', 'Bipedal', 'Dafeng', 5300, 414, 382, 395, 925, 82600, 90, 20, 26950, 400],
    ['2C-2000 CRAWLER', 'Bipedal', 'RaD', 3650, 326, 322, 337, 799, 53700, 100, 27, 16300, 280],
    ['2C-3000 WRECKER', 'Bipedal', 'RaD', 5220, 350, 312, 383, 1003, 68900, 86, 17, 23230, 680],
    ['EL-TL-10 FIRMEZA', 'Bipedal', 'Elcano', 3600, 328, 266, 270, 737, 52100, 155, 31, 11200, 378],
    ['LG-012 MELANDER C3', 'Bipedal', 'Balam', 3980, 363, 339, 357, 835, 55440, 138, 30, 16520, 355],
    ['NACHTREIHER/42E', 'Bipedal', 'Schneider', 3360, 295, 330, 298, 662, 48650, 228, 52, 14030, 462],
    ['2S-5000 DESSERT', 'Bipedal', 'RaD', 5290, 396, 392, 369, 997, 77100, 80, 19, 27180, 420],
    ['LG-011 MELANDER', 'Bipedal', 'Balam', 4300, 369, 340, 361, 843, 60520, 107, 28, 17960, 365],
    ['VP-422', 'Bipedal', 'Arquebus', 4090, 352, 379, 334, 830, 58620, 112, 29, 17170, 387],
    ['AL-J-121 BASHO', 'Bipedal', 'BAWS', 4240, 362, 325, 398, 824, 62600, 152, 29, 19720, 300],
    ['VE-42A', 'Bipedal', 'Arquebus ADD', 5700, 380, 421, 387, 977, 85700, 56, 14, 31580, 465],
    ['06-041 MIND ALPHA', 'Bipedal', 'ALLMIND', 4560, 370, 390, 356, 894, 63810, 103, 25, 20810, 412],
    ['IA-C01L: EPHEMERA', 'Bipedal', 'RaD Institute', 3800, 297, 352, 352, 805, 55050, 144, 30, 15200, 398],
    ['AL-J-121/RC JAILBREAK', 'Bipedal', 'BAWS', 2000, 351, 315, 388, 658, 62600, 132, 25, 18560, 300],
    ['IB-C03L: HAL 826', 'Bipedal', 'RaD Institute', 4120, 359, 380, 351, 906, 64900, 115, 31, 20590, 385],
    ['EL-PL-00 ALBA', 'Bipedal', 'Elcano', 3850, 316, 316, 316, 809, 50100, 130, 37, 13150, 360],
    ['KASUAR/42Z', 'Reverse joint', 'Schneider', 3580, 293, 328, 290, 686, 49280, 386, 80, 16510, 388],
    ['RC-2000 SPRING CHICKEN', 'Reverse joint', 'RaD', 4410, 406, 354, 380, 801, 70360, 317, 70, 25340, 402],
    ['06-042 MIND BETA', 'Reverse joint', 'ALLMIND', 4020, 340, 360, 364, 788, 61600, 334, 60, 19750, 426],
    ['VP-424', 'Tetrapod', 'Arquebus', 4100, 366, 384, 386, 1366, 69800, 103, 18, 31600, 760],
    ['LG-033M VERRILL', 'Tetrapod', 'Balam', 5250, 402, 357, 372, 1413, 76200, 82, 15, 36200, 675],
    ['LAMMERGEIER/42F', 'Tetrapod', 'Schneider', 3560, 300, 360, 295, 980, 52460, 53, 42, 22430, 790],
    ['LG-022T BORNEMISSZA', 'Tank', 'Balam', 9240, 440, 336, 399, 1500, 100300, null, null, 49800, 455],
    ['EL-TL-11 FORTALEZA', 'Tank', 'Elcano', 5100, 345, 311, 314, 822, 69300, null, null, 24650, 620],
    ['VE-42B', 'Tank', 'Arquebus ADD', 8600, 379, 460, 406, 924, 91000, null, null, 46600, 824]
  ]
};
const AC6_BOOSTERS = {
  name: 'Boosters',
  cols: [['maker', 'Maker'], ['thr', 'Thrust'], ['up', 'Upward thrust'], ['upen', 'Upward EN use'], ['qb', 'QB thrust'], ['qbd', 'QB jet duration s'], ['qben', 'QB EN use'], ['qbr', 'QB reload s'], ['qbw', 'QB reload ideal weight'], ['ab', 'AB thrust'], ['aben', 'AB EN use'], ['mel', 'Melee thrust'], ['melen', 'Melee EN use'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['IB-C03B: NGI 001', 'RaD Institute', 6467, 6001, 750, 22200, 0.43, 740, 0.63, 90200, 8835, 405, 10535, 558, 1930, 342],
    ['BC-0200 GRIDWALKER', 'RaD', 6401, 6334, 660, 19000, 0.33, 660, 0.7, 60900, 8585, 387, 12535, 520, 2010, 244],
    ['BC-0600 12345', 'RaD', 5801, 5200, 800, 18900, 0.54, 520, 0.8, 97000, 8635, 372, 8118, 496, 1360, 180],
    ['BC-0400 MULE', 'RaD', 5417, 4767, 405, 17500, 0.46, 670, 0.58, 80000, 7584, 381, 7018, 390, 970, 200],
    ['BST-G2/P06SPD', 'Furlong', 6801, 5217, 672, 18600, 0.36, 700, 0.5, 76000, 8685, 381, 11585, 507, 1420, 390],
    ['IA-C01B: GILLS', 'RaD Institute', 6534, 5334, 580, 18850, 0.28, 620, 0.3, 68300, 8701, 391, 6184, 630, 1590, 400],
    ['BUERZEL/21D', 'Schneider', 6167, 4834, 710, 18050, 0.26, 630, 0.91, 100600, 9301, 378, 10402, 588, 2240, 480],
    ['BST-G2/P04', 'Furlong', 6001, 5400, 650, 20600, 0.38, 560, 0.56, 82000, 8501, 353, 9668, 470, 1710, 250],
    ['FLUEGEL/21Z', 'Schneider', 6251, 5634, 680, 20000, 0.4, 600, 0.5, 73800, 8668, 398, 13002, 485, 1980, 282],
    ['ALULA/21E', 'Schneider', 6668, 5067, 760, 21650, 0.3, 690, 0.35, 62400, 9085, 435, 10868, 575, 1900, 410],
    ['BST-G1/P10', 'Furlong', 5734, 5084, 630, 17600, 0.39, 480, 0.6, 65200, 8735, 377, 8218, 529, 1300, 130],
    ['AB-J-137 KIKAKU', 'BAWS', 5667, 4917, 656, 19150, 0.31, 550, 0.55, 75800, 8218, 320, 14019, 425, 1820, 266]
  ]
};
// Tank legs carry their own boosters (no booster slot); no separate weight or EN load
const AC6_TANK_BOOST = {
  'LG-022T BORNEMISSZA': { qbw: 100300 },
  'EL-TL-11 FORTALEZA': { qbw: 69300 },
  'VE-42B': { qbw: 91000 }
};
const AC6_FCS = {
  name: 'FCS',
  cols: [['maker', 'Maker'], ['close', 'Close-range assist'], ['mid', 'Medium-range assist'], ['long', 'Long-range assist'], ['ml', 'Missile lock corr.'], ['mlt', 'Multi-lock corr.'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ['VE-21A', 'Arquebus ADD', 45, 72, 92, 65, 79, 85, 364],
    ['VE-21B', 'Arquebus ADD', 15, 85, 90, 97, 70, 160, 388],
    ['FC-008 TALBOT', 'Balam', 65, 57, 32, 103, 62, 140, 312],
    ['FC-006 ABBOT', 'Balam', 74, 38, 5, 74, 46, 90, 266],
    ['FCS-G2/P12SML', 'Furlong', 28, 52, 30, 118, 120, 130, 278],
    ['FCS-G1/P01', 'Furlong', 38, 27, 20, 79, 40, 80, 198],
    ['FCS-G2/P05', 'Furlong', 43, 80, 26, 105, 60, 100, 232],
    ['FCS-G2/P10SLT', 'Furlong', 31, 41, 29, 128, 90, 120, 209],
    ['IA-C01F: OCELLUS', 'RaD Institute', 81, 12, 3, 45, 50, 130, 292],
    ['IB-C03F: WLT 001', 'RaD Institute', 58, 77, 54, 102, 66, 150, 486]
  ]
};
const AC6_GENS = {
  name: 'Generators',
  cols: [['maker', 'Maker'], ['cap', 'EN capacity'], ['rch', 'EN recharge'], ['sup', 'Supply recovery'], ['post', 'Post-recovery EN'], ['efs', 'Energy firearm spec.'], ['w', 'Weight'], ['out', 'EN output']],
  rows: [
    ['VP-20D', 'Arquebus', 3720, 714, 384, 1400, 108, 11030, 4430],
    ['VP-20C', 'Arquebus', 2870, 980, 454, 1230, 100, 5320, 3670],
    ['VP-20S', 'Arquebus', 2620, 892, 434, 1200, 94, 3800, 3200],
    ['VE-20A', 'Arquebus ADD', 2570, 787, 416, 600, 120, 3590, 3120],
    ['VE-20B', 'Arquebus ADD', 3300, 763, 392, 800, 150, 5860, 2890],
    ['VE-20C', 'Arquebus ADD', 3690, 555, 377, 720, 128, 10130, 4090],
    ['AG-E-013 YABA', 'BAWS', 3060, 1086, 555, 1000, 95, 5080, 3000],
    ['AG-J-098 JOSO', 'BAWS', 2300, 769, 500, 400, 72, 3420, 2600],
    ['AG-T-005 HOKUSHI', 'BAWS', 3420, 1052, 370, 850, 90, 7080, 3810],
    ['DF-GN-08 SAN-TAI', 'Dafeng', 4420, 1020, 526, 620, 88, 10060, 3210],
    ['DF-GN-06 MING-TANG', 'Dafeng', 3140, 1449, 666, 440, 76, 6320, 3160],
    ['DF-GN-02 LING-TAI', 'Dafeng', 2240, 2000, 833, 280, 61, 3860, 2340],
    ['IB-C03G: NGI 000', 'RaD Institute', 4400, 250, 312, 3100, 102, 8950, 4340],
    ['IA-C01G: AORTA', 'RaD Institute', 3000, 238, 333, 2000, 105, 4330, 3500]
  ]
};
// Left-arm melee weapons (the left arm only, or the left back with the Weapon Bay upgrade). Patch 1.09 values.
const AC6_MELEE = {
  name: 'Melee weapons',
  cols: [['type', 'Type'], ['maker', 'Maker'], ['dmg', 'Damage'], ['atk', 'Attack'], ['imp', 'Impact'], ['acc', 'Acc. impact'], ['catk', 'Charged attack'], ['cimp', 'Charged impact'], ['hits', 'Hits'], ['dha', 'Direct hit adj. %'], ['pa', 'PA interference'], ['range', 'Eff. range'], ['cool', 'Cooling'], ['rounds', 'Rounds'], ['reload', 'Reload s'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ["44-143 HMMR", "Plasma Thrower", "ALLMIND", "Kinetic", 1208, 690, 440, "265×6", "33×6", 2, 165, 142, 78, 366, null, null, 2410, 311],
    ["DF-ET-09 TAI-YANG-SHOU", "Explosive Thrower", "Dafeng", "Explosive", 1142, 830, 650, 1142, 830, null, 190, null, 125, null, 48, 3.1, 3790, 160],
    ["HI-32: BU-TT/A", "Pulse Blade", "Takigawa", "Energy", 963, 710, 450, 1586, 1200, 2, 230, 147, null, 282, null, null, 1800, 213],
    ["IA-C01W2: MOONLIGHT", "Light Wave Blade", "Rubicon Research Inst.", "Energy", 615, 495, 495, 2310, 910, 2, 175, 112, 280, 265, null, null, 2200, 544],
    ["IA-C01W7: ML-REDSHIFT", "Coral Oscillator", "Rubicon Research Inst.", "Coral", 727, 530, 530, 1614, 820, 2, 190, 126, 280, 209, null, null, 2200, 544],
    ["IB-C03W2: WLT 101", "Coral Oscillator", "Rubicon Research Inst.", "Coral", 1460, 960, 960, 1950, 1450, 1, 210, 140, null, 231, null, null, 2030, 578],
    ["PB-033M ASHMEAD", "Pile Bunker", "Balam", "Kinetic", 1688, 1150, 850, 4630, 1800, 1, 150, 135, null, 284, null, null, 4180, 225],
    ["VE-67LLA", "Laser Lance", "Arquebus ADD", "Energy", 1151, 800, 400, 2381, 1870, 1, 195, 138, null, 263, null, null, 4520, 460],
    ["VP-67EB", "Stun Baton", "Arquebus", "Kinetic", 293, 215, 85, 1971, 1360, 3, 215, 140, null, 1156, null, null, 1720, 198],
    ["VP-67LD", "Laser Dagger", "Arquebus", "Energy", 752, 310, 120, 1688, 1100, 3, 175, 118, null, 1308, null, null, 1350, 150],
    ["Vvc-770LB", "Laser Blade", "VCPL", "Energy", 1630, 1100, 330, "1450×2", "750×2", 1, 195, 127, null, 402, null, null, 2060, 245],
    ["Vvc-774LS", "Laser Slicer", "VCPL", "Energy", 1615, 900, 225, 2612, 1500, 2, 185, 122, null, 267, null, null, 3260, 328],
    ["WB-0010 DOUBLE TROUBLE", "Chainsaw", "RaD", "Kinetic", 1025, 750, 375, 2970, 2380, 2, 270, 119, null, 302, null, null, 5090, 108]
  ]
};
// Shoulder weapons: fit either back slot. Patch 1.09 values.
const AC6_BACK = {
  name: 'Back weapons',
  cols: [['type', 'Type'], ['maker', 'Maker'], ['dmg', 'Damage'], ['atk', 'Attack'], ['imp', 'Impact'], ['acc', 'Acc. impact'], ['catk', 'Charged attack'], ['blast', 'Blast radius'], ['dha', 'Direct hit adj. %'], ['range', 'Eff. range'], ['rounds', 'Rounds'], ['reload', 'Reload s'], ['cool', 'Cooling'], ['lock', 'Max locks'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ["45-091 JVLN BETA", "Detonating Missile Launcher", "ALLMIND", "Explosive", 791, 717, 563, null, 15, 165, 360, 32, 4.1, null, 1, 4250, 425],
    ["45-091 ORBT", "Laser Orbit", "ALLMIND", "Energy", "144×3", "70×3", "39×3", null, null, 135, 262, 165, null, 145, null, 2010, 446],
    ["BML-G1/P01VTC-04", "Vertical Missile Launcher", "Furlong", "Explosive", "124×4", "89×4", "55×4", null, null, 150, 1000, 108, 4.8, null, 4, 2240, 258],
    ["BML-G1/P03VTC-08", "Vertical Missile Launcher", "Furlong", "Explosive", "124×8", "89×8", "55×8", null, null, 150, 1000, 224, 6.0, null, 8, 3920, 380],
    ["BML-G1/P07VTC-12", "Vertical Missile Launcher", "Furlong", "Explosive", "124×12", "89×12", "55×12", null, null, 150, 1000, 360, 7.5, null, 12, 5010, 525],
    ["BML-G1/P20MLT-04", "Missile Launcher", "Furlong", "Explosive", "103×4", "72×4", "43×4", null, null, 145, 2500, 140, 3.8, null, 4, 1770, 154],
    ["BML-G1/P29CNT", "Container Missile Launcher", "Furlong", "Explosive", 1422, 1278, 828, null, null, 140, 700, 12, 12.0, null, null, 6370, 150],
    ["BML-G1/P31DUO-02", "Dual Missile Launcher", "Furlong", "Explosive", "148×4", "94×4", "62×4", null, null, 150, 500, 124, 3.1, null, 2, 1900, 182],
    ["BML-G1/P32DUO-03", "Dual Missile Launcher", "Furlong", "Explosive", "148×6", "94×6", "62×6", null, null, 150, 500, 180, 3.5, null, 3, 3450, 262],
    ["BML-G2/P03MLT-06", "Missile Launcher", "Furlong", "Explosive", "103×6", "72×6", "43×6", null, null, 145, 2500, 228, 4.0, null, 6, 3610, 241],
    ["BML-G2/P05MLT-10", "Missile Launcher", "Furlong", "Explosive", "103×10", "72×10", "43×10", null, null, 145, 2500, 300, 6.4, null, 10, 5220, 320],
    ["BML-G2/P08DUO-03", "Dual Missile Launcher", "Furlong", "Explosive", "177×6", "111×6", "72×6", null, null, 150, 500, 156, 5.4, null, 6, 4020, 332],
    ["BML-G2/P16SPL-08", "Split Missile Launcher", "Furlong", "Explosive", 688, 536, 320, null, null, 140, 1425, 40, 4.5, null, 1, 2800, 228],
    ["BML-G2/P17SPL-16", "Split Missile Launcher", "Furlong", "Explosive", "688×2", "536×2", "320×2", null, null, 140, 1425, 72, 7.7, null, 2, 5010, 510],
    ["BML-G2/P19SPL-12", "Split Missile Launcher", "Furlong", "Explosive", "600×2", "402×2", "240×2", null, null, 140, 1425, 80, 6.0, null, 2, 3580, 325],
    ["BML-G3/P04ACT-01", "Active Homing Missile Launcher", "Furlong", "Explosive", 486, 540, 378, null, 12, 165, 1000, 45, 2.4, null, 1, 2270, 213],
    ["BML-G3/P05ACT-02", "Active Homing Missile Launcher", "Furlong", "Explosive", "486×2", "540×2", "378×2", null, 12, 165, 1000, 72, 4.2, null, 2, 4320, 424],
    ["BO-044 HUXLEY", "Bullet Orbit", "Balam", "Kinetic", "28×8", "39×8", "15×8", null, null, 175, 205, 240, null, 95, null, 2230, 435],
    ["DF-GA-09 SHAO-WEI", "Gatling Cannon", "Dafeng", "Kinetic", 24, 20, 11, null, null, 190, 289, 800, null, 650, null, 3960, 404],
    ["EARSHOT", "Grenade Cannon", "Melinite", "Explosive", 2098, 1455, 1101, null, 90, 145, 720, 16, 9.3, null, null, 7230, 386],
    ["EL-PW-01 TRUENO", "Needle Missile Launcher", "Elcano", "Kinetic", "415×2", "385×2", "215×2", null, null, 215, 410, 62, 4.2, null, 1, 3100, 420],
    ["EULE/60D", "Pulse Shield Launcher", "Schneider", "Energy", 455, 640, 461, null, 15, 155, 62, 45, 6.0, null, null, 2760, 382],
    ["FASAN/60E", "Plasma Cannon", "Schneider", "Energy", 1560, 840, 570, 2412, 30, 125, 440, 39, null, 196, null, 6270, 882],
    ["IA-C01W3: AURORA", "Light Wave Cannon", "Rubicon Research Inst.", "Energy", "134×4", "102×4", "102×4", null, null, 175, 930, 100, 5.5, null, 4, 3330, 390],
    ["IB-C03W3: NGI 006", "Coral Missile Launcher", "Rubicon Research Inst.", "Coral", 827, 720, 720, 4087, 36, 165, 1000, 24, 8.6, null, 1, 4200, 783],
    ["KRANICH/60Z", "Pulse Cannon", "Schneider", "Energy", 85, 20, 10, null, null, 145, 490, 560, null, 225, null, 2100, 652],
    ["SB-033M MORLEY", "Spread Bazooka", "Balam", "Explosive", 1410, 1450, 860, null, 15, 190, 510, 25, 5.0, null, null, 6580, 465],
    ["SONGBIRDS", "Grenade Cannon", "Melinite", "Explosive", "655×2", "635×2", "494×2", null, 60, 140, 625, 42, 6.4, null, null, 5500, 285],
    ["VE-60LCA", "Laser Cannon", "Arquebus ADD", "Energy", "633×3", "199×3", "76×3", "1015×3", null, 145, 402, 24, null, 155, null, 14820, 1200],
    ["VE-60LCB", "Laser Cannon", "Arquebus ADD", "Energy", 1201, 650, 180, 2203, null, 145, 447, 32, null, 172, null, 9270, 803],
    ["VE-60SNA", "Stun Needle Launcher", "Arquebus ADD", "Kinetic", 1398, 641, 339, null, 30, 195, 490, 30, 5.0, null, null, 6150, 825],
    ["VP-60LCD", "Diffuse Laser Cannon", "Arquebus", "Energy", 1308, 648, 204, 1988, null, 145, 252, 54, null, 232, null, 7620, 784],
    ["VP-60LCS", "Laser Cannon", "Arquebus", "Energy", 925, 500, 180, 1621, null, 145, 359, 57, null, 210, null, 5190, 683],
    ["VP-60LT", "Laser Turret", "Arquebus", "Energy", "146×10", "81×10", "39×10", null, null, 135, 304, 52, 5.0, null, null, 2800, 560],
    ["Vvc-700LD", "Laser Drone", "VCPL", "Energy", "288×6", "105×6", "63×6", "1370×2", null, 135, 400, 120, 10.0, null, 1, 3800, 570],
    ["Vvc-703PM", "Plasma Missile Launcher", "VCPL", "Energy", 760, 384, 248, null, 26, 125, 1500, 120, 4.2, null, 3, 2310, 210],
    ["Vvc-706PM", "Plasma Missile Launcher", "VCPL", "Energy", 760, 384, 248, null, 26, 125, 1500, 210, 6.0, null, 6, 3650, 276],
    ["Vvc-70VPM", "Plasma Missile Launcher", "VCPL", "Energy", 760, 384, 248, null, 26, 125, 750, 240, 6.2, null, 5, 3760, 268],
    ["WR-0999 DELIVERY BOY", "Cluster Missile Launcher", "RaD", "Explosive", 2133, 2040, 1638, null, 24, 175, 1049, 20, 9.0, null, 1, 6890, 499],
    ["WS-5001 SOUP", "Scatter Missile Launcher", "RaD", "Explosive", "78×10", "77×10", "55×10", null, null, 145, 2500, 420, 8.0, null, 1, 5620, 680]
  ]
};
// Shields: left back only. "Guard" = the initial guard window right after raising the shield
// (for the VE-61PSA pulse scutum, its idle values instead). Patch 1.09 values.
const AC6_SHIELDS = {
  name: 'Shields',
  cols: [['type', 'Type'], ['maker', 'Maker'], ['mit', 'Damage mitigation %'], ['damp', 'Impact dampening %'], ['gmit', 'Guard mitigation %'], ['gdamp', 'Guard dampening %'], ['gdur', 'Guard window s'], ['dep', 'Deploy range'], ['heat', 'Deploy heat'], ['cool', 'Cooling'], ['w', 'Weight'], ['en', 'EN load']],
  rows: [
    ["IB-C03W4: NGI 028", "Coral Shield", "Rubicon Research Inst.", 55, 42, 68, 57, 0.8, 360, 450, 100, 2170, 800],
    ["SI-24: SU-Q5", "Pulse Shield", "Takigawa", 45, 25, 65, 75, 1.0, 180, 160, 88, 2010, 220],
    ["SI-27: SU-R8", "Pulse Shield", "Takigawa", 63, 48, 67, 79, 0.3, 180, 140, 110, 3150, 258],
    ["SI-29: SU-TT/C", "Pulse Buckler", "Takigawa", 30, 56, 82, 76, 1.6, 180, 480, 142, 3380, 385],
    ["VE-61PSA", "Pulse Scutum", "Arquebus ADD", 86, 70, 21, 18, 4.0, 180, 270, 113, 4100, 480],
    ["VP-61PB", "Pulse Buckler", "Arquebus", 35, 35, 96, 95, 0.4, 180, 320, 132, 1920, 285],
    ["VP-61PS", "Pulse Shield", "Arquebus", 58, 40, 72, 80, 0.6, 180, 205, 144, 2700, 310]
  ]
};
const AC6_SETS = { weapons: AC6_WEAPONS, melee: AC6_MELEE, back: AC6_BACK, shields: AC6_SHIELDS, head: AC6_HEADS, core: AC6_CORES, arms: AC6_ARMS, legs: AC6_LEGS, booster: AC6_BOOSTERS, fcs: AC6_FCS, gen: AC6_GENS };

// Every weapon type in the game, in our own words. Damage type only where it is clear-cut.
const AC6_TYPES = [
  ['Arm weapons (either hand)', [
    ['Handgun / burst handgun', 'kinetic', 'Light, short range, strong impact for its size. A popular left-hand stagger tool.'],
    ['Machine gun / burst MG / gatling', 'kinetic', 'Steady stream of small hits. Gatlings overheat but shred at mid range.'],
    ['Shotgun', 'kinetic', 'Huge close-range impact; falls off quickly with distance.'],
    ['Assault rifle / burst rifle / burst assault rifle', 'kinetic', 'All-rounders for mid range. Burst models trade fire rate for accuracy.'],
    ['Linear rifle', 'kinetic', 'Electromagnetic rifle; charge it for faster, harder rounds.'],
    ['Needle gun / stun gun', '', 'Specialist guns: needles hit hard, stun guns disrupt a target\u2019s systems.'],
    ['Laser handgun / rifle / shotgun', 'energy', 'Fast energy shots that cool down instead of reloading; charge for bursts.'],
    ['Pulse gun', 'energy', 'Rapid pulse fire that tears down pulse shields and armor.'],
    ['Plasma rifle', 'energy', 'Plasma blasts leave a damaging area; charging scatters several explosions.'],
    ['Coral rifle / multi energy rifle', 'energy', 'Late-game energy weapons with heavy charged shots and big EN appetite.'],
    ['Bazooka / detonating bazooka', 'explosive', 'Slow rounds, huge impact. Detonating models chain explosions for extra stagger.'],
    ['Grenade launcher', 'explosive', 'Wide blast radius; punishes enemies grouped or on the ground.'],
    ['Napalm / jamming / stun bomb launchers', '', 'Area denial: fire on the ground, sensor jamming or stun fields.'],
    ['Arm missile launchers', 'explosive', 'Hand-held missiles, including split and siege types.'],
    ['Flamethrower', '', 'Very short range, continuous damage and heat.']
  ]],
  ['Left-arm melee', [
    ['Laser blade / dagger / slicer / lance', 'energy', 'The classic energy swords: daggers combo fast, slicers spin, lances charge in.'],
    ['Pulse blade / light wave blade', 'energy', 'Pulse blades hit in flurries; light wave blades can also launch a wave.'],
    ['Chainsaw', '', 'Grinds through armor with sustained hits; charge for a longer cut.'],
    ['Pile bunker', 'kinetic', 'Charged spike with the highest single-hit damage in the game. Land it on a staggered target.'],
    ['Stun baton', '', 'Melee hit that adds a stun effect.'],
    ['Coral oscillator', 'energy', 'A Coral-powered blade with a long reach.'],
    ['Explosive / plasma thrower', '', 'Left-hand area weapons that spray explosive or plasma clouds.']
  ]],
  ['Back units (shoulders)', [
    ['Missile launchers', 'explosive', 'Lock-on missiles in many styles: split, dual, vertical, active homing, cluster, container, scatter, detonating, needle.'],
    ['Plasma / Coral missiles', 'energy', 'Energy versions of shoulder missiles.'],
    ['Spread bazooka / grenade cannon', 'explosive', 'Heavy shoulder cannons; the AC braces to fire unless it is a tank or tetrapod.'],
    ['Laser / diffuse laser / plasma / pulse cannon', 'energy', 'Shoulder energy cannons, from long beams to close-range sprays.'],
    ['Light wave cannon', 'energy', 'Fires waves of light energy.'],
    ['Stun needle launcher', '', 'Fires needles that stun on hit.'],
    ['Orbits / turrets / drones', '', 'Deployable helpers that fire on their own while you move.'],
    ['Pulse shield / buckler / scutum, Coral shield (left back only)', '', 'Raise to block damage; a well-timed raise gives a stronger parry-like block.']
  ]]
];

/* ---------------- Original SVG illustrations ---------------- */
function ac6Svg(markup, cls, label, viewBox) {
  const s = h('span', { class: 'ac6-svg ' + (cls || '') });
  s.innerHTML = `<svg viewBox="${viewBox}" role="img" aria-label="${label}" focusable="false">${markup}</svg>`;
  return s;
}

// A generic mech seen from behind, with the 12 assembly slots numbered
function ac6Anatomy() {
  const m = (n, x, y) => `<g class="mk"><circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 3.6}">${n}</text></g>`;
  const legL = '<path class="p" d="M134 170h24l-5 52h-22zM128 224h24l6 52h-36zM112 278h48v10h-48z"/>';
  const legR = '<path class="p" d="M186 170h-24l5 52h22zM192 224h-24l-6 52h36zM208 278h-48v10h48z"/>';
  const body = `
    <rect class="p2" x="88" y="38" width="30" height="56" rx="5"/><rect class="p2" x="202" y="38" width="30" height="56" rx="5"/>
    <path class="p" d="M142 26h36l8 18-26 14-26-14z"/>
    <path class="p" d="M120 60h80l12 58-30 32h-44l-30-32z"/>
    <circle class="dash" cx="160" cy="104" r="15"/>
    <rect class="p" x="84" y="62" width="34" height="28" rx="7"/><rect class="p" x="202" y="62" width="34" height="28" rx="7"/>
    <rect class="p" x="90" y="92" width="22" height="46" rx="5"/><rect class="p" x="208" y="92" width="22" height="46" rx="5"/>
    <rect class="p" x="86" y="140" width="28" height="38" rx="5"/><rect class="p" x="206" y="140" width="28" height="38" rx="5"/>
    <rect class="p2" x="70" y="166" width="18" height="64" rx="4"/><rect class="p2" x="232" y="166" width="18" height="64" rx="4"/>
    <rect class="p" x="136" y="150" width="48" height="18" rx="5"/>
    ${legL}${legR}
    <rect class="p2" x="140" y="130" width="12" height="13" rx="3"/><rect class="p2" x="168" y="130" width="12" height="13" rx="3"/>
    <path class="fl" d="M141 144l5 22 5-22zM169 144l5 22 5-22z"/>`;
  const marks = m(1, 160, 40) + m(2, 160, 78) + m(3, 101, 114) + m(4, 140, 248) + m(5, 241, 210) + m(6, 79, 210) +
    m(7, 217, 54) + m(8, 103, 54) + m(9, 192, 160) + m(10, 182, 26) + m(11, 160, 104) + m(12, 196, 132);
  return ac6Svg(body + marks, 'ac6-anatomy', 'Diagram of an AC seen from behind with its twelve assembly slots numbered', '40 10 240 285');
}
const AC6_SLOTS = [
  ['Head', 'AP, scan range and how fast your ACS recovers (system recovery).'],
  ['Core', 'The heart of the frame: big AP, stability, and multipliers on booster efficiency and generator output.'],
  ['Arms', 'Arms load limit (how heavy your hand weapons can be), recoil control, firearm and melee specialization.'],
  ['Legs', 'Load limit for everything above them, plus the leg type: bipedal, reverse joint, tetrapod or tank.'],
  ['Right-arm unit', 'Main hand weapon.'],
  ['Left-arm unit', 'Hand weapon or a melee weapon (melee is left-arm only).'],
  ['Right-back unit', 'Shoulder weapon: missiles, cannons, orbits, or a spare arm weapon with weapon bays.'],
  ['Left-back unit', 'Shoulder weapon or a pulse shield (shields are left-back only).'],
  ['Booster', 'Speed, Quick Boost and Assault Boost power. Tanks have it built in.'],
  ['FCS', 'Aim assist at close, medium and long range, plus missile lock speed.'],
  ['Generator', 'EN capacity, recharge, EN output for your parts and the energy-weapon bonus.'],
  ['Core expansion', 'One special per sortie: Assault Armor, Pulse Armor, Pulse Protection or Terminal Armor.']
];

const AC6_LEG_ART = {
  Bipedal: '<path class="p" d="M28 10h24v16H28z"/><path class="ln" d="M33 26l-3 22 2 20M47 26l3 22-2 20"/><path class="ln" d="M24 70h14M42 70h14"/>',
  'Reverse joint': '<path class="p" d="M28 8h24v16H28z"/><path class="ln" d="M33 24l-8 16 10 14-6 16M47 24l8 16-10 14 6 16"/><path class="ln" d="M22 70h12M46 70h12"/>',
  Tetrapod: '<path class="p" d="M27 18h26v16H27z"/><path class="ln" d="M28 30L12 46 8 70M52 30l16 16 4 24M34 34l-6 16-2 20M46 34l6 16 2 20"/>',
  Tank: '<path class="p" d="M28 8h24v16H28z"/><path class="p" d="M30 24h20v18H30z"/><rect class="p2" x="10" y="44" width="60" height="22" rx="11"/><circle class="ln" cx="21" cy="55" r="5"/><circle class="ln" cx="40" cy="55" r="5"/><circle class="ln" cx="59" cy="55" r="5"/>'
};
const AC6_LEG_NOTES = {
  Bipedal: 'The all-rounder. Balanced load, stability and jumping.',
  'Reverse joint': 'Jumps about three times farther. Lighter load and lower stability.',
  Tetrapod: 'Can hover in the air and fires heavy shoulder cannons without bracing. Very stable.',
  Tank: 'Most AP and load, built-in boosters, no jumping. Drives and turns like a tank.'
};

function ac6StaggerArt() {
  return ac6Svg(`
    <rect class="p2" x="10" y="22" width="220" height="20" rx="10"/>
    <rect class="fill-a" x="10" y="22" width="70" height="20" rx="10"/>
    <rect class="fill-b" x="70" y="22" width="80" height="20"/>
    <rect class="fill-c" x="150" y="22" width="80" height="20" rx="10"/>
    <path class="ln" d="M230 16v32"/>
    <text class="t" x="44" y="14">hit</text><text class="t" x="110" y="14">hit</text><text class="t" x="190" y="14">hit</text>
    <path class="bolt" d="M262 10l-12 24h10l-6 24 18-30h-11l7-18z"/>
    <text class="t b" x="250" y="68">STAGGER</text>
    <text class="t" x="120" y="62">impact fills the ACS gauge</text>`,
  'ac6-stagger', 'Diagram: each hit fills the ACS gauge until it overloads and the target staggers', '0 0 300 72');
}

// Generic two-grip controller with numbered zones; face-button labels follow the platform
function ac6PadArt(pad) {
  const f = pad === 'ps' ? ['△', '○', '✕', '□'] : ['Y', 'B', 'A', 'X'];
  const L = pad === 'ps' ? ['L2', 'L1', 'R2', 'R1'] : ['LT', 'LB', 'RT', 'RB'];
  const m = (n, x, y) => `<g class="mk"><circle cx="${x}" cy="${y}" r="8"/><text x="${x}" y="${y + 3.4}">${n}</text></g>`;
  return ac6Svg(`
    <rect class="p2" x="52" y="14" width="46" height="14" rx="7"/><rect class="p2" x="202" y="14" width="46" height="14" rx="7"/>
    <text class="t" x="75" y="10">${L[0]}</text><text class="t" x="225" y="10">${L[2]}</text>
    <rect class="p2" x="56" y="30" width="40" height="9" rx="4"/><rect class="p2" x="204" y="30" width="40" height="9" rx="4"/>
    <text class="t s" x="76" y="37">${L[1]}</text><text class="t s" x="224" y="37">${L[3]}</text>
    <path class="p" d="M70 40h160c26 0 38 18 44 46l12 56c4 22-14 36-32 24l-30-28c-6-6-12-8-22-8h-104c-10 0-16 2-22 8l-30 28c-18 12-36-2-32-24l12-56c6-28 18-46 44-46z"/>
    <circle class="p2" cx="92" cy="76" r="15"/><circle class="dot" cx="92" cy="76" r="6"/>
    <circle class="p2" cx="182" cy="116" r="15"/><circle class="dot" cx="182" cy="116" r="6"/>
    <path class="p2" d="M112 108h10v-10h10v10h10v10h-10v10h-10v-10h-10z" transform="translate(-6 0)"/>
    <circle class="p2" cx="216" cy="62" r="8"/><text class="t s" x="216" y="65.5">${f[0]}</text>
    <circle class="p2" cx="234" cy="80" r="8"/><text class="t s" x="234" y="83.5">${f[1]}</text>
    <circle class="p2" cx="216" cy="98" r="8"/><text class="t s" x="216" y="101.5">${f[2]}</text>
    <circle class="p2" cx="198" cy="80" r="8"/><text class="t s" x="198" y="83.5">${f[3]}</text>
    <rect class="p2" x="140" y="62" width="20" height="9" rx="4"/>
    ${m(1, 38, 21)}${m(2, 38, 36)}${m(3, 262, 21)}${m(4, 262, 36)}${m(5, 66, 76)}${m(6, 106, 138)}${m(7, 254, 98)}${m(8, 206, 138)}${m(9, 150, 52)}`,
  'ac6-pad', (pad === 'ps' ? 'PlayStation' : 'Xbox') + ' controller layout with numbered controls', '0 0 300 180');
}
const AC6_PAD_ZONES = [
  ['lhand'], ['lback'], ['rhand'], ['rback'],
  ['move', 'ab'], ['repair', 'scan', 'purge', 'option'], ['boost', 'qb', 'jump', 'shift'], ['camera', 'lock'], ['menu']
];
// Bound keys for the PC keyboard picture: [key, action id, width class]
const AC6_KEYS = [
  [['Esc', 'menu'], ['Tab', 'boost', 'w15'], ['Q', 'lback'], ['W', 'move'], ['E', 'rback'], ['R', 'shift']],
  [['Shift', 'qb', 'w2'], ['A', 'move'], ['S', 'move'], ['D', 'move'], ['F', 'access'], ['C', 'repair'], ['V', 'scan'], ['P', 'purge']],
  [['Ctrl', 'ab', 'w15'], ['Space', 'jump', 'w4'], ['←', 'option'], ['→', 'option']]
];

/* ---------------- State ---------------- */
let ac6Tab = 'overview', ac6Pad = 'pc', ac6Spec = 'types', ac6Q = '', ac6Sort = { k: null, dir: -1 };
const AC6_DEFAULT_BUILD = { head: 'HD-011 MELANDER', core: 'BD-011 MELANDER', arms: 'AR-011 MELANDER', legs: 'LG-011 MELANDER', booster: 'BST-G1/P10', fcs: 'FCS-G1/P01', gen: 'AG-J-098 JOSO', rarm: 'RF-024 TURNER', larm: 'HG-003 COQUILLETT', rback: '', lback: '' };
let ac6Build = ac6LoadBuild();
function ac6LoadBuild() {
  try { const b = JSON.parse(localStorage.getItem(AC6_KEY) || 'null'); if (b && typeof b === 'object') { const o = { ...AC6_DEFAULT_BUILD, ...b }; delete o.backW; delete o.backEn; return o; } } catch (e) { /* ignore */ }
  return { ...AC6_DEFAULT_BUILD };
}
function ac6SaveBuild() { try { localStorage.setItem(AC6_KEY, JSON.stringify(ac6Build)); } catch (e) { /* storage full or blocked */ } }

// Find a part by name in the first of several sets that has it
const ac6RowIn = (sets, name) => { for (const set of sets) { const r = name && ac6Row(set, name); if (r) return r; } return null; };
function ac6Row(set, name) {
  const r = set.rows.find((x) => x[0] === name); if (!r) return null;
  const o = { name: r[0] }; set.cols.forEach(([k], i) => { o[k] = r[i + 1]; }); return o;
}
const ac6Num = (v) => (typeof v === 'number' ? v : 0);
const ac6Fmt = (v) => (v == null ? '\u2013' : typeof v === 'number' ? v.toLocaleString('en-US') : String(v).replace(/^\d{4,}(?=×)/, (n) => (+n).toLocaleString('en-US')));

/* ---------------- Build maths (the game's own rules) ----------------
   Total load (everything except legs) must stay within the legs' load limit,
   EN load must stay within generator output × the core's generator output adjustment,
   and hand weapons are checked against the arms load limit. */
function ac6Calc(b = ac6Build) {
  const head = ac6Row(AC6_HEADS, b.head), core = ac6Row(AC6_CORES, b.core), arms = ac6Row(AC6_ARMS, b.arms), legs = ac6Row(AC6_LEGS, b.legs);
  const tank = legs && legs.type === 'Tank';
  const boost = tank ? null : ac6Row(AC6_BOOSTERS, b.booster);
  const fcs = ac6Row(AC6_FCS, b.fcs), gen = ac6Row(AC6_GENS, b.gen);
  const ra = ac6Row(AC6_WEAPONS, b.rarm), la = ac6RowIn([AC6_WEAPONS, AC6_MELEE], b.larm);
  const rb = ac6Row(AC6_BACK, b.rback), lb = ac6RowIn([AC6_BACK, AC6_SHIELDS], b.lback);
  const parts = [head, core, arms, boost, fcs, gen, ra, la, rb, lb].filter(Boolean);
  const upper = parts.reduce((s, p) => s + ac6Num(p.w), 0);
  const weight = upper + (legs ? legs.w : 0);
  const armsLoad = (ra ? ra.w : 0) + (la ? la.w : 0);
  const enLoad = [head, core, arms, legs, boost, fcs, ra, la, rb, lb].filter(Boolean).reduce((s, p) => s + ac6Num(p.en), 0);
  const enOut = gen && core ? Math.floor(gen.out * core.gout / 100) : 0;
  const qbw = tank ? (AC6_TANK_BOOST[legs.name] || {}).qbw : boost ? boost.qbw : 0;
  return {
    weight, load: upper, loadLimit: legs ? legs.load : 0, armsLoad, armsLimit: arms ? arms.aload : 0, enLoad, enOut, qbw, tank,
    ap: [head, core, arms, legs].reduce((s, p) => s + (p ? p.ap : 0), 0),
    stab: [head, core, legs].reduce((s, p) => s + (p ? p.stab : 0), 0),
    enCap: gen ? gen.cap : 0, efs: gen ? gen.efs : 0, legType: legs ? legs.type : ''
  };
}

/* ---------------- Rendering ---------------- */
function renderAc6() {
  const tabs = $('#ac6-tabs'), body = $('#ac6-body'); if (!tabs || !body) return;
  tabs.replaceChildren(...AC6_TABS.map(([k, label]) => h('button', {
    type: 'button', role: 'tab', id: 'ac6-tab-' + k, class: ac6Tab === k ? 'active' : '', 'aria-selected': String(ac6Tab === k), 'aria-controls': 'ac6-body',
    onclick: () => { ac6Tab = k; renderAc6(); }
  }, label)));
  body.setAttribute('aria-labelledby', 'ac6-tab-' + ac6Tab);
  const view = { overview: ac6Overview, controls: ac6Controls, moves: ac6Moves, build: ac6Planner, specs: ac6Specs }[ac6Tab]();
  body.replaceChildren(view);
}

function ac6Link(href, text) { return h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'link' }, text); }

function ac6Overview() {
  const facts = [
    ['Developer', 'FromSoftware'], ['Publisher', 'Bandai Namco'], ['Released', '25 August 2023'],
    ['Platforms', 'PS5, PS4, Xbox Series X|S, Xbox One, PC (Steam)'], ['Latest patch', '1.09 (2025), with ranked seasons into late 2025']
  ];
  return h('div', { class: 'ac6-pane' },
    h('div', { class: 'ac6-intro' },
      h('div', {},
        h('p', { class: 'ac6-lead' }, 'You are a mercenary pilot on the planet Rubicon 3, flying a fully customizable mech called an Armored Core. Missions pay credits, credits buy parts, and parts become whatever machine the next mission needs.'),
        h('p', {}, 'Fights are fast and vertical: skate, dodge, fly, and keep pressure on the enemy until they stagger, then hit them with your strongest weapon. Bosses are tough on purpose. The usual answer is not grinding but rebuilding your AC for that fight.')),
      h('dl', { class: 'ac6-facts' }, facts.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
    h('div', { class: 'ac6-grid3' },
      ac6Mini('Missions', 'Story missions across several chapters. Replay any finished mission with a new build to earn more credits or find hidden parts.'),
      ac6Mini('Arena', 'Simulated duels against named AC pilots. Wins earn OS Tuning chips, which unlock upgrades such as Core Expansions and weapon bays.'),
      ac6Mini('New Game+', 'Later playthroughs open new missions and choices that lead to three different endings.'),
      ac6Mini('Online', 'Player-versus-player matches in 1v1 and 3v3, with ranked seasons.'),
      ac6Mini('Garage', 'Assemble, paint and decal your AC, then try it in the AC Test before you sortie.'),
      ac6Mini('Shop', 'Buy parts with mission credits. Sell parts back for a refund to experiment freely.')),
    h('div', { class: 'ac6-tips' },
      h('h4', {}, 'Five tips that help every new pilot'),
      h('ol', {},
        h('li', {}, 'Use the Boost button almost all the time. Skating along the ground costs little or no EN and makes you much harder to hit.'),
        h('li', {}, 'Watch the enemy\u2019s ACS gauge. When it flashes, stop chipping and fire your heaviest weapon.'),
        h('li', {}, 'Stuck on a boss? Change your build. Shotguns plus missiles, or heavy legs plus heavy weapons, beat most walls.'),
        h('li', {}, 'Keep EN in reserve. Running dry leaves you grounded while the generator recovers.'),
        h('li', {}, 'Save a build per job in the Garage: one for bosses, one for crowds, one for fast missions.'))),
    ac6Source());
}
function ac6Mini(title, text) { return h('div', { class: 'ac6-mini' }, h('h4', {}, title), h('p', { class: 'muted small' }, text)); }

function ac6PadChips(after) {
  return h('div', { class: 'chips ac6-pads', role: 'group', 'aria-label': 'Platform' }, AC6_PADS.map(([k, label]) => h('button', {
    type: 'button', class: ac6Pad === k ? 'active' : '', 'aria-pressed': String(ac6Pad === k), onclick: () => { ac6Pad = k; after(); }
  }, label)));
}

function ac6Controls() {
  const name = (id) => (AC6_CONTROLS.find((c) => c[0] === id) || [])[1] || id;
  const short = { lback: 'L-shoulder', rback: 'R-shoulder', menu: 'Menu', shift: 'Shift Control', jump: 'Jump / ascend', option: 'Option' };
  let art;
  if (ac6Pad === 'pc') {
    art = h('div', { class: 'ac6-kb' },
      h('div', { class: 'ac6-keys', role: 'img', 'aria-label': 'Default keyboard keys for Armored Core VI' }, AC6_KEYS.map((row) => h('div', { class: 'ac6-krow' },
        row.map(([k, id, w]) => h('span', { class: 'ac6-key ' + (w || '') }, h('b', {}, k), h('small', {}, short[id] || name(id).replace(/ \(.*\)/, '')))) ))),
      ac6Svg(`<path class="p" d="M40 8c-18 0-28 14-28 34v46c0 22 14 36 28 36s28-14 28-36V42c0-20-10-34-28-34z"/>
        <path class="ln" d="M12 52h56M40 8v44"/><rect class="dot" x="36" y="22" width="8" height="18" rx="4"/>
        <path class="fill-a" d="M14 50V42c0-18 9-31 24-33v41z"/><path class="fill-c" d="M66 50V42c0-18-9-31-24-33v41z"/>`,
      'ac6-mouse', 'Mouse: left button fires the left-hand weapon, right button the right-hand weapon, wheel click locks on', '0 0 80 132'),
      h('ul', { class: 'ac6-mouse-key muted small' },
        h('li', {}, h('i', { class: 'sw a' }), 'Left button: left-hand weapon'),
        h('li', {}, h('i', { class: 'sw c' }), 'Right button: right-hand weapon'),
        h('li', {}, h('i', { class: 'sw d' }), 'Wheel click: Target Assist'),
        h('li', {}, 'Move the mouse to aim')));
  } else {
    art = h('div', { class: 'ac6-padwrap' }, ac6PadArt(ac6Pad),
      h('ol', { class: 'ac6-zones' }, AC6_PAD_ZONES.map((ids) => h('li', {}, ids.map((id) => h('span', {}, h('b', {}, ac6Input(id)), ' ', name(id))).reduce((a, el, i) => (i ? [...a, h('span', { class: 'sep' }, ' · '), el] : [el]), [])))));
  }
  return h('div', { class: 'ac6-pane' },
    h('div', { class: 'ac6-row' }, ac6PadChips(renderAc6), h('p', { class: 'muted small ac6-note' }, 'Default layout. Every platform can remap buttons in Settings \u203a Controls.')),
    art,
    h('div', { class: 'ac6-table-wrap' }, h('table', { class: 'ac6-table ac6-ctl' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Action'), [['pc', 'PC'], ['ps', 'PlayStation'], ['xbox', 'Xbox']].map(([k, l]) => h('th', { scope: 'col', class: 'col' + (k === ac6Pad ? ' on' : '') }, l)))),
      h('tbody', {}, AC6_CONTROLS.map(([, act, pc, ps, xb]) => h('tr', {},
        h('th', { scope: 'row' }, act),
        [pc, ps, xb].map((v, i) => h('td', { class: ['pc', 'ps', 'xbox'][i] === ac6Pad ? 'on' : '' }, v))))))),
    h('p', { class: 'muted small' }, '* Esc and Ctrl + R aren\u2019t on the in-game key list we checked: Ctrl + R is Assault Boost + Shift Control, the same pairing as L3 + \u25b3 on a controller. Check Settings \u203a Key Bindings on your PC.'));
}

function ac6Moves() {
  return h('div', { class: 'ac6-pane' },
    h('div', { class: 'ac6-row' }, ac6PadChips(renderAc6), h('p', { class: 'muted small ac6-note' }, 'Inputs below follow the platform you pick.')),
    h('div', { class: 'ac6-moves' }, AC6_MOVES.map(([t, g, ids, text]) => h('article', { class: 'ac6-move' },
      h('div', { class: 'ac6-move-head' }, h('span', { class: 'ac6-glyph', 'aria-hidden': 'true' }, g), h('h4', {}, t)),
      ids.length ? h('p', { class: 'ac6-input' }, ids.map((id) => h('kbd', {}, ac6Input(id)))) : null,
      h('p', { class: 'small' }, text),
      t.startsWith('Stagger') ? ac6StaggerArt() : null))),
    h('h4', { class: 'ac6-sub' }, 'Leg types at a glance'),
    h('div', { class: 'ac6-legs' }, Object.keys(AC6_LEG_ART).map((k) => h('figure', { class: 'ac6-leg' },
      ac6Svg(AC6_LEG_ART[k], '', k + ' legs', '0 0 80 80'), h('figcaption', {}, h('b', {}, k), h('span', { class: 'muted small' }, AC6_LEG_NOTES[k]))))));
}

function ac6Meter(label, val, max, hint) {
  const pct = max ? Math.min(100, Math.round(val / max * 100)) : 0;
  const lvl = !max ? 'over' : val > max ? 'over' : val / max > 0.9 ? 'warn' : 'ok';
  const bar = h('span', { class: 'ac6-bar-fill ' + lvl });
  bar.style.width = (max ? Math.min(100, val / max * 100) : 100) + '%';
  return h('div', { class: 'ac6-meter ' + lvl },
    h('div', { class: 'ac6-meter-top' }, h('span', {}, label), h('b', {}, `${ac6Fmt(val)} / ${ac6Fmt(max)}`)),
    h('span', { class: 'ac6-bar', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(val), 'aria-label': label }, bar),
    h('span', { class: 'muted small' }, lvl === 'over' ? hint : `${pct}% used`));
}

function ac6Planner() {
  const c = ac6Calc();
  const typed = [AC6_LEGS, AC6_WEAPONS, AC6_MELEE, AC6_BACK, AC6_SHIELDS];
  const opt = (key, set, r) => h('option', { value: r[0], selected: ac6Build[key] === r[0] }, typed.includes(set) ? `${r[0]} (${r[1]})` : r[0]);
  const sel = (key, set, label, opts = {}) => {
    const sets = Array.isArray(set) ? set : null;
    const s = h('select', { id: 'ac6-b-' + key, 'aria-label': label, disabled: !!opts.disabled, onchange: (e) => { ac6Build[key] = e.target.value; ac6SaveBuild(); renderAc6(); } },
      opts.none ? h('option', { value: '' }, 'None') : null,
      sets ? sets.map((x) => h('optgroup', { label: x.name }, x.rows.map((r) => opt(key, x, r)))) : set.rows.map((r) => opt(key, set, r)));
    if (opts.disabled) s.replaceChildren(h('option', {}, opts.disabled));
    return h('label', { class: 'ac6-field' }, h('span', {}, label), s);
  };
  const qbNote = c.qbw && c.weight > c.qbw
    ? `${ac6Fmt(c.weight - c.qbw)} over the booster\u2019s Quick Boost ideal weight (${ac6Fmt(c.qbw)}): dodges reload slower.`
    : `Within the Quick Boost ideal weight (${ac6Fmt(c.qbw)}): full-speed dodges.`;
  const canSortie = c.load <= c.loadLimit && c.enLoad <= c.enOut;
  return h('div', { class: 'ac6-pane' },
    h('p', { class: 'muted small' }, 'Pick parts to see your AC\u2019s weight and energy budget, the same checks the Garage runs before you sortie. Your build is saved on this device.'),
    h('div', { class: 'ac6-plan' },
      h('div', { class: 'ac6-plan-form' },
        h('div', { class: 'ac6-fields' },
          sel('head', AC6_HEADS, 'Head'), sel('core', AC6_CORES, 'Core'), sel('arms', AC6_ARMS, 'Arms'), sel('legs', AC6_LEGS, 'Legs'),
          sel('booster', AC6_BOOSTERS, 'Booster', c.tank ? { disabled: 'Built into tank legs' } : {}), sel('fcs', AC6_FCS, 'FCS'), sel('gen', AC6_GENS, 'Generator'),
          sel('rarm', AC6_WEAPONS, 'Right-arm weapon', { none: true }), sel('larm', [AC6_WEAPONS, AC6_MELEE], 'Left-arm weapon', { none: true }),
          sel('rback', AC6_BACK, 'Right-back unit', { none: true }), sel('lback', [AC6_BACK, AC6_SHIELDS], 'Left-back unit', { none: true })),
        h('div', { class: 'ac6-row' },
          h('button', { type: 'button', class: 'ghost', onclick: () => { ac6Build = { ...AC6_DEFAULT_BUILD }; ac6SaveBuild(); renderAc6(); } }, 'Reset to starter build'),
          h('span', { class: 'muted small' }, 'Melee weapons go in the left arm and shields in the left back, as in the Garage. Arm weapons moved to a back slot with the Weapon Bay upgrade aren\u2019t covered.'))),
      h('div', { class: 'ac6-plan-out' },
        h('div', { class: 'ac6-verdict ' + (canSortie ? 'ok' : 'over') }, canSortie ? '✓ Ready to sortie' : '✕ Over a limit: the Garage won\u2019t let this sortie'),
        ac6Meter('Total load (all but legs)', c.load, c.loadLimit, 'Over the legs\u2019 load limit: you can\u2019t sortie. Use lighter parts or stronger legs.'),
        ac6Meter('EN load', c.enLoad, c.enOut, 'Over EN output: you can\u2019t sortie. Pick a stronger generator, or a core with a higher output adjustment.'),
        ac6Meter('Arms load (hand weapons)', c.armsLoad, c.armsLimit, 'Over the arms load limit: allowed, but aim tracking suffers.'),
        h('dl', { class: 'ac6-stats' },
          [['Total weight', c.weight], ['AP', c.ap], ['Attitude stability', c.stab], ['EN capacity', c.enCap], ['Energy firearm spec.', c.efs], ['Leg type', c.legType]]
            .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, ac6Fmt(v))])),
        h('p', { class: 'small ac6-qb' }, qbNote))),
    h('h4', { class: 'ac6-sub' }, 'Anatomy of an AC: the 12 slots'),
    h('div', { class: 'ac6-anat' }, ac6Anatomy(), h('ol', { class: 'ac6-slots' }, AC6_SLOTS.map(([t, d]) => h('li', {}, h('b', {}, t), h('span', { class: 'muted small' }, d))))),
    h('h4', { class: 'ac6-sub' }, 'How builds come together'),
    h('div', { class: 'ac6-grid3' },
      ac6Mini('1. Pick a job', 'Boss killer, crowd clearer, speed runner, or PvP duelist. The job decides everything else.'),
      ac6Mini('2. Pick legs', 'Legs set your weight budget and movement style. Heavy weapons need heavy legs or a tank.'),
      ac6Mini('3. Weapons that combo', 'Pair a stagger tool (shotgun, bazooka, missiles) with a punisher (pile bunker, laser blade, charged shots).'),
      ac6Mini('4. Feed the energy', 'Energy weapons and big boosters need a generator with output to spare. Watch the EN load bar.'),
      ac6Mini('5. Booster to match', 'Light builds want quick Quick Boosts; heavy builds want a booster whose ideal weight covers them.'),
      ac6Mini('6. Test, then tune', 'Run the AC Test in the Garage, check the numbers here, and swap one part at a time.')),
    ac6Source());
}

const AC6_SPEC_NOTES = {
  weapons: 'Guns and launchers for either hand, from the wikidot community table. Melee weapons have their own tab.',
  melee: 'Left arm only (or the left back with the Weapon Bay upgrade). Charged attack is what you get by holding the button; Hits is how many strikes one swing lands.',
  back: 'Shoulder weapons for either back slot. Max locks is how many targets one volley can lock on to.',
  shields: 'Left back only. Guard values apply in the short window right after raising the shield (for the VE-61PSA scutum, its idle values instead).'
};
function ac6Specs() {
  const chips = h('div', { class: 'chips ac6-spec-chips', role: 'group', 'aria-label': 'Part category' },
    [['types', 'Weapon types'], ...Object.entries(AC6_SETS).map(([k, v]) => [k, v.name])].map(([k, label]) => h('button', {
      type: 'button', class: ac6Spec === k ? 'active' : '', 'aria-pressed': String(ac6Spec === k), onclick: () => { ac6Spec = k; ac6Sort = { k: null, dir: -1 }; renderAc6(); }
    }, label)));
  if (ac6Spec === 'types') {
    return h('div', { class: 'ac6-pane' }, chips,
      h('div', { class: 'ac6-types' }, AC6_TYPES.map(([group, list]) => h('section', { class: 'ac6-type-group' },
        h('h4', {}, group),
        h('ul', {}, list.map(([n, dmg, d]) => h('li', {}, h('div', {}, h('b', {}, n), dmg ? h('span', { class: 'ac6-dmg ' + dmg }, dmg) : null), h('span', { class: 'muted small' }, d))))))),
      h('p', { class: 'muted small' }, 'Damage types matter because every part has separate kinetic, energy and explosive defense. Check an enemy\u2019s weak spot and bring the matching type.'),
      ac6Source());
  }
  const set = AC6_SETS[ac6Spec];
  const q = ac6Q.trim().toLowerCase();
  let rows = set.rows.filter((r) => !q || r.slice(0, 3).join(' ').toLowerCase().includes(q));
  if (ac6Sort.k != null) {
    const i = ac6Sort.k;
    const val = (r) => (typeof r[i] === 'number' ? r[i] : typeof r[i] === 'string' ? parseFloat(r[i]) || r[i] : -Infinity);
    rows = [...rows].sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * ac6Sort.dir; });
  }
  const th = (label, i) => h('th', { scope: 'col', 'aria-sort': ac6Sort.k === i ? (ac6Sort.dir > 0 ? 'ascending' : 'descending') : 'none' },
    h('button', { type: 'button', class: 'ac6-sort', onclick: () => { ac6Sort = { k: i, dir: ac6Sort.k === i ? -ac6Sort.dir : (i === 0 ? 1 : -1) }; renderAc6(); } },
      label, ac6Sort.k === i ? (ac6Sort.dir > 0 ? ' ▲' : ' ▼') : ''));
  const search = h('input', { type: 'search', id: 'ac6-q', placeholder: `Filter ${set.name.toLowerCase()} by name, maker or type`, value: ac6Q, maxlength: '60', 'aria-label': 'Filter parts' });
  search.addEventListener('input', (e) => { ac6Q = e.target.value; const pos = e.target.selectionStart; renderAc6(); const n = $('#ac6-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
  return h('div', { class: 'ac6-pane' }, chips,
    h('div', { class: 'ac6-row' }, search, h('span', { class: 'muted small' }, `${rows.length} of ${set.rows.length} · tap a heading to sort`)),
    h('div', { class: 'ac6-table-wrap' }, h('table', { class: 'ac6-table ac6-spec' },
      h('thead', {}, h('tr', {}, th('Name', 0), set.cols.map(([, label], i) => th(label, i + 1)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r[0]), r.slice(1).map((v) => h('td', { class: typeof v === 'number' || v == null || /^[\d.,]+×\d+$/.test(v) ? 'n' : '' }, ac6Fmt(v)))))))),
    !rows.length ? h('p', { class: 'empty' }, 'Nothing matches that filter.') : null,
    AC6_SPEC_NOTES[ac6Spec] ? h('p', { class: 'muted small' }, AC6_SPEC_NOTES[ac6Spec]) : null,
    ac6Source());
}

function ac6Source() {
  return h('p', { class: 'ac6-source muted small' },
    'Frame parts and arm weapons: ', ac6Link(AC6_SRC, 'Armored Core VI wiki (wikidot)'), ' community tables. Melee, back weapons and shields (patch 1.09): ',
    ac6Link('https://armoredcore.fandom.com/wiki/ARMORED_CORE_VI_FIRES_OF_RUBICON/Parts', 'Armored Core Wiki (Fandom)'), '. Both CC BY-SA 3.0. Default controls: ',
    ac6Link('https://armoredcore6.wiki.fextralife.com/Controls', 'Fextralife AC6 wiki'), '. Balance patches up to ',
    ac6Link('https://www.bandainamcoent.com/news/armored-core-vi-fires-of-rubicon-patch-notes-v-1-08', '1.08/1.09'),
    ' may have changed some values: the in-game Assembly screen is the final word.');
}

function initAc6() {
  if (!$('#ac6-guide')) return;
  // "Open the guide" link on the YouTube page's AC6 card
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('[data-ac6-open]'); if (!a) return;
    setTimeout(() => { const g = $('#ac6-guide'); if (g) g.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }, 60);
  });
  renderAc6();
}
initAc6();
