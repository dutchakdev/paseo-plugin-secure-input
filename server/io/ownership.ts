/**
 * The user the plugin runs as; what a directory or a file has to be owned by is decided where each is checked (a private
 * directory, `holdDirectory`): only the number is shared. Windows has no such number, and Node gives 0 as the owner of
 * every file there: 0 is the answer then, and `makePrivate` is what checks the owner.
 */
export function uid(): number {
  return process.getuid?.() ?? 0;
}
