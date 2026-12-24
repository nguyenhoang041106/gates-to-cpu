// Chooses the view from the address bar: #learn/…, #computer/…, #workbench, #reference.
import { learnView } from './learn.js';
import { computerView } from './computer.js';
import { workbenchView } from './workbench.js';
import { aboutView } from './about.js';

const host = document.getElementById('view');
let leave = null;

const go = (where) => { location.hash = where; };

function show() {
  const [name, argument] = location.hash.slice(1).split('/');
  const view = ['learn', 'computer', 'workbench', 'reference'].includes(name) ? name : 'learn';
  leave?.();
  leave = null;
  host.replaceChildren();
  window.scrollTo(0, 0);
  for (const link of document.querySelectorAll('header nav a')) {
    link.setAttribute('aria-current', link.getAttribute('href') === `#${view}` ? 'page' : 'false');
  }
  if (view === 'learn') learnView(host, { levelId: argument, go });
  else if (view === 'computer') leave = computerView(host, { programId: argument, go });
  else if (view === 'workbench') workbenchView(host);
  else aboutView(host);
}

window.addEventListener('hashchange', show);
show();
