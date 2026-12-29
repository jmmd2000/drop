/** A number of files for people, such as "3 files". */
export function countFiles(files: unknown[]): string {
  return `${files.length} ${files.length === 1 ? "file" : "files"}`;
}
