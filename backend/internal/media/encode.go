package media

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/jpeg"
	"time"

	"github.com/go-pdf/fpdf"
	qrcode "github.com/skip2/go-qrcode"
)

func EncodeCleanJPEG(img image.Image, quality int) ([]byte, error) {
	if quality <= 0 || quality > 100 {
		quality = 88
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, fmt.Errorf("encode clean jpeg: %w", err)
	}
	return buf.Bytes(), nil
}

// MergeImagesToPDF combines 1..5 clean JPEG images into a single A4 PDF in RAM.
func MergeImagesToPDF(pages [][]byte, trackingID, recipientName, purpose string, ts time.Time) ([]byte, error) {
	if len(pages) == 0 || len(pages) > MaxExportFiles {
		return nil, fmt.Errorf("%w: jumlah halaman PDF harus antara 1 sampai %d", ErrInvalidInput, MaxExportFiles)
	}

	wib := time.FixedZone("WIB", 7*3600)
	tsStr := ts.In(wib).Format("2006-01-02 15:04 WIB")

	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(15, 18, 15)
	pdf.SetAutoPageBreak(false, 15)

	const (
		pageW = 210.0
		pageH = 297.0
		maxW  = 180.0
		maxH  = 235.0
	)

	for i, jpgBytes := range pages {
		cfg, _, err := image.DecodeConfig(bytes.NewReader(jpgBytes))
		if err != nil {
			return nil, fmt.Errorf("decode pdf page %d config: %w", i+1, err)
		}

		pdf.AddPage()

		// Header
		pdf.SetFont("Helvetica", "B", 10)
		pdf.SetTextColor(19, 35, 58)
		pdf.SetXY(15, 10)
		pdf.CellFormat(180, 6, fmt.Sprintf("TandaJaga Protected Export  |  Halaman %d dari %d", i+1, len(pages)), "", 0, "L", false, 0, "")

		// Fit image proportionally inside A4 safe area
		imgW := float64(cfg.Width)
		imgH := float64(cfg.Height)
		scale := maxW / imgW
		if imgH*scale > maxH {
			scale = maxH / imgH
		}
		drawW := imgW * scale
		drawH := imgH * scale
		drawX := (pageW - drawW) / 2
		drawY := 24 + (maxH-drawH)/2

		imgName := fmt.Sprintf("page_%d.jpg", i+1)
		pdf.RegisterImageOptionsReader(imgName, fpdf.ImageOptions{ImageType: "JPG"}, bytes.NewReader(jpgBytes))
		pdf.ImageOptions(imgName, drawX, drawY, drawW, drawH, false, fpdf.ImageOptions{ImageType: "JPG"}, 0, "")

		// Forensic footer
		pdf.SetFont("Courier", "", 8)
		pdf.SetTextColor(71, 85, 105)
		pdf.SetXY(15, pageH-14)
		footer := fmt.Sprintf("Tracking ID: %s | Penerima: %s | Tujuan: %s | %s", trackingID, recipientName, purpose, tsStr)
		pdf.CellFormat(180, 6, footer, "T", 0, "L", false, 0, "")
	}

	var out bytes.Buffer
	if err := pdf.Output(&out); err != nil {
		return nil, fmt.Errorf("render merged pdf: %w", err)
	}
	return out.Bytes(), nil
}

func GenerateQRBase64(targetURL string) (string, error) {
	pngBytes, err := qrcode.Encode(targetURL, qrcode.Medium, 256)
	if err != nil {
		return "", fmt.Errorf("encode qr code: %w", err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes), nil
}

