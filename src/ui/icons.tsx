// Small stroke icon set, one consistent style. Drawn on a 24px grid, colored by the surrounding text color.
const PATHS: Record<string, string> = {
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  route: 'M5 5h9a3.5 3.5 0 0 1 0 7h-4a3.5 3.5 0 0 0 0 7h9',
  play: 'M8 5.5v13l10.5-6.5z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.6 9.4a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.2 1-1.2 1.8 M12 17h.01',
  pencil: 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z M14.5 6.5l3 3',
  book: 'M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z M6 18a2 2 0 0 1 2-2h10',
  list: 'M5 6h14 M5 12h14 M5 18h9',
  trophy: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6 M18 9h1.5a2.5 2.5 0 0 0 0-5H18 M4 22h16 M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22 M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22 M18 2H6v7a6 6 0 0 0 12 0V2z',
  award: 'M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z M8.8 13.2L7.5 21l4.5-2.5 4.5 2.5-1.3-7.8',
  chart: 'M5 20v-6 M12 20V5 M19 20V10',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  chevronsLeft: 'M11 7l-5 5 5 5 M18 7l-5 5 5 5', // x 6..18: centred on 12 (was 7..19)
  chevronsRight: 'M6 7l5 5-5 5 M13 7l5 5-5 5', // x 6..18: centred on 12 (was 5..17)
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  keyboard: 'M3 6h18v12H3z M7 10h.01 M11 10h.01 M15 10h.01 M7 14h10',
  login: 'M10 17l5-5-5-5 M15 12H4 M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  home: 'M4 11l8-7 8 7 M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  bell:'M6 15V10a6 6 0 1 1 12 0v5l1.5 2h-15z M10 19.5a2.2 2.2 0 0 0 4 0', // lifted 1 unit: the clapper made it sit low in its button
  mail: 'M4 6h16v12H4z M4 7l8 6 8-6',
  more: 'M6 12h.01 M12 12h.01 M18 12h.01',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  plus: 'M12 5v14 M5 12h14',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12 M18 6L6 18',
  trash: 'M4 7h16 M9 7V4.5h6V7 M6.5 7l1 13h9l1-13 M10 11v5 M14 11v5',
  layers: 'M12 4l8 4-8 4-8-4z M4 12l8 4 8-4 M4 16l8 4 8-4',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M3 20a6 6 0 0 1 12 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14.5a6 6 0 0 1 3 5.5',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  send: 'M20 4L4 11l6 3 3 6z M10 14l10-10',
  userCheck: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M3 20a6 6 0 0 1 12 0 M16 11l2 2 4-4',
  userX: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M3 20a6 6 0 0 1 12 0 M17 8l4 4 M21 8l-4 4',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
