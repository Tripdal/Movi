import { el } from '../engine/dom';

/** Paper-cut hills behind the menus. */
export function landscape(): HTMLElement {
  return el('div', {
    class: 'landscape',
    attrs: { 'aria-hidden': 'true' },
    html: `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
      <defs><filter id="cut" x="-5%" y="-20%" width="110%" height="140%"><feDropShadow dx="0" dy="-7" stdDeviation="9" flood-color="#0c2234" flood-opacity=".26"/></filter></defs>
      <rect width="1600" height="900" fill="#f9c978"/>
      <circle cx="1230" cy="330" r="330" fill="#fbd691"/><circle cx="1230" cy="330" r="225" fill="#fde3ae"/><circle cx="1230" cy="330" r="128" fill="#fff6e0"/>
      <g filter="url(#cut)"><path fill="#f0a468" d="M0 520c130-70 250-120 390-60 120 50 200-90 340-80 150 10 190 120 330 100 190-26 290-150 540-60v480H0z"/></g>
      <g filter="url(#cut)"><path fill="#d9775a" d="M0 600c190-70 300 40 470 10 200-34 260-110 430-60 160 48 280 60 420 0 110-46 190-40 280-10v360H0z"/></g>
      <g filter="url(#cut)"><path fill="#4d7f86" d="M0 700c160-80 330-60 480-10 170 56 300-30 470-50 220-26 390 100 650 20v240H0z"/></g>
      <g filter="url(#cut)"><path fill="#275a6b" d="M0 780c240-60 380 40 620 20 260-22 420-100 640-50 140 32 230 20 340-10v160H0z"/></g>
      <g fill="#275a6b"><path d="M196 770c-34-6-40-52-10-62-12-34 34-50 46-22 30-14 56 26 30 46 18 26-8 46-30 38v44h-20v-44zM1398 750c-34-6-40-52-10-62-12-34 34-50 46-22 30-14 56 26 30 46 18 26-8 46-30 38v44h-20v-44z"/></g>
      <g filter="url(#cut)"><path fill="#16324a" d="M0 860c300-50 520 10 800-6 300-18 500-40 800 0v60H0z"/></g>
    </svg>`,
  });
}
