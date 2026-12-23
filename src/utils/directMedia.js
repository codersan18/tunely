// A direct media link points to the file itself, including on a signed CDN URL.
export function parseDirectMediaLink(input) {
  const url = input.trim().split('#')[0];
  if (!/^https:\/\//i.test(url) || /[\s\\]/.test(url) || /^https:\/\/[^/?#]*@/i.test(url)) return null;
  try {
    const { hostname, pathname } = new URL(url);
    const host = hostname.toLowerCase().replace(/\.$/, '');
    if (!host || /(?:^|\.)(?:youtube(?:-nocookie)?\.com|youtu\.be|googlevideo\.com)$/.test(host)) return null;
    const base = decodeURIComponent(pathname.split('/').pop());
    const extension = base.match(/\.(mp3|mp4)$/i)?.[1].toLowerCase();
    if (!extension || /[/\\]/.test(base)) return null;
    const title = base.slice(0, -4).replace(/[\p{Cc}<>:"|?*\s]+/gu, ' ').trim().slice(0, 80) || 'Imported media';
    return { url, extension, title, name: `${title}.${extension}` };
  } catch {
    return null;
  }
}

// Reject web pages and server error responses before writing anything to the library.
export function hasMediaHeader(bytes, extension) {
  if (extension === 'mp4') {
    return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  }
  if (extension !== 'mp3' || bytes.length < 4) return false;
  const id3 = bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const mpegAudio = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0;
  return id3 || mpegAudio;
}
