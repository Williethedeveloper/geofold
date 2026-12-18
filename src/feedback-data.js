export const levels = [
  'Secondary school',
  'Diploma / Certificate',
  'Undergraduate',
  'Postgraduate diploma',
  'Master’s',
  'Doctorate',
  'Postdoctoral',
  'Lecturer / Researcher',
  'Professional',
  'Other',
];

// Keep the browser, serverless function and database writer on the same rules.
export function checkFeedback(input) {
  const data = {};
  const fail = (field, error) => ({ field, error });
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    typeof input.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(input.id) ||
    input.website
  )
    return fail('', 'Reopen the form and try again.');
  if (!levels.includes(input.level)) return fail('level', 'Select your academic level.');
  data.level = input.level;
  for (const [key, name] of [
    ['course', 'course of study'],
    ['school', 'school or university'],
  ]) {
    if (
      typeof input[key] !== 'string' ||
      input[key].trim().length < 2 ||
      input[key].length > 120 ||
      /[\u0000-\u001f\u007f]/.test(input[key]) ||
      !/\p{L}/u.test(input[key])
    )
      return fail(key, 'Enter your ' + name + ' in 2–120 characters.');
    data[key] = input[key].trim().replace(/\s+/g, ' ');
  }
  if (
    typeof input.email !== 'string' ||
    input.email.length > 254 ||
    !/^[^\s@<>,;"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
      input.email.trim(),
    ) ||
    input.email.includes('..') ||
    /^[.]|[.]@/.test(input.email.trim())
  )
    return fail('email', 'Enter a valid email address, such as name@school.edu.');
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5)
    return fail('rating', 'Choose a rating from 1 to 5 stars.');
  if (input.consent !== true) return fail('consent', 'Please agree to share these details before sending.');
  return { data: { ...data, id: input.id, email: input.email.trim(), rating: input.rating, consent: true } };
}

export function feedbackCSV(rows) {
  function cell(value) {
    const v = String(value);
    const safe = /^[\s\u200B-\u200F\uFEFF]*[=+\-@＝＋－＠]/u.test(v) ? "'" + v : v;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return (
    '\uFEFF' +
    [
      ['Submitted (UTC)', 'Academic level', 'Course of study', 'School of study', 'Email', 'Stars (1–5)'],
      ...rows.map((r) => [r.created, r.level, r.course, r.school, r.email, r.rating]),
    ]
      .map((row) => row.map(cell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}
