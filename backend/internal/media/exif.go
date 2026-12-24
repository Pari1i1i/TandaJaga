package media

import (
	"bytes"
	"fmt"
	"image"
	"image/draw"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"strings"

	"github.com/rwcarlsen/goexif/exif"
	xdraw "golang.org/x/image/draw"
)

func ValidateAndDetectMime(raw []byte) (string, error) {
	if len(raw) == 0 {
		return "", ErrEmptyFile
	}
	if len(raw) > MaxUploadBytes {
		return "", ErrFileTooLarge
	}

	mime := http.DetectContentType(raw)
	if mime != "image/jpeg" && mime != "image/png" {
		return "", ErrUnsupportedMime
	}
	return mime, nil
}

func InspectImage(raw []byte) (InspectResult, error) {
	mime, err := ValidateAndDetectMime(raw)
	if err != nil {
		return InspectResult{}, err
	}

	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return InspectResult{}, fmt.Errorf("%w: gagal membaca dimensi gambar", ErrUnsupportedMime)
	}

	res := InspectResult{
		MimeType:           mime,
		SizeBytes:          int64(len(raw)),
		Width:              cfg.Width,
		Height:             cfg.Height,
		Orientation:        1,
		Findings:           make([]ExifFinding, 0),
		StrippedCategories: make([]string, 0),
	}

	seenCat := make(map[string]struct{})
	addFinding := func(category, label, value string) {
		res.Findings = append(res.Findings, ExifFinding{
			Category: category,
			Label:    label,
			Value:    value,
		})
		if _, ok := seenCat[category]; !ok {
			seenCat[category] = struct{}{}
			res.StrippedCategories = append(res.StrippedCategories, category)
		}
	}

	if x, err := exif.Decode(bytes.NewReader(raw)); err == nil && x != nil {
		res.HasExif = true

		if lat, lon, err := x.LatLong(); err == nil {
			addFinding("Lokasi GPS", "Koordinat GPS", fmt.Sprintf("%.5f, %.5f", lat, lon))
		}

		var camParts []string
		if makeTag, err := x.Get(exif.Make); err == nil {
			if s, err := makeTag.StringVal(); err == nil && strings.TrimSpace(s) != "" {
				camParts = append(camParts, strings.TrimSpace(s))
			}
		}
		if modelTag, err := x.Get(exif.Model); err == nil {
			if s, err := modelTag.StringVal(); err == nil && strings.TrimSpace(s) != "" {
				camParts = append(camParts, strings.TrimSpace(s))
			}
		}
		if len(camParts) > 0 {
			addFinding("Kamera", "Perangkat Kamera", strings.Join(camParts, " "))
		}

		if tm, err := x.DateTime(); err == nil && !tm.IsZero() {
			addFinding("Waktu", "Waktu Pemotretan", tm.Format("2006-01-02 15:04:05"))
		}

		if oriTag, err := x.Get(exif.Orientation); err == nil {
			if oriVal, err := oriTag.Int(0); err == nil && oriVal >= 1 && oriVal <= 8 {
				res.Orientation = oriVal
				if oriVal != 1 {
					addFinding("Orientasi", "Orientasi Kamera", fmt.Sprintf("Tag %d", oriVal))
				}
			}
		}

		if len(res.Findings) == 0 {
			addFinding("Metadata EXIF", "Header EXIF", "Terdeteksi dan akan dibersihkan")
		}
	}

	if res.Orientation >= 5 && res.Orientation <= 8 {
		res.Width, res.Height = res.Height, res.Width
	}

	return res, nil
}

// DecodeCleanAndResize decodes a validated JPEG/PNG into a fresh RGBA image
// (dropping all EXIF/IPTC/XMP metadata), applies EXIF auto-orientation,
// and downscales proportionally when the longest edge exceeds MaxImageDimension.
func DecodeCleanAndResize(raw []byte) (*image.RGBA, InspectResult, error) {
	info, err := InspectImage(raw)
	if err != nil {
		return nil, InspectResult{}, err
	}

	decoded, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, InspectResult{}, fmt.Errorf("%w: gagal mendekode berkas gambar", ErrUnsupportedMime)
	}

	rgba := toRGBA(decoded)
	rgba = applyOrientation(rgba, info.Orientation)

	b := rgba.Bounds()
	w, h := b.Dx(), b.Dy()
	if w > MaxImageDimension || h > MaxImageDimension {
		var newW, newH int
		if w >= h {
			newW = MaxImageDimension
			newH = max(1, (h*MaxImageDimension)/w)
		} else {
			newH = MaxImageDimension
			newW = max(1, (w*MaxImageDimension)/h)
		}
		dst := image.NewRGBA(image.Rect(0, 0, newW, newH))
		xdraw.CatmullRom.Scale(dst, dst.Bounds(), rgba, b, draw.Over, nil)
		rgba = dst
	}

	info.Width = rgba.Bounds().Dx()
	info.Height = rgba.Bounds().Dy()
	return rgba, info, nil
}

func toRGBA(src image.Image) *image.RGBA {
	b := src.Bounds()
	dst := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(dst, dst.Bounds(), src, b.Min, draw.Src)
	return dst
}

func applyOrientation(src *image.RGBA, orientation int) *image.RGBA {
	if orientation <= 1 || orientation > 8 {
		return src
	}

	w := src.Bounds().Dx()
	h := src.Bounds().Dy()

	switch orientation {
	case 2: // Flip horizontal
		dst := image.NewRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(w-1-x, y, src.RGBAAt(x, y))
			}
		}
		return dst
	case 3: // Rotate 180
		dst := image.NewRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(w-1-x, h-1-y, src.RGBAAt(x, y))
			}
		}
		return dst
	case 4: // Flip vertical
		dst := image.NewRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(x, h-1-y, src.RGBAAt(x, y))
			}
		}
		return dst
	case 5: // Transpose
		dst := image.NewRGBA(image.Rect(0, 0, h, w))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(y, x, src.RGBAAt(x, y))
			}
		}
		return dst
	case 6: // Rotate 90 CW
		dst := image.NewRGBA(image.Rect(0, 0, h, w))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(h-1-y, x, src.RGBAAt(x, y))
			}
		}
		return dst
	case 7: // Transverse
		dst := image.NewRGBA(image.Rect(0, 0, h, w))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(h-1-y, w-1-x, src.RGBAAt(x, y))
			}
		}
		return dst
	case 8: // Rotate 270 CW (90 CCW)
		dst := image.NewRGBA(image.Rect(0, 0, h, w))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dst.SetRGBA(y, w-1-x, src.RGBAAt(x, y))
			}
		}
		return dst
	default:
		return src
	}
}

