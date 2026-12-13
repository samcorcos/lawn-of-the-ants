'use strict';

// The journal and replay rebuild their button lists on each opening.
// Keep Tab, activation and range controls native. These keys move focus
// within one list, without seeking or loading a different race.
(() => {
  const $ = (id) => document.getElementById(id);
  function navigate(list, selector) {
    list.addEventListener('keydown', (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !event.target.matches(selector)
      )
        return;
      const buttons = Array.from(list.querySelectorAll(selector));
      const i = buttons.indexOf(event.target);
      let target;
      if (event.key === 'Home') target = buttons[0];
      else if (event.key === 'End') target = buttons.at(-1);
      else if (event.key === 'ArrowUp') target = buttons[i - 1] || event.target;
      else if (event.key === 'ArrowDown') target = buttons[i + 1] || event.target;
      else return;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  navigate($('moments'), 'button[data-kind]');
  navigate($('records'), '.savedRaces button');

  // If playback reaches the finish with Play from here focused, disabling
  // that button would strand keyboard users outside the open dialog.
  $('branch').addEventListener('blur', (event) => {
    if (event.target.disabled && !event.relatedTarget && $('review').open && !$('viewer').hidden)
      $('scrubber').focus();
  });

  // Native dialog focus restoration works for nested replays. A race result
  // loses its opening iframe and standalone practice has no opener at all.
  for (const id of ['book', 'review', 'result']) {
    $(id).addEventListener('close', () => {
      if (document.activeElement !== document.body || $('menu').hidden) return;
      if (document.querySelector('dialog[open]')) return;
      $(id === 'book' ? 'journal' : 'launch').focus();
    });
  }
})();
