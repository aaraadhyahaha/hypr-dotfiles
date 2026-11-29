import GLib from "gi://GLib"

// art is often 16:9 (video thumbnails): a cover background crops it to fill the square tile,
// where an image would letterbox it
export const coverCss = (path: string | null) =>
  path
    ? `background-image: url("${GLib.filename_to_uri(path, null)}"); background-size: cover; background-position: center;`
    : ""
