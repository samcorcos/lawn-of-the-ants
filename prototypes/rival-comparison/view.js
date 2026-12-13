(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RivalComparisonView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Converts values to strings without invoking untrusted object `.toString()` or
   * `.valueOf()` properties, then escapes HTML metacharacters.
   */
  function safeString(value) {
    if (typeof value === 'string') return value;
    if (value === null || value === undefined) return String(value);
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '[object]';
  }

  function escapeHtml(value) {
    return safeString(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDelta(delta) {
    if (typeof delta !== 'number' || !Number.isFinite(delta)) return 'Insufficient evidence';
    if (delta === 0) return '0 (unchanged)';
    return delta > 0 ? `+${delta}` : `${delta}`;
  }

  function formatMetricValue(value) {
    return typeof value === 'number' && Number.isFinite(value)
      ? escapeHtml(String(value))
      : '<span class="missing-value">Missing</span>';
  }

  function formatTickWithSeconds(tick, seconds) {
    if (typeof tick !== 'number' || !Number.isFinite(tick)) {
      return '<span class="missing-value">Missing</span>';
    }
    const base = `Tick ${tick}`;
    return seconds ? `${base} <span class="muted">(${escapeHtml(seconds)})</span>` : base;
  }

  function renderResultBadge(resultMeta) {
    if (!resultMeta) {
      return '<span class="badge badge-insufficient">Insufficient evidence</span>';
    }
    const cls = `badge badge-${escapeHtml(resultMeta.category)}`;
    return `<span class="${cls}">${escapeHtml(resultMeta.label)}</span>`;
  }

  function renderSideCard(title, roleTag, side, ticksPerSecond, deltasByKey) {
    if (!side || !side.present) {
      return `
        <section class="panel side-card side-missing" aria-label="${escapeHtml(title)}">
          <div class="side-header">
            <span class="kicker">${escapeHtml(roleTag)}</span>
            <h3>${escapeHtml(title)}</h3>
          </div>
          <p class="insufficient-note">Section missing from report (insufficient evidence).</p>
        </section>`;
    }

    const seconds =
      typeof side.tick === 'number' && typeof ticksPerSecond === 'number' && ticksPerSecond > 0
        ? `${(side.tick / ticksPerSecond).toFixed(1)}s`
        : null;

    const metricRows = [
      { key: 'sugar', label: 'Sugar', group: 'Food' },
      { key: 'protein', label: 'Protein', group: 'Food' },
      { key: 'daughterFood', label: 'Daughter food', group: 'Food' },
      { key: 'broods', label: 'Broods (hatching)', group: 'Hatching' },
    ]
      .map((item) => {
        const deltaEntry = deltasByKey ? deltasByKey[item.key] : null;
        const deltaChip =
          deltaEntry && typeof deltaEntry.delta === 'number'
            ? `<span class="delta-chip delta-${escapeHtml(deltaEntry.status)}">${escapeHtml(formatDelta(deltaEntry.delta))}</span>`
            : '';
        return `
          <div class="metric-row">
            <dt>${escapeHtml(item.label)}</dt>
            <dd>${formatMetricValue(side[item.key])} ${deltaChip}</dd>
          </div>`;
      })
      .join('');

    return `
      <section class="panel side-card" aria-label="${escapeHtml(title)}">
        <div class="side-header">
          <span class="kicker">${escapeHtml(roleTag)}</span>
          <h3>${escapeHtml(title)}</h3>
          ${renderResultBadge(side.resultMeta)}
          <p class="result-note">${escapeHtml(side.resultMeta.note)}</p>
        </div>
        <dl class="metric-list">
          <div class="metric-row metric-horizon">
            <dt>Measured horizon</dt>
            <dd>${formatTickWithSeconds(side.tick, seconds)}</dd>
          </div>
          ${metricRows}
        </dl>
      </section>`;
  }

  function renderObservations(model) {
    const items = model.observations && model.observations.items ? model.observations.items : [];
    const fvd = model.firstVisibleDifference;

    if (model.observations && model.observations.status === 'invalid') {
      return '<p class="muted">Observations array could not be parsed cleanly.</p>';
    }
    if (!items.length && typeof fvd !== 'number') {
      return '<p class="muted">No campaign observation events were recorded in this report.</p>';
    }

    const timeline = items.map((ev) => ({ ...ev, isDivergence: false }));
    if (typeof fvd === 'number') {
      timeline.push({
        tick: fvd,
        kind: 'divergence',
        label: 'Earliest observed difference vs Home (firstVisibleDifference)',
        ticksSinceOrder: null,
        ticksToNextOrder: null,
        isDivergence: true,
      });
    }
    timeline.sort((a, b) => a.tick - b.tick || (a.isDivergence ? -1 : 1));

    const rows = timeline
      .map((ev) => {
        const sec =
          typeof model.ticksPerSecond === 'number' && model.ticksPerSecond > 0
            ? `${(ev.tick / model.ticksPerSecond).toFixed(1)}s`
            : null;
        const dist = ev.isDivergence
          ? 'Player observation bytes first differed'
          : `since order: ${ev.ticksSinceOrder === null ? 'none' : ev.ticksSinceOrder} · to next: ${ev.ticksToNextOrder === null ? 'none' : ev.ticksToNextOrder}`;
        return `
          <tr class="${ev.isDivergence ? 'row-divergence' : ''}">
            <td class="num">Tick ${ev.tick}${sec ? ` <span class="muted">(${escapeHtml(sec)})</span>` : ''}</td>
            <td><span class="kind-pill">${escapeHtml(ev.kind)}</span></td>
            <td>${escapeHtml(ev.label)}</td>
            <td class="muted">${escapeHtml(dist)}</td>
          </tr>`;
      })
      .join('');

    return `
      <div class="table-wrap">
        <table class="obs-table">
          <thead>
            <tr><th>Tick</th><th>Kind</th><th>Observed event</th><th>Order distance</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="footnote">Note: <code>ticksSinceOrder</code> and <code>ticksToNextOrder</code> are distances to neighboring recorded inputs, not causal explanations.</p>`;
  }

  function renderTiming(model) {
    if (!model.timing || model.timing.status === 'absent') {
      return '<p class="muted">Command timing breakdown was omitted from this report.</p>';
    }
    if (model.timing.status === 'invalid' || !model.timing.data) {
      return '<p class="muted">Command timing metadata is malformed.</p>';
    }
    const t = model.timing.data;
    const c = t.counts || {};
    const fmt = (v) => (v === null ? 'None' : String(v));
    return `
      <div class="timing-grid">
        <div><span class="kicker">Active ticks</span><strong>${escapeHtml(fmt(t.activeTicks))}</strong></div>
        <div><span class="kicker">First order tick</span><strong>${escapeHtml(fmt(t.first))}</strong></div>
        <div><span class="kicker">Last order tick</span><strong>${escapeHtml(fmt(t.last))}</strong></div>
        <div><span class="kicker">Longest quiet gap</span><strong>${escapeHtml(fmt(t.longestQuietTicks))}</strong></div>
        <div><span class="kicker">Movement</span><strong>${escapeHtml(fmt(c.movement ?? null))}</strong></div>
        <div><span class="kicker">Assign / Recall</span><strong>${escapeHtml(fmt(c.assign ?? null))} / ${escapeHtml(fmt(c.recall ?? null))}</strong></div>
        <div><span class="kicker">Brood / Expedition</span><strong>${escapeHtml(fmt(c.brood ?? null))} / ${escapeHtml(fmt(c.expedition ?? null))}</strong></div>
      </div>`;
  }

  function renderInsufficientEvidence(model) {
    const reasons = Array.isArray(model.reasons) ? model.reasons : [];
    const missingFields = Array.isArray(model.missingFields) ? model.missingFields : [];
    const contradictions = Array.isArray(model.contradictions) ? model.contradictions : [];

    const reasonsHtml = reasons
      .map((reason) => `<li>${escapeHtml(reason)}</li>`)
      .join('');
    const missingHtml = missingFields.length
      ? `<p class="missing-fields"><strong>Missing or invalid fields:</strong> <code>${missingFields.map(escapeHtml).join('</code>, <code>')}</code></p>`
      : '';
    const contradictionsHtml = contradictions.length
      ? `<p class="missing-fields"><strong>Consistency checks failed:</strong> <code>${contradictions.map(escapeHtml).join('</code>, <code>')}</code></p>`
      : '';

    const hasPartialSides =
      (model.original && model.original.present) || (model.home && model.home.present);
    const partialHtml = hasPartialSides
      ? `
        <div class="side-grid">
          ${renderSideCard('Original rival (v1)', 'Original · Partial', model.original, model.ticksPerSecond, null)}
          ${renderSideCard('Home-only rival (comparison)', 'Home · Partial', model.home, model.ticksPerSecond, null)}
        </div>`
      : '';

    return `
      <section class="panel banner banner-insufficient" role="status" aria-live="polite">
        <div class="banner-head">
          <span class="badge badge-insufficient">Insufficient evidence</span>
          <h2>Cannot complete rival comparison</h2>
        </div>
        <p>Required fields from a <code>replay_case.cjs --home</code> JSON report are missing, malformed, from an incompatible mission, or internally inconsistent. Even if the input asserts <code>verified: true</code>, this viewer rejects contradictory data and never fills in or guesses missing values.</p>
        <ul class="reason-list">${reasonsHtml}</ul>
        ${missingHtml}
        ${contradictionsHtml}
      </section>
      ${partialHtml}`;
  }

  function renderComparisonHtml(model) {
    if (!model || model.status !== 'ready') {
      return renderInsufficientEvidence(model || { reasons: ['No report loaded.'], missingFields: [] });
    }

    const deltasByKey = {};
    for (const d of model.deltas) deltasByKey[d.key] = d;

    const horizonBannerClass = model.horizon.differs ? 'diag-alert' : 'diag-neutral';
    const fvdText =
      model.firstVisibleDifference === null
        ? 'None observed (null) — filtered player observations matched at every tick.'
        : `Tick ${model.firstVisibleDifference}${model.firstVisibleDifferenceSeconds ? ` (${model.firstVisibleDifferenceSeconds})` : ''} — earliest tick where filtered player observation bytes differed.`;

    const unusedText =
      model.unusedCommandTicks > 0
        ? `${model.unusedCommandTicks} later recorded order(s) could not run because Home ended at tick ${model.home.tick}.`
        : '0 unused recorded orders (all recorded orders fell before the Home cutoff).';

    const changeItems = model.changes.points
      .map(
        (pt) => `
          <li class="change-item ${pt.changed ? 'is-changed' : 'is-unchanged'}">
            <span class="change-area">${escapeHtml(pt.area)}</span>
            <span class="change-state">${pt.changed ? 'Changed' : 'Unchanged'}</span>
            <span class="change-text">${escapeHtml(pt.text)}</span>
          </li>`
      )
      .join('');

    const deltaRows = model.deltas
      .map(
        (d) => `
          <tr>
            <td>${escapeHtml(d.label)}</td>
            <td class="num">${escapeHtml(String(d.original))}</td>
            <td class="num">${escapeHtml(String(d.home))}</td>
            <td class="num delta-cell delta-${escapeHtml(d.status)}">${escapeHtml(formatDelta(d.delta))}</td>
          </tr>`
      )
      .join('');

    const horizonDeltaRow = `
      <tr class="${model.horizon.differs ? 'row-horizon-diff' : ''}">
        <td>Measured horizon (ticks)</td>
        <td class="num">${escapeHtml(String(model.original.tick))}</td>
        <td class="num">${escapeHtml(String(model.home.tick))}</td>
        <td class="num delta-cell">${escapeHtml(formatDelta(model.horizon.deltaTicks))}</td>
      </tr>`;

    return `
      <section class="panel banner banner-summary" aria-label="Comparison summary">
        <div class="meta-strip">
          <span class="pill">Yard Mission ${escapeHtml(String(model.mission))}</span>
          <span class="pill">Input claims verified: ${model.reportedVerified ? 'true' : 'false'}</span>
          <span class="pill">Viewer check: schema &amp; consistency passed</span>
          <span class="pill">${escapeHtml(model.policy)}</span>
        </div>
        <h2>${escapeHtml(model.changes.headline)}</h2>
        <ul class="change-list">${changeItems}</ul>
      </section>

      <div class="side-grid">
        ${renderSideCard('Original rival (v1)', 'Recorded opponent', model.original, model.ticksPerSecond, null)}
        ${renderSideCard('Home-only rival (comparison)', 'Home comparison', model.home, model.ticksPerSecond, deltasByKey)}
      </div>

      <section class="diag-grid" aria-label="Horizon and earliest divergence">
        <article class="panel diag-card ${horizonBannerClass}">
          <span class="kicker">Measured horizons</span>
          <h3>${model.horizon.differs ? 'Horizons differ' : 'Same measured horizon'}</h3>
          <p>${escapeHtml(model.horizon.summary)}</p>
          <p class="muted">${escapeHtml(unusedText)}</p>
        </article>
        <article class="panel diag-card">
          <span class="kicker">Earliest observed difference</span>
          <h3>${model.firstVisibleDifference === null ? 'No visible divergence' : `First difference at tick ${escapeHtml(String(model.firstVisibleDifference))}`}</h3>
          <p>${escapeHtml(fvdText)}</p>
          <p class="muted">No hidden rival state or inferred opponent intent enters this measurement.</p>
        </article>
      </section>

      <section class="panel" aria-label="Observed delta table">
        <div class="section-head">
          <h3>Observed quantities at each measured horizon</h3>
        </div>
        <div class="table-wrap">
          <table class="delta-table">
            <thead>
              <tr><th>Metric</th><th class="num">Original (v1)</th><th class="num">Home (comparison)</th><th class="num">Home − Original</th></tr>
            </thead>
            <tbody>
              ${deltaRows}
              ${horizonDeltaRow}
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel" aria-label="Command timing and observation timeline">
        <div class="section-head">
          <h3>Command timing &amp; observation timeline</h3>
        </div>
        ${renderTiming(model)}
        ${renderObservations(model)}
      </section>

      <footer class="panel limits-footer">
        <strong>Open-loop limits:</strong> Recorded orders ran at their original ticks without player adaptation. Changing a rival can alter observations before a finish without proving what a human player would have changed, and one comparison cannot establish opponent strength. This viewer validates JSON schema and internal consistency only; it does not re-run the WASM replay.
      </footer>`;
  }

  return {
    escapeHtml,
    formatDelta,
    renderComparisonHtml,
  };
});
