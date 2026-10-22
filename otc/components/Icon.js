const dot = (cx, cy) => <circle cx={cx} cy={cy} r="1.1" fill="currentColor" stroke="none" />;

const PATHS = {
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" />{dot(12, 8)}</>,
  alert: <><path d="M10.3 4.2 2.6 17.5a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" /><path d="M12 9.5v4" />{dot(12, 16.8)}</>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12.2 2.4 2.4 4.6-4.9" /></>,
  xcircle: <><circle cx="12" cy="12" r="9" /><path d="m9.5 9.5 5 5m0-5-5 5" /></>,
  bell: <><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></>,
  bolt: <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12l1-8Z" />,
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  external: <><path d="M14 4h6v6" /><path d="M20 4l-9.5 9.5" /><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4.5h-4.5" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  wallet: <><rect x="3" y="5.5" width="18" height="14" rx="2.5" /><path d="M3 9.5h18" />{dot(16.5, 14.5)}</>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></>,
  sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  chat: <path d="M4 12a8 7.5 0 1 1 4.3 6.7L4 20l1.2-3.6A7.3 7.3 0 0 1 4 12Z" />,
  chart: <><path d="M4 19.5h16" /><path d="m5 15 4.5-4.5 3.5 3L19 7.5" /><path d="M15 7.5h4v4" /></>,
  inbox: <><path d="M3.5 13.5 6 5.5a1.5 1.5 0 0 1 1.4-1h9.2a1.5 1.5 0 0 1 1.4 1l2.5 8" /><path d="M3.5 13.5V18A1.5 1.5 0 0 0 5 19.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5l-1.5 2.5h-4l-1.5-2.5Z" /></>,
  list: <><path d="M9 6h11M9 12h11M9 18h11" />{dot(4.5, 6)}{dot(4.5, 12)}{dot(4.5, 18)}</>,
  hourglass: <><path d="M6.5 3.5h11M6.5 20.5h11" /><path d="M7.5 3.5c0 4 4.5 5.5 4.5 8.5s-4.5 4.5-4.5 8.5M16.5 3.5c0 4-4.5 5.5-4.5 8.5s4.5 4.5 4.5 8.5" /></>,
  logout: <><path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M10 16.5 5.5 12 10 7.5" /><path d="M5.5 12H15" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  shield: <><path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  bot: <><rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 8V5" />{dot(12, 4)}{dot(9.5, 13.5)}{dot(14.5, 13.5)}<path d="M2.5 12.5v3M21.5 12.5v3" /></>,
  expand: <><path d="M15 3h6v6M9 21H3v-6" /><path d="M21 3l-7 7M3 21l7-7" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m3.8 7 8.2 6 8.2-6" /></>,
  phone: <path d="M8.2 3.5H5.5a2 2 0 0 0-2 2.2A16.5 16.5 0 0 0 18.3 20.5a2 2 0 0 0 2.2-2v-2.7a1.5 1.5 0 0 0-1.1-1.4l-2.8-.8a1.5 1.5 0 0 0-1.5.4l-1.2 1.2a12 12 0 0 1-5.6-5.6l1.2-1.2a1.5 1.5 0 0 0 .4-1.5l-.8-2.8a1.5 1.5 0 0 0-1.4-1.1Z" />,
  whatsapp: <><path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.9L3.5 20.5l4.2-1.1A8.5 8.5 0 1 0 12 3.5Z" /><path d="M9.3 8.2h-.6a1 1 0 0 0-.9 1.1 7 7 0 0 0 6.9 6.9 1 1 0 0 0 1.1-.9v-.6a.6.6 0 0 0-.4-.6l-1.3-.5a.6.6 0 0 0-.6.2l-.5.6a5 5 0 0 1-2.3-2.3l.6-.5a.6.6 0 0 0 .2-.6l-.5-1.3a.6.6 0 0 0-.6-.4Z" strokeWidth="1.4" /></>,
  logo: <><path d="M6 18V6h5.5a4 4 0 0 1 0 5.5H6m0 0h6a4.25 4.25 0 0 1 0 6.5H6" /><path d="M16 14l2.5-3 2.5 3" strokeWidth="1.5" /></>,
};

export default function Icon({ name, size = 18, strokeWidth = 1.75, ...rest }) {
  const p = PATHS[name];
  if (!p) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {p}
    </svg>
  );
}
