# GeoFold

The dashboard connects four short geoscience courses to interactive labs, Python notebooks, downloadable datasets and a 3D structural geology studio. All included measurements are synthetic. The site works on static hosting with optional server endpoints for the lab assistant.

## Teaching with GeoFold

- Begin in **Course Catalogue**. Each course has two lesson checks and one practical report. **My Learning** resumes your next activity. Select your avatar to set the name on new reports.
- In **Virtual Laboratories**, adjust the controls, check the graph against the underlying observations and write an interpretation. **Projects & Portfolio** saves the results with the settings used. A structural lab can pass its plunge to **3D Studio**. Use the GeoFold logo to return.
- **Dataset Library** includes a fold traverse, seismic reflections, copper assays and labelled rock samples. Each dataset is available as CSV and in a working notebook. These small teaching examples cannot establish field conditions or real model performance.
- **Python Notebooks** runs Python 3 in the browser through Pyodide 0.27.7. The first run needs a connection to cdn.jsdelivr.net. Run all cells in order or press Shift + Enter to run one cell. Only execute code you trust. Code runs in a worker inside a sandboxed frame. Standard library examples are included. Outputs and variables are temporary. Download a Jupyter notebook to keep the source and run it elsewhere.
- In **Lecturer Workspace**, create an assignment, then copy the link for students who can access the same site. The link contains the title, instructions and optional due date. Keep private information out of it. The due date is informational. Students can add the activity to My Learning and send you the exported JSON report. Open that file in Lecturer Workspace to recalculate the results. Reports are editable by their authors and do not verify identity.
- This edition uses a single local profile per browser and site. Progress, drafts, reports and notebook source use local storage. Use separate browser profiles on a shared computer. Clearing site storage removes local work. No logins, cloud gradebook, automatic submission or role restrictions are included. The public website and private backup have separate storage.
- **GeoGPT** opens the model picker in the Studio. The assistant uses the fold controls. It has no access to your notebook code or submissions.

## Rate GeoFold

Choose the floating star on a learning page. You can dismiss the optional invitation or submit a rating from 1 to 5 with an academic level, course, school and email. The form asks for consent before sending. Closing it clears the draft. Only the reminder preference is stored in the browser. The offline file has no survey, and the launcher stays out of the 3D Studio.

The hosted form posts to `/api/feedback`. The server validates and forwards only the survey fields and a random retry identifier to a separate GeoFold service. The database records the submission time and consent version. The feedback is independent of assignments, grades, AI prompts and learning profiles. The public app has no review credentials. Self-hosters should replace the collection destination in `api/feedback.js` with their own endpoint before deployment.

The GeoFold owner can review ratings in the private deployment under **Lecturer Workspace → Platform feedback**. Filters apply to the CSV export. Exported files include contact details and should be kept private.

## Before the demo

Choose **Help & resources → Download offline edition** and save **GeoFold.html**. The courses, simulations, data, fonts and Studio are bundled. Python runtime downloads, connected models and shareable links need a connection. Open **3D Studio** for the following demonstration. If WebGL is unavailable, the geological map and section still work. Select **Present** for a projector.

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

## Rebuild an anticline

Open **3D Studio → Rebuild an anticline**, the Structural Geology lab, or `#/rebuild`. Choose **Play build** for a five-step demonstration. Select a numbered step to pause and investigate. These steps describe how to construct an interpretation, not the geologic history of the structure.

1. Start with station A on the west limb. Adjust the apparent dip of its contact plane.
2. Add B on the east limb. The two outward dips and contact elevations constrain a cubic Hermite curve. Outside the stations, the slopes taper. A uniform northward plunge extends the curve into 3D.
3. Insert sandstone above the limestone, below the shale. The thickness control adjusts the vertical separation of the two contacts.
4. Offset the beds across a vertical fault. Change the east block downthrow to zero for a comparison without faulting.
5. Cut the sequence at the land surface. Compare the rock colours on the topographic map with the schematic west–east section. Drag A or B along the dotted line or use the arrow keys on a marker. Try increasing erosion by 50 m and predict which unit gains exposure.

A and B are the plan positions of the observations. The white circles in section mark the contacts at depth. Input elevations refer to the pre-fault datum. **Copy link** preserves all numerical settings and the selected step. Camera position and undo history stay local. Browsers without WebGL use a software renderer for this 3D exercise.

This is a synthetic exercise with a prescribed geometry and synthetic terrain. It does not reconstruct the measured Sant Corneli geology or run GemPy. The exercise is independent of the Abakaliki and Afikpo examples.

## Dissect a formation

In **Explore**, choose **Dissect fold**. Drag **Separation** and pick a bed on the model or from the list. **Isolate selection** and the arrow buttons let a class follow each of the twelve units from youngest to oldest. Clear **Restore eroded beds** to see what survives inside the block at the selected stage. Absent units are disabled. Restoration displays the full teaching sequence, including parts beyond the block boundaries.

**Fold structure** separates one wavelength into two limbs and a hinge zone. The model is rotated to look along the axis. Compare the direction of dip on either side and toggle the hinge line and axial plane. The gaps and zone boundaries are teaching aids. Use **Save image** to export a PNG. Both this workspace and Map to 3D require WebGL.

## Map to 3D

Open the example valley and click the terrain to identify a geological polygon and inspect an elevation. Toggle the feature classes and compare with the view from above. Imports are processed locally. Save an image before closing the workspace. Imports and interpretations are temporary and excluded from model links.

| Input | How to use it |
| --- | --- |
| PNG, JPEG, WebP or other browser-decodable map image | Start with a flat drape. Enter spot heights and click their locations, or match a colour to one known elevation. Use spot heights if contours share the same colour. Match other colours to water, vegetation, roads, buildings, fault traces or units. Review suggestions against the legend. |
| GeoTIFF or TIFF | A single, non-palette band is interpreted as elevation. Verify the band and units first. NoData cells are filled at the valid minimum. Colour rasters work as map images. An elevation TIFF can be paired with an image if both cover exactly the same area and have matching orientation and aspect ratio. There is no automatic georeferencing or reprojection. |
| GeoJSON | Use points, lines, polygons or their multi-geometries. Supply elevations as a third coordinate or attributes such as `ele`, `elevation` or `contour`. Include feature classes or common properties such as `natural`, `waterway`, `highway`, `building`, `fault`, `formation`, `unit` or `lithology`. Six-digit hex fill and stroke colours are supported. |

Longitude and latitude are approximated on a local plane. Coordinates outside normal geographic bounds are assumed to be planar metres. Building polygons use height in metres, three metres per level or an eight-metre default, with a display cap. Trees and colour-derived building heights are illustrative. Elevation samples use inverse-distance weighting with up to 500 points. Display relief is scaled independently from plan distances. Brightness as height is for illustration only. A flat map cannot determine missing elevations, fault dips or buried contacts. Geological polygons and traces describe the surface. The solid base represents unknown material.

Use classroom-sized extracts up to 40 MB, with at most 40 megapixels per TIFF or 10,000 features and 300,000 vertices per GeoJSON. The viewer resamples large datasets. Export PDF maps to an image first.

## Lab assistant

In **Explore → Assistant**, choose a model. The selected model is remembered in this browser tab. Switching models keeps the fold and prompt drafts, cancels pending previews and never sends a request by itself. The selected model receives the current prompt and fold settings when you submit. Previous replies, field notes and imported files stay out of the request.

- **ChatGPT · My account** works with your own ChatGPT plan, including Plus. Review the text, choose **Copy prompt**, open ChatGPT, and paste it. Choose a model in ChatGPT. For an edit, paste its JSON reply back into GeoFold and choose **Preview reply**. Review the proposed values and choose **Apply changes**. For questions, read the answer in ChatGPT. No account credentials go to GeoFold.
- **GeoGPT** offers Qwen 2.5, Llama 3.1, DeepSeek R1, Mixtral and GeoGPT R1 Preview through Zhejiang Lab. For questions you can opt into public-library retrieval. Verify answers against course material. Availability depends on your account.
- **OpenAI · GPT-5.4 mini** runs in the lab if the host enables API access. [ChatGPT Plus and API usage are billed separately](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus). Set the server secret `OPENAI_API_KEY` and redeploy. Public Vercel and local Vite deployments also require `GEOGPT_ACCESS_CODE` to protect the shared API quota. The owner-private Site uses its access policy and can also require this code. Keep API keys out of prompts, source files, browser storage and client build variables.
- **Offline commands** use simple local rules. Try “Make it a syncline with a plunge of 12°”. **On-device language model** uses the browser Prompt API where available. These local choices support edits without contacting an external model provider.

Use **Ask a question** for explanations or **Edit model** to preview proposals. Each proposal must pass the control and range checks before you can apply it. Reopen the assistant to undo the last edit.

On the owner-private GeoFold Studio site, **Use my GeoGPT key** lets you enter a personal Zhejiang Lab key when there is no shared server key. It only goes to the GeoGPT service through the private server. **Forget key** or reload the page to clear the key from tab memory. Never put an OpenAI key in this field.

### Connect Zhejiang Lab’s GeoGPT

1. Obtain a key from the [GeoGPT Research Developer Platform](https://geogpt-sg.zero2x.org/developer/api-keys).
2. Deploy the GitHub repository to Vercel with the Vite preset, `npm run build` and output directory `dist`. Deploy the repository root to include `api/geogpt.js`. A static upload alone cannot run the server function.
3. In the Vercel project’s **Settings → Environment Variables**, set `GEOGPT_API_KEY`. Set a separate `GEOGPT_ACCESS_CODE` to limit access to the class. Without a classroom code, anyone with the URL can consume the key’s quota. Consider usage limits before public deployment.
4. Redeploy and open the GeoGPT panel. For local development, put the same settings in an ignored `.env.local` file and restart Vite. Keep the key on the server. Never use a `VITE_` prefix or put the key in the classroom code field.

The [GeoGPT API documentation](https://geogpt.zero2x.org/developer-docs) lists named geoscience models under **Send Message**. GeoFold uses the international GeoChat service and requests `Qwen2.5-72B-GeoGPT` by default. Students can switch models in the assistant. To change the starting selection, set `GEOGPT_MODEL` to `Llama3.1-70B-GeoGPT`, `Mixtral-8x7B-GeoGPT`, `GeoGPT-R1-Preview` or `DeepSeekR1-GeoGPT`. Availability depends on the provider and your account. The standard chat completions route does not offer model selection. No OpenAI key is required.

Each submitted GeoGPT request opens a fresh GeoChat session. The server sends the prompt and fold settings to Zhejiang Lab. Imported maps, pins and field notes stay local. Private library retrieval is disabled. Keep identifying information out of prompts. The status check only confirms local configuration. Test a question and an edit with your own account before a lecture.

## Model limits

The Nigerian examples are teaching models inspired by the Abakaliki Anticlinorium and Afikpo Syncline in the Lower Benue Trough. The generic rock sequence, terrain and river are synthetic. The model uses an upright sinusoidal fold train with constant vertical bed spacing, a linear plunge and optional regional tilt. Geometry uses arbitrary units. The history sequence uses relative stages, without absolute ages or a mechanical simulation of stresses, compaction or erosion rates.

X points east, Y north and Z up. Bearings are clockwise from north. Strike uses the right-hand rule. Labels mark the approximate hinge zone and illustrative limb positions. The landscape cover is a visual aid shown after erosion with nonzero relief. The map always shows the rock beneath the cover. Ground elevation can modify outcrop patterns, especially on steep slopes. In challenge mode, assess both limbs and the direction of the hinge, allowing for regional tilt.

## Development

Use Node.js 20 or later and npm. Run `npm ci`, `npm test`, then `npm run dev` to work on the app. Run `npm run build` followed by `npm run preview` to test the production site with its download buttons. The build generates a static site, a self-contained HTML file and a source archive in `dist/`. Deploy that directory for static use. Deploy the repository including the API function for integrated models.

The geometry and field measurements live in `src/geology.js`. The shared height field is in `src/land.js`. The block, materials and 2D views use `renderer.js`, `material.js` and `views2d.js`. The app uses locally bundled Inter and Manrope fonts, Lucide icons, GeoTIFF.js and Three.js. Their licenses are included in the offline file.
