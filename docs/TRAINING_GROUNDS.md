# Training grounds

Open `?map=training` from the map selector or the published game URL. This is a separate field-training camp with ten numbered stations, no match time limit and no random artillery. It uses the real weapons, projectiles, AI, collision, damage, terrain deformation and building-collapse systems.

| Station | Required actions |
| --- | --- |
| Movement & cover | Walk and sprint into marked checkpoints, crouch and stand, hop in the jump lane, mantle the brick wall, switch camera views and fire from a real trench firing step |
| Weapon range | Rifle hit, reload, scoped hit, machine-gun hit, pistol hit, close-range flame damage, AR-01 hit, and emplacement setup, firing, reload and packing |
| Grenades & smoke | Place a grenade explosion near the target group and let smoke bloom |
| Bayonet lane | Land a normal thrust and a sprinting charge (press melee when the HUD shows **V · BAYONET CHARGE**); the lesson also points to the whistle that takes a squad over the top |
| Fire support | Find the stated grid coordinate on the tactical map, call artillery there, and observe the impact |
| Demolition yard | Breach the two-story house, fell the marked pine and cut a crater; continue destroying supports to experiment with full collapse |
| Gas drill | Select Gas Shells on the tactical map, fire on the highlighted sector, seal your gas mask, enter the cloud and use a health pack at the aid post |
| Tank handling | Board the Mark IV, steer through the marked gate to the firing bay, hit the target with the side-mounted cannon, and climb out |
| Squad exercise | Observe real suppression/cover reactions and defeat two enemies alongside friendly bots |
| Final exercise | Screen the approach with smoke or shell flag C, advance with your squad, clear defenders, and secure the flag |

The British recruit depot has a training sergeant at the muster yard. The signed camp road separates the weapon range from the grenade bay, follows the rear of the ranges, and links the fire-support lanes to the gas, tank, squad, and final exercises. The rifle range and grenade bay face into their own earth banks.

Guided training starts at Movement & cover. A gold circle marks the current ground checkpoint, and a label points out the target, equipment or obstacle. The top-left panel shows the station, its progress and the direction and distance to the marker. The lower-center prompt names the current action and uses the player's bindings. The fire-support lesson gives a grid reference for the player to locate. The other tactical-map drills highlight their target sectors. The weapon range issues each kit when its drill comes up.

When a station is complete, the marker moves to the camp road. Follow the bends or reach the next entrance directly to start the exercise. The movement station marks the trench ramp on the way out. Escape opens direct station selection, service rifle/marksman/support kits, faction equipment, Free practice, resupply and replay. Free practice lets players bring a chosen kit and use any numbered board to move between stations. Replay clears the selected station's progress and restores the authored terrain and structures. Course progress lasts for the current page session. Restarting a partially finished Gas drill begins with a fresh strike.

The final exercise gives capture credit once the defenders are clear, your team owns flag C, and you have entered its zone during the exercise. If allies took the flag first, enter the secured zone to finish. Guided mode then opens a debrief with options to choose a battlefield, replay the final exercise, or enter Free Practice.

Flame kits sit beside the supply tables and use the ordinary interact/pickup mechanic. Resupply restores primary and pistol ammunition, grenades, smoke, health and the player's artillery charge. Training does not alter weapon damage, handling, projectile speed or explosive power. Guided fire support and demolition recharge once the barrage ends. Guided grenade and smoke practice restocks exhausted throws once they land.

Range opponents stay passive; one target moves using ordinary movement. The last two exercises run normal bot decision-making with friendly and enemy soldiers. Defeated targets return for repeat practice; final defenders stay defeated so the player can secure the objective. Player deaths use the ordinary death/respawn lifecycle with a shorter training delay and return to the selected checkpoint and equipment. Inactive actors remain disabled.

`TrainingSession` owns scenario setup and completion recognition outside the normal match rules. A scenario command callback supplies passive/moving targets or delegates to the real `botCommand`; ordinary matches have no override. Completion consumes real simulation events and state, including projectile impacts, reloads, stance changes, smoke, melee hits, artillery and structural changes. Idle time does not pass a lesson.

The CI render matrix includes the camp. Overview views show its layout, and the ground views start the weapon exercise with real targets. Regression tests exercise all ten stations with actual simulation commands, explosions and AI, including negative cases for missed shots, firing flame into empty space and being absent from the captured flag. The hosted browser also sends normal keyboard/mouse events to check movement, crouch, view switching, aim/fire/reload, the tactical map, gas exposure and first aid, the transition to the tank yard, grid targeting, faction equipment and station selection. Software-rendered screenshots are visual evidence, not a hardware performance benchmark.

## First-player playtest

Use three people who have never played Sector Control. Start each on the same revision of the game's home page with a desktop keyboard and mouse. Give one instruction: **“Finish training, enter a live battle, and take an objective.”** Let the player choose their route and battlefield. Record which mode they enter: some modes have an elimination objective.

For each session, record the build SHA, first station where the player stalls, what they tried, and whether they recovered unaided. Record whether they reached the debrief, entered a live battle, could explain its first objective in their own words, and contributed to it. If they stop early, record the last action and elapsed time. Ask what they expected to happen before offering help; mark subsequent progress as assisted.

| Session | First stall and elapsed time | Recovery or hint | Debrief reached | Live map and mode | Player's description of objective | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

Fix the earliest obstacle shared by two players, then repeat that section with a fresh player. Keep identifying details out of shared notes.
