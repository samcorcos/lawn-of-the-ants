// Experimental controls only. The planner sees exactly the same view as the player.
class CrewUI {
  constructor(plan, { name, wake, log, state }) {
    this.plan = plan;
    this.name = name;
    this.wake = wake;
    this.log = log;
    this.state = state;
    this.trails = new Map();
    const get = (id) => document.getElementById(id);
    get('fallback').parentElement.hidden = true;
    const bar = document.createElement('div');
    bar.id = 'crewBar';
    bar.innerHTML = `
      <div class="line">
        <label for="crewMode">Crews</label>
        <select id="crewMode" aria-describedby="crewHint">
          <option value="manual">Manual</option>
          <option value="bulk">Bulk · once</option>
          <option value="hold">Hold · refill</option>
        </select>
        <button id="releaseAll" aria-label="Release all targets and keep assignments"
          title="Release all targets and keep assignments" disabled>Release all</button>
      </div>
      <button id="crewHint" disabled></button>`;
    get('found').parentElement.before(bar);
    this.mode = get('crewMode');
    this.releaseAll = get('releaseAll');
    this.hint = get('crewHint');
    this.guardKeys(this.mode);
    this.mode.onchange = () => {
      plan.setMode(this.mode.value);
      this.render(state());
      log('Crew mode changed · Kept assignments and released targets');
    };
    this.releaseAll.onclick = () => {
      plan.clear();
      this.render(state());
      log('All targets released · Workers keep their assignments');
    };
    this.hint.onclick = () => {
      const risk = get('scroll').querySelector('.crew-risk .crew-release');
      if (risk) risk.focus();
    };
  }
  // Leave native selection keys alone. Return hotkeys to the game after a
  // pointer choice without stealing focus from a keyboard player.
  guardKeys(select) {
    let pointer = false;
    select.onpointerdown = () => {
      pointer = true;
    };
    select.onkeydown = (event) => {
      pointer = false;
      event.stopPropagation();
    };
    select.addEventListener('change', () => {
      if (pointer) select.blur();
      pointer = false;
    });
  }
  add(i, row) {
    const editor = document.createElement('div');
    editor.className = 'crew-editor';
    editor.innerHTML = `
      <select class="crew-target" id="target${i}" aria-describedby="crewStatus${i}">
        <option value="">Set</option>
      </select>
      <span id="crewCount${i}" class="crew-count"></span>
      <span id="crewStatus${i}" class="crew-status"></span>
      <button id="release${i}" class="crew-release" title="Release target and keep assignments">×</button>`;
    row.append(editor);
    const target = editor.querySelector('select');
    const release = editor.querySelector('button');
    const label = this.name(i);
    target.setAttribute('aria-label', 'Set crew target for ' + label);
    target.title = 'Desired crew size · 0 recalls workers after their trips';
    release.setAttribute('aria-label', 'Release target for ' + label);
    for (let n = 0; n <= 12; n++) target.add(new Option(String(n), String(n)));
    this.guardKeys(target);
    release.onclick = (event) => {
      if (this.plan.release(i)) this.log(label + ' · Target released, assignments kept');
      this.render(this.state());
      if (event?.detail === 0) target.focus({ preventScroll: true });
    };
    target.onchange = () => {
      const s = this.state();
      const goal = target.value;
      if (goal === '') return release.onclick();
      if (this.plan.set(s, i, Number(goal))) {
        this.wake();
        const intent = this.plan.mode === 'hold' ? 'Hold' : 'Set once';
        this.log(
          label + ' · ' + (goal === '0' ? 'Recall everyone after this trip' : intent + ' · ' + goal),
        );
      } else {
        this.log(label + ' · Check available workers and last known food');
      }
      this.render(s);
    };
    this.trails.set(i, {
      row,
      target,
      release,
      count: editor.querySelector('.crew-count'),
      status: editor.querySelector('.crew-status'),
    });
  }
  flash(i) {
    if (yardMotion.reduced) return;
    const trail = this.trails.get(i);
    if (!trail) return;
    clearTimeout(trail.timer);
    trail.row.classList.add('crew-pulse');
    trail.timer = setTimeout(() => trail.row.classList.remove('crew-pulse'), 950);
  }
  render(s) {
    const mode = this.plan.mode;
    if (this.mode.value !== mode) this.mode.value = mode;
    const list = document.getElementById('scroll');
    list.classList.toggle('crew-editing', mode !== 'manual');
    let active = 0;
    let risks = 0;
    const text = (el, value) => {
      if (el.textContent !== value) el.textContent = value;
    };
    for (const [i, trail] of this.trails) {
      const { row, target, release, count, status } = trail;
      if (!row.isConnected) {
        this.trails.delete(i);
        continue;
      }
      const r = 40 + 16 * i;
      const assigned = s[r + 5];
      const goal = this.plan.target(i);
      const pinned = goal !== null;
      const risk = pinned && this.plan.risk(s, i);
      if (risk) risks++;
      if (pinned) active++;
      row.classList.toggle('crew-active', pinned);
      row.classList.toggle('crew-risk', risk);
      if (mode === 'manual') continue;
      const value = pinned ? String(goal) : '';
      if (target.value !== value) target.value = value;
      release.disabled = !pinned;
      const empty = s[r + 10] > 0 && !s[r + 2];
      const limit = empty ? 0 : mode === 'bulk' ? assigned + s[24] : 12;
      if (trail.limit !== limit) {
        for (let n = 1; n <= 12; n++) target.options[n + 1].disabled = n > limit;
        trail.limit = limit;
      }
      text(count, pinned ? assigned + '/' + goal : '');
      text(
        status,
        pinned
          ? (risk ? 'Low sugar · ' : '') + this.plan.status(s, i)
          : empty
            ? 'Empty · recall with 0'
            : mode === 'bulk'
              ? 'Set crew size once'
              : 'Hold crew size',
      );
    }
    this.releaseAll.disabled = !active;
    this.hint.disabled = !risks;
    text(
      this.hint,
      risks
        ? 'Low sugar · Check ' + risks + (risks === 1 ? ' risky trail →' : ' risky trails →')
        : active
          ? active + (active === 1 ? ' target' : ' targets') + ' · × keeps crew · 0 recalls'
          : mode === 'manual'
            ? 'Use + or − to change a crew by one.'
            : mode === 'bulk'
              ? 'One order · Only free workers join.'
              : 'Targets refill as workers become free.',
    );
  }
}
