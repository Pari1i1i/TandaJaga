package media

import (
	"fmt"
	"image"
	"image/color"
	"math"
	"strings"
)

const pixelateBlockSize = 14

var solidRedactColor = color.RGBA{R: 19, G: 35, B: 58, A: 255} // #13233A

// ApplyRedactions permanently overwrites image pixels inside each normalized box.
func ApplyRedactions(img *image.RGBA, boxes []RedactionBox) error {
	if img == nil || len(boxes) == 0 {
		return nil
	}

	b := img.Bounds()
	w := float64(b.Dx())
	h := float64(b.Dy())

	for i, box := range boxes {
		if box.X < 0 || box.X > 1 || box.Y < 0 || box.Y > 1 || box.W <= 0 || box.W > 1 || box.H <= 0 || box.H > 1 {
			return fmt.Errorf("%w: koordinat sensor #%d di luar rentang [0..1]", ErrInvalidInput, i+1)
		}

		x0 := clampInt(int(math.Round(box.X*w)), 0, b.Dx())
		y0 := clampInt(int(math.Round(box.Y*h)), 0, b.Dy())
		x1 := clampInt(int(math.Round((box.X+box.W)*w)), x0, b.Dx())
		y1 := clampInt(int(math.Round((box.Y+box.H)*h)), y0, b.Dy())
		if x1 <= x0 || y1 <= y0 {
			continue
		}

		style := strings.ToLower(strings.TrimSpace(box.Style))
		if style == "pixelate" {
			applyPixelate(img, x0, y0, x1, y1, pixelateBlockSize)
		} else {
			applySolid(img, x0, y0, x1, y1, solidRedactColor)
		}
	}

	return nil
}

func applySolid(img *image.RGBA, x0, y0, x1, y1 int, fill color.RGBA) {
	for y := y0; y < y1; y++ {
		for x := x0; x < x1; x++ {
			img.SetRGBA(x, y, fill)
		}
	}
}

func applyPixelate(img *image.RGBA, x0, y0, x1, y1, block int) {
	for by := y0; by < y1; by += block {
		byEnd := min(by+block, y1)
		for bx := x0; bx < x1; bx += block {
			bxEnd := min(bx+block, x1)
			var sumR, sumG, sumB, count uint64
			for y := by; y < byEnd; y++ {
				for x := bx; x < bxEnd; x++ {
					c := img.RGBAAt(x, y)
					sumR += uint64(c.R)
					sumG += uint64(c.G)
					sumB += uint64(c.B)
					count++
				}
			}
			if count == 0 {
				continue
			}
			avg := color.RGBA{
				R: uint8(sumR / count),
				G: uint8(sumG / count),
				B: uint8(sumB / count),
				A: 255,
			}
			for y := by; y < byEnd; y++ {
				for x := bx; x < bxEnd; x++ {
					img.SetRGBA(x, y, avg)
				}
			}
		}
	}
}

func clampInt(v, low, high int) int {
	if v < low {
		return low
	}
	if v > high {
		return high
	}
	return v
}

