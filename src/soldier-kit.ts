import type { CharacterShape } from "./character-geometry";

// Period field kit for the three national armies, as parts in a soldier's
// upper-body or hip space (metres; -z is the soldier's front). Each list is
// merged into the soldier's one torso mesh or its hip batch, so a pouch costs
// triangles but never a draw call.
export type KitFaction = "british" | "german" | "french" | "anzac" | "ottoman";
export type KitPart = {
  name: string;
  at: [number, number, number];
  size: [number, number, number];
  tint: string;
  shape: CharacterShape;
  rotation?: [number, number, number];
  parent?: "upper" | "hips";
  // Below a pixel or two beyond the far-detail distance; left out of the far mesh.
  small?: boolean;
};

// The head and everything on it (helmet, hat, face, gas mask) is modelled in
// the older, larger head's units and drawn shrunk by headScale about the
// middle of the head (y = headPivot in upper-body space), so it is life size.
export const headScale = .78, headPivot = .66;
type Size = [number, number, number];
// Limb and body sizes (w, h, d in metres; thigh/shin/upperArm/forearm give w, d
// only, their lengths follow the rig). The national armies are drawn life-size
// on the same joints; the training figures keep their chunky proportions.
export function bodyFit(life: boolean) {
  if (!life) return {
    pelvis: [.43, .24, .3] as Size, torso: [.55, .55, .34] as Size, neck: [.13, .17, .14] as Size,
    thigh: [.225, .25], knee: [.185, .18, .2] as Size, shin: [.17, .2], puttee: [.19, .29, .215] as Size, boot: [.205, .145, .32] as Size,
    shoulder: [.195, .18, .21] as Size, upperArm: [.18, .2], armband: [.185, .065, .205] as Size, elbow: [.15, .145, .17] as Size, forearm: [.145, .17],
  };
  return {
    pelvis: [.38, .24, .27] as Size, torso: [.53, .55, .33] as Size, neck: [.105, .16, .115] as Size,
    thigh: [.19, .205], knee: [.155, .15, .165] as Size, shin: [.14, .155], puttee: [.15, .31, .155] as Size, boot: [.13, .16, .285] as Size,
    shoulder: [.165, .15, .17] as Size, upperArm: [.135, .145], armband: [.145, .06, .155] as Size, elbow: [.118, .118, .128] as Size, forearm: [.112, .122],
  };
}
// Collar facings: the German Bluse's darker field-grey collar, the French
// horizon blue collar (its patches are kit), the Ottoman collar a shade
// darker; British and ANZAC collars are the tunic's own khaki.
export const collarTint = (faction: KitFaction, shirt: string) =>
  faction === "german" ? "#4f5f55" : faction === "ottoman" ? shadeHex(shirt, .86) : faction === "french" ? shadeHex(shirt, .93) : shirt;
// Puttees are wound from the trouser cloth: khaki, field grey or horizon blue.
export const putteeTint = (_faction: KitFaction, trousers: string) => trousers;

export const kitFactions: readonly KitFaction[] = ["british", "german", "french", "anzac", "ottoman"];
export const isKitFaction = (faction?: string): faction is KitFaction =>
  !!faction && (kitFactions as readonly string[]).includes(faction);
// Gallipoli, 1915: no steel helmets. ANZAC soldiers wear the felt slouch hat
// (Australians) or the peaked "lemon squeezer" (New Zealanders), Ottoman
// soldiers the wrapped cloth kabalak. These armies draw their headgear as kit
// rather than as the shaped steel helmet.
// August 1914 (MapDefinition.era): the British went to war in the stiff
// service-dress cap and the Germans in the leather Pickelhaube under its cloth
// cover. Neither army had a steel helmet until 1915-16.
export type Era = 1914;
export const wearsHat = (faction?: string, era?: Era) =>
  faction === "anzac" || faction === "ottoman" || (era === 1914 && (faction === "british" || faction === "german"));
// Which ANZAC soldiers are New Zealanders in the lemon squeezer, and which have
// cut their trousers down to shorts in the August heat. Both follow the face,
// so a soldier's merged kit and its distant stand-in agree.
export const anzacDress = (look: number) => ({ hat: look % soldierLooks.length === 1 ? "lemonSqueezer" as const : "slouch" as const, shorts: look === 1 || look === 2 });

// Four faces per army: skin tone, hair colour and moustache. Picked from the
// soldier's id, so a squad is not one face repeated.
export const soldierLooks = [
  { skin: "#bba185", hair: "#4a3a2a", moustache: "none" },
  { skin: "#c6aa8c", hair: "#5e4a33", moustache: "clipped" },
  { skin: "#ad9073", hair: "#2e261e", moustache: "full" },
  { skin: "#b89b7c", hair: "#6f5a42", moustache: "none" },
] as const;
// Faces for the Gallipoli armies: sunburnt Australians and New Zealanders,
// and Ottoman soldiers, nearly all of whom wore a moustache.
const factionLooks: Partial<Record<KitFaction, readonly { skin: string; hair: string; moustache: "none" | "clipped" | "full" }[]>> = {
  anzac: [
    { skin: "#a87d58", hair: "#6a5236", moustache: "none" },
    { skin: "#b48a66", hair: "#4a3a2a", moustache: "clipped" },
    { skin: "#9b7250", hair: "#7c6142", moustache: "none" },
    { skin: "#ae845f", hair: "#3a2e22", moustache: "full" },
  ],
  ottoman: [
    { skin: "#a8865f", hair: "#231d17", moustache: "full" },
    { skin: "#b59470", hair: "#2e261e", moustache: "clipped" },
    { skin: "#9b7a57", hair: "#1c1814", moustache: "full" },
    { skin: "#ae8c68", hair: "#3a2f24", moustache: "none" },
  ],
};
export const looksFor = (faction?: string) => factionLooks[faction as KitFaction] ?? soldierLooks;
export const soldierLookFor = (id: number) => {
  const n = Math.sin((id + 1) * 91.7 + 17.3) * 43758.5453;
  return Math.floor((n - Math.floor(n)) * soldierLooks.length);
};

const webbing = { british: "#8d8466", german: "#4b4136", french: "#5a4a37", anzac: "#958a69", ottoman: "#5a4732" };
const brass = "#7d7556";
// A point on the front of the torso at height-independent width x, standing
// `lift` off the cloth, with the yaw that turns a part's face along the curve.
function front(x: number, lift: number, rx = .29, rz = .175) {
  const u = Math.min(.97, Math.abs(x) / rx), surface = rz * Math.sqrt(1 - u * u);
  const yaw = -Math.atan2(x / (rx * rx), surface / (rz * rz)) * 180 / Math.PI;
  return { z: -(surface + lift), yaw };
}
function sideStrap(name: string, from: [number, number, number], to: [number, number, number], width: number, tint: string): KitPart {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz);
  // Roll in the xy plane, then pitch toward the body's curve.
  const roll = Math.atan2(-dx, dy) * 180 / Math.PI, pitch = Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI;
  return { name, at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], size: [width, length, .016], tint, shape: "limb", rotation: [pitch, 0, roll] };
}

export function faceParts(look: number, faction?: string): KitPart[] {
  const looks = looksFor(faction);
  const { skin, hair, moustache } = looks[look % looks.length];
  const lip = shadeHex(skin, .78);
  const parts: KitPart[] = [
    // A shaped nose (bridge, tip and nostril wings), a little broader on some faces.
    { name: "nose", at: [0, .662, -.142], size: [.046 + (look % 2) * .008, .082, .05], tint: skin, shape: "nose", small: true },
    { name: "lip", at: [0, .594, -.131], size: [.06, .016, .018], tint: lip, shape: "soft", small: true },
  ];
  for (const side of [-1, 1]) {
    parts.push({ name: "eye white", at: [side * .053, .694, -.12], size: [.034, .018, .016], tint: "#aea38f", shape: "soft", small: true });
    parts.push({ name: "eye", at: [side * .051, .694, -.1265], size: [.016, .017, .008], tint: "#2e251c", shape: "soft", small: true });
    parts.push({ name: "brow", at: [side * .056, .724, -.137], size: [.058, .012, .016], tint: hair, shape: "limb", rotation: [-6, side * 14, side * (look % 2 ? 4 : 9)], small: true });
  }
  if (moustache === "clipped")
    parts.push({ name: "moustache", at: [0, .617, -.141], size: [.05, .016, .02], tint: hair, shape: "soft", small: true });
  if (moustache === "full") {
    parts.push({ name: "moustache", at: [0, .616, -.14], size: [.1, .024, .028], tint: hair, shape: "soft", small: true });
    for (const side of [-1, 1])
      parts.push({ name: "moustache end", at: [side * .05, .604, -.132], size: [.03, .022, .022], tint: hair, shape: "soft", rotation: [0, 0, side * 30], small: true });
  }
  return parts;
}
// A colour `k` times as bright (k < 1 darker).
export const shadeHex = (hex: string, k: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join("");

// The national kit, on top of the shared tunic, belt, braces and pack.
export function factionKit(faction: KitFaction, shirt: string, helmet: string, look = 0, era?: Era): KitPart[] {
  const parts: KitPart[] = [], strap = webbing[faction];
  const pouch = (name: string, x: number, y: number, w: number, h: number, d: number, tint: string, lift = .03) => {
    const { z, yaw } = front(x, lift + d / 2);
    parts.push({ name, at: [x, y, z], size: [w, h, d], tint, shape: "pouch", rotation: [0, yaw, 0] });
    parts.push({ name: "pouch flap", at: [x, y + h * .36, z - d * .5], size: [w * 1.04, h * .3, .012], tint, shape: "pouch", rotation: [0, yaw, 0], small: true });
  };
  if (faction === "british") {
    // 1908 web equipment: five pockets a side in two tiers on the chest.
    for (const side of [-1, 1]) {
      for (const x of [.065, .13, .195]) pouch("ammunition pouch", side * x, .12, .062, .11, .07, strap);
      for (const x of [.095, .165]) pouch("ammunition pouch", side * x, .235, .066, .1, .062, strap);
      parts.push({ name: "breast pocket", at: [side * .12, .4, front(.12, .008).z], size: [.11, .04, .016], tint: shirt, shape: "pouch", rotation: [0, front(side * .12, 0).yaw, 0], small: true });
    }
    // The Brodie's bowl and brim are one pressed shell (the helmet part);
    // its rolled rim and the liner rivet catch the light.
    if (era === 1914) parts.push(...serviceCap(shirt));
    else parts.push({ name: "helmet rivet", at: [0, .87, -.008], size: [.03, .016, .03], tint: helmet, shape: "disc", small: true });
    parts.push({ name: "water bottle", at: [.255, -.02, .07], size: [.085, .17, .075], tint: "#6c6650", shape: "limb" });
    parts.push({ name: "spade carrier", at: [0, -.03, .2], size: [.19, .13, .06], tint: strap, shape: "pouch" });
    parts.push({ name: "spade helve", at: [-.245, -.06, .1], size: [.032, .34, .032], tint: "#6e5338", shape: "limb", rotation: [-14, 0, 0] });
    parts.push({ name: "bayonet scabbard", at: [-.235, -.13, .02], size: [.034, .42, .022], tint: "#3b3428", shape: "limb", rotation: [-18, 0, 4] });
  }
  if (faction === "german") {
    // M1909 belt pouches, three a side, on Y-straps.
    for (const side of [-1, 1])
      for (const x of [.085, .15, .215]) pouch("ammunition pouch", side * x, .075, .062, .105, .078, "#4f4436");
    if (era === 1914) parts.push(...pickelhaube());
    else {
      for (const side of [-1, 1])
        parts.push({ name: "helmet lug", at: [side * .197, .835, -.03], size: [.034, .016, .034], tint: helmet, shape: "disc", rotation: [0, 0, 90], small: true });
      // Fluted gas mask canister on its sling across the chest (none in 1914).
      parts.push({ name: "gas mask canister", at: [-.235, .14, -.07], size: [.098, .16, .098], tint: "#59604f", shape: "limb", rotation: [0, 0, -6] });
      parts.push({ name: "gas mask canister lid", at: [-.239, .225, -.07], size: [.104, .02, .104], tint: "#4b5143", shape: "disc", rotation: [0, 0, -6], small: true });
      parts.push(sideStrap("gas mask sling", [.15, .47, -.15], [-.215, .23, -.115], .022, "#5d5546"));
    }
    parts.push({ name: "bread bag", at: [.235, -.05, .09], size: [.1, .19, .2], tint: "#6f6852", shape: "pouch" });
    parts.push({ name: "canteen", at: [.29, -.05, .14], size: [.07, .16, .11], tint: "#5d4e3b", shape: "pouch" });
    parts.push({ name: "spade blade", at: [-.2, -.09, .15], size: [.04, .17, .14], tint: "#3d352a", shape: "pouch", rotation: [-8, 0, 0] });
    parts.push({ name: "spade haft", at: [-.2, .07, .15], size: [.03, .2, .03], tint: "#6e5338", shape: "limb", rotation: [-8, 0, 0] });
    parts.push({ name: "bayonet scabbard", at: [-.25, -.12, .0], size: [.034, .38, .022], tint: "#2f2b25", shape: "limb", rotation: [-16, 0, 4] });
  }
  if (faction === "french") {
    // Three Lebel pouches: two in front, one behind.
    for (const side of [-1, 1]) pouch("ammunition pouch", side * .14, .075, .12, .12, .085, "#5f4c37");
    parts.push({ name: "back ammunition pouch", at: [0, .03, .21], size: [.13, .11, .075], tint: "#5f4c37", shape: "pouch" });
    // Musette and round bidon, their slings crossing on the chest.
    parts.push({ name: "musette bag", at: [-.245, -.05, .07], size: [.09, .2, .22], tint: "#7a7258", shape: "pouch" });
    parts.push({ name: "canteen", at: [.265, -.03, .06], size: [.19, .07, .19], tint: "#5b5444", shape: "disc", rotation: [0, 0, 90] });
    parts.push(sideStrap("musette sling", [.16, .47, -.145], [-.235, .06, -.1], .026, "#6d664f"));
    parts.push(sideStrap("canteen sling", [-.16, .47, -.145], [.25, .07, -.1], .022, "#4c4232"));
    // Double-breasted greatcoat: the second row of buttons.
    for (let i = 0; i < 5; i++)
      parts.push({ name: "coat button", at: [-.07, .09 + i * .073, front(-.07, .002).z], size: [.017, .017, .009], tint: "#515345", shape: "disc", rotation: [90, 0, 0], small: true });
    parts.push({ name: "bayonet scabbard", at: [-.23, -.16, .03], size: [.03, .5, .02], tint: "#2f2f2a", shape: "limb", rotation: [-16, 0, 4] });
    // The skirts buttoned back for marching, showing the lighter lining.
    for (const side of [-1, 1])
      parts.push({ name: "turned coat tail", at: [side * .2, -.02, -.07], size: [.12, .16, .03], tint: "#7d97a3", shape: "pouch", rotation: [4, side * -55, side * -8], parent: "hips" });
  }
  if (faction === "anzac") {
    // 1908 web equipment over the khaki shirt, as the British wore it.
    for (const side of [-1, 1]) {
      for (const x of [.065, .13, .195]) pouch("ammunition pouch", side * x, .12, .062, .11, .07, strap);
      for (const x of [.095, .165]) pouch("ammunition pouch", side * x, .235, .066, .1, .062, strap);
      parts.push({ name: "shirt pocket", at: [side * .12, .4, front(.12, .008).z], size: [.1, .045, .016], tint: shirt, shape: "pouch", rotation: [0, front(side * .12, 0).yaw, 0], small: true });
    }
    parts.push({ name: "water bottle", at: [.255, -.02, .07], size: [.085, .17, .075], tint: "#6c6650", shape: "limb" });
    parts.push({ name: "haversack", at: [-.24, -.06, .08], size: [.09, .19, .21], tint: "#8f8664", shape: "pouch" });
    parts.push({ name: "bayonet scabbard", at: [-.235, -.13, .02], size: [.034, .42, .022], tint: "#3b3428", shape: "limb", rotation: [-18, 0, 4] });
    parts.push({ name: "spade helve", at: [.235, -.08, .13], size: [.032, .3, .032], tint: "#6e5338", shape: "limb", rotation: [-14, 0, 0] });
    parts.push(...anzacHat(look, helmet));
  }
  if (faction === "ottoman") {
    // Leather cartridge pouches on the belt, three a side, German pattern.
    for (const side of [-1, 1])
      for (const x of [.085, .15, .215]) pouch("ammunition pouch", side * x, .075, .062, .1, .075, "#5e4a33");
    parts.push({ name: "bread bag", at: [.235, -.05, .09], size: [.1, .19, .2], tint: "#7b6f52", shape: "pouch" });
    parts.push({ name: "canteen", at: [-.27, -.05, .12], size: [.16, .07, .16], tint: "#5d4e3b", shape: "disc", rotation: [0, 0, 90] });
    parts.push(sideStrap("canteen sling", [.16, .47, -.145], [-.25, .06, -.1], .022, "#4c4232"));
    parts.push({ name: "bayonet scabbard", at: [-.23, -.13, .0], size: [.034, .4, .022], tint: "#2f2b25", shape: "limb", rotation: [-16, 0, 4] });
    // The kabalak: cloth wound in overlapping bands round a light frame, with
    // no brim, so a man could press his forehead to the ground in prayer.
    parts.push({ name: "kabalak", at: [0, .83, -.006], size: [.29, .21, .31], tint: helmet, shape: "kabalak" });
    // The wound bands cross the crown on a slant, alternately left and right.
    for (const [i, y] of [.77, .81, .85, .885].entries())
      parts.push({ name: "kabalak wrap", at: [0, y, -.006], size: [.305 - i * .03, .032, .325 - i * .032], tint: i % 2 ? "#6f6243" : "#a19066", shape: "disc", rotation: [i % 2 ? 9 : -8, 0, i % 2 ? -6 : 5], small: i > 1 });
  }
  return parts;
}

// What each army carries on its back, in battle order. These shapes are what
// tells the armies apart at a distance, from behind and in silhouette.
export function backKit(faction: KitFaction, shirt: string): KitPart[] {
  const roll = (name: string, from: [number, number, number], to: [number, number, number], thick: number, tint: string): KitPart => {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], length = Math.hypot(dx, dy, dz);
    const roll = Math.atan2(-dx, dy) * 180 / Math.PI, pitch = Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI;
    return { name, at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], size: [thick, length + thick * .6, thick], tint, shape: "limb", rotation: [pitch, 0, roll] };
  };
  const strap = webbing[faction];
  if (faction === "british" || faction === "anzac") return [
    // 1908 pattern haversack worn on the back, the mess tin in its khaki
    // cover strapped to the flap; the straps over the shoulders.
    { name: "haversack", at: [0, .29, .225], size: [.3, .27, .11], tint: faction === "anzac" ? "#8f8664" : "#857d5e", shape: "pouch" },
    { name: "haversack top", at: [0, .385, .277], size: [.31, .1, .022], tint: faction === "anzac" ? "#867d5c" : "#7c7457", shape: "pouch", small: true },
    { name: "mess kit cover", at: [0, .27, .292], size: [.18, .13, .05], tint: "#77704f", shape: "pouch" },
    { name: "groundsheet roll", at: [0, .13, .235], size: [.085, .3, .085], tint: "#5e5b46", shape: "limb", rotation: [0, 0, 90] },
    ...[-1, 1].map((side) => roll("webbing brace", [side * .13, .5, -.06], [side * .12, .42, .2], .045, strap)),
  ];
  if (faction === "german") return [
    // Sturmgepäck (1916 on): the greatcoat rolled in the Zeltbahn and bent
    // in a horseshoe round the mess tin, on the back straps.
    { name: "mess tin kochgeschirr", at: [0, .3, .245], size: [.2, .18, .12], tint: "#4f5a4e", shape: "pouch" },
    { name: "mess tin lid", at: [0, .4, .245], size: [.205, .03, .125], tint: "#475045", shape: "pouch", small: true },
    roll("greatcoat roll", [-.17, .2, .24], [-.15, .44, .25], .09, "#5d6458"),
    roll("greatcoat roll", [.17, .2, .24], [.15, .44, .25], .09, "#5d6458"),
    roll("greatcoat roll", [-.17, .47, .25], [.17, .47, .25], .095, "#5d6458"),
    { name: "zeltbahn strap", at: [0, .47, .25], size: [.05, .1, .1], tint: "#2f2a24", shape: "limb", small: true },
    ...[-1, 1].map((side) => roll("webbing brace", [side * .13, .5, -.06], [side * .12, .42, .2], .04, strap)),
  ];
  if (faction === "french") return [
    // The tall Mle 1893 pack, the blanket rolled over its top and down its
    // sides, the gamelle strapped above.
    { name: "pack", at: [0, .27, .245], size: [.33, .42, .15], tint: "#4d4a3f", shape: "pouch" },
    roll("blanket roll", [-.19, .1, .25], [-.18, .48, .25], .085, "#7a6d5c"),
    roll("blanket roll", [.19, .1, .25], [.18, .48, .25], .085, "#7a6d5c"),
    roll("blanket roll", [-.19, .51, .25], [.19, .51, .25], .09, "#7a6d5c"),
    { name: "mess tin gamelle", at: [0, .6, .25], size: [.11, .14, .09], tint: "#6f7466", shape: "pouch" },
    { name: "tent canvas", at: [0, .25, .33], size: [.3, .2, .03], tint: "#6c6957", shape: "pouch", small: true },
    ...[-1, 1].map((side) => roll("shoulder strap", [side * .13, .5, -.06], [side * .12, .42, .21], .04, "#4a3b2c")),
  ];
  // Ottoman: the blanket rolled and slung over the left shoulder to the
  // right hip, front and back, over a small canvas pack.
  return [
    { name: "haversack", at: [0, .3, .215], size: [.27, .24, .09], tint: "#6d6247", shape: "pouch" },
    roll("blanket roll", [-.2, .5, -.12], [.24, .06, -.19], .085, "#6f5d44"),
    roll("blanket roll", [-.2, .5, .14], [.24, .06, .2], .085, "#6f5d44"),
    { name: "blanket roll", at: [-.22, .51, .01], size: [.085, .3, .1], tint: "#6f5d44", shape: "limb", rotation: [90, 0, 0] },
  ];
}

// Tunic details for each army: shoulder straps, skirt pockets and buttons.
export function uniformParts(faction: KitFaction, shirt: string, look: number): KitPart[] {
  const parts: KitPart[] = [], dark = shadeHex(shirt, .86);
  for (const side of [-1, 1]) {
    if (faction !== "anzac")
      parts.push({ name: "shoulder board", at: [side * .19, .51, -.005], size: [.06, .014, .15], tint: faction === "german" ? "#56665c" : dark, shape: "pouch", rotation: [0, 0, side * -18] });
    parts.push({ name: "shoulder strap button", at: [side * .155, .528, -.06], size: [.016, .008, .016], tint: faction === "british" || faction === "anzac" ? brass : "#585a4d", shape: "disc", rotation: [0, 0, side * -18], small: true });
    if (faction === "british" || faction === "german" || faction === "ottoman") {
      // Skirt pockets: the German Bluse's flaps sit on a slant.
      const slant = faction === "german" ? side * 14 : 0;
      parts.push({ name: "skirt pocket", at: [side * .14, .0, -.172], size: [.12, .1, .02], tint: shirt, shape: "pouch", rotation: [6, side * -24, slant], parent: "hips", small: true });
      parts.push({ name: "skirt pocket lid", at: [side * .14, .045, -.18], size: [.125, .04, .02], tint: dark, shape: "pouch", rotation: [6, side * -24, slant], parent: "hips" });
    }
    if (faction === "ottoman")
      parts.push({ name: "breast pocket", at: [side * .12, .4, front(.12, .008).z], size: [.1, .045, .016], tint: dark, shape: "pouch", rotation: [0, front(side * .12, 0).yaw, 0], small: true });
    if (faction === "french") {
      // Collar patches with the regimental number.
      parts.push({ name: "collar patch", at: [side * .07, .49, -.075], size: [.035, .04, .012], tint: "#3d4d6b", shape: "pouch", rotation: [0, side * -40, 0], small: true });
      parts.push({ name: "collar number", at: [side * .072, .49, -.083], size: [.016, .02, .006], tint: "#a8904e", shape: "pouch", rotation: [0, side * -40, 0], small: true });
    }
    if (faction === "german" && look % 2)
      // Some men wore the Litzen of a Guards or long-service regiment.
      parts.push({ name: "collar patch", at: [side * .065, .495, -.078], size: [.03, .03, .01], tint: "#9aa093", shape: "pouch", rotation: [0, side * -40, 0], small: true });
  }
  return parts;
}

// The ANZAC hat on soldier look `look`, in upper-body space. The Australian
// slouch hat has its left brim turned up and pinned with the Rising Sun; the New
// Zealand hat is pinched to a peak and wears a coloured band in its puggaree.
export function anzacHat(look: number, felt: string): KitPart[] {
  const puggaree = "#9a8d68";
  if (anzacDress(look).hat === "lemonSqueezer") return [
    { name: "hat crown", at: [0, .85, -.006], size: [.28, .2, .29], tint: felt, shape: "lemonSqueezer" },
    { name: "hat brim", at: [0, .758, -.006], size: [.56, .02, .58], tint: felt, shape: "disc" },
    { name: "hat puggaree", at: [0, .783, -.006], size: [.3, .04, .31], tint: puggaree, shape: "disc" },
    { name: "hat flash", at: [0, .785, -.006], size: [.302, .014, .312], tint: "#8c3b2e", shape: "disc", small: true },
  ];
  return [
    { name: "hat crown", at: [0, .835, -.006], size: [.3, .17, .32], tint: felt, shape: "slouchCrown" },
    { name: "hat brim", at: [.04, .756, -.006], size: [.5, .02, .6], tint: felt, shape: "disc" },
    // The turned-up side stands against the crown.
    { name: "turned-up hat brim", at: [-.19, .825, -.006], size: [.16, .02, .44], tint: felt, shape: "disc", rotation: [0, 0, -78] },
    { name: "hat puggaree", at: [0, .775, -.006], size: [.31, .035, .33], tint: puggaree, shape: "disc" },
    { name: "hat badge", at: [-.205, .85, -.006], size: [.012, .05, .06], tint: "#8f8a72", shape: "disc", rotation: [0, 0, 90], small: true },
  ];
}

// 1914 British: the service-dress cap in the tunic's khaki, its stiffened
// crown wider than the band, a leather peak and the regimental badge.
export function serviceCap(khaki: string): KitPart[] {
  return [
    { name: "cap crown", at: [0, .82, -.004], size: [.31, .13, .34], tint: khaki, shape: "serviceCap" },
    { name: "cap top", at: [0, .884, -.004], size: [.29, .012, .32], tint: shadeHex(khaki, 1.06), shape: "disc" },
    { name: "cap band", at: [0, .775, -.004], size: [.28, .04, .3], tint: shadeHex(khaki, .86), shape: "disc" },
    { name: "cap peak", at: [0, .763, -.17], size: [.22, .014, .11], tint: "#2f281f", shape: "disc", rotation: [-14, 0, 0] },
    { name: "cap badge", at: [0, .8, -.162], size: [.034, .042, .01], tint: "#8f8a72", shape: "disc", rotation: [90, 0, 0], small: true },
  ];
}
// 1914 German: the leather Pickelhaube under its reed-green cloth cover, with
// the front and neck peaks, the spike on its base, and the regiment's number
// in red on the front of the cover.
export const pickelhaubeCover = "#7c7d63";
export function pickelhaube(): KitPart[] {
  const cover = pickelhaubeCover;
  return [
    { name: "pickelhaube", at: [0, .835, -.004], size: [.31, .22, .36], tint: cover, shape: "pickelhaube" },
    { name: "pickelhaube front peak", at: [0, .742, -.165], size: [.25, .014, .12], tint: "#2a241d", shape: "disc", rotation: [-16, 0, 0] },
    { name: "pickelhaube neck peak", at: [0, .748, .17], size: [.26, .014, .12], tint: cover, shape: "disc", rotation: [14, 0, 0] },
    { name: "pickelhaube spike base", at: [0, .948, -.004], size: [.075, .03, .075], tint: cover, shape: "disc" },
    { name: "pickelhaube spike", at: [0, .99, -.004], size: [.032, .08, .032], tint: shadeHex(cover, .9), shape: "limb" },
    { name: "pickelhaube regiment number", at: [0, .8, -.172], size: [.06, .03, .01], tint: "#8a3a2c", shape: "pouch", rotation: [-12, 0, 0], small: true },
  ];
}

// First person only: the cuffs and wrists of your own arms, which fill the
// bottom of the screen. y is measured up the forearm from the wrist.
export function viewCuffParts(faction: KitFaction, shirt: string, skin: string): KitPart[] {
  const cuff = {
    // Field-grey Brandenburg cuff, a shade darker than the sleeve.
    german: { at: .046, size: [.164, .08, .184], tint: "#56665c", rotation: [0, 0, 0] },
    // Horizon blue, cut at a slant.
    french: { at: .04, size: [.162, .06, .182], tint: "#7d96a3", rotation: [0, 0, 9] },
    // Plain khaki band.
    british: { at: .044, size: [.16, .05, .18], tint: "#6c6749", rotation: [0, 0, 0] },
    // Ottoman khaki, plain.
    ottoman: { at: .044, size: [.16, .05, .18], tint: "#6c6245", rotation: [0, 0, 0] },
    // ANZAC sleeves are rolled above the elbow: the wrist is bare.
    anzac: undefined,
  }[faction];
  if (!cuff) return [{ name: "wrist", at: [0, .004, 0], size: [.074, .07, .068], tint: skin, shape: "limb" }];
  return [
    { name: "wrist", at: [0, .004, 0], size: [.074, .07, .068], tint: skin, shape: "limb" },
    { name: "turned cuff", at: [0, cuff.at, 0], size: cuff.size as [number, number, number], tint: cuff.tint, shape: "pouch", rotation: cuff.rotation as [number, number, number] },
    { name: "cuff seam", at: [0, cuff.at + cuff.size[1] / 2, 0], size: [cuff.size[0] * 1.01, .008, cuff.size[2] * 1.01], tint: shirt, shape: "disc", rotation: cuff.rotation as [number, number, number] },
  ];
}
