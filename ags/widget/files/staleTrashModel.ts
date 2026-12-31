const SUFFIX = ".trashinfo"
const YOUNG = 60 // s: a file is recorded before it is moved, so a new record may be about to get its file

export type TrashRecord = { name: string; modified: number } // seconds since the epoch

/** the records in the Trash's `info` folder whose item is no longer in `files` */
export function staleRecords(records: TrashRecord[], files: Set<string>, now: number): string[] {
  return records
    .filter(({ name, modified }) => name.endsWith(SUFFIX) && now - modified > YOUNG && !files.has(name.slice(0, -SUFFIX.length)))
    .map(({ name }) => name)
}
