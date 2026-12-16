// All observations in these activities are synthetic and use the units in their headers.
export const tracks = [
  {
    id: 'fold',
    name: 'Structural Geology',
    icon: 'Layers',
    title: 'Reading folds in 3D',
    minutes: 20,
    intro: 'Explore how rock layers bend, identify fold structures and interpret geological cross-sections.',
    experiment: 'Fold geometry',
    sample: 'Fold axis survey',
    columns: ['distance_m', 'hinge_elevation_m'],
    data: [
      [0, 480],
      [100, 459],
      [200, 437],
      [300, 416],
      [400, 395],
      [500, 374],
      [600, 352],
    ],
    note: 'Distances increase along the horizontal projection of the fold axis. Heights are measured above a common datum.',
    lessons: [
      [
        'Trace a folded bed',
        'Walk across an eroded fold. A bed you crossed on one side may reappear on the other. Match beds by their rock type and stratigraphic neighbours. Start with the map pattern, then check the dip of the beds on both limbs.',
        'In an upright anticline, the beds dip away from the hinge and the oldest exposed rocks lie in the core. In an upright syncline the beds dip towards the hinge and the youngest exposed rocks lie in the core. Overturned folds need independent evidence of which way the beds young.',
        'In an upright fold, which observation supports a syncline?',
        ['The oldest unit is in the core', 'The youngest unit is in the core', 'All layers are horizontal'],
        1,
        'The core preserves the younger beds in this upright syncline.',
      ],
      [
        'Measure the plunge',
        'The hinge joins points of greatest curvature along a folded bed. For a cylindrical fold, its direction describes the fold axis. The plunge is the angle that axis makes below the horizontal.',
        'Along the direction of plunge, divide the drop in hinge elevation by the horizontal distance. The inverse tangent of that ratio gives the angle. For a 100 m drop over 1,000 m the plunge is about 5.7°. This differs from the dip of either limb.',
        'The hinge drops by 50 m over 500 m horizontally. What is its plunge?',
        ['About 5.7°', 'About 50°', 'About 27°'],
        0,
        'The ratio is 0.1. Convert arctan(0.1) to degrees.',
      ],
    ],
    task: 'Use the first and last survey points to estimate the plunge. Adjust the profile to match them and explain how well the line fits the intermediate observations.',
    controls: [
      ['Plunge', '°', 0, 25, 1, 6],
      ['Starting elevation', ' m', 440, 520, 5, 480],
    ],
    code: [
      'from math import atan2, degrees\nx0, h0 = rows[0]\nx1, h1 = rows[-1]\nangle = degrees(atan2(h0 - h1, x1 - x0))\nprint(f"Plunge = {angle:.2f}°")',
      'from math import tan, radians\nfor x, h in rows:\n    predicted = h0 - (x-x0) * tan(radians(angle))\n    print(x, "m   residual", round(h - predicted, 2), "m")',
    ],
  },
  {
    id: 'seismic',
    name: 'Geophysics',
    icon: 'Activity',
    title: 'From echoes to depth',
    minutes: 15,
    intro:
      'Use reflected seismic waves to estimate the depth of a buried interface and test your assumptions about velocity.',
    experiment: 'Seismic reflections',
    sample: 'Seismic travel times',
    columns: ['station_m', 'two_way_ms'],
    data: [
      [0, 250],
      [100, 270],
      [200, 300],
      [300, 320],
      [400, 340],
      [500, 360],
      [600, 380],
    ],
    note: 'Measured two-way reflection times for vertical rays at seven surface stations in a uniform overburden.',
    lessons: [
      [
        'Follow a seismic pulse',
        'A seismic source sends elastic waves into the ground. Changes in acoustic impedance, the product of density and wave speed, can reflect some of that energy back to the surface.',
        'A receiver records arrival time. In this ideal experiment the ray travels vertically down to a boundary and back up to the same station. Its total path is twice the depth.',
        'How far does the pulse travel for a boundary 300 m below the source?',
        ['150 m', '300 m', '600 m'],
        2,
        'The pulse travels 300 m down and 300 m up.',
      ],
      [
        'Convert time to depth',
        'Multiply the two-way time in seconds by the velocity in metres per second. Halve that distance to estimate depth. A 300 ms reflection at 2,000 m/s indicates a depth of 300 m.',
        'Real ray paths can bend or travel obliquely. A longer time might indicate slower rocks or a deeper boundary. Report the velocity assumption alongside the estimate.',
        'For a fixed travel time, what happens if you double the assumed velocity?',
        ['Depth doubles', 'Depth halves', 'Depth stays the same'],
        0,
        'Estimated depth is proportional to velocity at fixed two-way time.',
      ],
    ],
    task: 'Set the station to 300 m. Compare depths at 2,000 and 3,000 m/s. Explain why one time measurement cannot determine depth on its own.',
    controls: [
      ['Wave speed', ' m/s', 1200, 4800, 100, 2000],
      ['Station', ' m', 0, 600, 100, 300],
    ],
    code: [
      'velocity = 2000  # m/s\nfor station, ms in rows:\n    depth = velocity * ms / 2000\n    print(f"Station {station} m   depth {depth:.1f} m")',
      'time_ms = rows[3][1]\nfor v in [2000, 2500, 3000]:\n    print(v, "m/s   depth", v * time_ms / 2000, "m")',
    ],
  },
  {
    id: 'ore',
    name: 'Mineral Exploration',
    icon: 'Gem',
    title: 'Finding copper anomalies',
    minutes: 20,
    intro: 'Read a geochemical traverse, choose a threshold and decide where to collect follow-up samples.',
    experiment: 'Geochemical anomalies',
    sample: 'Copper soil assays',
    columns: ['station_m', 'copper_ppm'],
    data: [
      [0, 31],
      [50, 48],
      [100, 54],
      [150, 42],
      [200, 77],
      [250, 155],
      [300, 210],
      [350, 132],
      [400, 65],
      [450, 42],
      [500, 116],
      [550, 34],
    ],
    note: 'Soil samples at 50 m spacing. Copper concentrations are reported in parts per million by mass.',
    lessons: [
      [
        'Establish a background',
        'Background concentrations vary with rock type, soil development and sample preparation. Compare samples collected from a consistent soil horizon with the same analytical method.',
        'An unusually high concentration is a reason to investigate. Check for contamination, repeat the assay and examine the surrounding geology before interpreting a mineral source.',
        'Which comparison makes the most reliable baseline?',
        [
          'A different soil horizon',
          'Nearby soils over a similar host rock',
          'Only samples with high copper',
        ],
        1,
        'Comparable soils reduce the effect of unrelated variation.',
      ],
      [
        'Choose a threshold',
        'A screening threshold separates samples worth checking from the rest. Lowering the threshold increases the number flagged, increasing field costs. A threshold set too high may miss subtle signals.',
        'A cluster along a traverse gives stronger evidence of a spatial pattern than a single high value. Check downslope transport and local geology before deciding where to sample next.',
        'What is a sound next step after finding a cluster?',
        ['Report a proven reserve', 'Ignore the adjacent samples', 'Take repeat and infill samples'],
        2,
        'Denser sampling can test whether the observed cluster is reproducible.',
      ],
    ],
    task: 'Set the threshold to 100 ppm, then 140 ppm. Compare the main cluster and the isolated station at 500 m. Recommend a follow-up location and justify it.',
    controls: [['Copper threshold', ' ppm', 30, 220, 5, 100]],
    code: [
      'threshold = 100\nflagged = [(x, cu) for x, cu in rows if cu >= threshold]\nprint("Flagged stations (m, ppm)", flagged)',
      'from statistics import median\nprint("Median (ppm)", median(cu for _, cu in rows))\nfor cutoff in [80, 100, 140]:\n    print(cutoff, "ppm", [x for x, cu in rows if cu >= cutoff])',
    ],
  },
  {
    id: 'ml',
    name: 'AI & Machine Learning',
    icon: 'Network',
    title: 'Classifying rock samples',
    minutes: 25,
    intro:
      'Build a simple classifier in Python and see how training choices affect predictions on unseen rocks.',
    experiment: 'Rock classification',
    sample: 'Labelled core samples',
    columns: ['density_g_cm3', 'basalt', 'test_set'],
    data: [
      [2.24, 0, 0],
      [2.34, 0, 0],
      [2.48, 0, 0],
      [2.62, 0, 0],
      [2.71, 1, 0],
      [2.81, 1, 0],
      [2.94, 1, 0],
      [3.06, 1, 0],
      [2.31, 0, 1],
      [2.57, 0, 1],
      [2.67, 1, 1],
      [2.75, 0, 1],
      [2.88, 1, 1],
      [3.01, 1, 1],
    ],
    note: 'Each row represents one core sample. Basalt = 1, sandstone = 0. Test set = 1 marks evaluation rows. These small, overlapping classes are illustrative.',
    lessons: [
      [
        'Learn a decision rule',
        'A supervised classifier uses examples with known labels. Here the feature is bulk density, and the target is a rock type assigned independently by a geologist. We predict basalt above a density cutoff and sandstone below it.',
        'A simple way to learn a boundary is to take the midpoint between the two class means in the training set. Try this in the notebook. In nature porosity, alteration and mineral content can make densities overlap.',
        'Which variable should the model predict?',
        ['Rock type', 'Sample number', 'Train or test membership'],
        0,
        'The rock type is the target label. Density supplies evidence for it.',
      ],
      [
        'Test on unseen rocks',
        'Evaluate a trained classifier on samples that played no part in choosing the boundary. Accuracy is the number of correct predictions divided by the number evaluated. Inspect each error too.',
        'Trying many cutoffs on the test set turns it into a tuning set. For a real study, use a validation set to tune and a separate final test set. Hold out entire sites to reduce leakage between neighbouring samples.',
        'What can lead to an overoptimistic estimate?',
        [
          'Holding out an entire borehole',
          'Inspecting class balance',
          'Choosing a cutoff using the final test set',
        ],
        2,
        'The test score is no longer independent of the model selection.',
      ],
    ],
    task: 'Compare the training and test scores at 2.65 g/cm³. Identify a misclassified sample and suggest another property to measure. Treat any further tuning as exploration.',
    controls: [['Basalt cutoff', ' g/cm³', 2.2, 3.1, 0.01, 2.65]],
    code: [
      'from statistics import mean\ntrain = [(d,y) for d,y,test in rows if not test]\ntest = [(d,y) for d,y,held in rows if held]\nmeans = [mean(d for d, y in train if y == c) for c in (0,1)]\ncutoff = mean(means)\nprint(f"Learned cutoff {cutoff:.3f} g/cm³")',
      'def predict(density):\n    return int(density >= cutoff)\n\nfor name, group in [("Train", train), ("Test", test)]:\n    errors = [d for d,y in group if predict(d) != y]\n    print(name, f"{1-len(errors)/len(group):.1%}", "errors at", errors)',
    ],
  },
];
export const byId = (id) => tracks.find((t) => t.id === id);
export function calculate(t, [a, b]) {
  if (t.id === 'fold') {
    const estimates = t.data.map(([x]) => b - x * Math.tan((a * Math.PI) / 180));
    return {
      estimates,
      metrics: [
        ['End elevation', estimates.at(-1).toFixed(1) + ' m'],
        ['Observed end', t.data.at(-1)[1] + ' m'],
        ['Vertical drop', (b - estimates.at(-1)).toFixed(1) + ' m'],
      ],
    };
  }
  if (t.id === 'seismic') {
    const estimates = t.data.map(([, ms]) => (ms * a) / 2000);
    const i = t.data.findIndex(([x]) => x === b);
    return {
      estimates,
      metrics: [
        ['Two-way time', t.data[i][1] + ' ms'],
        ['Depth', estimates[i].toFixed(1) + ' m'],
        ['Round trip', (2 * estimates[i]).toFixed(1) + ' m'],
      ],
    };
  }
  if (t.id === 'ore') {
    const flags = t.data.filter(([, v]) => v >= a);
    return {
      flags,
      metrics: [
        ['Flagged', flags.length + ' of ' + t.data.length],
        ['Peak', '210 ppm'],
        ['Peak station', '300 m'],
      ],
    };
  }
  const correct = t.data.map(([d, y]) => Number(d >= a) === y);
  const scores = [0, 1].map((g) => correct.filter((_, i) => t.data[i][2] === g));
  return {
    correct,
    metrics: [
      ...scores.map((group, i) => [
        i ? 'Test accuracy' : 'Train accuracy',
        Math.round((100 * group.filter(Boolean).length) / group.length) + '%',
      ]),
      ['Test errors', String(scores[1].filter((v) => !v).length)],
    ],
  };
}
export const csv = (t) => [t.columns, ...t.data].map((r) => r.join(',')).join('\n') + '\n';
export const cellsFor = (t) => [
  '# ' +
    t.sample +
    ' (synthetic)\n# ' +
    t.columns.join(', ') +
    '\nrows = ' +
    JSON.stringify(t.data) +
    '\nprint(len(rows), "samples")',
  ...t.code,
];
export function ipynb(name, cells) {
  return {
    nbformat: 4,
    nbformat_minor: 4,
    metadata: {
      kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' },
      language_info: { name: 'python' },
    },
    cells: [
      { cell_type: 'markdown', metadata: {}, source: ['# ' + name] },
      ...cells.map((source) => ({
        cell_type: 'code',
        metadata: {},
        execution_count: null,
        outputs: [],
        source: [source],
      })),
    ],
  };
}
