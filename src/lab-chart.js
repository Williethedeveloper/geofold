// Schematic cross-sections in the same units as the accompanying tables.
export function chart(t, [a, b], result) {
  const x = (i) => 50 + (i * 490) / (t.data.length - 1);
  const line = (pts, stroke = '#087d75', extra = '') =>
    `<polyline points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linejoin="round" ${extra}/>`;
  const label = (u, v, text, fill = '#486070') =>
    `<text x="${u}" y="${v}" text-anchor="middle" font-size="13" fill="${fill}">${text}</text>`;
  const circle = (u, v, fill, r = 5) =>
    `<circle cx="${u}" cy="${v}" r="${r}" fill="${fill}" stroke="white" stroke-width="1.5"/>`;
  let svg = '',
    note = '',
    title = '';
  if (t.id === 'ml') {
    const X = (d) => 52 + (485 * (d - 2.2)) / 0.9;
    svg = label(92, 43, 'Training') + label(74, 136, 'Test');
    for (const y of [80, 170])
      svg += line(
        [
          [52, y],
          [537, y],
        ],
        '#b9cbd0',
      );
    svg += line(
      [
        [X(a), 15],
        [X(a), 202],
      ],
      '#172f40',
      'stroke-dasharray="5 4"',
    );
    for (const d of [2.2, 2.4, 2.6, 2.8, 3]) svg += label(X(d), 225, d);
    t.data.forEach(([d, y, k], i) => {
      const px = X(d),
        py = k ? 170 : 80;
      svg += circle(px, py, y ? '#285478' : '#cd8032', 8);
      if (!result.correct[i])
        svg +=
          `<circle cx="${px}" cy="${py}" r="13" fill="none" stroke="#be3945" stroke-width="2"/>` +
          label(px, py + 31, d, '#b02939');
    });
    note =
      'Gold dots are sandstone and blue dots are basalt. The dashed cutoff predicts basalt at or above the threshold. Red rings mark errors.';
    title = 'Bulk density (g/cm³)';
  } else {
    const fold = t.id === 'fold',
      ore = t.id === 'ore';
    const T = fold ? 550 : ore ? 250 : 0,
      B = fold ? 100 : ore ? 0 : 1000;
    const Y = (v) => 20 + (180 * (v - T)) / (B - T);
    for (let i = 0; i <= 5; i++) {
      const v = T + (i * (B - T)) / 5,
        py = Y(v);
      svg +=
        line(
          [
            [49, py],
            [541, py],
          ],
          '#dce7eb',
          'style="stroke-width:1"',
        ) + label(23, py + 4, v);
    }
    t.data.forEach(([d], i) => {
      if (!ore || i % 2 === 0) svg += label(x(i), 224, d);
    });
    if (ore) {
      svg += t.data
        .map(
          ([, v], i) =>
            `<rect x="${x(i) - 12}" y="${Y(v)}" width="24" height="${200 - Y(v)}" rx="3" fill="${v >= a ? '#ba612b' : '#76a8ad'}"/>`,
        )
        .join('');
      svg += line(
        [
          [35, Y(a)],
          [555, Y(a)],
        ],
        '#192f42',
        'stroke-dasharray="6 4"',
      );
      note =
        'Copper in ppm. Orange bars meet or exceed the dashed threshold. Flagged stations in metres — ' +
        (result.flags.map((r) => r[0]).join(', ') || 'none') +
        '.';
    } else {
      const fitted = result.estimates.map((v, i) => [x(i), Y(v)]);
      if (!fold)
        svg +=
          `<polygon fill="#edd2ac" points="50,200 ${fitted.join(' ')} 540,200"/>` +
          line(
            [
              [x(b / 100), 20],
              [x(b / 100), Y(result.estimates[b / 100])],
            ],
            '#b9632b',
            'stroke-dasharray="5 4"',
          );
      svg += line(fitted);
      svg += t.data
        .map(([d, v], i) =>
          circle(
            x(i),
            Y(fold ? v : result.estimates[i]),
            fold || d === b ? '#ba612b' : '#087d75',
            !fold && d === b ? 7 : 5,
          ),
        )
        .join('');
      note = fold
        ? 'Elevation in metres. The teal line is your hinge model. Orange dots are the surveyed elevations.'
        : 'Depth in metres below the surface. The dashed path shows the vertical ray at your station. The green line joins the estimated reflector depths.';
    }
    title = fold ? 'Distance along the axis (m)' : 'Distance along the line (m)';
  }
  return `<svg class="profileChart" viewBox="0 0 580 262" role="img" aria-label="${t.experiment}. ${note}">${svg}${label(290, 252, title)}</svg><p class="subtle">${note}</p>`;
}
