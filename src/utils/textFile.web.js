// Browser version of textFile.js: picked files arrive as browser File objects (asset.file).
export async function readTextFile(asset) {
  if (asset.file) return asset.file.text();
  return (await fetch(asset.uri)).text();
}

// A browser can't look next to a file it was given.
export async function readSiblingText() { return null; }
