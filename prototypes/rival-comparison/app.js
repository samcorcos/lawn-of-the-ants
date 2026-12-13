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

  function renderRaw(rawText, sourceDescription) {
    const model = Model.parseAndBuildComparison(rawText);
    outputEl.innerHTML = View.renderComparisonHtml(model);
    if (sourceDescription) {
      fixtureDescEl.textContent = sourceDescription;
    }
  }

  function selectFixture(fixtureId) {
    const fixture = Fixtures.getFixtureById(fixtureId);
    if (!fixture) return;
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
    activeFixtureId = null;
    for (const btn of fixtureListEl.querySelectorAll('button[data-fixture-id]')) {
      btn.setAttribute('aria-pressed', 'false');
    }
    renderRaw(jsonInputEl.value, 'Showing parsed JSON input from the local editor (in-memory only).');
  });

  clearBtnEl.addEventListener('click', () => {
    activeFixtureId = null;
    jsonInputEl.value = '';
    fileInputEl.value = '';
    for (const btn of fixtureListEl.querySelectorAll('button[data-fixture-id]')) {
      btn.setAttribute('aria-pressed', 'false');
    }
    renderRaw('', 'Input cleared. Select a synthetic fixture or load a local --home JSON report.');
  });

  fileInputEl.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > Model.MAX_REPORT_BYTES) {
      renderRaw(
        'x'.repeat(Model.MAX_REPORT_BYTES + 1),
        `Local file "${file.name}" exceeds the ${Model.MAX_REPORT_BYTES} byte limit.`
      );
      return;
    }
    const text = await file.text();
    jsonInputEl.value = text;
    activeFixtureId = null;
    for (const btn of fixtureListEl.querySelectorAll('button[data-fixture-id]')) {
      btn.setAttribute('aria-pressed', 'false');
    }
    renderRaw(text, `Loaded local file "${file.name}" in-memory only.`);
  });

  if (Fixtures.SYNTHETIC_FIXTURES.length > 0) {
    selectFixture(Fixtures.SYNTHETIC_FIXTURES[0].id);
  }
})();
