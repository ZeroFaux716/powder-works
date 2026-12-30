# Powder Works

A falling-sand sandbox where the chemistry and the machines are the same world: burn fuel in a cylinder and the
pressure drives a real piston, crank and flywheel. Powder Toy's materials and reactions, Algodoo's rigid parts,
hinges, motors, sliders and springs.

- Every element of the periodic table, with melting, boiling, heat capacity and density from real data
- Compounds worked out from electronegativity and valence (about 980 of them), acids, lye, smelting, thermite
- Gas pressure, flow with momentum, a gas law, heat, latent heat, liquids under pressure, buoyancy, radioactivity
- Boiling points that rise with pressure, so a sealed boiler builds steam and settles at a steady pressure
- Rigid parts built from cells, which melt, burn, rust and break apart
- Parts can be drawn over other parts and pass through the ones they cover, so you can build a crank, a
  piston and a connecting rod yourself
- Circuits: contacts, wire, switches, sensors, inverters, spark plugs, injectors, valves, heaters, pumps, electrodes
- Scenes: a two-stroke engine, an oil refinery, a chemistry bench, a reactor and more
- Undo/redo, save/open, five views (materials, pressure, heat, flow, burnt gas)
- Powder Toy's drawing keys: Shift-drag a line, Ctrl-drag (Cmd on a Mac) a filled box, Alt snaps them to 45° and
  squares, Ctrl+Shift-click fills an area. They work with every painting tool, including Part
- An adjustable grid (2 to 16 cells) with Snap, which locks lines, boxes, Block corners, joints and moved parts to it
- Compounds you discover stay in Made so far between visits and travel in save files
- Alloys: molten metals mix and dissolve carbon and other elements, melt lower for it, and oxygen blown through
  molten cast iron burns the carbon out first, making steel. Solid alloys you make (steel, cast iron, bronze,
  "nickel with 12% copper") appear in Made so far, and paint and build parts in that alloy
- Part strength from real hardness data: overloaded joints tear out (or crack, in brittle metal), hot metal is
  weaker, steel is stronger than iron, and brittle parts crack when they hit something. Joints turn amber and
  red as they near their limit
- Live information like Algodoo's: select a part for its mass, speed, spin, energies, momentum and temperature;
  a hinge or motor for its angle, rpm, torque and power; a slider or spring for position, stretch and force.
  Click any reading to graph it over the last 10 s; a selected part shows its velocity and joint forces as arrows

Play it at **https://zerofaux716.github.io/powder-works/** (rebuilt automatically from `main` whenever the checks pass).

## Transformers and overloads

The first scene is **Transformer**. Press Play and click either orange W with Move to change turns. Open the green secondary breaker to compare the primary current under load and at idle. The displays are instantaneous signed readings. Click a reading to see its waveform.

### Build your own transformer

1. On an empty bench, draw two separate Cable rectangles. Give them a gap of at least 16 cells to isolate the effect of the core.
2. Paint **Iron core** across the two nearest sides. The iron must touch edge to edge and run under the center of both winding symbols. It can be a bar or a ring.
3. Insert an **AC supply** and a **Winding** in the first loop. Set the winding to 10 turns. Insert a second **Winding** and a **Resistor** in the other loop. Start with 20 turns and 50 Ω. Place both windings over the iron. The cables stay electrically isolated.
4. Run the scene. Change the second winding to 5 turns to step down. For an air-core transformer, move the loops close together and orient their winding axes parallel. Changing current induces a voltage. A steady DC primary only induces a transient when its current changes.

### Try an overload

Select **Overload & arc**. The 12 V circuit on the left has one thin copper cell over a tray. Click it with Move to graph the temperature, or switch to Heat. At 1085 °C the hottest link opens and releases molten copper where there is space. Rewind and paint **Cable** across the thin spot to compare. Both gauges can melt. The right circuit arcs across a single air cell. Open the right breaker to cut the return path.

- A battery delivers 120 coulombs at its selected voltage and opens when spent. Voltage stays constant until cutoff. Batteries are single-use. Remove and replace one to start fresh.
- Regular and thin cables model 1 and 5 mΩ per full segment respectively. A link between two cable cells uses half of each cell's resistance. For a junction the meter shows the largest adjacent segment current. Heating sums each contribution using current squared times resistance.
- Cables, resistors, windings and internal resistances warm up and exchange heat with the material in their cell. Cooling is faster in liquid. The cable overlay can melt. The older logic Wire remains a signal path.
- One-cell gaps and open breakers can strike an arc at 32 simulated volts with a return path. An existing discharge has a lower holding threshold of 8 volts. A conducting arc has 5 Ω resistance and sparks the surrounding material. These are gameplay settings, not electrical design limits.

## Build a motor and generator

Press Play in **Motor & generator**. The left rotor starts from rest. The capacitor shifts the current in one winding so the two perpendicular windings create a rotating field. The belt drives the right rotor. Its winding sends alternating current through a resistor.

With **Move**, click the green breaker to cut or reconnect the load. Click **R** on the right to change resistance. Click a reading in the inspector to plot it over ten seconds. The meters show instantaneous quantities, so the voltage and current reverse and power fluctuates. A synchronous motor can settle back to the same average speed under load. Watch its current and shaft power as well as speed.

### From an empty bench

1. Make a roughly 14 by 14 cell iron Block. Use Hinge at the center to pin it to the background. Click with Magnet to magnetize, again to reverse, and once more to remove magnetization.
2. Draw a rectangle with four Cable strokes. Run its right edge vertically through the center of the rotor. Insert a Winding on that edge about five cells above the axle and an AC supply on the opposite edge. Both arrows should point down. Use Move to change direction. Keep the defaults of 12 V peak and 10 turns.
3. Draw another Cable from the top of the rectangle down to axle height, then across to the right edge. Insert a 50 mF Capacitor on this new vertical segment and a second Winding on its horizontal segment about six cells left of the axle, pointing right. Press Play. If it rocks, check that the two windings are in separate parallel paths, that only the horizontal winding has a series capacitor, and that the hinge is centered.
4. For the generator, make a second magnetized rotor and connect their hinges with Belt. Draw a separate cable loop with a Winding near the second axle, a Breaker and a Resistor. No battery is needed in this loop. Lower the resistance and check the load current. Magnetic field shows contributions from the rotors and coils.
5. In **Engine pump station**, combustion drives a magnetic flywheel. Its winding feeds a resistive Drive. The drive sends control pulses to the pump in proportion to absorbed electrical power, reaching full duty at 0.25 simulated watts.

### Wiring and measurements

- Cable cells join along edges. Crossings connect. Insert devices into straight runs with at least one cable cell on each side. The square symbol covers a single cell. Keep components several cells apart for easy selection. Shift-drag for a straight cable. Click a component with Move to edit it. Erase starting on a cable to strip electrical cells without deleting the rotor.
- A Battery supplies DC. AC supply gives a 0.5 Hz sine wave. Both have 0.5 Ω internal resistance. The arrow points toward the positive source terminal on a positive cycle. Positive current flows along the arrow, and voltage is the drop along it. Positive power means absorption. Negative power means delivery.
- Use Winding for both motors and generators. A winding with n turns has 1 + n/10 Ω resistance and 10 + n² mH air inductance. The inspector shows induced voltage and mechanical conversion power. An isolated winding can show voltage with zero current. A connected load changes current, force and braking torque.
- Cable is for electrical power. Wire, Switch, Field coil and Pickup retain the older control behavior for existing scenes. Drive connects the two systems. It models a fixed resistance and a control output. Pump pressure and downstream device demand do not feed back into that resistance.

### Model and limits

The solver routes loop currents through a spanning forest and balances voltage drops every 1/60 s. It includes resistive cable paths, nearby parallel coils and a shared flux term for each connected region of static iron. It uses backward Euler for capacitors and inductors. Capacitor voltage, inductor and winding current, drive duty accumulator and AC phase travel with saves and stamps. Magnet motion and winding force share the same flux gradient. This is a scaled sandbox model with fixed windings, softened magnetic dipoles and lumped components. Electrical power uses the unscaled physics engine units. The mechanical inspector separately scales forces and energies by 787 for its plate thickness convention. Fast transients are damped. Core flux uses a linear approximation. The model omits saturation, hysteresis, detailed battery chemistry and multi-cell plasma dynamics. Thermal masses and cooling rates are scaled for play. Charge and cable temperature persist in saves and stamps.

Run the tests with **npm test** after installing dependencies. To play offline, build a single **Powder Works.html** that opens from disk with **node tools/portable.mjs**.

## Layout

- `index.html`: the page's markup
- `src/sim/`: the simulation, as ES modules (no DOM; runs in Node for the tests):
  - `constants.js`, `materials.js`, `chemdata.js`, `tables.js`: the data
  - `grid.js`: the cell arrays, the physics world, and `G`, the shared state several modules change
  - `reactions.js` (heat, burning, chemistry, distilling), `electrics.js`, `neutrons.js`, `cells.js` (each cell's own update)
  - `flow.js` (pressure, gas and heat flow), `parts.js` (rigid parts), `joints.js`
  - `world.js` (one step, snapshots), `editing.js` (painting and filling), `scenes.js`
  - `energy.js`: chemistry driven by energy. Whether elements combine (only where that lowers the Gibbs
    energy), how hot it gets (from the enthalpy), when compounds fall apart, and which element wins when a
    compound meets another (per shared atom, the lower Gibbs energy, as on an Ellingham diagram: smelting,
    thermite, displacement), all from `thermo.gen.js`; how fast is Arrhenius' law with a calibrated barrier
  - `alloys.js`: a cell can hold one dissolved material. Molten metals blend and take in touching elements
    (carbon in iron up to a fifth of the atoms); what is dissolved lowers the melting point (ideal solution,
    Richards' rule) and heat conduction
  - `strength.js`: part strength (`strength.gen.js`, harder for alloys, softer when hot). Joints give way when
    the force on them passes what the metal round their pins can take; brittle parts crack on impact
  - `info.js`: the inspector's live readings for parts and joints, in real units (parts taken as 10 cm thick)
  - `sleep.js`: chunk sleeping. The gas, heat and air passes skip 16x16 chunks where everything has settled;
    a scan each frame wakes any chunk where something changed, and its neighbours
  - `index.js`: re-exports everything, plus the `Sim` object the tests use
- `src/ui.js`: the page's behaviour; `src/style.css`: its look
- `src/main.js` and `vite.config.js`: the entry point. For now the simulation and the page share one scope
  (the page reads the simulation's arrays directly), so the config joins them into one module.
- `tests/checks/`: self-checking tests. `npm test` runs them all (under 4 minutes) and reports pass or fail
  for each: every material simulates cleanly, gases layer, edges, springs and Rewind, the engine and crank,
  compounds and acids, thermite, the refinery's jars, the components scene, hydraulics, the fan wheel, the
  diesel hammer, critical mass, building parts over parts, steam, chunk sleeping, energy-driven chemistry, and alloys (sealed boilers, boiling under pressure, the steam piston). Math.random is seeded, so a run gives the same numbers every time.
  `node --test tests/checks/engine.test.js` runs one file.
- `tests/explore/`: the older scripts that print measurements rather than pass or fail, handy when tuning
  (`node tests/explore/test15.js` prints the engine's rpm, firings and fuel every 2 s)
- `tools/`: generators for the element and chemistry data tables (from Periodic-Table-JSON)
  - `gen_strength.py`: how strong each element is, into `src/sim/strength.gen.js`, from pymatgen's element data:
    hardness / 3 (Tabor's relation) for strength, bulk / shear modulus (Pugh's ratio) for brittleness, the melting
    point for elements without data. `tools/strength-report.md` lists sources, corrections and set-by-hand values.
  - `gen_thermo.py`: energy data (enthalpy and Gibbs energy against temperature) for every chemical material,
    into `src/sim/thermo.gen.js`, from NASA's thermodynamic tables (TM-4513, via Cantera's `data/` folder),
    textbook values, and estimates fitted to the real values. `tools/thermo-report.md` says where each number
    came from, how good the estimates are, and checks reactions against what really happens. To rebuild:
    `node tools/dump_chem.mjs > tools/chem_materials.json && python3 tools/gen_thermo.py <cantera>/data`

## Running

    npm install
    npm run dev        # live-reloading copy at http://localhost:5173
    npm run build      # the deployable page in dist/
    npm run preview    # serve dist/ to check the build

## Versions

The version lives in `package.json` and shows in the bottom-right corner with the commit the site was built
from (hover it for the build time). Bump the last number for fixes (0.1.0 → 0.1.1) and the middle one for new
features (0.1.0 → 0.2.0), then tag the commit: `git tag v0.2.0 && git push origin v0.2.0`. Save files carry
their own format number (`version`), which only changes when the save layout does, plus the game version that
wrote them (`game`).
