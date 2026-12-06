// The README's set pieces, filmed by tools/readme-media.mjs.
// Each piece is one seeded battle:
//   map, query     the page's ?map= and any other URL options
//   seed           the battle's seed (?record=)
//   warm           ticks run at a tiny viewport before filming (30 a second)
//   setup(review)  optional; review('hook(args)') calls sectorRenderReview,
//                  and whatever setup returns is handed to shot()
//   frames, fps    frame count and GIF rate; one frame writes a JPEG
//   ticks          battle ticks between frames (2 at 15 fps is real time)
//   shot(t, ctx)   the camera at t from 0 to 1, for sectorRenderReview.film:
//                  {x, y, z, tx, ty, tz, fov?, follow?}, heights above ground
//   events         {frameIndex: 'hook(args)'} run before that frame
//   size, colors   output size and GIF palette; budget in bytes
// Keep the camera still where you can: a GIF stores only the pixels that
// change between frames, so a moving camera costs two to three times the bytes.
// Circle round a point: angle in radians, 0 looking north (-z).
const orbit=(cx,cz,radius,angle)=>({x:cx-Math.sin(angle)*radius,z:cz+Math.cos(angle)*radius});

export const setPieces=[
 {
  // The README's hero: a British barrage walks onto the German line at Ypres,
  // seen over no man's land from the British side.
  name:'gameplay',file:'gameplay.gif',map:'trenches',query:{rain:'0'},
  size:[640,360],fps:15,frames:75,ticks:2,warm:240,
  setup:async review=>{await review('battery(-40,-40,25,1,-37,110,{x:25,z:-37})');return {};},
  shot:()=>({x:-12,y:4,z:-54,tx:24,ty:0,tz:-38,fov:50}),
 },
 {
  // A schoolhouse wing loses its bearing walls and comes down in dust.
  name:'collapse',file:'collapse.gif',map:'village',
  size:[480,270],fps:15,frames:60,ticks:2,warm:90,
  setup:review=>review('collapse("start","school")'),
  shot:(t,{at})=>({...orbit(at.x,at.z,16,1.45),y:3.2,tx:at.x,ty:3.5,tz:at.z,fov:55}),
 },
 {
  // Night raid at Ypres: flares go up over no man's land and light the wire.
  name:'flares',file:'flares.gif',map:'night-raid',
  size:[480,270],fps:15,frames:66,ticks:2,warm:300,
  setup:async review=>{await review('flare(4,-34)');await review('advance(24)');return {};},
  events:{30:'flare(14,-14)'},
  shot:()=>({x:-28,y:4.2,z:-44,tx:18,ty:0,tz:-27,fov:52}),
 },
 {
  // Rain at Ypres: soldiers slog along a flooded trench under a downpour.
  name:'rain',file:'rain.gif',map:'trenches',
  size:[480,270],fps:15,frames:60,ticks:2,warm:300,
  setup:async review=>{await review('flood(360)');return {};},
  shot:()=>({x:-4,y:4.5,z:5,tx:2,ty:0.3,tz:-2,fov:55,follow:{soldier:3,fixed:true}}),
 },
 {
  // Zero hour on the Spring Offensive: the last seconds of the bombardment,
  // whistles along the German line, and the storm troops going over behind
  // the creeping barrage (src/zero-hour.ts). Seen from behind the jump-off line.
  name:'zerohour',file:'zero-hour.gif',map:'spring-offensive',query:{tanks:'0'},
  size:[480,270],fps:15,frames:120,ticks:2,warm:690,
  shot:()=>({x:8,y:4.4,z:5,tx:-22,ty:0,tz:-3,fov:58,follow:{soldier:74,fixed:true}}),
 },
 {
  // Spring Offensive, March 1918: a German storm squad pushes west through
  // the lifting morning fog.
  name:'spring',file:'spring.gif',map:'spring-offensive',
  size:[480,270],fps:15,frames:60,ticks:2,warm:600,
  shot:()=>({x:2,y:2.6,z:-4,tx:-14,ty:0.6,tz:0,fov:55,follow:{soldier:70,fixed:true}}),
 },
 // Stills for the link preview (tools/brand-images.mjs), filmed with
 // `node tools/readme-media.mjs --social` into docs/media/social. Kept in the
 // repository so the preview can be re-composited with a new name in seconds.
 {
  // The hero: zero hour on the Spring Offensive, the bombardment on the
  // British line and the storm troops climbing out behind it.
  name:'social-zerohour',social:true,file:'zero-hour.jpg',budget:400_000,map:'spring-offensive',query:{tanks:'0'},
  size:[1280,640],warm:780,
  shot:()=>({x:8,y:4.4,z:5,tx:-22,ty:0,tz:-3,fov:58,follow:{soldier:74,fixed:true}}),
 },
 {
  // Verdun: Fleury's rubble field, wall stumps and heaps along the old street,
  // the French line among the snapped trees.
  name:'social-verdun',social:true,file:'verdun.jpg',map:'verdun',
  size:[640,400],warm:600,
  shot:()=>({x:-28,y:6,z:14,tx:-48,ty:0.4,tz:28,fov:55}),
 },
 {
  // Ypres in the rain: a flooded trench and soldiers slogging through it.
  name:'social-ypres',social:true,file:'ypres.jpg',map:'trenches',
  size:[640,400],warm:300,
  setup:async review=>{await review('flood(360)');return {};},
  shot:()=>({x:-4,y:4.5,z:5,tx:2,ty:0.3,tz:-2,fov:55,follow:{soldier:3,fixed:true}}),
 },
 {
  // Gallipoli at midday: over the beach to the pier, small craft and the fleet.
  name:'social-gallipoli',social:true,file:'gallipoli.jpg',map:'gallipoli',
  size:[640,400],warm:600,
  shot:()=>({x:-70,y:6,z:30,tx:-120,ty:0,tz:-4,fov:55}),
 },
 {
  // Stretcher bearers carrying a wounded man back across the trench line.
  name:'social-stretcher',social:true,file:'stretcher.jpg',map:'trenches',query:{rain:'0'},
  size:[640,400],warm:300,
  setup:async review=>{
   // Out in the open, where the trench walls do not hide the party.
   await review('stand(-3,-25,-2.297)');
   await review('stretcher(5)');
   return {x:await review('local().x'),z:await review('local().z'),h:await review('local().yaw')};
  },
  // Low and close, off to the right of the party five metres ahead of the player.
  shot:(t,{x,z,h})=>{const ax=Math.sin(h),az=-Math.cos(h),cx=Math.cos(h),cz=Math.sin(h);return {x:x+ax*0.8+cx*1.8,y:1.2,z:z+az*0.8+cz*1.8,tx:x+ax*5-cx*0.3,ty:0.8,tz:z+az*5-cz*0.3,fov:58};},
 },
];
