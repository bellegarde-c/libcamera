/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * Copyright (C) 2026 Frederic Laing
 */

#pragma once

#include <algorithm>
#include <string_view>
#include <vector>

#include <libcamera/geometry.h>

namespace libcamera {

struct SensorCfaLayout {
	Size nativeCellSize;
	Size softwareIspInputCellSize;

	unsigned int minimumDebinFactor() const
	{
		return 2 * std::max(nativeCellSize.width, nativeCellSize.height);
	}

	bool softwareIspNeedsCellCollapse() const
	{
		return softwareIspInputCellSize != Size(1, 1);
	}
};

/*
 * Phase detection autofocus pixels the sensor leaves in its output, at fixed
 * positions within a tile that repeats over the frame. Their response differs
 * from that of their neighbours of the same colour, by an amount that depends
 * on the light and on the focus, and they show as a grid of dots unless they
 * are replaced.
 *
 * Any two of them must lie at least four pixels apart, counting columns plus
 * rows, and no more than two may lie within two pixels of any position.
 */
struct SensorPdafPixels {
	/* Sensor output size the pattern was measured at. */
	Size outputSize;
	/* Size of the repeating tile, from the top left of the output. */
	Size tile;
	/* Positions within the tile. */
	std::vector<Point> pixels;

	bool appliesTo(const Size &size) const
	{
		return !pixels.empty() && size == outputSize;
	}
};

inline SensorPdafPixels sensorPdafPixels(std::string_view model)
{
	/*
	 * Measured on raw frames: four blue pixels per 8x16 tile, the left and
	 * right halves of two pairs. On an evenly lit, defocused scene the
	 * pixels at (5, 9) and (1, 13) are 1.36 times as bright as their
	 * neighbours and the two others nearly normal, but all four stand out
	 * in dark frames, and by a factor of two under a lamp.
	 */
	if (model == "imx376")
		return { { 2592, 1940 }, { 8, 16 },
			 { { 1, 1 }, { 5, 5 }, { 5, 9 }, { 1, 13 } } };

	return {};
}

inline SensorCfaLayout sensorCfaLayout(std::string_view model)
{
	/*
	 * Native cell size describes the sensor construction. The software ISP
	 * input size separately describes whether that pipeline receives physical
	 * same-colour cells or an ordinary Bayer stream produced by the sensor.
	 */
	if (model == "imx371")
		return { { 2, 2 }, { 2, 2 } };
	if (model == "imx708" || model == "imx708_wide" ||
	    model == "imx708_noir" || model == "imx708_wide_noir")
		return { { 2, 2 }, { 1, 1 } };

	return { { 1, 1 }, { 1, 1 } };
}

} /* namespace libcamera */
