(function () {
  'use strict';

  const Model = globalThis.RivalComparisonModel;
  const Fixtures = globalThis.RivalComparisonFixtures;
  const View = globalThis.RivalComparisonView;

  if (!Model || !Fixtures || !View) return;

  const fixtureListEl = document.getElementById('fixture-list');
  const fixtureDescEl = document.getElementById('fixture-description');
  const fileInputEl = document.getElementById('report-file');
  const jsonInputEl = document.getElementById('report-json');
  const compareBtnEl = document.getElementById('compare-btn');
  const clearBtnEl = document.getElementById('clear-btn');
  const outputEl = document.getElementById('comparison-output');

  let activeFixtureId = null;
  let selectionVersion = 0;

  /** Clears the active fixture highlight state when switching to manual/file input. */
  function clearFixtureSelection() {
    activeFixtureId = null;
    for (const btn of fixtureListEl.querySelectorAll('button[data-fixture-id]')) {
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  /**
   * Clears any previously rendered comparison before parsing and rendering new input,
   * ensuring failures never leave stale results visible.
   */
  function renderRaw(rawText, sourceDescription) {
    outputEl.innerHTML = '';
    try {
      const model = Model.parseAndBuildComparison(rawText);
      outputEl.innerHTML = View.renderComparisonHtml(model);
    } catch {
      outputEl.innerHTML = View.renderComparisonHtml({
        status: 'insufficient_evidence',
        reasons: ['Could not parse or render the provided report cleanly.'],
        missingFields: [],
        contradictions: [],
        original: null,
        home: null,
      });
    }
    if (sourceDescription) {
      fixtureDescEl.textContent = sourceDescription;
    }
  }

  function selectFixture(fixtureId) {
    const fixture = Fixtures.getFixtureById(fixtureId);
    if (!fixture) return;
    selectionVersion++;
    activeFixtureId = fixture.id;
    const pretty = JSON.stringify(fixture.report, null, 2);
    jsonInputEl.value = pretty;
    for (const btn of fixtureListEl.querySelectorAll('button[data-fixture-id]')) {
      btn.setAttribute('aria-pressed', btn.dataset.fixtureId === activeFixtureId ? 'true' : 'false');
    }
    renderRaw(pretty, fixture.description);
  }

  for (const fixture of Fixtures.SYNTHETIC_FIXTURES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fixture-btn';
    btn.dataset.fixtureId = fixture.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = fixture.label;
    btn.addEventListener('click', () => selectFixture(fixture.id));
    fixtureListEl.appendChild(btn);
  }

  compareBtnEl.addEventListener('click', () => {
    selectionVersion++;
    clearFixtureSelection();
    renderRaw(jsonInputEl.value, 'Showing parsed JSON input from the local editor (in-memory only).');
  });

  clearBtnEl.addEventListener('click', () => {
    selectionVersion++;
    clearFixtureSelection();
    jsonInputEl.value = '';
    fileInputEl.value = '';
    renderRaw('', 'Input cleared. Select a synthetic fixture or load a local --home JSON report.');
  });

  fileInputEl.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const myVersion = ++selectionVersion;
    clearFixtureSelection();
    if (file.size > Model.MAX_REPORT_BYTES) {
      jsonInputEl.value = '';
      renderRaw(
        'x'.repeat(Model.MAX_REPORT_BYTES + 1),
        `Local file "${file.name}" exceeds the ${Model.MAX_REPORT_BYTES} byte limit.`
      );
      return;
    }
    try {
      const text = await file.text();
      if (myVersion !== selectionVersion) return;
      jsonInputEl.value = text;
      renderRaw(text, `Loaded local file "${file.name}" in-memory only.`);
    } catch {
      if (myVersion !== selectionVersion) return;
      jsonInputEl.value = '';
      renderRaw('', `Could not read local file "${file.name}".`);
    }
  });

  if (Fixtures.SYNTHETIC_FIXTURES.length > 0) {
    selectFixture(Fixtures.SYNTHETIC_FIXTURES[0].id);
  }
})();
