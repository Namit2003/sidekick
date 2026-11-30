const paths = {
  sidekick: "M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1Zm11 0v14m3-4v1M6 14l2-3 2 2 2-3",
  home: "m3 10 9-7 9 7m-2-1v11H5V9m5 11v-6h4v6",
  dev: "M3 17h4l3-10 4 12 3-7h4",
  deck: "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z",
  calendar: "M4 6h16v14H4zm0 5h16M8 4v4m8-4v4m-8 7h2m4 0h2",
  music: "M9 18V5l11-2v13M9 9l11-2M9 18c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Zm11-2c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Z",
  timer: "M9 3h6m-3 0v3m5.5 2.5L19 7m-7 3v4l2 1m6-1a8 8 0 11-16 0 8 8 0 0116 0Z",
  lock: "M6 10h12v10H6zm2 0V7a4 4 0 018 0v3m-4 4v2",
  shortcut: "m13 2-9 12h7l-1 8 10-12h-7z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5m-3 7a4 4 0 11-8 0 4 4 0 018 0Z",
  cloud: "M7 18a4 4 0 01-.7-7.9 5.5 5.5 0 0110.6.5A3.8 3.8 0 1118 18Z",
  rain: "M7 15a3.5 3.5 0 01-.6-6.9 5.3 5.3 0 0110.2.7A3.2 3.2 0 1118 15ZM8 18l-1 2m6-2-1 2m6-2-1 2",
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}
      fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
