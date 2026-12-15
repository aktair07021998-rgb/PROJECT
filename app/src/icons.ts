// Єдиний набір векторних піктограм без залежності від системних емодзі.
const paths = {
  book: 'M12 6c-3-2-6-2-10-2v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15M5 8l4 .8M5 12l4 .8M19 8l-4 .8M19 12l-4 .8',
  settings: 'M3 6h3m4 0h11M3 12h10m4 0h4M3 18h5m4 0h9M6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  new: 'M14 2H5v20h14V7l-5-5v5h5M8 14h8m-4-4v8',
  open: 'M3 18V5h7l2 2h8v3M3 19l3-9h16l-3 9z',
  save: 'M4 3h13l4 4v14H3V3h1M7 3v6h9V3M7 21v-8h10v8M13 5v2',
  search: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0m12 5 6 6',
  print: 'M6 8V3h12v5M6 17H2v-7q0-2 2-2h16q2 0 2 2v7h-4M6 14h12v7H6zM17.5 11h1',
  copies: 'M3 4v5h5M3 9a9 9 0 1 1 1.5 8M12 7v5l3 2',
  undo: 'M9 5 3 11l6 6M4 11h10q7 0 7 8',
  redo: 'M15 5l6 6-6 6m5-6H10q-7 0-7 8',
  sun: 'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  moon: 'M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  collapse: 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',
  fit: 'M2 5v14M22 5v14M5 12h14M9 8l-4 4 4 4m6-8 4 4-4 4',
  text: 'M3 5h18M3 10h14M3 15h18M3 20h12',
  info: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 11v6m0-10v.2',
  help: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3v.2',
  down: 'M6 9l6 6 6-6',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
}
export function icon(name: keyof typeof paths) {
  return `<svg class="header-icon icon-${name}" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
