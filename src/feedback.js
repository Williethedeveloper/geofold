import { icon, hydrate } from './icons.js';
import { levels, checkFeedback } from './feedback-data.js';
import './feedback.css';

const preference = 'geofold.rating.v1';
const words = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
const stars = words
  .map(
    (label, i) => `<label title="${label}">
<input type="radio" name="rating" value="${i + 1}" aria-label="${i + 1} ${i === 0 ? 'star' : 'stars'} – ${label}">
<i data-icon="Star"></i></label>`,
  )
  .join('');

function id() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// A reminder is optional. No form fields or ratings go into browser storage.
export function installFeedback() {
  if (!location.protocol.startsWith('http')) return;
  const host = document.createElement('div');
  host.id = 'gfFeedback';
  host.innerHTML = `
 <button type="button" id="gfLauncher" aria-haspopup="dialog" aria-controls="gfWizard" title="Rate GeoFold"><i data-icon="Star"></i><span>Rate GeoFold</span></button>
 <aside id="gfInvite" hidden aria-label="Feedback invitation">
   <button type="button" class="gfClose" title="Dismiss feedback invitation"><i data-icon="X"></i></button>
   <b>How’s GeoFold so far?</b>
   <div>Share your rating in under a minute.</div>
   <button type="button" class="gfOpen">Rate GeoFold</button>
   <button type="button" class="gfLater">Not now</button>
 </aside>
 <dialog id="gfWizard" aria-labelledby="gfTitle">
   <div class="gfBanner"><div><span class="gfBadge"><i data-icon="Star"></i></span><b id="gfStep"></b></div>
    <button class="gfClose" type="button" title="Close feedback"><i data-icon="X"></i></button>
    <h2 id="gfTitle" tabindex="-1"></h2>
    <div id="gfProgress" aria-hidden="true"><i></i><i></i></div>
   </div>
   <form id="gfSurvey" novalidate autocomplete="off">
    <div id="gfFirst">
      <p>How would you rate your experience with GeoFold?</p>
      <fieldset><legend>Choose one to five stars</legend>
       <div id="gfStars">${stars}</div>
       <div class="gfScale"><span>Poor</span><strong id="gfScore" aria-live="polite"></strong><span>Excellent</span></div>
      </fieldset>
      <p class="gfFine">Next, tell us what and where you study. This short survey is optional.</p>
    </div>
    <div id="gfDetails" hidden>
     <label>Academic level<span class="gfSelect"><select name="level" required>
     <option value="">Select your level</option>${levels.map((s) => `<option>${s}</option>`).join('')}</select><i data-icon="ChevronDown"></i></span></label>
     <label>Course of study<input name="course" type="text" maxlength="120" placeholder="e.g. Geology" required></label>
     <label>School of study<input name="school" type="text" maxlength="120" placeholder="School or university name" autocomplete="organization" required></label>
     <label>Email address<input type="email" name="email" inputmode="email" autocomplete="email" placeholder="name@example.com" maxlength="254" required></label>
     <label class="gfConsent"><input name="consent" type="checkbox" required><span>I agree to share my rating, academic details and email privately with GeoFold’s owner to improve the platform.</span></label>
     <input type="text" name="website" hidden tabindex="-1" aria-hidden="true" autocomplete="off">
    </div>
    <p id="gfError" role="alert" hidden></p>
    <div class="gfActions"><button type="button" id="gfBack"></button><button id="gfSend" type="submit"></button></div>
   </form>
   <div id="gfThanks" hidden><p>Your rating was saved privately. Thank you for helping us improve GeoFold.</p><button type="button" id="gfDone">Done</button></div>
 </dialog>`;
  document.body.append(host);
  hydrate(host);
  const $ = (s) => host.querySelector(s);
  const dialog = $('#gfWizard'),
    form = $('#gfSurvey'),
    invite = $('#gfInvite'),
    launcher = $('#gfLauncher');
  const button = $('#gfSend'),
    back = $('#gfBack'),
    error = $('#gfError'),
    score = $('#gfScore');
  const options = [...form.querySelectorAll('input[name=rating]')];
  let step = 1,
    sending = false,
    submission,
    muted = false;
  try {
    muted = !!localStorage.getItem(preference);
  } catch {}
  function remember(flag) {
    muted = true;
    try {
      localStorage.setItem(preference, flag);
    } catch {}
  }
  const clearError = () => {
    error.hidden = true;
    form.querySelectorAll('[aria-invalid]').forEach((el) => {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    });
  };
  function fail(field, message) {
    error.textContent = message;
    error.hidden = false;
    const target = field === 'rating' ? options[0] : form.elements.namedItem(field);
    if (target) {
      target.setAttribute('aria-invalid', 'true');
      target.setAttribute('aria-describedby', 'gfError');
      target.focus();
    } else error.scrollIntoView({ block: 'nearest' });
  }
  function paint(n) {
    options.forEach((el, i) => el.parentElement.classList.toggle('lit', i < n));
    score.textContent = n ? `${n}/5 · ${words[n - 1]}` : '';
  }
  function show(value) {
    step = value;
    const done = step === 3;
    $('#gfTitle').textContent = ['Rate GeoFold', 'About your studies', 'Thank you!'][step - 1];
    $('#gfStep').textContent = done ? 'Rating received' : `Step ${step} of 2`;
    $('#gfProgress').hidden = done;
    $('#gfProgress').classList.toggle('full', step === 2);
    $('.gfBadge').replaceChildren(icon(done ? 'Check' : step === 1 ? 'Star' : 'GraduationCap'));
    form.hidden = done;
    $('#gfThanks').hidden = !done;
    $('#gfFirst').hidden = step !== 1;
    $('#gfDetails').hidden = step !== 2;
    button.textContent = step === 1 ? 'Continue' : 'Send rating';
    back.textContent = step === 1 ? 'Not now' : 'Back';
    clearError();
    dialog.scrollTop = 0;
    if (dialog.open) $('#gfTitle').focus({ preventScroll: true });
  }
  function dismiss() {
    invite.hidden = true;
    launcher.hidden = false;
    remember('dismissed');
  }
  function start() {
    dismiss();
    if (!sending && step !== 3) {
      form.reset();
      submission = id();
      paint(0);
      show(1);
    }
    if (!dialog.open) dialog.showModal();
    $('#gfTitle').focus();
  }
  for (const r of options) {
    r.onchange = () => paint(+r.value);
    r.parentElement.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') paint(+r.value);
    };
  }
  $('#gfStars').onpointerleave = () => paint(+form.elements.rating.value);
  launcher.onclick = $('.gfOpen').onclick = start;
  $('.gfLater').onclick = $('#gfInvite .gfClose').onclick = dismiss;
  $('#gfDone').onclick = $('#gfWizard .gfClose').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!sending) {
      form.reset();
      step = 1;
      paint(0);
      clearError();
    }
    if (document.activeElement === document.body && !launcher.hidden) launcher.focus({ preventScroll: true });
  });
  back.onclick = () => (step === 1 ? dialog.close() : show(1));
  form.oninput = clearError;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const inputs = form.elements;
    if (!inputs.rating.value) return fail('rating', 'Choose a rating from 1 to 5 stars.');
    if (step === 1) return show(2);
    const result = checkFeedback({
      id: submission,
      rating: +inputs.rating.value,
      level: inputs.level.value,
      course: inputs.course.value,
      school: inputs.school.value,
      email: inputs.email.value,
      website: inputs.website.value,
      consent: inputs.consent.checked,
    });
    if (result.error) return fail(result.field, result.error);
    sending = true;
    for (const el of form.elements) el.disabled = true;
    button.textContent = 'Sending…';
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 18000);
    let saved = false,
      message = 'We couldn’t confirm your rating. Check your connection and try again.';
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result.data),
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: abort.signal,
      });
      if (response.status === 429) message = 'Please wait a minute and try again.';
      saved = response.ok && (await response.json()).saved === true;
    } catch {
      /* The same response ID is reused when retrying. */
    } finally {
      clearTimeout(timeout);
      for (const el of form.elements) el.disabled = false;
      sending = false;
      button.textContent = 'Send rating';
    }
    if (saved) {
      remember('sent');
      form.reset();
      paint(0);
      if (dialog.open) show(3);
      else step = 1;
    } else if (dialog.open) fail('', message);
    else {
      form.reset();
      step = 1;
    }
  };

  const available = () =>
    !document.body.classList.contains('inStudio') &&
    !document.querySelector('#sideHub.showSide,dialog[open]') &&
    !document.hidden;
  function prompt() {
    if (muted || !available() || !['', '#/', '#/learning', '#/labs', '#/courses'].includes(location.hash))
      return;
    if (document.activeElement?.matches('input,select,textarea,[contenteditable]')) return;
    launcher.hidden = true;
    invite.hidden = false;
  }
  setTimeout(prompt, 12000);
  window.addEventListener('hashchange', () => {
    if (dialog.open) dialog.close();
    invite.hidden = true;
    launcher.hidden = false;
    if (!muted) setTimeout(prompt, 9000);
  });
  window.addEventListener('storage', (e) => {
    if (e.key === preference && e.newValue) {
      muted = true;
      invite.hidden = true;
      launcher.hidden = false;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !invite.hidden) dismiss();
  });
}
