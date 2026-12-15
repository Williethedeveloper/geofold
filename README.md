# GeoFold classroom demo

An interactive lab for comparing synthetic outcrops, structural measurements, geological maps and sections. Built from Williethedeveloper/geofold at commit `69b0526` with Three.js and Vite.

## Before the demo

Choose **? → Offline demo** from the built web app and save **GeoFold.html**. Open the file in a current desktop browser with WebGL enabled. All code, fonts and landscape textures are local. Test once with the venue laptop disconnected from the internet. If 3D is unavailable, the geological map and section still work. For a projector, select **Present**. The browser may keep its own window controls visible.

## A three-minute classroom demonstration

1. **Start with a question.** Rotate Abakaliki and ask, “Do the hills have to be above the oldest rocks?” Turn off **Landscape cover** to show how the erosion surface intersects the beds.
2. **Reconstruct the fold.** Choose **Guided lesson**. Use **Replay deposition**, then **Next step** or the right arrow. Trace the ochre sandstone as it bends. Show the hinge and limbs. Compare the uplifted beds with the eroded surface.
3. **Collect evidence.** On step 5, sample the NW limb and save its reading. Sample the SE limb and save again. Look for similar dip angles in opposite directions. Ask students to predict the structure before showing step 6.
4. **Check the prediction.** In step 6, compare the anticline with a syncline. Show the A–B section. The older beds occupy the core of this upright anticline. In the syncline, younger beds occupy the core.
5. **Give students a turn.** Start **Challenge**, begin on easy, and let a volunteer identify the central fold and hinge plunge. The hints, measurements and section are available before grading. Open **Field notes** to add an interpretation and export the readings as CSV.

## Tools

- **Explore** restores the preceding exploration after a lesson or challenge. Select the model title for the Afikpo example. Reset restores the current example's starting geometry.
- Drag to orbit, scroll or pinch to zoom, and right-drag or use two fingers to pan. The compass aligns the view with north. **Present** hides the controls in Explore. In a lesson it keeps the teaching prompts. Escape leaves presentation mode. Click the expand icon to toggle the controls separately.
- Use the ruler to measure the upper surface. Pins save a label and an observation. Model changes can clear visible pins. Saved field notes remain in that browser where local storage is available. Export before closing, especially when using a local file or a shared computer.
- On the map, choose the knife and drag from A towards B. The line extends to the block edges. Inspect **Section**, then switch to **3D model** for the cut. The section has equal horizontal and vertical scales.
- **Rock layers** lists the youngest unit first. Hiding a unit masks its colour on the exposed surfaces. Under **Display**, the inset shows map and section together on the 3D model.
- In the hosted build, **? → Copy model link** saves the model settings and view in the URL. It excludes camera position, pins and notes. Recipients need access to the same deployment.

## Model limits

The Nigerian examples are teaching models inspired by the Abakaliki Anticlinorium and Afikpo Syncline in the Lower Benue Trough. The generic rock sequence, terrain and river are synthetic. The model uses an upright sinusoidal fold train with constant vertical bed spacing, a linear plunge and optional regional tilt. Geometry uses arbitrary units. The history sequence uses relative stages, without absolute ages or a mechanical simulation of stresses, compaction or erosion rates.

X points east, Y north and Z up. Bearings are clockwise from north. Strike uses the right-hand rule. Labels mark the approximate hinge zone and illustrative limb positions. The landscape cover is a visual aid shown after erosion with nonzero relief. The map always shows the rock beneath the cover. Ground elevation can modify outcrop patterns, especially on steep slopes. In challenge mode, assess both limbs and the direction of the hinge, allowing for regional tilt.

## Development

Use Node.js 20 or later and npm. Run `npm ci`, `npm test`, then `npm run dev` to work on the app. Run `npm run build` followed by `npm run preview` to test the production site with its download buttons. The build generates a static site, a self-contained HTML file and a source archive in `dist/`. Deploy the contents of that directory together.

The geometry and field measurements live in `src/geology.js`. The shared height field is in `src/land.js`. The block, materials and 2D views use `renderer.js`, `material.js` and `views2d.js`. The app uses locally bundled Inter and Manrope fonts, Lucide icons and Three.js. Their licenses are included in the offline file.
