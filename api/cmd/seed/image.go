package main

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
)

// imageContentType is stored with the picture and sent with it by the API.
const imageContentType = "image/png"

// imageSpec describes a generated picture: a vertical gradient with a lighter
// disc in it. The disc makes it obvious how the app crops and scales a picture
// to fit the screen, which a plain gradient would hide.
//
// Pictures are drawn with Go's standard library instead of being checked in as
// files, so the repository holds no binary assets and no licensing questions.
type imageSpec struct {
	width, height int
	top, bottom   color.RGBA
}

// rgb returns a fully opaque colour.
func rgb(r, g, b uint8) color.RGBA {
	return color.RGBA{R: r, G: g, B: b, A: 255}
}

// renderImage draws the picture and returns it encoded as a PNG.
func renderImage(spec imageSpec) ([]byte, error) {
	if spec.width <= 0 || spec.height <= 0 {
		return nil, errors.New("image width and height must be positive")
	}

	img := image.NewRGBA(image.Rect(0, 0, spec.width, spec.height))

	// The gradient: every row is one colour, blended from the top colour at
	// the first row to the bottom colour at the last.
	for y := 0; y < spec.height; y++ {
		t := 0.0
		if spec.height > 1 {
			t = float64(y) / float64(spec.height-1)
		}
		// draw.Draw fills the whole row in one call, which is far faster than
		// setting pixels one at a time.
		row := image.Rect(0, y, spec.width, y+1)
		draw.Draw(img, row, &image.Uniform{C: blend(spec.top, spec.bottom, t)}, image.Point{}, draw.Src)
	}

	// The disc: centred across, 40% of the way down, with a radius of a fifth
	// of the shorter side, in a lighter shade of the gradient at that height.
	cx, cy := float64(spec.width)/2, float64(spec.height)*0.4
	radius := float64(min(spec.width, spec.height)) / 5
	disc := blend(blend(spec.top, spec.bottom, 0.4), rgb(255, 255, 255), 0.35)
	for y := int(cy - radius); y <= int(cy+radius); y++ {
		for x := int(cx - radius); x <= int(cx+radius); x++ {
			dx, dy := float64(x)-cx, float64(y)-cy
			if dx*dx+dy*dy <= radius*radius && image.Pt(x, y).In(img.Bounds()) {
				img.SetRGBA(x, y, disc)
			}
		}
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, fmt.Errorf("encode png: %w", err)
	}
	return buf.Bytes(), nil
}

// blend returns the colour a fraction t of the way from a to b.
func blend(a, b color.RGBA, t float64) color.RGBA {
	mix := func(from, to uint8) uint8 {
		return uint8(float64(from) + (float64(to)-float64(from))*t + 0.5)
	}
	return rgb(mix(a.R, b.R), mix(a.G, b.G), mix(a.B, b.B))
}
