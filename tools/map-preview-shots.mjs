// The map picker's card pictures, rendered by tools/map-previews.mjs.
// view: camera for the shot. ticks: simulation steps before the capture.
// survey: stand at the game's fixed review viewpoint instead of the spawn;
// a string names one of that map's detail viewpoints.
export const previewShots={
 'fort-vaux':{view:'third',ticks:420},
 zeppelin:{view:'third',ticks:420,survey:'top'},
 training:{view:'third',ticks:60,survey:true},
 verdun:{view:'third',ticks:600},
 // Late enough that the morning fog has mostly lifted off the field.
 'spring-offensive':{view:'third',ticks:3300},
 trenches:{view:'third',ticks:540},
 'night-raid':{view:'third',ticks:540,survey:'trench-dugout'},
 gallipoli:{view:'third',ticks:600,survey:'summit'},
 headland:{view:'third',ticks:540},
 village:{view:'third',ticks:540,survey:'street'},
 // Not in the picker, but its card shows when ?map=industrial is open.
 industrial:{view:'third',ticks:540},
};
