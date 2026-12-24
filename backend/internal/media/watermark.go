package media

import (
	"fmt"
	"image"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/fogleman/gg"
	"github.com/golang/freetype/truetype"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/gomono"
)

var (
	fontOnce sync.Once
	boldTTF  *truetype.Font
	monoTTF  *truetype.Font
)

func loadEmbeddedFonts() {
	fontOnce.Do(func() {
		boldTTF, _ = truetype.Parse(gobold.TTF)
		monoTTF, _ = truetype.Parse(gomono.TTF)
	})
}

func newFontFace(f *truetype.Font, size float64) font.Face {
	if f == nil {
		return nil
	}
	return truetype.NewFace(f, &truetype.Options{
		Size:    size,
		DPI:     72,
		Hinting: font.HintingFull,
	})
}

// ApplyWatermark renders context-aware forensic watermarks directly into image pixels.
func ApplyWatermark(src image.Image, opts WatermarkOptions) *image.RGBA {
	loadEmbeddedFonts()

	b := src.Bounds()
	w := b.Dx()
	h := b.Dy()
	dc := gg.NewContext(w, h)
	dc.DrawImage(src, 0, 0)

	ts := opts.Timestamp
	if ts.IsZero() {
		ts = time.Now().UTC()
	}
	wib := time.FixedZone("WIB", 7*3600)
	tsLabel := ts.In(wib).Format("2006-01-02 15:04 WIB")

	recipient := strings.ToUpper(strings.TrimSpace(opts.RecipientName))
	if recipient == "" {
		recipient = "PENERIMA TERDAFTAR"
	}
	purpose := strings.ToUpper(strings.TrimSpace(opts.Purpose))
	linePrimary := fmt.Sprintf("KHUSUS %s", recipient)
	if purpose != "" {
		linePrimary = fmt.Sprintf("KHUSUS %s · %s", recipient, purpose)
	}
	lineTrack := fmt.Sprintf("TRACKING ID: %s · %s", opts.TrackingID, tsLabel)

	baseSize := math.Max(11, math.Min(22, float64(w)*0.022))

	if opts.ContextMode == "full_protection" {
		drawFullProtectionWatermark(dc, float64(w), float64(h), baseSize, linePrimary, lineTrack, opts.DocType)
	} else {
		drawFormalSafeZoneWatermark(dc, float64(w), float64(h), baseSize, linePrimary, lineTrack)
	}

	// Bottom forensic strip (always present so Tracking ID survives visual inspection)
	stripH := math.Max(26, math.Min(46, float64(h)*0.075))
	dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.92)
	dc.DrawRectangle(0, float64(h)-stripH, float64(w), stripH)
	dc.Fill()

	stripFontSize := math.Max(10, math.Min(15, stripH*0.42))
	if face := newFontFace(monoTTF, stripFontSize); face != nil {
		dc.SetFontFace(face)
	}
	dc.SetRGBA(253.0/255.0, 252.0/255.0, 248.0/255.0, 0.98)
	stripText := fmt.Sprintf("TANDAJAGA  |  %s  |  %s  |  %s", opts.TrackingID, recipient, tsLabel)
	dc.DrawStringAnchored(stripText, 16, float64(h)-stripH/2, 0, 0.5)

	return toRGBA(dc.Image())
}

func drawFormalSafeZoneWatermark(dc *gg.Context, w, h, baseSize float64, linePrimary, lineTrack string) {
	// Keep center OCR fields clear; place diagonal stamp in lower-right safe margin
	dc.Push()
	dc.Translate(w*0.68, h*0.36)
	dc.Rotate(gg.Radians(-18))

	if face := newFontFace(boldTTF, baseSize); face != nil {
		dc.SetFontFace(face)
	}
	dc.SetRGBA(1, 1, 1, 0.22)
	dc.DrawStringAnchored(linePrimary, 1, 1, 0.5, 0.5)
	dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.28)
	dc.DrawStringAnchored(linePrimary, 0, 0, 0.5, 0.5)

	if face := newFontFace(monoTTF, baseSize*0.86); face != nil {
		dc.SetFontFace(face)
	}
	dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.30)
	dc.DrawStringAnchored(lineTrack, 0, baseSize*1.35, 0.5, 0.5)
	dc.Pop()
}

func drawFullProtectionWatermark(dc *gg.Context, w, h, baseSize float64, linePrimary, lineTrack, docType string) {
	stepY := math.Max(90, h*0.24)
	stepX := math.Max(260, w*0.58)

	dc.Push()
	dc.RotateAbout(gg.Radians(-22), w/2, h/2)

	for y := -h * 0.4; y < h*1.4; y += stepY {
		for x := -w * 0.4; x < w*1.4; x += stepX {
			if face := newFontFace(boldTTF, baseSize); face != nil {
				dc.SetFontFace(face)
			}
			dc.SetRGBA(1, 1, 1, 0.24)
			dc.DrawStringAnchored(linePrimary, x+1, y+1, 0.5, 0.5)
			dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.32)
			dc.DrawStringAnchored(linePrimary, x, y, 0.5, 0.5)

			if face := newFontFace(monoTTF, baseSize*0.82); face != nil {
				dc.SetFontFace(face)
			}
			dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.30)
			dc.DrawStringAnchored(lineTrack, x, y+baseSize*1.3, 0.5, 0.5)
		}
	}
	dc.Pop()

	// Extra cross-seam forensic line on selfie-with-KTP to deter crop/liveness replay
	if docType == "ektp_selfie" {
		dc.SetRGBA(19.0/255.0, 35.0/255.0, 58.0/255.0, 0.35)
		dc.SetLineWidth(math.Max(1.5, w*0.002))
		dc.DrawLine(w*0.08, h*0.18, w*0.92, h*0.78)
		dc.Stroke()
	}
}

