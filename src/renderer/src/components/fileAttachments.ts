/**
 * Files dropped or pasted into a message box or a terminal → attachments by PATH.
 *
 * A file with a path on this computer is used as is (the desktop app's normal case). A file with
 * NO path is saved by its bytes first (cth.saveDroppedFile → drop:saveFile) and its saved path is
 * used: macOS file-promise drops in the desktop app, and EVERY file in the browser version, where
 * pathForFile always answers ''. A file that can't be saved (empty, over 64 MB) is left out, as an
 * unresolvable file always was.
 */
export interface FileAttachment { path: string; name: string }

export async function filesToAttachments(files: File[]): Promise<FileAttachment[]> {
  const out: FileAttachment[] = [];
  for (const f of files) {
    let path = window.cth.pathForFile(f);
    if (!path) {
      try {
        const res = await window.cth.saveDroppedFile(f.name, new Uint8Array(await f.arrayBuffer()));
        if (res.ok) path = res.file.path;
      } catch { /* unreadable: left out */ }
    }
    if (path) out.push({ path, name: f.name });
  }
  return out;
}
