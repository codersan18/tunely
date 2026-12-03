// Browser version of textFile.js: picked files arrive as browser File objects (asset.file).
export async function readTextFile(asset) {
  if (asset.file) return asset.file.text();
  return (await fetch(asset.uri)).text();
}

// A browser can't look next to a file it was given.
export async function readSiblingText() { return null; }

// The browser downloads it (to the Downloads folder).
export async function saveTextFile(name, text, mimeType = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

// A browser can't keep writing to a folder by itself.
export const FOLDERS_SUPPORTED = false;
export async function pickFolder() { return null; }
export function writeToFolder() { throw new Error('Not in the browser'); }
export function folderName() { return ''; }

