/** A number of files for people, such as "3 files". */
export function countFiles(files: unknown[]): string {
  return `${files.length} ${files.length === 1 ? "file" : "files"}`;
}

/** How far a broken transfer got, such as "7 of 12 arrived". The numbers stay on one line. */
export function describeArrived(arrivedCount: number, count: number): string {
  return `${arrivedCount}\u00a0of\u00a0${count} arrived`;
}
