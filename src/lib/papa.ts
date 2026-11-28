/** The CSV parser is only needed when someone imports or exports a file: load it on demand instead of shipping it with the page. */
export const loadPapa = () => import("papaparse").then((m) => m.default);
