package media

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"
	"time"

	"github.com/rwcarlsen/goexif/exif"
)

func makeSyntheticJPEG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetRGBA(x, y, color.RGBA{
				R: uint8((x * 255) / max(1, w)),
				G: uint8((y * 255) / max(1, h)),
				B: 210,
				A: 255,
			})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("encode synthetic jpeg: %v", err)
	}
	return buf.Bytes()
}

// injectMinimalExifAPP1 builds a valid little-endian TIFF EXIF APP1 segment
// containing Make ("TandaCam") and Orientation (1) and inserts it after SOI (FFD8).
func injectMinimalExifAPP1(t *testing.T, rawJPEG []byte) []byte {
	t.Helper()
	if len(rawJPEG) < 2 || rawJPEG[0] != 0xFF || rawJPEG[1] != 0xD8 {
		t.Fatal("invalid jpeg SOI")
	}

	makeVal := append([]byte("TandaCam"), 0x00) // 9 bytes

	// TIFF header (8 bytes) + IFD0 (2 count + 2*12 entries + 4 nextIFD = 30 bytes) => value offset starts at 38
	var tiff bytes.Buffer
	tiff.Write([]byte{'I', 'I'})                                   // Little endian
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(42))       // TIFF magic
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(8))        // IFD0 offset
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(2))        // 2 entries
	// Entry 1: Make (0x010F), ASCII (2), count 9, offset 38
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(0x010F))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(2))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(len(makeVal)))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(38))
	// Entry 2: Orientation (0x0112), SHORT (3), count 1, inline value 1
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(0x0112))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(3))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(1))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(1))
	// Next IFD offset = 0
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(0))
	// Value payload at offset 38
	tiff.Write(makeVal)

	exifPayload := append([]byte("Exif\x00\x00"), tiff.Bytes()...)
	segLen := uint16(len(exifPayload) + 2)

	var out bytes.Buffer
	out.Write(rawJPEG[:2])
	out.Write([]byte{0xFF, 0xE1})
	_ = binary.Write(&out, binary.BigEndian, segLen)
	out.Write(exifPayload)
	out.Write(rawJPEG[2:])
	return out.Bytes()
}

func TestValidateMagicBytesRejectsNonImage(t *testing.T) {
	if _, err := ValidateAndDetectMime([]byte("not a real jpeg file")); !errors.Is(err, ErrUnsupportedMime) {
		t.Fatalf("expected ErrUnsupportedMime, got %v", err)
	}
}

func TestExifInspectStripAndSmartResize(t *testing.T) {
	raw := injectMinimalExifAPP1(t, makeSyntheticJPEG(t, 2400, 1600))

	info, err := InspectImage(raw)
	if err != nil {
		t.Fatalf("InspectImage: %v", err)
	}
	if !info.HasExif || len(info.Findings) == 0 {
		t.Fatalf("expected EXIF findings on synthetic EXIF JPEG, got %+v", info)
	}

	cleanRGBA, cleanInfo, err := DecodeCleanAndResize(raw)
	if err != nil {
		t.Fatalf("DecodeCleanAndResize: %v", err)
	}
	if cleanInfo.Width != 1600 || cleanInfo.Height != 1066 {
		t.Fatalf("expected smart resize 1600x1066, got %dx%d", cleanInfo.Width, cleanInfo.Height)
	}

	cleanJPEG, err := EncodeCleanJPEG(cleanRGBA, 88)
	if err != nil {
		t.Fatalf("EncodeCleanJPEG: %v", err)
	}
	if _, err := exif.Decode(bytes.NewReader(cleanJPEG)); err == nil {
		t.Fatal("expected EXIF to be 100% stripped from re-encoded JPEG")
	}
}

func TestPermanentRedactionsAndWatermark(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 800, 500))
	for y := 0; y < 500; y++ {
		for x := 0; x < 800; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 220, G: 235, B: 250, A: 255})
		}
	}

	err := ApplyRedactions(img, []RedactionBox{
		{FieldLabel: "Tanda Tangan", X: 0.7, Y: 0.7, W: 0.2, H: 0.2, Style: "solid"},
		{FieldLabel: "Alamat", X: 0.1, Y: 0.4, W: 0.3, H: 0.15, Style: "pixelate"},
	})
	if err != nil {
		t.Fatalf("ApplyRedactions: %v", err)
	}

	gotSolid := img.RGBAAt(640, 400)
	if gotSolid != solidRedactColor {
		t.Fatalf("expected solid redaction color %+v, got %+v", solidRedactColor, gotSolid)
	}

	watermarked := ApplyWatermark(img, WatermarkOptions{
		RecipientName: "HRD PT Nusantara",
		Purpose:       "Rekrutmen",
		TrackingID:    "TJ-8K2M-9P1Q",
		Timestamp:     time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC),
		DocType:       "ektp_flat",
		ContextMode:   "full_protection",
	})

	// Bottom forensic strip must be dark navy
	stripPixel := watermarked.RGBAAt(4, 495)
	if stripPixel.R > 40 || stripPixel.G > 60 || stripPixel.B > 80 {
		t.Fatalf("expected dark forensic strip at bottom, got %+v", stripPixel)
	}
}

func TestMergeImagesToPDFAndQRCode(t *testing.T) {
	page1 := makeSyntheticJPEG(t, 600, 380)
	page2 := makeSyntheticJPEG(t, 600, 380)

	pdfBytes, err := MergeImagesToPDF(
		[][]byte{page1, page2},
		"TJ-5N9P-4Q2K",
		"Panitia Beasiswa",
		"Pendaftaran",
		time.Now().UTC(),
	)
	if err != nil {
		t.Fatalf("MergeImagesToPDF: %v", err)
	}
	if !bytes.HasPrefix(pdfBytes, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header, got prefix %q", string(pdfBytes[:min(12, len(pdfBytes))]))
	}

	qrDataURL, err := GenerateQRBase64("http://localhost:5173/s/demo-token")
	if err != nil {
		t.Fatalf("GenerateQRBase64: %v", err)
	}
	if !strings.HasPrefix(qrDataURL, "data:image/png;base64,") {
		t.Fatalf("unexpected qr data url prefix: %s", qrDataURL[:min(30, len(qrDataURL))])
	}
	rawPNG, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(qrDataURL, "data:image/png;base64,"))
	if err != nil {
		t.Fatalf("decode qr base64: %v", err)
	}
	if _, err := png.Decode(bytes.NewReader(rawPNG)); err != nil {
		t.Fatalf("qr bytes are not valid PNG: %v", err)
	}
}

