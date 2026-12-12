const paths = {
  Comments: "M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2ZM8 9h8m-8 4h5",
  diagram: "M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4",
  settings:
    "M10 3h4l.6 2.4 2 .9 2.2-1.2 2 3.5-1.8 1.7v3.4l1.8 1.7-2 3.5-2.2-1.2-2 .9L14 21h-4l-.6-2.4-2-.9-2.2 1.2-2-3.5L5 13.7v-3.4L3.2 8.6l2-3.5 2.2 1.2 2-.9ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  add: "M12 5v14M5 12h14",
  chevron: "M9 5l7 7-7 7",
  move: "M5 5v10h14m-5-5 5 5-5 5",
  Versions: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l4 2",
  Authorship:
    "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-2a7 5 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 6",
  sync: "M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6",

  sidebar: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  page: "M5 21V3h9l5 5v13zM14 3v6h5M9 13h6m-6 4h4",
  edit: "M13 4H4v16h16v-9M10 14l1-4 9-9 3 3-9 9z",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  more: "M5 12h.1m6.9 0h.1m6.9 0h.1",
  trash: "M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 5v6m4-6v6",
  heading: "M5 4v16M19 4v16M5 12h14",
  check: "M20 11v9H4V4h11M9 10l4 4 8-10",
  list: "M4 6h1m-1 6h1m-1 6h1M10 6h11m-11 6h11m-11 6h11",
  code: "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  expand: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
  close: "M6 6l12 12M6 18 18 6",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
