//! glass-wallprep IMAGE WIDTH HEIGHT RESIZE GRAVITY FILTER FILL OUT
//!
//! Writes the exact pixels awww (v0.12.1) shows on a WIDTH x HEIGHT (physical px)
//! output, as `GLW1` + u32le width + u32le height + RGBA8 rows, to OUT (atomically).
//!
//! The decode/crop/resize below mirrors awww's client/src/imgproc.rs: `image` decode →
//! into_rgba8 (awww's default Argb format is 4 channels; its R/B swap doesn't change a
//! per-channel convolution, so it is skipped) → fast_image_resize convolution.
//!   RESIZE  crop | fit | no | stretch    (awww --resize)
//!   GRAVITY center | top-left | top | … (awww --crop-gravity / cache "crop:<gravity>")
//!   FILTER  Nearest | Bilinear | CatmullRom | Mitchell | Lanczos3
//!   FILL    RRGGBB[AA] hex (awww --fill-color)
use fast_image_resize::{images::Image as FirImage, images::ImageRef, FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use std::io::Write;

struct Img {
    w: u32,
    h: u32,
    bytes: Vec<u8>, // RGBA8
}

const CH: usize = 4;

fn crop(img: &Img, x: u32, y: u32, width: u32, height: u32) -> Img {
    let x = x.min(img.w) as usize;
    let y = y.min(img.h) as usize;
    let width = (width as usize).min(img.w as usize - x);
    let height = (height as usize).min(img.h as usize - y);
    let mut bytes = Vec::with_capacity(width * height * CH);
    let begin = (y * img.w as usize + x) * CH;
    let stride = img.w as usize * CH;
    for r in 0..height {
        let row = begin + r * stride;
        bytes.extend_from_slice(&img.bytes[row..row + width * CH]);
    }
    Img { w: width as u32, h: height as u32, bytes }
}

fn pad(img: &Img, (pw, ph): (u32, u32), color: [u8; 4]) -> Vec<u8> {
    let img = if img.w > pw || img.h > ph {
        crop(img, (img.w - pw) / 2, (img.h - ph) / 2, pw, ph)
    } else {
        crop(img, 0, 0, pw, ph)
    };
    let (pw, ph) = (pw as usize, ph as usize);
    let (iw, ih) = ((img.w as usize).min(pw), (img.h as usize).min(ph));
    let mut out = Vec::with_capacity(pw * ph * CH);
    for _ in 0..((ph - ih) / 2) * pw {
        out.extend_from_slice(&color);
    }
    let left = (pw - iw) / 2;
    let right = left + (iw % 2);
    for r in 0..ih {
        for _ in 0..left {
            out.extend_from_slice(&color);
        }
        out.extend_from_slice(&img.bytes[r * iw * CH..(r + 1) * iw * CH]);
        for _ in 0..right {
            out.extend_from_slice(&color);
        }
    }
    while out.len() < pw * ph * CH {
        out.extend_from_slice(&color);
    }
    out
}

fn convolve(img: &Img, (w, h): (u32, u32), filter: FilterType, centre: Option<(f64, f64)>) -> Result<Vec<u8>, String> {
    let src = ImageRef::new(img.w, img.h, &img.bytes, PixelType::U8x4).map_err(|e| e.to_string())?;
    let mut dst = FirImage::new(w, h, PixelType::U8x4);
    let mut opts = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(filter));
    if let Some(c) = centre {
        opts = opts.fit_into_destination(Some(c));
    }
    Resizer::new().resize(&src, &mut dst, Some(&opts)).map_err(|e| e.to_string())?;
    Ok(dst.into_vec())
}

fn resize_fit(img: &Img, dim: (u32, u32), filter: FilterType, fill: [u8; 4]) -> Result<Vec<u8>, String> {
    let (width, height) = dim;
    if (img.w, img.h) == dim {
        return Ok(img.bytes.clone());
    }
    if img.w == width || img.h == height {
        return Ok(pad(img, dim, fill));
    }
    let ratio = width as f32 / height as f32;
    let img_r = img.w as f32 / img.h as f32;
    let (tw, th) = if ratio > img_r {
        let s = height as f32 / img.h as f32;
        ((img.w as f32 * s) as u32, height)
    } else {
        let s = width as f32 / img.w as f32;
        (width, (img.h as f32 * s) as u32)
    };
    let bytes = convolve(img, (tw, th), filter, None)?;
    Ok(pad(&Img { w: tw, h: th, bytes }, dim, fill))
}

fn gravity(name: &str) -> Result<(f64, f64), String> {
    Ok(match name {
        "top-left" => (0.0, 0.0),
        "top" => (0.5, 0.0),
        "top-right" => (1.0, 0.0),
        "left" => (0.0, 0.5),
        "center" => (0.5, 0.5),
        "right" => (1.0, 0.5),
        "bottom-left" => (0.0, 1.0),
        "bottom" => (0.5, 1.0),
        "bottom-right" => (1.0, 1.0),
        _ => return Err(format!("unknown gravity {name}")),
    })
}

fn filter(name: &str) -> Result<FilterType, String> {
    // awww maps Nearest to Box (client/src/imgproc.rs make_filter)
    Ok(match name {
        "Nearest" => FilterType::Box,
        "Bilinear" => FilterType::Bilinear,
        "CatmullRom" => FilterType::CatmullRom,
        "Mitchell" => FilterType::Mitchell,
        "Lanczos3" => FilterType::Lanczos3,
        _ => return Err(format!("unknown filter {name}")),
    })
}

fn fill(hex: &str) -> Result<[u8; 4], String> {
    let hex = hex.trim_start_matches('#');
    let byte = |i: usize| u8::from_str_radix(hex.get(i..i + 2).unwrap_or("ff"), 16).map_err(|e| e.to_string());
    if hex.len() != 6 && hex.len() != 8 {
        return Err(format!("bad fill colour {hex}"));
    }
    Ok([byte(0)?, byte(2)?, byte(4)?, byte(6)?])
}

fn run(args: &[String]) -> Result<(), String> {
    let [_, path, w, h, mode, grav, filt, fillc, out] = args else {
        return Err("usage: glass-wallprep IMAGE WIDTH HEIGHT RESIZE GRAVITY FILTER FILL OUT".into());
    };
    let dim: (u32, u32) = (w.parse().map_err(|_| "bad width")?, h.parse().map_err(|_| "bad height")?);
    let bytes = std::fs::read(path).map_err(|e| format!("read {path}: {e}"))?;
    let dynimg = image::ImageReader::new(std::io::Cursor::new(&bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?
        .decode()
        .map_err(|e| format!("decode: {e}"))?;
    let img = Img { w: dynimg.width(), h: dynimg.height(), bytes: dynimg.into_rgba8().into_raw() };
    let (f, fc) = (filter(filt)?, fill(fillc)?);
    let px = match mode.as_str() {
        "crop" if (img.w, img.h) == dim => img.bytes.clone(),
        "crop" => convolve(&img, dim, f, Some(gravity(grav)?))?,
        "fit" => resize_fit(&img, dim, f, fc)?,
        "no" => pad(&img, dim, fc),
        "stretch" if (img.w, img.h) == dim => img.bytes.clone(),
        "stretch" => convolve(&img, dim, f, None)?,
        _ => return Err(format!("unknown resize mode {mode}")),
    };
    let tmp = format!("{out}.tmp");
    let mut file = std::fs::File::create(&tmp).map_err(|e| format!("create {tmp}: {e}"))?;
    file.write_all(b"GLW1").and_then(|_| file.write_all(&dim.0.to_le_bytes()))
        .and_then(|_| file.write_all(&dim.1.to_le_bytes()))
        .and_then(|_| file.write_all(&px))
        .map_err(|e| e.to_string())?;
    drop(file);
    std::fs::rename(&tmp, out).map_err(|e| e.to_string())?;
    // source size on stdout, for the caller's log
    println!("{} {}", img.w, img.h);
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Err(e) = run(&args) {
        eprintln!("glass-wallprep: {e}");
        std::process::exit(1);
    }
}
