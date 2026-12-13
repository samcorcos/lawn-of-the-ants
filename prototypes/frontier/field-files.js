// Explicit, local file exchange. A failed load leaves the paused field intact.
(() => {
  const dialog = $('archive');
  const picker = $('filePicker');
  let generation = 0;
  $('files').onclick = () => {
    // A queued close event may run after a second dialog has already opened.
    // Invalidate old reads synchronously before accepting another file.
    generation++;
    modal('archive');
    text('fileSummary', $('chapter').textContent + ' · ' + clock(Math.floor(s.tick / 30)) + ' elapsed');
    text('fileStatus', 'Files stay on this computer.');
  };
  $('download').onclick = () => {
    const data = window.frontierSave();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'lawn-field-' + data.startArgs[0] + '-tick-' + data.tick + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    text('fileStatus', 'Save requested. Check your browser downloads.');
  };
  $('upload').onclick = () => {
    // Even cancelling the new picker must supersede a slower previous read.
    generation++;
    picker.value = '';
    picker.click();
  };
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file || !dialog.open) return;
    const request = ++generation;
    let data;
    if (file.size <= 16384) {
      try {
        data = JSON.parse(await file.text());
      } catch {
        // Invalid input and a file that disappeared have the same recovery.
      }
    }
    if (!dialog.open || generation !== request) return;
    if (window.frontierRestore(data)) {
      $('board').focus();
      if (s.result === null) hint('Field restored · Space to resume');
    } else {
      text(
        'fileStatus',
        'Cannot open this file. Choose a field saved by this build. Your field is unchanged.',
      );
    }
  };
})();
