(function () {
	'use strict';

	// src/reference/v8.json
	var v8_default = {
		$version: 8,
		$root: {
			"version": {
				"required": true,
				"type": "enum",
				"values": [8]
			},
			"name": { "type": "string" },
			"metadata": { "type": "*" },
			"center": {
				"type": "array",
				"value": "number",
				"length": 2
			},
			"centerAltitude": { "type": "number" },
			"zoom": { "type": "number" },
			"bearing": {
				"type": "number",
				"default": 0,
				"period": 360,
				"units": "degrees"
			},
			"pitch": {
				"type": "number",
				"default": 0,
				"units": "degrees"
			},
			"roll": {
				"type": "number",
				"default": 0,
				"units": "degrees"
			},
			"state": {
				"type": "state",
				"default": {}
			},
			"light": { "type": "light" },
			"sky": { "type": "sky" },
			"projection": { "type": "projection" },
			"terrain": { "type": "terrain" },
			"sources": {
				"required": true,
				"type": "sources"
			},
			"sprite": { "type": "sprite" },
			"glyphs": { "type": "string" },
			"font-faces": { "type": "fontFaces" },
			"transition": { "type": "transition" },
			"layers": {
				"required": true,
				"type": "array",
				"value": "layer"
			}
		},
		sources: { "*": { "type": "source" } },
		source: [
			"source_vector",
			"source_raster",
			"source_raster_dem",
			"source_geojson",
			"source_video",
			"source_image"
		],
		source_vector: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "vector": {} }
			},
			"url": { "type": "string" },
			"tiles": {
				"type": "array",
				"value": "string"
			},
			"bounds": {
				"type": "array",
				"value": "number",
				"length": 4,
				"default": [
					-180,
					-85.051129,
					180,
					85.051129
				]
			},
			"scheme": {
				"type": "enum",
				"values": {
					"xyz": {},
					"tms": {}
				},
				"default": "xyz"
			},
			"sparse": {
				"type": "boolean",
				"default": false
			},
			"minzoom": {
				"type": "number",
				"default": 0
			},
			"maxzoom": {
				"type": "number",
				"default": 22
			},
			"attribution": { "type": "string" },
			"promoteId": { "type": "promoteId" },
			"volatile": {
				"type": "boolean",
				"default": false
			},
			"encoding": {
				"type": "enum",
				"values": {
					"mvt": {},
					"mlt": {}
				},
				"default": "mvt"
			},
			"*": { "type": "*" }
		},
		source_raster: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "raster": {} }
			},
			"url": { "type": "string" },
			"tiles": {
				"type": "array",
				"value": "string"
			},
			"bounds": {
				"type": "array",
				"value": "number",
				"length": 4,
				"default": [
					-180,
					-85.051129,
					180,
					85.051129
				]
			},
			"minzoom": {
				"type": "number",
				"default": 0
			},
			"maxzoom": {
				"type": "number",
				"default": 22
			},
			"tileSize": {
				"type": "number",
				"default": 512,
				"units": "pixels"
			},
			"scheme": {
				"type": "enum",
				"values": {
					"xyz": {},
					"tms": {}
				},
				"default": "xyz"
			},
			"attribution": { "type": "string" },
			"volatile": {
				"type": "boolean",
				"default": false
			},
			"*": { "type": "*" }
		},
		source_raster_dem: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "raster-dem": {} }
			},
			"url": { "type": "string" },
			"tiles": {
				"type": "array",
				"value": "string"
			},
			"bounds": {
				"type": "array",
				"value": "number",
				"length": 4,
				"default": [
					-180,
					-85.051129,
					180,
					85.051129
				]
			},
			"minzoom": {
				"type": "number",
				"default": 0
			},
			"maxzoom": {
				"type": "number",
				"default": 22
			},
			"tileSize": {
				"type": "number",
				"default": 512,
				"units": "pixels"
			},
			"attribution": { "type": "string" },
			"encoding": {
				"type": "enum",
				"values": {
					"terrarium": {},
					"mapbox": {},
					"custom": {}
				},
				"default": "mapbox"
			},
			"redFactor": {
				"type": "number",
				"default": 1
			},
			"blueFactor": {
				"type": "number",
				"default": 1
			},
			"greenFactor": {
				"type": "number",
				"default": 1
			},
			"baseShift": {
				"type": "number",
				"default": 0
			},
			"volatile": {
				"type": "boolean",
				"default": false
			},
			"*": { "type": "*" }
		},
		source_geojson: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "geojson": {} }
			},
			"data": {
				"required": true,
				"type": "*"
			},
			"maxzoom": {
				"type": "number",
				"default": 18
			},
			"attribution": { "type": "string" },
			"buffer": {
				"type": "number",
				"default": 128,
				"maximum": 512,
				"minimum": 0
			},
			"filter": { "type": "filter" },
			"tolerance": {
				"type": "number",
				"default": .375
			},
			"cluster": {
				"type": "boolean",
				"default": false
			},
			"clusterRadius": {
				"type": "number",
				"default": 50,
				"minimum": 0
			},
			"clusterMaxZoom": { "type": "number" },
			"clusterMinPoints": { "type": "number" },
			"clusterProperties": { "type": "*" },
			"lineMetrics": {
				"type": "boolean",
				"default": false
			},
			"generateId": {
				"type": "boolean",
				"default": false
			},
			"promoteId": { "type": "promoteId" }
		},
		source_video: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "video": {} }
			},
			"urls": {
				"required": true,
				"type": "array",
				"value": "string"
			},
			"coordinates": {
				"required": true,
				"type": "array",
				"length": 4,
				"value": {
					"type": "array",
					"length": 2,
					"value": "number"
				}
			}
		},
		source_image: {
			"type": {
				"required": true,
				"type": "enum",
				"values": { "image": {} }
			},
			"url": { "type": "string" },
			"coordinates": {
				"required": true,
				"type": "array",
				"length": 4,
				"value": {
					"type": "array",
					"length": 2,
					"value": "number"
				}
			}
		},
		layer: {
			"id": {
				"type": "string",
				"required": true
			},
			"type": {
				"type": "enum",
				"values": {
					"fill": {},
					"line": {},
					"symbol": {},
					"circle": {},
					"heatmap": {},
					"fill-extrusion": {},
					"raster": {},
					"hillshade": {},
					"color-relief": {},
					"background": {}
				},
				"required": true
			},
			"metadata": { "type": "*" },
			"source": { "type": "string" },
			"source-layer": { "type": "string" },
			"minzoom": {
				"type": "number",
				"minimum": 0,
				"maximum": 24
			},
			"maxzoom": {
				"type": "number",
				"minimum": 0,
				"maximum": 24
			},
			"filter": { "type": "filter" },
			"layout": { "type": "layout" },
			"paint": { "type": "paint" }
		},
		layout: [
			"layout_fill",
			"layout_line",
			"layout_circle",
			"layout_heatmap",
			"layout_fill-extrusion",
			"layout_symbol",
			"layout_raster",
			"layout_hillshade",
			"layout_color-relief",
			"layout_background"
		],
		layout_background: { "visibility": {
			"type": "enum",
			"values": {
				"visible": {},
				"none": {}
			},
			"default": "visible",
			"expression": {
				"interpolated": false,
				"parameters": ["global-state"]
			},
			"property-type": "data-constant"
		} },
		layout_fill: {
			"fill-sort-key": {
				"type": "number",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			}
		},
		layout_circle: {
			"circle-sort-key": {
				"type": "number",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			}
		},
		layout_heatmap: {
			"heatmap-geometry-mode": {
				"type": "enum",
				"values": {
					"point": {},
					"line": {},
					"polygon": {}
				},
				"default": "point",
				"property-type": "constant"
			},
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			}
		},
		"layout_fill-extrusion": {
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-rounded-corner-distance": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"units": "meters",
				"property-type": "constant"
			},
			"fill-extrusion-roof-shape": {
				"type": "enum",
				"values": {
					"flat": {},
					"skillion": {},
					"gabled": {},
					"hipped": {},
					"half_hipped": {},
					"pyramidal": {},
					"mansard": {},
					"gambrel": {},
					"saltbox": {},
					"round": {},
					"dome": {}
				},
				"default": "flat",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-roof-direction": {
				"type": "number",
				"minimum": 0,
				"maximum": 360,
				"units": "degrees",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			}
		},
		layout_line: {
			"line-cap": {
				"type": "enum",
				"values": {
					"butt": {},
					"round": {},
					"square": {}
				},
				"default": "butt",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"line-join": {
				"type": "enum",
				"values": {
					"bevel": {},
					"round": {},
					"miter": {}
				},
				"default": "miter",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"line-miter-limit": {
				"type": "number",
				"default": 2,
				"requires": [{ "line-join": "miter" }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"line-round-limit": {
				"type": "number",
				"default": 1.05,
				"requires": [{ "line-join": "round" }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"line-sort-key": {
				"type": "number",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			}
		},
		layout_symbol: {
			"symbol-placement": {
				"type": "enum",
				"values": {
					"point": {},
					"line": {},
					"line-center": {}
				},
				"default": "point",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"symbol-spacing": {
				"type": "number",
				"default": 250,
				"minimum": 1,
				"units": "pixels",
				"requires": [{ "symbol-placement": "line" }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"symbol-avoid-edges": {
				"type": "boolean",
				"default": false,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"symbol-sort-key": {
				"type": "number",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"symbol-z-order": {
				"type": "enum",
				"values": {
					"auto": {},
					"viewport-y": {},
					"source": {}
				},
				"default": "auto",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-allow-overlap": {
				"type": "boolean",
				"default": false,
				"requires": ["icon-image", { "!": "icon-overlap" }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-overlap": {
				"type": "enum",
				"values": {
					"never": {},
					"always": {},
					"cooperative": {}
				},
				"requires": ["icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-ignore-placement": {
				"type": "boolean",
				"default": false,
				"requires": ["icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-optional": {
				"type": "boolean",
				"default": false,
				"requires": ["icon-image", "text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-rotation-alignment": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {},
					"auto": {}
				},
				"default": "auto",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-size": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"units": "factor of the original icon size",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-text-fit": {
				"type": "enum",
				"values": {
					"none": {},
					"width": {},
					"height": {},
					"both": {}
				},
				"default": "none",
				"requires": ["icon-image", "text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-text-fit-padding": {
				"type": "array",
				"value": "number",
				"length": 4,
				"default": [
					0,
					0,
					0,
					0
				],
				"units": "pixels",
				"requires": [
					"icon-image",
					"text-field",
					{ "icon-text-fit": [
						"both",
						"width",
						"height"
					] }
				],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-image": {
				"type": "resolvedImage",
				"tokens": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-rotate": {
				"type": "number",
				"default": 0,
				"period": 360,
				"units": "degrees",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-padding": {
				"type": "padding",
				"default": [2],
				"units": "pixels",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-keep-upright": {
				"type": "boolean",
				"default": false,
				"requires": [
					"icon-image",
					{ "icon-rotation-alignment": "map" },
					{ "symbol-placement": ["line", "line-center"] }
				],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-offset": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-anchor": {
				"type": "enum",
				"values": {
					"center": {},
					"left": {},
					"right": {},
					"top": {},
					"bottom": {},
					"top-left": {},
					"top-right": {},
					"bottom-left": {},
					"bottom-right": {}
				},
				"default": "center",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"icon-pitch-alignment": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {},
					"auto": {}
				},
				"default": "auto",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-pitch-alignment": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {},
					"auto": {}
				},
				"default": "auto",
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-rotation-alignment": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {},
					"viewport-glyph": {},
					"auto": {}
				},
				"default": "auto",
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-field": {
				"type": "formatted",
				"default": "",
				"tokens": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-font": {
				"type": "array",
				"value": "string",
				"default": ["Open Sans Regular", "Arial Unicode MS Regular"],
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-size": {
				"type": "number",
				"default": 16,
				"minimum": 0,
				"units": "pixels",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-max-width": {
				"type": "number",
				"default": 10,
				"minimum": 0,
				"units": "ems",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-line-height": {
				"type": "number",
				"default": 1.2,
				"units": "ems",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-letter-spacing": {
				"type": "number",
				"default": 0,
				"units": "ems",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-justify": {
				"type": "enum",
				"values": {
					"auto": {},
					"left": {},
					"center": {},
					"right": {}
				},
				"default": "center",
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-radial-offset": {
				"type": "number",
				"units": "ems",
				"default": 0,
				"requires": ["text-field"],
				"property-type": "data-driven",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				}
			},
			"text-variable-anchor": {
				"type": "array",
				"value": "enum",
				"values": {
					"center": {},
					"left": {},
					"right": {},
					"top": {},
					"bottom": {},
					"top-left": {},
					"top-right": {},
					"bottom-left": {},
					"bottom-right": {}
				},
				"requires": ["text-field", { "symbol-placement": ["point"] }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-variable-anchor-offset": {
				"type": "variableAnchorOffsetCollection",
				"requires": ["text-field", { "symbol-placement": ["point"] }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-anchor": {
				"type": "enum",
				"values": {
					"center": {},
					"left": {},
					"right": {},
					"top": {},
					"bottom": {},
					"top-left": {},
					"top-right": {},
					"bottom-left": {},
					"bottom-right": {}
				},
				"default": "center",
				"requires": ["text-field", { "!": "text-variable-anchor" }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-max-angle": {
				"type": "number",
				"default": 45,
				"units": "degrees",
				"requires": ["text-field", { "symbol-placement": ["line", "line-center"] }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-writing-mode": {
				"type": "array",
				"value": "enum",
				"values": {
					"horizontal": {},
					"vertical": {}
				},
				"requires": ["text-field", { "symbol-placement": ["point"] }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-rotate": {
				"type": "number",
				"default": 0,
				"period": 360,
				"units": "degrees",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-padding": {
				"type": "number",
				"default": 2,
				"minimum": 0,
				"units": "pixels",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-keep-upright": {
				"type": "boolean",
				"default": true,
				"requires": [
					"text-field",
					{ "text-rotation-alignment": "map" },
					{ "symbol-placement": ["line", "line-center"] }
				],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-transform": {
				"type": "enum",
				"values": {
					"none": {},
					"uppercase": {},
					"lowercase": {}
				},
				"default": "none",
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-offset": {
				"type": "array",
				"value": "number",
				"units": "ems",
				"length": 2,
				"default": [0, 0],
				"requires": ["text-field", { "!": "text-radial-offset" }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"text-allow-overlap": {
				"type": "boolean",
				"default": false,
				"requires": ["text-field", { "!": "text-overlap" }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-overlap": {
				"type": "enum",
				"values": {
					"never": {},
					"always": {},
					"cooperative": {}
				},
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-ignore-placement": {
				"type": "boolean",
				"default": false,
				"requires": ["text-field"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-optional": {
				"type": "boolean",
				"default": false,
				"requires": ["text-field", "icon-image"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"symbol-height-offset": {
				"type": "number",
				"default": 0,
				"units": "meters",
				"requires": [{ "symbol-placement": ["point"] }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "data-driven"
			},
			"symbol-height-anchor": {
				"type": "enum",
				"values": {
					"ground": {},
					"absolute": {}
				},
				"default": "ground",
				"requires": ["symbol-height-offset"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"visibility": {
				"type": "enum",
				"values": {
					"visible": {},
					"none": {}
				},
				"default": "visible",
				"expression": {
					"interpolated": false,
					"parameters": ["global-state"]
				},
				"property-type": "data-constant"
			}
		},
		layout_raster: { "visibility": {
			"type": "enum",
			"values": {
				"visible": {},
				"none": {}
			},
			"default": "visible",
			"expression": {
				"interpolated": false,
				"parameters": ["global-state"]
			},
			"property-type": "data-constant"
		} },
		layout_hillshade: { "visibility": {
			"type": "enum",
			"values": {
				"visible": {},
				"none": {}
			},
			"default": "visible",
			"expression": {
				"interpolated": false,
				"parameters": ["global-state"]
			},
			"property-type": "data-constant"
		} },
		"layout_color-relief": { "visibility": {
			"type": "enum",
			"values": {
				"visible": {},
				"none": {}
			},
			"default": "visible",
			"expression": {
				"interpolated": false,
				"parameters": ["global-state"]
			},
			"property-type": "data-constant"
		} },
		filter: {
			"type": "boolean",
			"expression": {
				"interpolated": false,
				"parameters": [
					"zoom",
					"feature",
					"pitch",
					"bearing",
					"distance-from-camera"
				]
			},
			"property-type": "data-driven"
		},
		filter_operator: {
			"type": "enum",
			"values": {
				"==": {},
				"!=": {},
				">": {},
				">=": {},
				"<": {},
				"<=": {},
				"in": {},
				"!in": {},
				"all": {},
				"any": {},
				"none": {},
				"has": {},
				"!has": {}
			}
		},
		geometry_type: {
			"type": "enum",
			"values": {
				"Point": {},
				"LineString": {},
				"Polygon": {}
			}
		},
		"function": {
			"expression": { "type": "expression" },
			"stops": {
				"type": "array",
				"value": "function_stop"
			},
			"base": {
				"type": "number",
				"default": 1,
				"minimum": 0
			},
			"property": {
				"type": "string",
				"default": "$zoom"
			},
			"type": {
				"type": "enum",
				"values": {
					"identity": {},
					"exponential": {},
					"interval": {},
					"categorical": {}
				},
				"default": "exponential"
			},
			"colorSpace": {
				"type": "enum",
				"values": {
					"rgb": {},
					"lab": {},
					"hcl": {},
					"oklch": {},
					"oklab": {}
				},
				"default": "rgb"
			},
			"default": {
				"type": "*",
				"required": false
			}
		},
		function_stop: {
			"type": "array",
			"minimum": 0,
			"maximum": 24,
			"value": ["number", "color"],
			"length": 2
		},
		expression: {
			"type": "array",
			"value": "expression_name",
			"minimum": 1
		},
		light: {
			"anchor": {
				"type": "enum",
				"default": "viewport",
				"values": {
					"map": {},
					"viewport": {}
				},
				"property-type": "data-constant",
				"transition": false,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				}
			},
			"position": {
				"type": "array",
				"default": [
					1.15,
					210,
					30
				],
				"length": 3,
				"value": "number",
				"property-type": "data-constant",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				}
			},
			"color": {
				"type": "color",
				"property-type": "data-constant",
				"default": "#ffffff",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"intensity": {
				"type": "number",
				"property-type": "data-constant",
				"default": .5,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"shadow-intensity": {
				"type": "number",
				"property-type": "data-constant",
				"default": 0,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			}
		},
		sky: {
			"sky-color": {
				"type": "color",
				"property-type": "data-constant",
				"default": "#88C6FC",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"horizon-color": {
				"type": "color",
				"property-type": "data-constant",
				"default": "#ffffff",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"fog-color": {
				"type": "color",
				"property-type": "data-constant",
				"default": "#ffffff",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"fog-ground-blend": {
				"type": "number",
				"property-type": "data-constant",
				"default": .5,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"horizon-fog-blend": {
				"type": "number",
				"property-type": "data-constant",
				"default": .8,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"sky-horizon-blend": {
				"type": "number",
				"property-type": "data-constant",
				"default": .8,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			},
			"atmosphere-blend": {
				"type": "number",
				"property-type": "data-constant",
				"default": .8,
				"minimum": 0,
				"maximum": 1,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"transition": true
			}
		},
		terrain: {
			"source": {
				"type": "string",
				"required": true
			},
			"exaggeration": {
				"type": "number",
				"minimum": 0,
				"default": 1
			}
		},
		projection: { "type": {
			"type": "projectionDefinition",
			"default": "mercator",
			"property-type": "data-constant",
			"transition": false,
			"expression": {
				"interpolated": true,
				"parameters": ["zoom"]
			}
		} },
		paint: [
			"paint_fill",
			"paint_line",
			"paint_circle",
			"paint_heatmap",
			"paint_fill-extrusion",
			"paint_symbol",
			"paint_raster",
			"paint_hillshade",
			"paint_color-relief",
			"paint_background"
		],
		paint_fill: {
			"fill-antialias": {
				"type": "boolean",
				"default": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-layer-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "global-state"]
				},
				"property-type": "data-constant"
			},
			"fill-layer-blend": {
				"type": "enum",
				"values": {
					"normal": {},
					"multiply": {},
					"color": {},
					"luminosity": {},
					"plus-lighter": {},
					"screen": {},
					"overlay": {},
					"difference": {},
					"exclusion": {},
					"soft-light": {},
					"hard-light": {},
					"darken": {},
					"lighten": {},
					"color-dodge": {},
					"color-burn": {},
					"hue": {},
					"saturation": {}
				},
				"default": "normal",
				"property-type": "constant",
				"transition": false
			},
			"fill-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-outline-color": {
				"type": "color",
				"transition": true,
				"requires": [{ "!": "fill-pattern" }, { "fill-antialias": true }],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["fill-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-pattern": {
				"type": "resolvedImage",
				"transition": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "cross-faded-data-driven"
			},
			"fill-rounded-corner-distance": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"units": "meters",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		"paint_fill-extrusion": {
			"fill-extrusion-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"requires": [{ "!": "fill-extrusion-pattern" }],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state",
						"elevation"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-roof-color": {
				"type": "color",
				"transition": true,
				"requires": [{ "!": "fill-extrusion-pattern" }],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-roof-height": {
				"type": "number",
				"minimum": 0,
				"units": "meters",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["fill-extrusion-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-pattern": {
				"type": "resolvedImage",
				"transition": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "cross-faded-data-driven"
			},
			"fill-extrusion-height": {
				"type": "number",
				"default": 0,
				"units": "meters",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-base": {
				"type": "number",
				"default": 0,
				"units": "meters",
				"transition": true,
				"requires": ["fill-extrusion-height"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"fill-extrusion-vertical-gradient": {
				"type": "boolean",
				"default": true,
				"transition": false,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-ambient-occlusion-wall-intensity": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-ambient-occlusion-wall-radius": {
				"type": "number",
				"default": 3,
				"minimum": 0,
				"units": "meters",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-ambient-occlusion-ground-intensity": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"fill-extrusion-ambient-occlusion-ground-radius": {
				"type": "number",
				"default": 3,
				"minimum": 0,
				"units": "meters",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		paint_line: {
			"line-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-layer-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom", "global-state"]
				},
				"property-type": "data-constant"
			},
			"line-layer-blend": {
				"type": "enum",
				"values": {
					"normal": {},
					"multiply": {},
					"color": {},
					"luminosity": {},
					"plus-lighter": {},
					"screen": {},
					"overlay": {},
					"difference": {},
					"exclusion": {},
					"soft-light": {},
					"hard-light": {},
					"darken": {},
					"lighten": {},
					"color-dodge": {},
					"color-burn": {},
					"hue": {},
					"saturation": {}
				},
				"default": "normal",
				"property-type": "constant",
				"transition": false
			},
			"line-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"requires": [{ "!": "line-pattern" }],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"line-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["line-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"line-width": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-gap-width": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-offset": {
				"type": "number",
				"default": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-blur": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"line-dasharray": {
				"type": "array",
				"value": "number",
				"minimum": 0,
				"transition": true,
				"units": "line widths",
				"requires": [{ "!": "line-pattern" }],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "cross-faded-data-driven"
			},
			"line-pattern": {
				"type": "resolvedImage",
				"transition": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom", "feature"]
				},
				"property-type": "cross-faded-data-driven"
			},
			"line-gradient": {
				"type": "color",
				"transition": false,
				"requires": [
					{ "!": "line-dasharray" },
					{ "!": "line-pattern" },
					{
						"source": "geojson",
						"has": { "lineMetrics": true }
					}
				],
				"expression": {
					"interpolated": true,
					"parameters": ["line-progress"]
				},
				"property-type": "color-ramp"
			}
		},
		paint_circle: {
			"circle-radius": {
				"type": "number",
				"default": 5,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-blur": {
				"type": "number",
				"default": 0,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"circle-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["circle-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"circle-pitch-scale": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"circle-pitch-alignment": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "viewport",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"circle-stroke-width": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-stroke-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"circle-stroke-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			}
		},
		paint_heatmap: {
			"heatmap-radius": {
				"type": "number",
				"default": 30,
				"minimum": 1,
				"transition": true,
				"units": "pixels",
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"heatmap-weight": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"transition": false,
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"heatmap-intensity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"heatmap-color": {
				"type": "color",
				"default": [
					"interpolate",
					["linear"],
					["heatmap-density"],
					0,
					"rgba(0, 0, 255, 0)",
					.1,
					"royalblue",
					.3,
					"cyan",
					.5,
					"lime",
					.7,
					"yellow",
					1,
					"red"
				],
				"transition": false,
				"expression": {
					"interpolated": true,
					"parameters": ["heatmap-density"]
				},
				"property-type": "color-ramp"
			},
			"heatmap-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		paint_symbol: {
			"icon-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"icon-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"icon-halo-color": {
				"type": "color",
				"default": "rgba(0, 0, 0, 0)",
				"transition": true,
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"icon-halo-width": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"icon-halo-blur": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"icon-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"requires": ["icon-image"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"icon-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["icon-image", "icon-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"text-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"overridable": true,
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"text-halo-color": {
				"type": "color",
				"default": "rgba(0, 0, 0, 0)",
				"transition": true,
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"text-halo-width": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"text-halo-blur": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"transition": true,
				"units": "pixels",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": [
						"zoom",
						"feature",
						"feature-state"
					]
				},
				"property-type": "data-driven"
			},
			"text-translate": {
				"type": "array",
				"value": "number",
				"length": 2,
				"default": [0, 0],
				"transition": true,
				"units": "pixels",
				"requires": ["text-field"],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"text-translate-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "map",
				"requires": ["text-field", "text-translate"],
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		paint_raster: {
			"raster-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-layer-blend": {
				"type": "enum",
				"values": {
					"normal": {},
					"multiply": {},
					"color": {},
					"luminosity": {},
					"plus-lighter": {},
					"screen": {},
					"overlay": {},
					"difference": {},
					"exclusion": {},
					"soft-light": {},
					"hard-light": {},
					"darken": {},
					"lighten": {},
					"color-dodge": {},
					"color-burn": {},
					"hue": {},
					"saturation": {}
				},
				"default": "normal",
				"property-type": "constant",
				"transition": false
			},
			"raster-hue-rotate": {
				"type": "number",
				"default": 0,
				"period": 360,
				"transition": true,
				"units": "degrees",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-brightness-min": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-brightness-max": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-saturation": {
				"type": "number",
				"default": 0,
				"minimum": -1,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-contrast": {
				"type": "number",
				"default": 0,
				"minimum": -1,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"resampling": {
				"type": "enum",
				"values": {
					"linear": {},
					"nearest": {}
				},
				"default": "linear",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-resampling": {
				"type": "enum",
				"values": {
					"linear": {},
					"nearest": {}
				},
				"default": "linear",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"raster-fade-duration": {
				"type": "number",
				"default": 300,
				"minimum": 0,
				"transition": false,
				"units": "milliseconds",
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		paint_hillshade: {
			"hillshade-illumination-direction": {
				"type": "numberArray",
				"default": 335,
				"minimum": 0,
				"maximum": 360,
				"transition": false,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-illumination-altitude": {
				"type": "numberArray",
				"default": 45,
				"minimum": 0,
				"maximum": 90,
				"transition": false,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-illumination-anchor": {
				"type": "enum",
				"values": {
					"map": {},
					"viewport": {}
				},
				"default": "viewport",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-exaggeration": {
				"type": "number",
				"default": .5,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-shadow-color": {
				"type": "colorArray",
				"default": "#000000",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-highlight-color": {
				"type": "colorArray",
				"default": "#FFFFFF",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-accent-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"hillshade-method": {
				"type": "enum",
				"values": {
					"standard": {},
					"basic": {},
					"combined": {},
					"igor": {},
					"multidirectional": {}
				},
				"default": "standard",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"resampling": {
				"type": "enum",
				"values": {
					"linear": {},
					"nearest": {}
				},
				"default": "linear",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		"paint_color-relief": {
			"color-relief-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"color-relief-color": {
				"type": "color",
				"transition": false,
				"expression": {
					"interpolated": true,
					"parameters": ["elevation"]
				},
				"property-type": "color-ramp"
			},
			"resampling": {
				"type": "enum",
				"values": {
					"linear": {},
					"nearest": {}
				},
				"default": "linear",
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		paint_background: {
			"background-color": {
				"type": "color",
				"default": "#000000",
				"transition": true,
				"requires": [{ "!": "background-pattern" }],
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			},
			"background-pattern": {
				"type": "resolvedImage",
				"transition": true,
				"expression": {
					"interpolated": false,
					"parameters": ["zoom"]
				},
				"property-type": "cross-faded"
			},
			"background-opacity": {
				"type": "number",
				"default": 1,
				"minimum": 0,
				"maximum": 1,
				"transition": true,
				"expression": {
					"interpolated": true,
					"parameters": ["zoom"]
				},
				"property-type": "data-constant"
			}
		},
		transition: {
			"duration": {
				"type": "number",
				"default": 300,
				"minimum": 0,
				"units": "milliseconds"
			},
			"delay": {
				"type": "number",
				"default": 0,
				"minimum": 0,
				"units": "milliseconds"
			}
		},
		"property-type": {
			"data-driven": { "type": "property-type" },
			"cross-faded": { "type": "property-type" },
			"cross-faded-data-driven": { "type": "property-type" },
			"color-ramp": { "type": "property-type" },
			"data-constant": { "type": "property-type" },
			"constant": { "type": "property-type" }
		},
		promoteId: { "*": { "type": "string" } },
		interpolation: {
			"type": "array",
			"value": "interpolation_name",
			"minimum": 1
		},
		interpolation_name: {
			"type": "enum",
			"values": {
				"linear": { "syntax": {
					"overloads": [{
						"parameters": [],
						"output-type": "interpolation"
					}],
					"parameters": []
				} },
				"exponential": { "syntax": {
					"overloads": [{
						"parameters": ["base"],
						"output-type": "interpolation"
					}],
					"parameters": [{
						"name": "base",
						"type": "number literal"
					}]
				} },
				"cubic-bezier": { "syntax": {
					"overloads": [{
						"parameters": [
							"x1",
							"y1",
							"x2",
							"y2"
						],
						"output-type": "interpolation"
					}],
					"parameters": [
						{
							"name": "x1",
							"type": "number literal"
						},
						{
							"name": "y1",
							"type": "number literal"
						},
						{
							"name": "x2",
							"type": "number literal"
						},
						{
							"name": "y2",
							"type": "number literal"
						}
					]
				} }
			}
		}
	};

	// src/reference/latest.ts
	const latest = v8_default;

	// src/util/ref_properties.ts
	const refProperties = [
		"type",
		"source",
		"source-layer",
		"minzoom",
		"maxzoom",
		"filter",
		"layout"
	];

	// src/deref.ts
	function deref(layer, parent) {
		const result = {};
		for (const k in layer) if (k !== "ref") result[k] = layer[k];
		refProperties.forEach((k) => {
			if (k in parent) result[k] = parent[k];
		});
		return result;
	}
	/**
	*
	* The input is not modified. The output may contain references to portions
	* of the input.
	*
	* @param layers - array of layers, some of which may contain `ref` properties
	* whose value is the `id` of another property
	* @returns a new array where such layers have been augmented with the 'type', 'source', etc. properties
	* from the parent layer, and the `ref` property has been removed.
	*/
	function derefLayers(layers) {
		layers = layers.slice();
		const map = Object.create(null);
		for (let i = 0; i < layers.length; i++) map[layers[i].id] = layers[i];
		for (let i = 0; i < layers.length; i++) if ("ref" in layers[i]) layers[i] = deref(layers[i], map[layers[i].ref]);
		return layers;
	}

	// src/util/deep_equal.ts
	/**
	* Deeply compares two object literals.
	*
	* @private
	*/
	function deepEqual(a, b) {
		if (Array.isArray(a)) {
			if (!Array.isArray(b) || a.length !== b.length) return false;
			for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
			return true;
		}
		if (typeof a === "object" && a !== null && b !== null) {
			if (!(typeof b === "object")) return false;
			if (Object.keys(a).length !== Object.keys(b).length) return false;
			for (const key in a) if (!deepEqual(a[key], b[key])) return false;
			return true;
		}
		return a === b;
	}

	// src/diff.ts
	/**
	* The main reason for this method is to allow type check when adding a command to the array.
	* @param commands - The commands array to add to
	* @param command - The command to add
	*/
	function addCommand(commands, command) {
		commands.push(command);
	}
	function addSource(sourceId, after, commands) {
		addCommand(commands, {
			command: "addSource",
			args: [sourceId, after[sourceId]]
		});
	}
	function removeSource(sourceId, commands, sourcesRemoved) {
		addCommand(commands, {
			command: "removeSource",
			args: [sourceId]
		});
		sourcesRemoved[sourceId] = true;
	}
	function updateSource(sourceId, after, commands, sourcesRemoved) {
		removeSource(sourceId, commands, sourcesRemoved);
		addSource(sourceId, after, commands);
	}
	function canUpdateGeoJSON(before, after, sourceId) {
		let prop;
		for (prop in before[sourceId]) {
			if (!Object.prototype.hasOwnProperty.call(before[sourceId], prop)) continue;
			if (prop !== "data" && !deepEqual(before[sourceId][prop], after[sourceId][prop])) return false;
		}
		for (prop in after[sourceId]) {
			if (!Object.prototype.hasOwnProperty.call(after[sourceId], prop)) continue;
			if (prop !== "data" && !deepEqual(before[sourceId][prop], after[sourceId][prop])) return false;
		}
		return true;
	}
	function diffSources(before, after, commands, sourcesRemoved) {
		before = before || {};
		after = after || {};
		let sourceId;
		for (sourceId in before) {
			if (!Object.prototype.hasOwnProperty.call(before, sourceId)) continue;
			if (!Object.prototype.hasOwnProperty.call(after, sourceId)) removeSource(sourceId, commands, sourcesRemoved);
		}
		for (sourceId in after) {
			if (!Object.prototype.hasOwnProperty.call(after, sourceId)) continue;
			if (!Object.prototype.hasOwnProperty.call(before, sourceId)) addSource(sourceId, after, commands);
			else if (!deepEqual(before[sourceId], after[sourceId])) {
				if (before[sourceId].type === "geojson" && after[sourceId].type === "geojson" && canUpdateGeoJSON(before, after, sourceId)) addCommand(commands, {
					command: "setGeoJSONSourceData",
					args: [sourceId, after[sourceId].data]
				});
				else updateSource(sourceId, after, commands, sourcesRemoved);
			}
		}
	}
	/**
	* Adds a paint or layout property command for a single property of a layer.
	* The property names are taken from a layer's paint/layout object, so they are known to be
	* valid names for the given command, which a `for ... in` loop over that object can't express.
	* @param after - The paint or layout object to take the property value from
	* @param commands - The commands array to add to
	* @param layerId - The id of the layer the property belongs to
	* @param prop - The name of the property that changed
	* @param command - The command to add
	*/
	function addPropertyCommand(after, commands, layerId, prop, command) {
		if (command === "setPaintProperty") addCommand(commands, {
			command,
			args: [
				layerId,
				prop,
				after[prop]
			]
		});
		else addCommand(commands, {
			command,
			args: [
				layerId,
				prop,
				after[prop]
			]
		});
	}
	function diffLayerPropertyChanges(before, after, commands, layerId, command) {
		before = before || {};
		after = after || {};
		for (const prop in before) {
			if (!Object.prototype.hasOwnProperty.call(before, prop)) continue;
			if (!deepEqual(before[prop], after[prop])) addPropertyCommand(after, commands, layerId, prop, command);
		}
		for (const prop in after) {
			if (!Object.prototype.hasOwnProperty.call(after, prop) || Object.prototype.hasOwnProperty.call(before, prop)) continue;
			if (!deepEqual(before[prop], after[prop])) addPropertyCommand(after, commands, layerId, prop, command);
		}
	}
	function pluckId(layer) {
		return layer.id;
	}
	function indexById(group, layer) {
		group[layer.id] = layer;
		return group;
	}
	function diffLayers(before, after, commands) {
		before = before || [];
		after = after || [];
		const beforeOrder = before.map(pluckId);
		const afterOrder = after.map(pluckId);
		const beforeIndex = before.reduce(indexById, {});
		const afterIndex = after.reduce(indexById, {});
		const tracker = beforeOrder.slice();
		const clean = Object.create(null);
		let layerId;
		let beforeLayer;
		let afterLayer;
		let insertBeforeLayerId;
		let prop;
		for (let i = 0, d = 0; i < beforeOrder.length; i++) {
			layerId = beforeOrder[i];
			if (!Object.prototype.hasOwnProperty.call(afterIndex, layerId)) {
				addCommand(commands, {
					command: "removeLayer",
					args: [layerId]
				});
				tracker.splice(tracker.indexOf(layerId, d), 1);
			} else d++;
		}
		for (let i = 0, d = 0; i < afterOrder.length; i++) {
			layerId = afterOrder[afterOrder.length - 1 - i];
			if (tracker[tracker.length - 1 - i] === layerId) continue;
			if (Object.prototype.hasOwnProperty.call(beforeIndex, layerId)) {
				addCommand(commands, {
					command: "removeLayer",
					args: [layerId]
				});
				tracker.splice(tracker.lastIndexOf(layerId, tracker.length - d), 1);
			} else d++;
			insertBeforeLayerId = tracker[tracker.length - i];
			addCommand(commands, {
				command: "addLayer",
				args: [afterIndex[layerId], insertBeforeLayerId]
			});
			tracker.splice(tracker.length - i, 0, layerId);
			clean[layerId] = true;
		}
		for (let i = 0; i < afterOrder.length; i++) {
			layerId = afterOrder[i];
			beforeLayer = beforeIndex[layerId];
			afterLayer = afterIndex[layerId];
			if (clean[layerId] || deepEqual(beforeLayer, afterLayer)) continue;
			if (!deepEqual(beforeLayer.source, afterLayer.source) || !deepEqual(beforeLayer["source-layer"], afterLayer["source-layer"]) || !deepEqual(beforeLayer.type, afterLayer.type)) {
				addCommand(commands, {
					command: "removeLayer",
					args: [layerId]
				});
				insertBeforeLayerId = tracker[tracker.lastIndexOf(layerId) + 1];
				addCommand(commands, {
					command: "addLayer",
					args: [afterLayer, insertBeforeLayerId]
				});
				continue;
			}
			diffLayerPropertyChanges(beforeLayer.layout, afterLayer.layout, commands, layerId, "setLayoutProperty");
			diffLayerPropertyChanges(beforeLayer.paint, afterLayer.paint, commands, layerId, "setPaintProperty");
			if (!deepEqual(beforeLayer.filter, afterLayer.filter)) addCommand(commands, {
				command: "setFilter",
				args: [layerId, afterLayer.filter]
			});
			if (!deepEqual(beforeLayer.minzoom, afterLayer.minzoom) || !deepEqual(beforeLayer.maxzoom, afterLayer.maxzoom)) addCommand(commands, {
				command: "setLayerZoomRange",
				args: [
					layerId,
					afterLayer.minzoom,
					afterLayer.maxzoom
				]
			});
			for (prop in beforeLayer) {
				if (!Object.prototype.hasOwnProperty.call(beforeLayer, prop)) continue;
				if (prop === "layout" || prop === "paint" || prop === "filter" || prop === "metadata" || prop === "minzoom" || prop === "maxzoom") continue;
				if (prop.indexOf("paint.") === 0) diffLayerPropertyChanges(beforeLayer[prop], afterLayer[prop], commands, layerId, "setPaintProperty");
				else if (!deepEqual(beforeLayer[prop], afterLayer[prop])) addCommand(commands, {
					command: "setLayerProperty",
					args: [
						layerId,
						prop,
						afterLayer[prop]
					]
				});
			}
			for (prop in afterLayer) {
				if (!Object.prototype.hasOwnProperty.call(afterLayer, prop) || Object.prototype.hasOwnProperty.call(beforeLayer, prop)) continue;
				if (prop === "layout" || prop === "paint" || prop === "filter" || prop === "metadata" || prop === "minzoom" || prop === "maxzoom") continue;
				if (prop.indexOf("paint.") === 0) diffLayerPropertyChanges(beforeLayer[prop], afterLayer[prop], commands, layerId, "setPaintProperty");
				else if (!deepEqual(beforeLayer[prop], afterLayer[prop])) addCommand(commands, {
					command: "setLayerProperty",
					args: [
						layerId,
						prop,
						afterLayer[prop]
					]
				});
			}
		}
	}
	/**
	* Diff two stylesheet
	*
	* Creates semanticly aware diffs that can easily be applied at runtime.
	* Operations produced by the diff closely resemble the maplibre-gl-js API. Any
	* error creating the diff will fall back to the 'setStyle' operation.
	*
	* Example diff:
	* [
	*     { command: 'setConstant', args: ['@water', '#0000FF'] },
	*     { command: 'setPaintProperty', args: ['background', 'background-color', 'black'] }
	* ]
	*
	* @private
	* @param {*} [before] stylesheet to compare from
	* @param {*} after stylesheet to compare to
	* @returns Array list of changes
	*/
	function diff(before, after) {
		if (!before) return [{
			command: "setStyle",
			args: [after]
		}];
		let commands = [];
		try {
			if (!deepEqual(before.version, after.version)) return [{
				command: "setStyle",
				args: [after]
			}];
			if (!deepEqual(before.center, after.center)) commands.push({
				command: "setCenter",
				args: [after.center]
			});
			if (!deepEqual(before.state, after.state)) commands.push({
				command: "setGlobalState",
				args: [after.state]
			});
			if (!deepEqual(before.centerAltitude, after.centerAltitude)) commands.push({
				command: "setCenterAltitude",
				args: [after.centerAltitude]
			});
			if (!deepEqual(before.zoom, after.zoom)) commands.push({
				command: "setZoom",
				args: [after.zoom]
			});
			if (!deepEqual(before.bearing, after.bearing)) commands.push({
				command: "setBearing",
				args: [after.bearing]
			});
			if (!deepEqual(before.pitch, after.pitch)) commands.push({
				command: "setPitch",
				args: [after.pitch]
			});
			if (!deepEqual(before.roll, after.roll)) commands.push({
				command: "setRoll",
				args: [after.roll]
			});
			if (!deepEqual(before.sprite, after.sprite)) commands.push({
				command: "setSprite",
				args: [after.sprite]
			});
			if (!deepEqual(before.glyphs, after.glyphs)) commands.push({
				command: "setGlyphs",
				args: [after.glyphs]
			});
			if (!deepEqual(before["font-faces"], after["font-faces"])) commands.push({
				command: "setFontFaces",
				args: [after["font-faces"]]
			});
			if (!deepEqual(before.transition, after.transition)) commands.push({
				command: "setTransition",
				args: [after.transition]
			});
			if (!deepEqual(before.light, after.light)) commands.push({
				command: "setLight",
				args: [after.light]
			});
			const terrainChanged = !deepEqual(before.terrain, after.terrain);
			if (terrainChanged && !after.terrain) commands.push({
				command: "setTerrain",
				args: [void 0]
			});
			if (!deepEqual(before.sky, after.sky)) commands.push({
				command: "setSky",
				args: [after.sky]
			});
			if (!deepEqual(before.projection, after.projection)) commands.push({
				command: "setProjection",
				args: [after.projection]
			});
			const sourcesRemoved = {};
			const removeOrAddSourceCommands = [];
			diffSources(before.sources, after.sources, removeOrAddSourceCommands, sourcesRemoved);
			const beforeLayers = [];
			if (before.layers) before.layers.forEach((layer) => {
				if ("source" in layer && sourcesRemoved[layer.source]) commands.push({
					command: "removeLayer",
					args: [layer.id]
				});
				else beforeLayers.push(layer);
			});
			commands = commands.concat(removeOrAddSourceCommands);
			diffLayers(beforeLayers, after.layers, commands);
			if (terrainChanged && after.terrain) commands.push({
				command: "setTerrain",
				args: [after.terrain]
			});
		} catch (e) {
			console.warn("Unable to compute style diff:", e);
			commands = [{
				command: "setStyle",
				args: [after]
			}];
		}
		return commands;
	}

	// src/error/validation_error.ts
	var ValidationError = class {
		constructor(key, value, message, identifier, severity = "error") {
			this.message = (key ? `${key}: ` : "") + message;
			if (identifier) this.identifier = identifier;
			this.severity = severity;
			if (typeof value?.__line__ === "number" && value.__line__) this.line = value.__line__;
		}
	};

	// src/error/parsing_error.ts
	var ParsingError = class {
		constructor(error) {
			this.error = error;
			this.message = error.message;
			const match = error.message.match(/line (\d+)/);
			this.line = match ? parseInt(match[1], 10) : 0;
		}
	};

	// src/expression/parsing_error.ts
	var ExpressionParsingError = class extends Error {
		constructor(key, message) {
			super(message);
			this.message = message;
			this.key = key;
		}
	};

	// src/expression/scope.ts
	/**
	* Tracks `let` bindings during expression parsing.
	* @private
	*/
	var Scope = class Scope {
		constructor(parent, bindings = []) {
			this.parent = parent;
			this.bindings = new Map(bindings);
		}
		concat(bindings) {
			return new Scope(this, bindings);
		}
		get(name) {
			if (this.bindings.has(name)) return this.bindings.get(name);
			if (this.parent) return this.parent.get(name);
			throw new Error(`${name} not found in scope.`);
		}
		has(name) {
			if (this.bindings.has(name)) return true;
			return this.parent ? this.parent.has(name) : false;
		}
	};

	// src/expression/types.ts
	const NullType = { kind: "null" };
	const NumberType = { kind: "number" };
	const StringType = { kind: "string" };
	const BooleanType = { kind: "boolean" };
	const ColorType = { kind: "color" };
	const ProjectionDefinitionType = { kind: "projectionDefinition" };
	const ObjectType = { kind: "object" };
	const ValueType = { kind: "value" };
	const ErrorType = { kind: "error" };
	const CollatorType = { kind: "collator" };
	const FormattedType = { kind: "formatted" };
	const PaddingType = { kind: "padding" };
	const ColorArrayType = { kind: "colorArray" };
	const NumberArrayType = { kind: "numberArray" };
	const ResolvedImageType = { kind: "resolvedImage" };
	const VariableAnchorOffsetCollectionType = { kind: "variableAnchorOffsetCollection" };
	function array(itemType, N) {
		return {
			kind: "array",
			itemType,
			N
		};
	}
	function typeToString(type) {
		if (type.kind === "array") {
			const itemType = typeToString(type.itemType);
			return typeof type.N === "number" ? `array<${itemType}, ${type.N}>` : type.itemType.kind === "value" ? "array" : `array<${itemType}>`;
		} else return type.kind;
	}
	const valueMemberTypes = [
		NullType,
		NumberType,
		StringType,
		BooleanType,
		ColorType,
		ProjectionDefinitionType,
		FormattedType,
		ObjectType,
		array(ValueType),
		PaddingType,
		NumberArrayType,
		ColorArrayType,
		ResolvedImageType,
		VariableAnchorOffsetCollectionType
	];
	/**
	* Returns null if `t` is a subtype of `expected`; otherwise returns an
	* error message.
	* @private
	*/
	function checkSubtype(expected, t) {
		if (t.kind === "error") return null;
		else if (expected.kind === "array") {
			if (t.kind === "array" && (t.N === 0 && t.itemType.kind === "value" || !checkSubtype(expected.itemType, t.itemType)) && (typeof expected.N !== "number" || expected.N === t.N)) return null;
		} else if (expected.kind === t.kind) return null;
		else if (expected.kind === "value") {
			for (const memberType of valueMemberTypes) if (!checkSubtype(memberType, t)) return null;
		}
		return `Expected ${typeToString(expected)} but found ${typeToString(t)} instead.`;
	}
	function isValidType(provided, allowedTypes) {
		return allowedTypes.some((t) => t.kind === provided.kind);
	}
	function isValidNativeType(provided, allowedTypes) {
		return allowedTypes.some((t) => {
			if (t === "null") return provided === null;
			else if (t === "array") return Array.isArray(provided);
			else if (t === "object") return provided && !Array.isArray(provided) && typeof provided === "object";
			else return t === typeof provided;
		});
	}
	/**
	* Verify whether the specified type is of the same type as the specified sample.
	*
	* @param provided Type to verify
	* @param sample Sample type to reference
	* @returns `true` if both objects are of the same type, `false` otherwise
	* @example basic types
	* if (verifyType(outputType, ValueType)) {
	*     // type narrowed to:
	*     outputType.kind; // 'value'
	* }
	* @example array types
	* if (verifyType(outputType, array(NumberType))) {
	*     // type narrowed to:
	*     outputType.kind; // 'array'
	*     outputType.itemType; // NumberTypeT
	*     outputType.itemType.kind; // 'number'
	* }
	*/
	function verifyType(provided, sample) {
		if (provided.kind === "array" && sample.kind === "array") return provided.itemType.kind === sample.itemType.kind && typeof provided.N === "number";
		return provided.kind === sample.kind;
	}

	// src/expression/types/color_spaces.ts
	const Xn = .96422;
	const Yn = 1;
	const Zn = .82521;
	const t0 = 4 / 29;
	const t1 = 6 / 29;
	const t2 = 3 * t1 * t1;
	const t3 = t1 * t1 * t1;
	const deg2rad = Math.PI / 180;
	const rad2deg = 180 / Math.PI;
	function constrainAngle(angle) {
		angle = angle % 360;
		if (angle < 0) angle += 360;
		return angle;
	}
	function rgbToLab([r, g, b, alpha]) {
		r = rgb2xyz(r);
		g = rgb2xyz(g);
		b = rgb2xyz(b);
		let x, z;
		const y = xyz2lab((.2225045 * r + .7168786 * g + .0606169 * b) / Yn);
		if (r === g && g === b) x = z = y;
		else {
			x = xyz2lab((.4360747 * r + .3850649 * g + .1430804 * b) / Xn);
			z = xyz2lab((.0139322 * r + .0971045 * g + .7141733 * b) / Zn);
		}
		return [
			116 * y - 16,
			500 * (x - y),
			200 * (y - z),
			alpha
		];
	}
	function rgb2xyz(x) {
		const abs = Math.abs(x);
		return abs <= .04045 ? x / 12.92 : Math.sign(x) * Math.pow((abs + .055) / 1.055, 2.4);
	}
	function xyz2lab(t) {
		return t > t3 ? Math.pow(t, 1 / 3) : t / t2 + t0;
	}
	function labToRgb([l, a, b, alpha]) {
		let y = (l + 16) / 116, x = isNaN(a) ? y : y + a / 500, z = isNaN(b) ? y : y - b / 200;
		y = Yn * lab2xyz(y);
		x = Xn * lab2xyz(x);
		z = Zn * lab2xyz(z);
		return [
			xyz2rgb(3.1338561 * x - 1.6168667 * y - .4906146 * z),
			xyz2rgb(-0.9787684 * x + 1.9161415 * y + .033454 * z),
			xyz2rgb(.0719453 * x - .2289914 * y + 1.4052427 * z),
			alpha
		];
	}
	function xyz2rgb(x) {
		const abs = Math.abs(x);
		return abs <= .00304 ? 12.92 * x : Math.sign(x) * (1.055 * Math.pow(abs, 1 / 2.4) - .055);
	}
	function lab2xyz(t) {
		return t > t1 ? t * t * t : t2 * (t - t0);
	}
	function rgbToHcl(rgbColor) {
		const [l, a, b, alpha] = rgbToLab(rgbColor);
		const c = Math.sqrt(a * a + b * b);
		return [
			Math.round(c * 1e4) ? constrainAngle(Math.atan2(b, a) * rad2deg) : NaN,
			c,
			l,
			alpha
		];
	}
	function hclToRgb([h, c, l, alpha]) {
		h = isNaN(h) ? 0 : h * deg2rad;
		return labToRgb([
			l,
			Math.cos(h) * c,
			Math.sin(h) * c,
			alpha
		]);
	}
	function hslToRgb([h, s, l, alpha]) {
		h = constrainAngle(h);
		s /= 100;
		l /= 100;
		function f(n) {
			const k = (n + h / 30) % 12;
			const a = s * Math.min(l, 1 - l);
			return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		}
		return [
			f(0),
			f(8),
			f(4),
			alpha
		];
	}
	const linearSrgbToXyz = [
		[
			506752 / 1228815,
			87881 / 245763,
			12673 / 70218
		],
		[
			87098 / 409605,
			175762 / 245763,
			12673 / 175545
		],
		[
			7918 / 409605,
			87881 / 737289,
			0xf46cf / 1053270
		]
	];
	const xyzToLinearSrgb = [
		[
			12831 / 3959,
			-329 / 214,
			-1974 / 3959
		],
		[
			-851781 / 878810,
			1648619 / 878810,
			36519 / 878810
		],
		[
			705 / 12673,
			-2585 / 12673,
			705 / 667
		]
	];
	const xyzToLms = [
		[
			.819022437996703,
			.3619062600528904,
			-0.1288737815209879
		],
		[
			.0329836539323885,
			.9292868615863434,
			.0361446663506424
		],
		[
			.0481771893596242,
			.2642395317527308,
			.6335478284694309
		]
	];
	const lmsToOklab = [
		[
			.210454268309314,
			.7936177747023054,
			-0.0040720430116193
		],
		[
			1.9779985324311684,
			-2.42859224204858,
			.450593709617411
		],
		[
			.0259040424655478,
			.7827717124575296,
			-0.8086757549230774
		]
	];
	const oklabToLms = [
		[
			1,
			.3963377773761749,
			.2158037573099136
		],
		[
			1,
			-0.1055613458156586,
			-0.0638541728258133
		],
		[
			1,
			-0.0894841775298119,
			-1.2914855480194092
		]
	];
	const lmsToXyz = [
		[
			1.2268798758459243,
			-0.5578149944602171,
			.2813910456659647
		],
		[
			-0.0405757452148008,
			1.112286803280317,
			-0.0717110580655164
		],
		[
			-0.0763729366746601,
			-0.4214933324022432,
			1.5869240198367816
		]
	];
	function multiply(m, [x, y, z]) {
		return [
			m[0][0] * x + m[0][1] * y + m[0][2] * z,
			m[1][0] * x + m[1][1] * y + m[1][2] * z,
			m[2][0] * x + m[2][1] * y + m[2][2] * z
		];
	}
	function linearToSrgb(x) {
		const abs = Math.abs(x);
		return abs > .0031308 ? Math.sign(x) * (1.055 * Math.pow(abs, 1 / 2.4) - .055) : 12.92 * x;
	}
	function srgbToOklab([r, g, b]) {
		const [l, m, s] = multiply(xyzToLms, multiply(linearSrgbToXyz, [
			rgb2xyz(r),
			rgb2xyz(g),
			rgb2xyz(b)
		]));
		return multiply(lmsToOklab, [
			Math.cbrt(l),
			Math.cbrt(m),
			Math.cbrt(s)
		]);
	}
	function oklabToSrgb(lab) {
		const [l, m, s] = multiply(oklabToLms, lab);
		const [r, g, b] = multiply(xyzToLinearSrgb, multiply(lmsToXyz, [
			l * l * l,
			m * m * m,
			s * s * s
		]));
		return [
			linearToSrgb(r),
			linearToSrgb(g),
			linearToSrgb(b)
		];
	}
	function rgbToOklab([r, g, b, alpha]) {
		const [l, okA, okB] = srgbToOklab([
			r,
			g,
			b
		]);
		return [
			l,
			okA,
			okB,
			alpha
		];
	}
	function rgbToOklch([r, g, b, alpha]) {
		const [l, okA, okB] = srgbToOklab([
			r,
			g,
			b
		]);
		const c = Math.sqrt(okA * okA + okB * okB);
		if (c <= 4e-6) return [
			l,
			0,
			NaN,
			alpha
		];
		return [
			l,
			c,
			constrainAngle(Math.atan2(okB, okA) * rad2deg),
			alpha
		];
	}
	const maxChroma = 1e6;
	function oklchToRgb([l, c, h, alpha]) {
		const hue = isNaN(h) ? 0 : h * deg2rad;
		const chroma = Math.min(c, maxChroma);
		const [r, g, b] = oklabToSrgb([
			l,
			chroma * Math.cos(hue),
			chroma * Math.sin(hue)
		]);
		return [
			r,
			g,
			b,
			alpha
		];
	}
	function oklabToRgb([l, a, b, alpha]) {
		return oklchToRgb([
			l,
			Math.hypot(a, b),
			Math.atan2(b, a) * rad2deg,
			alpha
		]);
	}
	const linearDisplayP3ToXyz = [
		[
			608311 / 1250200,
			189793 / 714400,
			198249 / 0xf42e0
		],
		[
			35783 / 156275,
			247089 / 357200,
			198249 / 2500400
		],
		[
			0,
			32229 / 714400,
			5220557 / 5000800
		]
	];
	const xyzToLinearDisplayP3 = [
		[
			446124 / 178915,
			-333277 / 357830,
			-72051 / 178915
		],
		[
			-14852 / 17905,
			63121 / 35810,
			423 / 17905
		],
		[
			11844 / 330415,
			-50337 / 660830,
			316169 / 330415
		]
	];
	const maxDisplayP3Component = 1e6;
	function displayP3ToRgb([r, g, b, alpha]) {
		const [lr, lg, lb] = [
			r,
			g,
			b
		].map((x) => rgb2xyz(Math.min(Math.max(x, -1e6), maxDisplayP3Component)));
		const [sr, sg, sb] = multiply(xyzToLinearSrgb, multiply(linearDisplayP3ToXyz, [
			lr,
			lg,
			lb
		])).map(linearToSrgb);
		return [
			sr,
			sg,
			sb,
			alpha
		];
	}
	function rgbToDisplayP3([r, g, b, alpha]) {
		const [pr, pg, pb] = multiply(xyzToLinearDisplayP3, multiply(linearSrgbToXyz, [
			rgb2xyz(r),
			rgb2xyz(g),
			rgb2xyz(b)
		])).map((x) => Math.min(Math.max(linearToSrgb(x), 0), 1));
		return [
			pr,
			pg,
			pb,
			alpha
		];
	}

	// src/util/get_own.ts
	const hasOwnProperty = Object.hasOwn || function hasOwnProperty(object, key) {
		return Object.prototype.hasOwnProperty.call(object, key);
	};
	function getOwn(object, key) {
		return hasOwnProperty(object, key) ? object[key] : void 0;
	}

	// src/expression/types/parse_css_color.ts
	/**
	* CSS color parser compliant with CSS Color 4 Specification.
	* Supports: named colors, `transparent` keyword, all rgb hex notations,
	* rgb(), rgba(), hsl(), hsla(), oklch() and oklab() functions, and color() in Display P3.
	* Does not round the parsed values to integers from the range 0..255.
	*
	* Syntax:
	*
	* <alpha-value> = <number> | <percentage>
	*         <hue> = <number> | <angle>
	*
	*         rgb() = rgb( <percentage>{3} [ / <alpha-value> ]? ) | rgb( <number>{3} [ / <alpha-value> ]? )
	*         rgb() = rgb( <percentage>#{3} , <alpha-value>? )    | rgb( <number>#{3} , <alpha-value>? )
	*
	*         hsl() = hsl( <hue> <percentage> <percentage> [ / <alpha-value> ]? )
	*         hsl() = hsl( <hue>, <percentage>, <percentage>, <alpha-value>? )
	*
	*       oklch() = oklch( [ <percentage> | <number> | none ]{2} [ <hue> | none ] [ / [ <alpha-value> | none ] ]? )
	*
	*       oklab() = oklab( [ <percentage> | <number> | none ]{3} [ / [ <alpha-value> | none ] ]? )
	*
	*       color() = color( display-p3 [ <percentage> | <number> | none ]{3} [ / [ <alpha-value> | none ] ]? )
	*
	* Caveats:
	*   - in rgb() and hsl(), <angle> - <number> with optional `deg` suffix; `grad`, `rad`, `turn` are not supported
	*   - in rgb() and hsl(), `none` keyword is not supported
	*   - a color outside sRGB keeps its red, green and blue outside 0..1
	*   - color() supports only the display-p3 color space
	*   - comments inside rgb()/hsl()/oklch()/oklab()/color() are not supported
	*   - legacy color syntax rgba() is supported with an identical grammar and behavior to rgb()
	*   - legacy color syntax hsla() is supported with an identical grammar and behavior to hsl()
	*
	* @param input CSS color string to parse.
	* @returns Color in sRGB color space, with `red`, `green`, `blue`
	* and `alpha` channels normalized to the range 0..1 (outside it for a color outside sRGB),
	* or `undefined` if the input is not a valid color string.
	*/
	function parseCssColor(input) {
		input = input.toLowerCase().trim();
		if (input === "transparent") return [
			0,
			0,
			0,
			0
		];
		const namedColorsMatch = getOwn(namedColors, input);
		if (namedColorsMatch) {
			const [r, g, b] = namedColorsMatch;
			return [
				r / 255,
				g / 255,
				b / 255,
				1
			];
		}
		if (input.startsWith("#")) {
			if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(input)) {
				const step = input.length < 6 ? 1 : 2;
				let i = 1;
				return [
					parseHex(input.slice(i, i += step)),
					parseHex(input.slice(i, i += step)),
					parseHex(input.slice(i, i += step)),
					parseHex(input.slice(i, i + step) || "ff")
				];
			}
		}
		if (input.startsWith("rgb")) {
			const rgbMatch = input.match(/^rgba?\(\s*([\de.+-]+)(%)?(?:\s+|\s*(,)\s*)([\de.+-]+)(%)?(?:\s+|\s*(,)\s*)([\de.+-]+)(%)?(?:\s*([,\/])\s*([\de.+-]+)(%)?)?\s*\)$/);
			if (rgbMatch) {
				const [_, r, rp, f1, g, gp, f2, b, bp, f3, a, ap] = rgbMatch;
				const argFormat = [
					f1 || " ",
					f2 || " ",
					f3
				].join("");
				if (argFormat === "  " || argFormat === "  /" || argFormat === ",," || argFormat === ",,,") {
					const valFormat = [
						rp,
						gp,
						bp
					].join("");
					const maxValue = valFormat === "%%%" ? 100 : valFormat === "" ? 255 : 0;
					if (maxValue) {
						const rgba = [
							clamp(+r / maxValue, 0, 1),
							clamp(+g / maxValue, 0, 1),
							clamp(+b / maxValue, 0, 1),
							a ? parseAlpha(+a, ap) : 1
						];
						if (validateNumbers(rgba)) return rgba;
					}
				}
				return;
			}
		}
		const hslMatch = input.match(/^hsla?\(\s*([\de.+-]+)(?:deg)?(?:\s+|\s*(,)\s*)([\de.+-]+)%(?:\s+|\s*(,)\s*)([\de.+-]+)%(?:\s*([,\/])\s*([\de.+-]+)(%)?)?\s*\)$/);
		if (hslMatch) {
			const [_, h, f1, s, f2, l, f3, a, ap] = hslMatch;
			const argFormat = [
				f1 || " ",
				f2 || " ",
				f3
			].join("");
			if (argFormat === "  " || argFormat === "  /" || argFormat === ",," || argFormat === ",,,") {
				const hsla = [
					+h,
					clamp(+s, 0, 100),
					clamp(+l, 0, 100),
					a ? parseAlpha(+a, ap) : 1
				];
				if (validateNumbers(hsla)) return hslToRgb(hsla);
			}
		}
		const oklchMatch = input.match(oklchRegExp);
		if (oklchMatch) {
			const [, l, c, h, a] = oklchMatch;
			const oklch = [
				parseColorArgument(l, 1),
				parseColorArgument(c, .4),
				parseColorArgument(h, 1),
				a === void 0 ? 1 : parseColorArgument(a, 1)
			];
			if (oklch.every(Number.isFinite)) return oklchToRgb([
				clamp(oklch[0], 0, 1),
				Math.max(oklch[1], 0),
				oklch[2] % 360,
				clamp(oklch[3], 0, 1)
			]);
		}
		const oklabMatch = input.match(oklabRegExp);
		if (oklabMatch) {
			const [, l, a, b, alpha] = oklabMatch;
			const oklab = [
				parseColorArgument(l, 1),
				parseColorArgument(a, .4),
				parseColorArgument(b, .4),
				alpha === void 0 ? 1 : parseColorArgument(alpha, 1)
			];
			if (oklab.every(Number.isFinite)) return oklabToRgb([
				clamp(oklab[0], 0, 1),
				oklab[1],
				oklab[2],
				clamp(oklab[3], 0, 1)
			]);
		}
		const displayP3Match = input.match(displayP3RegExp);
		if (displayP3Match) {
			const [, r, g, b, alpha] = displayP3Match;
			const p3 = [
				parseColorArgument(r, 1),
				parseColorArgument(g, 1),
				parseColorArgument(b, 1),
				alpha === void 0 ? 1 : parseColorArgument(alpha, 1)
			];
			if (p3.every(Number.isFinite)) return displayP3ToRgb([
				p3[0],
				p3[1],
				p3[2],
				clamp(p3[3], 0, 1)
			]);
		}
	}
	const cssNumber = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?";
	const oklchRegExp = new RegExp(`^oklch\\(\\s*(none|${cssNumber}%?)\\s+(none|${cssNumber}%?)\\s+(none|${cssNumber}(?:deg|grad|rad|turn)?)\\s*(?:\\/\\s*(none|${cssNumber}%?)\\s*)?\\)$`);
	const oklabRegExp = new RegExp(`^oklab\\(\\s*(none|${cssNumber}%?)\\s+(none|${cssNumber}%?)\\s+(none|${cssNumber}%?)\\s*(?:\\/\\s*(none|${cssNumber}%?)\\s*)?\\)$`);
	const displayP3RegExp = new RegExp(`^color\\(\\s*display-p3\\s+(none|${cssNumber}%?)\\s+(none|${cssNumber}%?)\\s+(none|${cssNumber}%?)\\s*(?:\\/\\s*(none|${cssNumber}%?)\\s*)?\\)$`);
	const degreesPerUnit = {
		deg: 1,
		grad: .9,
		rad: 180 / Math.PI,
		turn: 360
	};
	/**
	* @param argument `none`, a number, or a number with a `%` or angle unit.
	* @param percentReference The value of `100%`.
	* @returns The value, in degrees within one turn for an angle with a unit, or `0` for `none`.
	*/
	function parseColorArgument(argument, percentReference) {
		if (argument === "none") return 0;
		const [, value, unit] = argument.match(/^(.+?)(%|[a-z]+)?$/);
		if (unit === "%") return +value / 100 * percentReference;
		return unit ? +value % (360 / degreesPerUnit[unit]) * degreesPerUnit[unit] : +value;
	}
	function parseHex(hex) {
		return parseInt(hex.padEnd(2, hex), 16) / 255;
	}
	function parseAlpha(a, asPercentage) {
		return clamp(asPercentage ? a / 100 : a, 0, 1);
	}
	function clamp(n, min, max) {
		return Math.min(Math.max(min, n), max);
	}
	/**
	* The regular expression for numeric values is not super specific, and it may
	* happen that it will accept a value that is not a valid number. In order to
	* detect and eliminate such values this function exists.
	*
	* @param array Array of uncertain numbers.
	* @returns `true` if the specified array contains only valid numbers, `false` otherwise.
	*/
	function validateNumbers(array) {
		return !array.some(Number.isNaN);
	}
	/**
	* To generate:
	* - visit {@link https://www.w3.org/TR/css-color-4/#named-colors}
	* - run in the console:
	* @example
	* copy(`{\n${[...document.querySelector('.named-color-table tbody').children].map((tr) => `${tr.cells[2].textContent.trim()}: [${tr.cells[4].textContent.trim().split(/\s+/).join(', ')}],`).join('\n')}\n}`);
	*/
	const namedColors = {
		aliceblue: [
			240,
			248,
			255
		],
		antiquewhite: [
			250,
			235,
			215
		],
		aqua: [
			0,
			255,
			255
		],
		aquamarine: [
			127,
			255,
			212
		],
		azure: [
			240,
			255,
			255
		],
		beige: [
			245,
			245,
			220
		],
		bisque: [
			255,
			228,
			196
		],
		black: [
			0,
			0,
			0
		],
		blanchedalmond: [
			255,
			235,
			205
		],
		blue: [
			0,
			0,
			255
		],
		blueviolet: [
			138,
			43,
			226
		],
		brown: [
			165,
			42,
			42
		],
		burlywood: [
			222,
			184,
			135
		],
		cadetblue: [
			95,
			158,
			160
		],
		chartreuse: [
			127,
			255,
			0
		],
		chocolate: [
			210,
			105,
			30
		],
		coral: [
			255,
			127,
			80
		],
		cornflowerblue: [
			100,
			149,
			237
		],
		cornsilk: [
			255,
			248,
			220
		],
		crimson: [
			220,
			20,
			60
		],
		cyan: [
			0,
			255,
			255
		],
		darkblue: [
			0,
			0,
			139
		],
		darkcyan: [
			0,
			139,
			139
		],
		darkgoldenrod: [
			184,
			134,
			11
		],
		darkgray: [
			169,
			169,
			169
		],
		darkgreen: [
			0,
			100,
			0
		],
		darkgrey: [
			169,
			169,
			169
		],
		darkkhaki: [
			189,
			183,
			107
		],
		darkmagenta: [
			139,
			0,
			139
		],
		darkolivegreen: [
			85,
			107,
			47
		],
		darkorange: [
			255,
			140,
			0
		],
		darkorchid: [
			153,
			50,
			204
		],
		darkred: [
			139,
			0,
			0
		],
		darksalmon: [
			233,
			150,
			122
		],
		darkseagreen: [
			143,
			188,
			143
		],
		darkslateblue: [
			72,
			61,
			139
		],
		darkslategray: [
			47,
			79,
			79
		],
		darkslategrey: [
			47,
			79,
			79
		],
		darkturquoise: [
			0,
			206,
			209
		],
		darkviolet: [
			148,
			0,
			211
		],
		deeppink: [
			255,
			20,
			147
		],
		deepskyblue: [
			0,
			191,
			255
		],
		dimgray: [
			105,
			105,
			105
		],
		dimgrey: [
			105,
			105,
			105
		],
		dodgerblue: [
			30,
			144,
			255
		],
		firebrick: [
			178,
			34,
			34
		],
		floralwhite: [
			255,
			250,
			240
		],
		forestgreen: [
			34,
			139,
			34
		],
		fuchsia: [
			255,
			0,
			255
		],
		gainsboro: [
			220,
			220,
			220
		],
		ghostwhite: [
			248,
			248,
			255
		],
		gold: [
			255,
			215,
			0
		],
		goldenrod: [
			218,
			165,
			32
		],
		gray: [
			128,
			128,
			128
		],
		green: [
			0,
			128,
			0
		],
		greenyellow: [
			173,
			255,
			47
		],
		grey: [
			128,
			128,
			128
		],
		honeydew: [
			240,
			255,
			240
		],
		hotpink: [
			255,
			105,
			180
		],
		indianred: [
			205,
			92,
			92
		],
		indigo: [
			75,
			0,
			130
		],
		ivory: [
			255,
			255,
			240
		],
		khaki: [
			240,
			230,
			140
		],
		lavender: [
			230,
			230,
			250
		],
		lavenderblush: [
			255,
			240,
			245
		],
		lawngreen: [
			124,
			252,
			0
		],
		lemonchiffon: [
			255,
			250,
			205
		],
		lightblue: [
			173,
			216,
			230
		],
		lightcoral: [
			240,
			128,
			128
		],
		lightcyan: [
			224,
			255,
			255
		],
		lightgoldenrodyellow: [
			250,
			250,
			210
		],
		lightgray: [
			211,
			211,
			211
		],
		lightgreen: [
			144,
			238,
			144
		],
		lightgrey: [
			211,
			211,
			211
		],
		lightpink: [
			255,
			182,
			193
		],
		lightsalmon: [
			255,
			160,
			122
		],
		lightseagreen: [
			32,
			178,
			170
		],
		lightskyblue: [
			135,
			206,
			250
		],
		lightslategray: [
			119,
			136,
			153
		],
		lightslategrey: [
			119,
			136,
			153
		],
		lightsteelblue: [
			176,
			196,
			222
		],
		lightyellow: [
			255,
			255,
			224
		],
		lime: [
			0,
			255,
			0
		],
		limegreen: [
			50,
			205,
			50
		],
		linen: [
			250,
			240,
			230
		],
		magenta: [
			255,
			0,
			255
		],
		maroon: [
			128,
			0,
			0
		],
		mediumaquamarine: [
			102,
			205,
			170
		],
		mediumblue: [
			0,
			0,
			205
		],
		mediumorchid: [
			186,
			85,
			211
		],
		mediumpurple: [
			147,
			112,
			219
		],
		mediumseagreen: [
			60,
			179,
			113
		],
		mediumslateblue: [
			123,
			104,
			238
		],
		mediumspringgreen: [
			0,
			250,
			154
		],
		mediumturquoise: [
			72,
			209,
			204
		],
		mediumvioletred: [
			199,
			21,
			133
		],
		midnightblue: [
			25,
			25,
			112
		],
		mintcream: [
			245,
			255,
			250
		],
		mistyrose: [
			255,
			228,
			225
		],
		moccasin: [
			255,
			228,
			181
		],
		navajowhite: [
			255,
			222,
			173
		],
		navy: [
			0,
			0,
			128
		],
		oldlace: [
			253,
			245,
			230
		],
		olive: [
			128,
			128,
			0
		],
		olivedrab: [
			107,
			142,
			35
		],
		orange: [
			255,
			165,
			0
		],
		orangered: [
			255,
			69,
			0
		],
		orchid: [
			218,
			112,
			214
		],
		palegoldenrod: [
			238,
			232,
			170
		],
		palegreen: [
			152,
			251,
			152
		],
		paleturquoise: [
			175,
			238,
			238
		],
		palevioletred: [
			219,
			112,
			147
		],
		papayawhip: [
			255,
			239,
			213
		],
		peachpuff: [
			255,
			218,
			185
		],
		peru: [
			205,
			133,
			63
		],
		pink: [
			255,
			192,
			203
		],
		plum: [
			221,
			160,
			221
		],
		powderblue: [
			176,
			224,
			230
		],
		purple: [
			128,
			0,
			128
		],
		rebeccapurple: [
			102,
			51,
			153
		],
		red: [
			255,
			0,
			0
		],
		rosybrown: [
			188,
			143,
			143
		],
		royalblue: [
			65,
			105,
			225
		],
		saddlebrown: [
			139,
			69,
			19
		],
		salmon: [
			250,
			128,
			114
		],
		sandybrown: [
			244,
			164,
			96
		],
		seagreen: [
			46,
			139,
			87
		],
		seashell: [
			255,
			245,
			238
		],
		sienna: [
			160,
			82,
			45
		],
		silver: [
			192,
			192,
			192
		],
		skyblue: [
			135,
			206,
			235
		],
		slateblue: [
			106,
			90,
			205
		],
		slategray: [
			112,
			128,
			144
		],
		slategrey: [
			112,
			128,
			144
		],
		snow: [
			255,
			250,
			250
		],
		springgreen: [
			0,
			255,
			127
		],
		steelblue: [
			70,
			130,
			180
		],
		tan: [
			210,
			180,
			140
		],
		teal: [
			0,
			128,
			128
		],
		thistle: [
			216,
			191,
			216
		],
		tomato: [
			255,
			99,
			71
		],
		turquoise: [
			64,
			224,
			208
		],
		violet: [
			238,
			130,
			238
		],
		wheat: [
			245,
			222,
			179
		],
		white: [
			255,
			255,
			255
		],
		whitesmoke: [
			245,
			245,
			245
		],
		yellow: [
			255,
			255,
			0
		],
		yellowgreen: [
			154,
			205,
			50
		]
	};

	// src/util/interpolate-primitives.ts
	function interpolateNumber(from, to, t) {
		return from + t * (to - from);
	}
	function interpolateArray(from, to, t) {
		return from.map((d, i) => {
			return interpolateNumber(d, to[i], t);
		});
	}

	// src/expression/types/color.ts
	/**
	* Checks whether the specified color space is one of the supported interpolation color spaces.
	*
	* @param colorSpace Color space key to verify.
	* @returns `true` if the specified color space is one of the supported
	* interpolation color spaces, `false` otherwise
	*/
	function isSupportedInterpolationColorSpace(colorSpace) {
		return colorSpace === "rgb" || colorSpace === "hcl" || colorSpace === "lab" || colorSpace === "oklch" || colorSpace === "oklab";
	}
	/**
	* Color representation used by WebGL.
	* Defined in sRGB color space and pre-blended with alpha.
	* A color outside sRGB is clipped to it channel by channel, and keeps its
	* unclipped value for `displayP3` and color interpolation.
	* @private
	*/
	var Color = class Color {
		/**
		* @param r Red component premultiplied by `alpha` 0..1
		* @param g Green component premultiplied by `alpha` 0..1
		* @param b Blue component premultiplied by `alpha` 0..1
		* @param [alpha=1] Alpha component 0..1
		* @param [premultiplied=true] Whether the `r`, `g` and `b` values have already
		* been multiplied by alpha. If `true` nothing happens if `false` then they will
		* be multiplied automatically.
		*/
		constructor(r, g, b, alpha = 1, premultiplied = true) {
			if (!premultiplied && (Math.min(r, g, b) < 0 || Math.max(r, g, b) > 1)) {
				this.overwriteGetter("unclippedRgb", [
					r,
					g,
					b,
					alpha
				]);
				r = Math.min(Math.max(r, 0), 1);
				g = Math.min(Math.max(g, 0), 1);
				b = Math.min(Math.max(b, 0), 1);
			}
			this.r = r;
			this.g = g;
			this.b = b;
			this.a = alpha;
			if (!premultiplied) {
				this.r *= alpha;
				this.g *= alpha;
				this.b *= alpha;
				if (!alpha) this.overwriteGetter("rgb", [
					r,
					g,
					b,
					alpha
				]);
			}
		}
		static {
			this.black = new Color(0, 0, 0, 1);
		}
		static {
			this.white = new Color(1, 1, 1, 1);
		}
		static {
			this.transparent = new Color(0, 0, 0, 0);
		}
		static {
			this.red = new Color(1, 0, 0, 1);
		}
		/**
		* Parses CSS color strings and converts colors to sRGB color space if needed.
		* Officially supported color formats:
		* - keyword, e.g. 'aquamarine' or 'steelblue'
		* - hex (with 3, 4, 6 or 8 digits), e.g. '#f0f' or '#e9bebea9'
		* - rgb and rgba, e.g. 'rgb(0,240,120)' or 'rgba(0%,94%,47%,0.1)' or 'rgb(0 240 120 / .3)'
		* - hsl and hsla, e.g. 'hsl(0,0%,83%)' or 'hsla(0,0%,83%,.5)' or 'hsl(0 0% 83% / 20%)'
		* - oklch, e.g. 'oklch(62.8% 0.258 29.23)' or 'oklch(0.7 40% 0.5turn / 50%)'
		* - oklab, e.g. 'oklab(62.8% 0.225 0.126)' or 'oklab(0.7 -40% 20% / 50%)'
		* - display-p3, e.g. 'color(display-p3 1 0.5 0)' or 'color(display-p3 100% 50% 0% / 50%)'
		*
		* @param input CSS color string to parse.
		* @returns A `Color` instance, or `undefined` if the input is not a valid color string.
		*/
		static parse(input) {
			if (input instanceof Color) return input;
			if (typeof input !== "string") return;
			const rgba = parseCssColor(input);
			if (rgba) return new Color(...rgba, false);
		}
		/**
		* Used by 'to-rgba' expression.
		*
		* @returns Gien color, with reversed alpha blending, in sRGB color space.
		*/
		get rgb() {
			const { r, g, b, a } = this;
			const f = a || 1e400;
			return this.overwriteGetter("rgb", [
				r / f,
				g / f,
				b / f,
				a
			]);
		}
		/**
		* Used in color interpolation.
		*
		* @returns Gien color, with reversed alpha blending, in HCL color space.
		*/
		get hcl() {
			return this.overwriteGetter("hcl", rgbToHcl(this.unclippedRgb));
		}
		/**
		* Used in color interpolation.
		*
		* @returns Gien color, with reversed alpha blending, in LAB color space.
		*/
		get lab() {
			return this.overwriteGetter("lab", rgbToLab(this.unclippedRgb));
		}
		/**
		* Used in color interpolation.
		*
		* @returns Given color, with reversed alpha blending, in OKLCH color space.
		*/
		get oklch() {
			return this.overwriteGetter("oklch", rgbToOklch(this.unclippedRgb));
		}
		/**
		* Used in color interpolation.
		*
		* @returns Given color, with reversed alpha blending, in OKLAB color space.
		*/
		get oklab() {
			return this.overwriteGetter("oklab", rgbToOklab(this.unclippedRgb));
		}
		/**
		* Used by a renderer that draws in Display P3.
		*
		* @returns Given color, with reversed alpha blending, in Display P3, clipped to it channel by channel.
		*/
		get displayP3() {
			return this.overwriteGetter("displayP3", rgbToDisplayP3(this.unclippedRgb));
		}
		/**
		* @returns Given color, with reversed alpha blending, in sRGB color space,
		* with channels outside 0..1 for a color outside sRGB.
		*/
		get unclippedRgb() {
			return this.rgb;
		}
		/**
		* Lazy getter pattern. When getter is called for the first time lazy value
		* is calculated and then overwrites getter function in given object instance.
		*
		* @example:
		* const redColor = Color.parse('red');
		* let x = redColor.hcl; // this will invoke `get hcl()`, which will calculate
		* // the value of red in HCL space and invoke this `overwriteGetter` function
		* // which in turn will set a field with a key 'hcl' in the `redColor` object.
		* // In other words it will override `get hcl()` from its `Color` prototype
		* // with its own property: hcl = [calculated red value in hcl].
		* let y = redColor.hcl; // next call will no longer invoke getter but simply
		* // return the previously calculated value
		* x === y; // true - `x` is exactly the same object as `y`
		*
		* @param getterKey Getter key
		* @param lazyValue Lazily calculated value to be memoized by current instance
		* @private
		*/
		overwriteGetter(getterKey, lazyValue) {
			Object.defineProperty(this, getterKey, { value: lazyValue });
			return lazyValue;
		}
		/**
		* Used by 'to-string' expression.
		*
		* @returns Serialized color in format `rgba(r,g,b,a)`
		* where r,g,b are numbers within 0..255 and alpha is number within 1..0
		*
		* @example
		* var purple = new Color.parse('purple');
		* purple.toString; // = "rgba(128,0,128,1)"
		* var translucentGreen = new Color.parse('rgba(26, 207, 26, .73)');
		* translucentGreen.toString(); // = "rgba(26,207,26,0.73)"
		*/
		toString() {
			const [r, g, b, a] = this.rgb;
			return `rgba(${[
			r,
			g,
			b
		].map((n) => Math.round(n * 255)).join(",")},${a})`;
		}
		static interpolate(from, to, t, spaceKey = "rgb") {
			switch (spaceKey) {
				case "rgb": {
					const [r, g, b, alpha] = interpolateArray(from.unclippedRgb, to.unclippedRgb, t);
					return new Color(r, g, b, alpha, false);
				}
				case "hcl": {
					const [hue0, chroma0, light0, alphaF] = from.hcl;
					const [hue1, chroma1, light1, alphaT] = to.hcl;
					let hue, chroma;
					if (!isNaN(hue0) && !isNaN(hue1)) {
						let dh = hue1 - hue0;
						if (hue1 > hue0 && dh > 180) dh -= 360;
						else if (hue1 < hue0 && hue0 - hue1 > 180) dh += 360;
						hue = hue0 + t * dh;
					} else if (!isNaN(hue0)) {
						hue = hue0;
						if (light1 === 1 || light1 === 0) chroma = chroma0;
					} else if (!isNaN(hue1)) {
						hue = hue1;
						if (light0 === 1 || light0 === 0) chroma = chroma1;
					} else hue = NaN;
					const [r, g, b, alpha] = hclToRgb([
						hue,
						chroma ?? interpolateNumber(chroma0, chroma1, t),
						interpolateNumber(light0, light1, t),
						interpolateNumber(alphaF, alphaT, t)
					]);
					return new Color(r, g, b, alpha, false);
				}
				case "lab": {
					const [r, g, b, alpha] = labToRgb(interpolateArray(from.lab, to.lab, t));
					return new Color(r, g, b, alpha, false);
				}
				case "oklch": {
					const [light0, chroma0, h0, alpha0] = from.oklch;
					const [light1, chroma1, h1, alpha1] = to.oklch;
					let hue0 = isNaN(h0) ? h1 : h0;
					let hue1 = isNaN(h1) ? h0 : h1;
					if (hue1 - hue0 > 180) hue0 += 360;
					else if (hue1 - hue0 < -180) hue1 += 360;
					const alpha = interpolateNumber(alpha0, alpha1, t);
					const divisor = alpha === 0 ? 1 : alpha;
					const [r, g, b] = oklchToRgb([
						interpolateNumber(light0 * alpha0, light1 * alpha1, t) / divisor,
						interpolateNumber(chroma0 * alpha0, chroma1 * alpha1, t) / divisor,
						interpolateNumber(hue0, hue1, t),
						alpha
					]);
					return new Color(r, g, b, alpha, false);
				}
				case "oklab": {
					const [light0, a0, b0, alpha0] = from.oklab;
					const [light1, a1, b1, alpha1] = to.oklab;
					const alpha = interpolateNumber(alpha0, alpha1, t);
					const divisor = alpha === 0 ? 1 : alpha;
					const [r, g, b] = oklabToRgb([
						interpolateNumber(light0 * alpha0, light1 * alpha1, t) / divisor,
						interpolateNumber(a0 * alpha0, a1 * alpha1, t) / divisor,
						interpolateNumber(b0 * alpha0, b1 * alpha1, t) / divisor,
						alpha
					]);
					return new Color(r, g, b, alpha, false);
				}
			}
		}
	};

	// src/expression/types/collator.ts
	var Collator = class {
		constructor(caseSensitive, diacriticSensitive, locale) {
			if (caseSensitive) this.sensitivity = diacriticSensitive ? "variant" : "case";
			else this.sensitivity = diacriticSensitive ? "accent" : "base";
			this.locale = locale;
			this.collator = new Intl.Collator(this.locale ? this.locale : [], {
				sensitivity: this.sensitivity,
				usage: "search"
			});
		}
		compare(lhs, rhs) {
			return this.collator.compare(lhs, rhs);
		}
		resolvedLocale() {
			return new Intl.Collator(this.locale ? this.locale : []).resolvedOptions().locale;
		}
	};

	// src/expression/types/formatted.ts
	const VERTICAL_ALIGN_OPTIONS = [
		"bottom",
		"center",
		"top"
	];
	var FormattedSection = class {
		constructor(text, image, scale, fontStack, textColor, verticalAlign) {
			this.text = text;
			this.image = image;
			this.scale = scale;
			this.fontStack = fontStack;
			this.textColor = textColor;
			this.verticalAlign = verticalAlign;
		}
	};
	var Formatted = class Formatted {
		constructor(sections) {
			this.sections = sections;
		}
		static fromString(unformatted) {
			return new Formatted([new FormattedSection(unformatted, null, null, null, null, null)]);
		}
		isEmpty() {
			if (this.sections.length === 0) return true;
			return !this.sections.some((section) => section.text.length !== 0 || section.image && section.image.name.length !== 0);
		}
		static factory(text) {
			if (text instanceof Formatted) return text;
			else return Formatted.fromString(text);
		}
		toString() {
			if (this.sections.length === 0) return "";
			return this.sections.map((section) => section.text).join("");
		}
	};

	// src/expression/types/padding.ts
	/**
	* A set of four numbers representing padding around a box. Create instances from
	* bare arrays or numeric values using the static method `Padding.parse`.
	* @private
	*/
	var Padding = class Padding {
		constructor(values) {
			this.values = values.slice();
		}
		/**
		* Numeric padding values
		* @param input A padding value
		* @returns A `Padding` instance, or `undefined` if the input is not a valid padding value.
		*/
		static parse(input) {
			if (input instanceof Padding) return input;
			if (typeof input === "number") return new Padding([
				input,
				input,
				input,
				input
			]);
			if (!Array.isArray(input)) return;
			if (input.length < 1 || input.length > 4) return;
			for (const val of input) if (typeof val !== "number") return;
			switch (input.length) {
				case 1:
					input = [
						input[0],
						input[0],
						input[0],
						input[0]
					];
					break;
				case 2:
					input = [
						input[0],
						input[1],
						input[0],
						input[1]
					];
					break;
				case 3: input = [
					input[0],
					input[1],
					input[2],
					input[1]
				];
			}
			return new Padding(input);
		}
		toString() {
			return JSON.stringify(this.values);
		}
		static interpolate(from, to, t) {
			return new Padding(interpolateArray(from.values, to.values, t));
		}
	};

	// src/expression/types/number_array.ts
	/**
	* An array of numbers. Create instances from
	* bare arrays or numeric values using the static method `NumberArray.parse`.
	* @private
	*/
	var NumberArray = class NumberArray {
		constructor(values) {
			this.values = values.slice();
		}
		/**
		* Numeric NumberArray values
		* @param input A NumberArray value
		* @returns A `NumberArray` instance, or `undefined` if the input is not a valid NumberArray value.
		*/
		static parse(input) {
			if (input instanceof NumberArray) return input;
			if (typeof input === "number") return new NumberArray([input]);
			if (!Array.isArray(input)) return;
			for (const val of input) if (typeof val !== "number") return;
			return new NumberArray(input);
		}
		toString() {
			return JSON.stringify(this.values);
		}
		static interpolate(from, to, t) {
			return new NumberArray(interpolateArray(from.values, to.values, t));
		}
	};

	// src/expression/types/color_array.ts
	/**
	* An array of colors. Create instances from
	* bare arrays or strings using the static method `ColorArray.parse`.
	* @private
	*/
	var ColorArray = class ColorArray {
		constructor(values) {
			this.values = values.slice();
		}
		/**
		* ColorArray values
		* @param input A ColorArray value
		* @returns A `ColorArray` instance, or `undefined` if the input is not a valid ColorArray value.
		*/
		static parse(input) {
			if (input instanceof ColorArray) return input;
			if (typeof input === "string") {
				const parsed_val = Color.parse(input);
				if (!parsed_val) return;
				return new ColorArray([parsed_val]);
			}
			if (!Array.isArray(input)) return;
			const colors = [];
			for (const val of input) {
				if (typeof val !== "string") return;
				const parsed_val = Color.parse(val);
				if (!parsed_val) return;
				colors.push(parsed_val);
			}
			return new ColorArray(colors);
		}
		toString() {
			return JSON.stringify(this.values);
		}
		static interpolate(from, to, t, spaceKey = "rgb") {
			const colors = [];
			if (from.values.length != to.values.length) throw new Error(`colorArray: Arrays have mismatched length (${from.values.length} vs. ${to.values.length}), cannot interpolate.`);
			for (let i = 0; i < from.values.length; i++) colors.push(Color.interpolate(from.values[i], to.values[i], t, spaceKey));
			return new ColorArray(colors);
		}
	};

	// src/expression/runtime_error.ts
	var RuntimeError = class extends Error {
		constructor(message, path) {
			super(message);
			this.name = "RuntimeError";
			this.path = path;
		}
		toJSON() {
			return this.message;
		}
	};

	// src/expression/types/variable_anchor_offset_collection.ts
	/** Set of valid anchor positions, as a set for validation */
	const anchors = /* @__PURE__ */ new Set([
		"center",
		"left",
		"right",
		"top",
		"bottom",
		"top-left",
		"top-right",
		"bottom-left",
		"bottom-right"
	]);
	/**
	* Utility class to assist managing values for text-variable-anchor-offset property. Create instances from
	* bare arrays using the static method `VariableAnchorOffsetCollection.parse`.
	* @private
	*/
	var VariableAnchorOffsetCollection = class VariableAnchorOffsetCollection {
		constructor(values) {
			this.values = values.slice();
		}
		static parse(input) {
			if (input instanceof VariableAnchorOffsetCollection) return input;
			if (!Array.isArray(input) || input.length < 1 || input.length % 2 !== 0) return;
			for (let i = 0; i < input.length; i += 2) {
				const anchorValue = input[i];
				const offsetValue = input[i + 1];
				if (typeof anchorValue !== "string" || !anchors.has(anchorValue)) return;
				if (!Array.isArray(offsetValue) || offsetValue.length !== 2 || typeof offsetValue[0] !== "number" || typeof offsetValue[1] !== "number") return;
			}
			return new VariableAnchorOffsetCollection(input);
		}
		toString() {
			return JSON.stringify(this.values);
		}
		static interpolate(from, to, t, key) {
			const fromValues = from.values;
			const toValues = to.values;
			if (fromValues.length !== toValues.length) throw new RuntimeError(`Cannot interpolate values of different length. from: ${from.toString()}, to: ${to.toString()}`, key);
			const output = [];
			for (let i = 0; i < fromValues.length; i += 2) {
				if (fromValues[i] !== toValues[i]) throw new RuntimeError(`Cannot interpolate values containing mismatched anchors. from[${i}]: ${fromValues[i]}, to[${i}]: ${toValues[i]}`, key);
				output.push(fromValues[i]);
				const [fx, fy] = fromValues[i + 1];
				const [tx, ty] = toValues[i + 1];
				output.push([interpolateNumber(fx, tx, t), interpolateNumber(fy, ty, t)]);
			}
			return new VariableAnchorOffsetCollection(output);
		}
	};

	// src/expression/types/resolved_image.ts
	var ResolvedImage = class ResolvedImage {
		constructor(options) {
			this.name = options.name;
			this.available = options.available;
		}
		toString() {
			return this.name;
		}
		static fromString(name) {
			if (!name) return null;
			return new ResolvedImage({
				name,
				available: false
			});
		}
	};

	// src/expression/types/projection_definition.ts
	var ProjectionDefinition = class ProjectionDefinition {
		constructor(from, to, transition) {
			this.from = from;
			this.to = to;
			this.transition = transition;
		}
		toString() {
			if (this.from === this.to && this.transition === 1) return this.from;
			return JSON.stringify([
				this.from,
				this.to,
				this.transition
			]);
		}
		static interpolate(from, to, t) {
			return new ProjectionDefinition(from, to, t);
		}
		static parse(input) {
			if (input instanceof ProjectionDefinition) return input;
			if (Array.isArray(input) && input.length === 3 && typeof input[0] === "string" && typeof input[1] === "string" && typeof input[2] === "number") return new ProjectionDefinition(input[0], input[1], input[2]);
			if (typeof input === "object" && typeof input.from === "string" && typeof input.to === "string" && typeof input.transition === "number") return new ProjectionDefinition(input.from, input.to, input.transition);
			if (typeof input === "string") return new ProjectionDefinition(input, input, 1);
		}
	};

	// src/expression/values.ts
	function validateRGBA(r, g, b, a) {
		if (!(typeof r === "number" && r >= 0 && r <= 255 && typeof g === "number" && g >= 0 && g <= 255 && typeof b === "number" && b >= 0 && b <= 255)) return `Invalid rgba value [${(typeof a === "number" ? [
		r,
		g,
		b,
		a
	] : [
		r,
		g,
		b
	]).join(", ")}]: 'r', 'g', and 'b' must be between 0 and 255.`;
		if (!(typeof a === "undefined" || typeof a === "number" && a >= 0 && a <= 1)) return `Invalid rgba value [${[
		r,
		g,
		b,
		a
	].join(", ")}]: 'a' must be between 0 and 1.`;
		return null;
	}
	function isValue(mixed) {
		if (mixed === null || typeof mixed === "string" || typeof mixed === "boolean" || typeof mixed === "number" || mixed instanceof ProjectionDefinition || mixed instanceof Color || mixed instanceof Collator || mixed instanceof Formatted || mixed instanceof Padding || mixed instanceof NumberArray || mixed instanceof ColorArray || mixed instanceof VariableAnchorOffsetCollection || mixed instanceof ResolvedImage) return true;
		else if (Array.isArray(mixed)) {
			for (const item of mixed) if (!isValue(item)) return false;
			return true;
		} else if (typeof mixed === "object") {
			for (const key in mixed) if (!isValue(mixed[key])) return false;
			return true;
		} else return false;
	}
	function typeOf(value) {
		if (value === null) return NullType;
		else if (typeof value === "string") return StringType;
		else if (typeof value === "boolean") return BooleanType;
		else if (typeof value === "number") return NumberType;
		else if (value instanceof Color) return ColorType;
		else if (value instanceof ProjectionDefinition) return ProjectionDefinitionType;
		else if (value instanceof Collator) return CollatorType;
		else if (value instanceof Formatted) return FormattedType;
		else if (value instanceof Padding) return PaddingType;
		else if (value instanceof NumberArray) return NumberArrayType;
		else if (value instanceof ColorArray) return ColorArrayType;
		else if (value instanceof VariableAnchorOffsetCollection) return VariableAnchorOffsetCollectionType;
		else if (value instanceof ResolvedImage) return ResolvedImageType;
		else if (Array.isArray(value)) {
			const length = value.length;
			let itemType;
			for (const item of value) {
				const t = typeOf(item);
				if (!itemType) itemType = t;
				else if (itemType === t) continue;
				else {
					itemType = ValueType;
					break;
				}
			}
			return array(itemType || ValueType, length);
		} else return ObjectType;
	}
	function valueToString(value) {
		const type = typeof value;
		if (value === null) return "";
		else if (type === "string" || type === "number" || type === "boolean") return String(value);
		else if (value instanceof Color || value instanceof ProjectionDefinition || value instanceof Formatted || value instanceof Padding || value instanceof NumberArray || value instanceof ColorArray || value instanceof VariableAnchorOffsetCollection || value instanceof ResolvedImage) return value.toString();
		else return JSON.stringify(value);
	}

	// src/expression/definitions/literal.ts
	var Literal = class Literal {
		constructor(type, value) {
			this.type = type;
			this.value = value;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`'literal' expression requires exactly one argument, but found ${args.length - 1} instead.`);
			if (!isValue(args[1])) return context.error(`invalid value of type "${typeof args[1]}"`);
			const value = args[1];
			let type = typeOf(value);
			const expected = context.expectedType;
			if (type.kind === "array" && type.N === 0 && expected && expected.kind === "array" && (typeof expected.N !== "number" || expected.N === 0)) type = expected;
			return new Literal(type, value);
		}
		evaluate() {
			return this.value;
		}
		eachChild() {}
		outputDefined() {
			return true;
		}
	};

	// src/expression/definitions/assertion.ts
	const types$1 = {
		string: StringType,
		number: NumberType,
		boolean: BooleanType,
		object: ObjectType
	};
	var Assertion = class Assertion {
		constructor(type, args, key) {
			this.type = type;
			this.args = args;
			this.key = key;
		}
		static parse(args, context) {
			if (args.length < 2) return context.error("Expected at least one argument.");
			let i = 1;
			let type;
			const name = args[0];
			if (name === "array") {
				let itemType;
				if (args.length > 2) {
					const type = args[1];
					if (typeof type !== "string" || !(type in types$1) || type === "object") return context.error("The item type argument of \"array\" must be one of string, number, boolean", 1);
					itemType = types$1[type];
					i++;
				} else itemType = ValueType;
				let N;
				if (args.length > 3) {
					if (args[2] !== null && (typeof args[2] !== "number" || args[2] < 0 || args[2] !== Math.floor(args[2]))) return context.error("The length argument to \"array\" must be a positive integer literal", 2);
					N = args[2];
					i++;
				}
				type = array(itemType, N);
			} else {
				if (!types$1[name]) throw new Error(`Types doesn't contain name = ${name}`);
				type = types$1[name];
			}
			const parsed = [];
			for (; i < args.length; i++) {
				const input = context.parse(args[i], i, ValueType);
				if (!input) return null;
				parsed.push(input);
			}
			return new Assertion(type, parsed, context.key);
		}
		evaluate(ctx) {
			for (let i = 0; i < this.args.length; i++) {
				const value = this.args[i].evaluate(ctx);
				if (!checkSubtype(this.type, typeOf(value))) return value;
				else if (i === this.args.length - 1) throw new RuntimeError(`Expected value to be of type ${typeToString(this.type)}, but found ${typeToString(typeOf(value))} instead.`, this.key);
			}
			throw new Error();
		}
		eachChild(fn) {
			this.args.forEach(fn);
		}
		outputDefined() {
			return this.args.every((arg) => arg.outputDefined());
		}
	};

	// src/expression/definitions/coercion.ts
	const types = {
		"to-boolean": BooleanType,
		"to-color": ColorType,
		"to-number": NumberType,
		"to-string": StringType
	};
	/**
	* Special form for error-coalescing coercion expressions "to-number",
	* "to-color".  Since these coercions can fail at runtime, they accept multiple
	* arguments, only evaluating one at a time until one succeeds.
	*
	* @private
	*/
	var Coercion = class Coercion {
		constructor(type, args, key) {
			this.type = type;
			this.args = args;
			this.key = key;
		}
		static parse(args, context) {
			if (args.length < 2) return context.error("Expected at least one argument.");
			const name = args[0];
			if (!types[name]) throw new Error(`Can't parse ${name} as it is not part of the known types`);
			if ((name === "to-boolean" || name === "to-string") && args.length !== 2) return context.error("Expected one argument.");
			const type = types[name];
			const parsed = [];
			for (let i = 1; i < args.length; i++) {
				const input = context.parse(args[i], i, ValueType);
				if (!input) return null;
				parsed.push(input);
			}
			return new Coercion(type, parsed, context.key);
		}
		evaluate(ctx) {
			switch (this.type.kind) {
				case "boolean": return Boolean(this.args[0].evaluate(ctx));
				case "color": {
					let input;
					let error;
					for (const arg of this.args) {
						input = arg.evaluate(ctx);
						error = null;
						if (input instanceof Color) return input;
						else if (typeof input === "string") {
							const c = ctx.parseColor(input);
							if (c) return c;
						} else if (Array.isArray(input)) {
							if (input.length < 3 || input.length > 4) error = `Invalid rgba value ${JSON.stringify(input)}: expected an array containing either three or four numeric values.`;
							else error = validateRGBA(input[0], input[1], input[2], input[3]);
							if (!error) return new Color(input[0] / 255, input[1] / 255, input[2] / 255, input[3]);
						}
					}
					throw new RuntimeError(error || `Could not parse color from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				case "padding": {
					let input;
					for (const arg of this.args) {
						input = arg.evaluate(ctx);
						const pad = Padding.parse(input);
						if (pad) return pad;
					}
					throw new RuntimeError(`Could not parse padding from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				case "numberArray": {
					let input;
					for (const arg of this.args) {
						input = arg.evaluate(ctx);
						const val = NumberArray.parse(input);
						if (val) return val;
					}
					throw new RuntimeError(`Could not parse numberArray from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				case "colorArray": {
					let input;
					for (const arg of this.args) {
						input = arg.evaluate(ctx);
						const val = ColorArray.parse(input);
						if (val) return val;
					}
					throw new RuntimeError(`Could not parse colorArray from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				case "variableAnchorOffsetCollection": {
					let input;
					for (const arg of this.args) {
						input = arg.evaluate(ctx);
						const coll = VariableAnchorOffsetCollection.parse(input);
						if (coll) return coll;
					}
					throw new RuntimeError(`Could not parse variableAnchorOffsetCollection from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				case "number": {
					let value = null;
					for (const arg of this.args) {
						value = arg.evaluate(ctx);
						if (value === null) return 0;
						const num = Number(value);
						if (isNaN(num)) continue;
						return num;
					}
					throw new RuntimeError(`Could not convert ${JSON.stringify(value)} to number.`, this.key);
				}
				case "formatted": return Formatted.fromString(valueToString(this.args[0].evaluate(ctx)));
				case "resolvedImage": return ResolvedImage.fromString(valueToString(this.args[0].evaluate(ctx)));
				case "projectionDefinition": {
					const input = this.args[0].evaluate(ctx);
					if (ProjectionDefinition.parse(input)) return input;
					throw new RuntimeError(`Could not parse projectionDefinition from value '${typeof input === "string" ? input : JSON.stringify(input)}'`, this.key);
				}
				default: return valueToString(this.args[0].evaluate(ctx));
			}
		}
		eachChild(fn) {
			this.args.forEach(fn);
		}
		outputDefined() {
			return this.args.every((arg) => arg.outputDefined());
		}
	};

	// src/expression/evaluation_context.ts
	const geometryTypes = [
		"Unknown",
		"Point",
		"LineString",
		"Polygon"
	];
	var EvaluationContext = class {
		constructor() {
			this.globals = null;
			this.feature = null;
			this.featureState = null;
			this.formattedSection = null;
			this._parseColorCache = /* @__PURE__ */ new Map();
			this.availableImages = null;
			this.canonical = null;
		}
		id() {
			return this.feature && "id" in this.feature ? this.feature.id : null;
		}
		geometryType() {
			return this.feature ? typeof this.feature.type === "number" ? geometryTypes[this.feature.type] : this.feature.type : null;
		}
		geometry() {
			return this.feature && "geometry" in this.feature ? this.feature.geometry : null;
		}
		canonicalID() {
			return this.canonical;
		}
		properties() {
			return this.feature && this.feature.properties || {};
		}
		parseColor(input) {
			let cached = this._parseColorCache.get(input);
			if (!cached) {
				cached = Color.parse(input);
				this._parseColorCache.set(input, cached);
			}
			return cached;
		}
	};

	// src/expression/parsing_context.ts
	/**
	* State associated parsing at a given point in an expression tree.
	* @private
	*/
	var ParsingContext = class ParsingContext {
		constructor(registry, isConstantFunc, path = [], expectedType, scope = new Scope(), errors = []) {
			this.registry = registry;
			this.path = path;
			this.key = path.map((part) => `[${part}]`).join("");
			this.scope = scope;
			this.errors = errors;
			this.expectedType = expectedType;
			this._isConstant = isConstantFunc;
		}
		/**
		* @param expr the JSON expression to parse
		* @param index the optional argument index if this expression is an argument of a parent expression that's being parsed
		* @param options
		* @param options.omitTypeAnnotations set true to omit inferred type annotations.  Caller beware: with this option set, the parsed expression's type will NOT satisfy `expectedType` if it would normally be wrapped in an inferred annotation.
		* @private
		*/
		parse(expr, index, expectedType, bindings, options = {}) {
			if (index != null) return this.concat(index, expectedType, bindings)._parse(expr, options);
			return this._parse(expr, options);
		}
		_parse(expr, options) {
			if (expr === null || typeof expr === "string" || typeof expr === "boolean" || typeof expr === "number") expr = ["literal", expr];
			const key = this.key;
			function annotate(parsed, type, typeAnnotation) {
				if (typeAnnotation === "assert") return new Assertion(type, [parsed], key);
				else if (typeAnnotation === "coerce") return new Coercion(type, [parsed], key);
				else return parsed;
			}
			if (Array.isArray(expr)) {
				if (expr.length === 0) return this.error("Expected an array with at least one element. If you wanted a literal array, use [\"literal\", []].");
				const op = expr[0];
				if (typeof op !== "string") {
					this.error(`Expression name must be a string, but found ${typeof op} instead. If you wanted a literal array, use ["literal", [...]].`, 0);
					return null;
				}
				const Expr = getOwn(this.registry, op);
				if (Expr) {
					let parsed = Expr.parse(expr, this);
					if (!parsed) return null;
					if (this.expectedType) {
						const expected = this.expectedType;
						const actual = parsed.type;
						if ((expected.kind === "string" || expected.kind === "number" || expected.kind === "boolean" || expected.kind === "object" || expected.kind === "array") && actual.kind === "value") parsed = annotate(parsed, expected, options.typeAnnotation || "assert");
						else if ("projectionDefinition" === expected.kind && [
							"string",
							"array",
							"value"
						].includes(actual.kind) || [
							"color",
							"formatted",
							"resolvedImage"
						].includes(expected.kind) && ["value", "string"].includes(actual.kind) || ["padding", "numberArray"].includes(expected.kind) && [
							"value",
							"number",
							"array"
						].includes(actual.kind) || "colorArray" === expected.kind && [
							"value",
							"string",
							"array"
						].includes(actual.kind) || "variableAnchorOffsetCollection" === expected.kind && ["value", "array"].includes(actual.kind)) parsed = annotate(parsed, expected, options.typeAnnotation || "coerce");
						else if (this.checkSubtype(expected, actual)) return null;
					}
					if (!(parsed instanceof Literal) && parsed.type.kind !== "resolvedImage" && this._isConstant(parsed)) {
						const ec = new EvaluationContext();
						try {
							parsed = new Literal(parsed.type, parsed.evaluate(ec));
						} catch (e) {
							this.error(e.message);
							return null;
						}
					}
					return parsed;
				}
				return this.error(`Unknown expression "${op}". If you wanted a literal array, use ["literal", [...]].`, 0);
			} else if (typeof expr === "undefined") return this.error("'undefined' value invalid. Use null instead.");
			else if (typeof expr === "object") return this.error("Bare objects invalid. Use [\"literal\", {...}] instead.");
			else return this.error(`Expected an array, but found ${typeof expr} instead.`);
		}
		/**
		* Returns a copy of this context suitable for parsing the subexpression at
		* index `index`, optionally appending to 'let' binding map.
		*
		* Note that `errors` property, intended for collecting errors while
		* parsing, is copied by reference rather than cloned.
		* @private
		*/
		concat(index, expectedType, bindings) {
			const path = typeof index === "number" ? this.path.concat(index) : this.path;
			const scope = bindings ? this.scope.concat(bindings) : this.scope;
			return new ParsingContext(this.registry, this._isConstant, path, expectedType || null, scope, this.errors);
		}
		/**
		* Push a parsing (or type checking) error into the `this.errors`
		* @param error The message
		* @param keys Optionally specify the source of the error at a child
		* of the current expression at `this.key`.
		* @private
		*/
		error(error, ...keys) {
			const key = `${this.key}${keys.map((k) => `[${k}]`).join("")}`;
			this.errors.push(new ExpressionParsingError(key, error));
		}
		/**
		* Returns null if `t` is a subtype of `expected`; otherwise returns an
		* error message and also pushes it to `this.errors`.
		* @param expected The expected type
		* @param t The actual type
		* @returns null if `t` is a subtype of `expected`; otherwise returns an error message
		*/
		checkSubtype(expected, t) {
			const error = checkSubtype(expected, t);
			if (error) this.error(error);
			return error;
		}
	};

	// src/expression/definitions/let.ts
	var Let = class Let {
		constructor(bindings, result) {
			this.type = result.type;
			this.bindings = [].concat(bindings);
			this.result = result;
		}
		evaluate(ctx) {
			return this.result.evaluate(ctx);
		}
		eachChild(fn) {
			for (const binding of this.bindings) fn(binding[1]);
			fn(this.result);
		}
		static parse(args, context) {
			if (args.length < 4) return context.error(`Expected at least 3 arguments, but found ${args.length - 1} instead.`);
			const bindings = [];
			for (let i = 1; i < args.length - 1; i += 2) {
				const name = args[i];
				if (typeof name !== "string") return context.error(`Expected string, but found ${typeof name} instead.`, i);
				if (/[^a-zA-Z0-9_]/.test(name)) return context.error("Variable names must contain only alphanumeric characters or '_'.", i);
				const value = context.parse(args[i + 1], i + 1);
				if (!value) return null;
				bindings.push([name, value]);
			}
			const result = context.parse(args[args.length - 1], args.length - 1, context.expectedType, bindings);
			if (!result) return null;
			return new Let(bindings, result);
		}
		outputDefined() {
			return this.result.outputDefined();
		}
	};

	// src/expression/definitions/var.ts
	var Var = class Var {
		constructor(name, boundExpression) {
			this.type = boundExpression.type;
			this.name = name;
			this.boundExpression = boundExpression;
		}
		static parse(args, context) {
			if (args.length !== 2 || typeof args[1] !== "string") return context.error("'var' expression requires exactly one string literal argument.");
			const name = args[1];
			if (!context.scope.has(name)) return context.error(`Unknown variable "${name}". Make sure "${name}" has been bound in an enclosing "let" expression before using it.`, 1);
			return new Var(name, context.scope.get(name));
		}
		evaluate(ctx) {
			return this.boundExpression.evaluate(ctx);
		}
		eachChild() {}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/at.ts
	var At = class At {
		constructor(type, index, input, key) {
			this.type = type;
			this.index = index;
			this.input = input;
			this.key = key;
		}
		static parse(args, context) {
			if (args.length !== 3) return context.error(`Expected 2 arguments, but found ${args.length - 1} instead.`);
			const index = context.parse(args[1], 1, NumberType);
			const input = context.parse(args[2], 2, array(context.expectedType || ValueType));
			if (!index || !input) return null;
			const t = input.type;
			return new At(t.itemType, index, input, context.key);
		}
		evaluate(ctx) {
			const index = this.index.evaluate(ctx);
			const array = this.input.evaluate(ctx);
			if (index < 0) throw new RuntimeError(`Array index out of bounds: ${index} < 0.`, this.key);
			if (index >= array.length) throw new RuntimeError(`Array index out of bounds: ${index} > ${array.length - 1}.`, this.key);
			if (index !== Math.floor(index)) throw new RuntimeError(`Array index must be an integer, but found ${index} instead.`, this.key);
			return array[index];
		}
		eachChild(fn) {
			fn(this.index);
			fn(this.input);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/in.ts
	var In = class In {
		constructor(needle, haystack, key) {
			this.needle = needle;
			this.haystack = haystack;
			this.key = key;
			this.type = BooleanType;
		}
		static parse(args, context) {
			if (args.length !== 3) return context.error(`Expected 2 arguments, but found ${args.length - 1} instead.`);
			const needle = context.parse(args[1], 1, ValueType);
			const haystack = context.parse(args[2], 2, ValueType);
			if (!needle || !haystack) return null;
			if (!isValidType(needle.type, [
				BooleanType,
				StringType,
				NumberType,
				NullType,
				ValueType
			])) return context.error(`Expected first argument to be of type boolean, string, number or null, but found ${typeToString(needle.type)} instead`);
			return new In(needle, haystack, context.key);
		}
		evaluate(ctx) {
			const needle = this.needle.evaluate(ctx);
			const haystack = this.haystack.evaluate(ctx);
			if (!haystack) return false;
			if (!isValidNativeType(needle, [
				"boolean",
				"string",
				"number",
				"null"
			])) throw new RuntimeError(`Expected first argument to be of type boolean, string, number or null, but found ${typeToString(typeOf(needle))} instead.`, this.key);
			if (!isValidNativeType(haystack, ["string", "array"])) throw new RuntimeError(`Expected second argument to be of type array or string, but found ${typeToString(typeOf(haystack))} instead.`, this.key);
			return haystack.indexOf(needle) >= 0;
		}
		eachChild(fn) {
			fn(this.needle);
			fn(this.haystack);
		}
		outputDefined() {
			return true;
		}
	};

	// src/expression/definitions/index_of.ts
	var IndexOf = class IndexOf {
		constructor(needle, haystack, key, fromIndex) {
			this.needle = needle;
			this.haystack = haystack;
			this.key = key;
			this.fromIndex = fromIndex;
			this.type = NumberType;
		}
		static parse(args, context) {
			if (args.length <= 2 || args.length >= 5) return context.error(`Expected 2 or 3 arguments, but found ${args.length - 1} instead.`);
			const needle = context.parse(args[1], 1, ValueType);
			const haystack = context.parse(args[2], 2, ValueType);
			if (!needle || !haystack) return null;
			if (!isValidType(needle.type, [
				BooleanType,
				StringType,
				NumberType,
				NullType,
				ValueType
			])) return context.error(`Expected first argument to be of type boolean, string, number or null, but found ${typeToString(needle.type)} instead`);
			if (args.length === 4) {
				const fromIndex = context.parse(args[3], 3, NumberType);
				if (!fromIndex) return null;
				return new IndexOf(needle, haystack, context.key, fromIndex);
			} else return new IndexOf(needle, haystack, context.key);
		}
		evaluate(ctx) {
			const needle = this.needle.evaluate(ctx);
			const haystack = this.haystack.evaluate(ctx);
			if (!isValidNativeType(needle, [
				"boolean",
				"string",
				"number",
				"null"
			])) throw new RuntimeError(`Expected first argument to be of type boolean, string, number or null, but found ${typeToString(typeOf(needle))} instead.`, this.key);
			let fromIndex;
			if (this.fromIndex) fromIndex = this.fromIndex.evaluate(ctx);
			if (isValidNativeType(haystack, ["string"])) {
				const rawIndex = haystack.indexOf(needle, fromIndex);
				if (rawIndex === -1) return -1;
				else return [...haystack.slice(0, rawIndex)].length;
			} else if (isValidNativeType(haystack, ["array"])) return haystack.indexOf(needle, fromIndex);
			else throw new RuntimeError(`Expected second argument to be of type array or string, but found ${typeToString(typeOf(haystack))} instead.`, this.key);
		}
		eachChild(fn) {
			fn(this.needle);
			fn(this.haystack);
			if (this.fromIndex) fn(this.fromIndex);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/match.ts
	var Match = class Match {
		constructor(inputType, outputType, input, cases, outputs, otherwise) {
			this.inputType = inputType;
			this.type = outputType;
			this.input = input;
			this.cases = cases;
			this.outputs = outputs;
			this.otherwise = otherwise;
		}
		static parse(args, context) {
			if (args.length < 5) return context.error(`Expected at least 4 arguments, but found only ${args.length - 1}.`);
			if (args.length % 2 !== 1) return context.error("Expected an even number of arguments.");
			let inputType;
			let outputType;
			if (context.expectedType && context.expectedType.kind !== "value") outputType = context.expectedType;
			const cases = {};
			const outputs = [];
			for (let i = 2; i < args.length - 1; i += 2) {
				let labels = args[i];
				const value = args[i + 1];
				if (!Array.isArray(labels)) labels = [labels];
				const labelContext = context.concat(i);
				if (labels.length === 0) return labelContext.error("Expected at least one branch label.");
				for (const label of labels) {
					if (typeof label !== "number" && typeof label !== "string") return labelContext.error("Branch labels must be numbers or strings.");
					else if (typeof label === "number" && Math.abs(label) > Number.MAX_SAFE_INTEGER) return labelContext.error(`Branch labels must be integers no larger than ${Number.MAX_SAFE_INTEGER}.`);
					else if (typeof label === "number" && Math.floor(label) !== label) return labelContext.error("Numeric branch labels must be integer values.");
					else if (!inputType) inputType = typeOf(label);
					else if (labelContext.checkSubtype(inputType, typeOf(label))) return null;
					if (typeof cases[String(label)] !== "undefined") return labelContext.error("Branch labels must be unique.");
					cases[String(label)] = outputs.length;
				}
				const result = context.parse(value, i, outputType);
				if (!result) return null;
				outputType = outputType || result.type;
				outputs.push(result);
			}
			const input = context.parse(args[1], 1, ValueType);
			if (!input) return null;
			const otherwise = context.parse(args[args.length - 1], args.length - 1, outputType);
			if (!otherwise) return null;
			if (input.type.kind !== "value" && context.concat(1).checkSubtype(inputType, input.type)) return null;
			return new Match(inputType, outputType, input, cases, outputs, otherwise);
		}
		evaluate(ctx) {
			const input = this.input.evaluate(ctx);
			return (typeOf(input) === this.inputType && this.outputs[this.cases[input]] || this.otherwise).evaluate(ctx);
		}
		eachChild(fn) {
			fn(this.input);
			this.outputs.forEach(fn);
			fn(this.otherwise);
		}
		outputDefined() {
			return this.outputs.every((out) => out.outputDefined()) && this.otherwise.outputDefined();
		}
	};

	// src/expression/definitions/case.ts
	var Case = class Case {
		constructor(type, branches, otherwise) {
			this.type = type;
			this.branches = branches;
			this.otherwise = otherwise;
		}
		static parse(args, context) {
			if (args.length < 4) return context.error(`Expected at least 3 arguments, but found only ${args.length - 1}.`);
			if (args.length % 2 !== 0) return context.error("Expected an odd number of arguments.");
			let outputType;
			if (context.expectedType && context.expectedType.kind !== "value") outputType = context.expectedType;
			const branches = [];
			for (let i = 1; i < args.length - 1; i += 2) {
				const test = context.parse(args[i], i, BooleanType);
				if (!test) return null;
				const result = context.parse(args[i + 1], i + 1, outputType);
				if (!result) return null;
				branches.push([test, result]);
				outputType = outputType || result.type;
			}
			const otherwise = context.parse(args[args.length - 1], args.length - 1, outputType);
			if (!otherwise) return null;
			if (!outputType) throw new Error("Can't infer output type");
			return new Case(outputType, branches, otherwise);
		}
		evaluate(ctx) {
			for (const [test, expression] of this.branches) if (test.evaluate(ctx)) return expression.evaluate(ctx);
			return this.otherwise.evaluate(ctx);
		}
		eachChild(fn) {
			for (const [test, expression] of this.branches) {
				fn(test);
				fn(expression);
			}
			fn(this.otherwise);
		}
		outputDefined() {
			return this.branches.every(([_, out]) => out.outputDefined()) && this.otherwise.outputDefined();
		}
	};

	// src/expression/definitions/slice.ts
	var Slice = class Slice {
		constructor(type, input, beginIndex, key, endIndex) {
			this.type = type;
			this.input = input;
			this.beginIndex = beginIndex;
			this.key = key;
			this.endIndex = endIndex;
		}
		static parse(args, context) {
			if (args.length <= 2 || args.length >= 5) return context.error(`Expected 2 or 3 arguments, but found ${args.length - 1} instead.`);
			const input = context.parse(args[1], 1, ValueType);
			const beginIndex = context.parse(args[2], 2, NumberType);
			if (!input || !beginIndex) return null;
			if (!isValidType(input.type, [
				array(ValueType),
				StringType,
				ValueType
			])) return context.error(`Expected first argument to be of type array or string, but found ${typeToString(input.type)} instead`);
			if (args.length === 4) {
				const endIndex = context.parse(args[3], 3, NumberType);
				if (!endIndex) return null;
				return new Slice(input.type, input, beginIndex, context.key, endIndex);
			} else return new Slice(input.type, input, beginIndex, context.key);
		}
		evaluate(ctx) {
			const input = this.input.evaluate(ctx);
			const beginIndex = this.beginIndex.evaluate(ctx);
			let endIndex;
			if (this.endIndex) endIndex = this.endIndex.evaluate(ctx);
			if (isValidNativeType(input, ["string"])) return [...input].slice(beginIndex, endIndex).join("");
			else if (isValidNativeType(input, ["array"])) return input.slice(beginIndex, endIndex);
			else throw new RuntimeError(`Expected first argument to be of type array or string, but found ${typeToString(typeOf(input))} instead.`, this.key);
		}
		eachChild(fn) {
			fn(this.input);
			fn(this.beginIndex);
			if (this.endIndex) fn(this.endIndex);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/stops.ts
	/**
	* Returns the index of the last stop <= input, or 0 if it doesn't exist.
	* @private
	*/
	function findStopLessThanOrEqualTo(stops, input, key) {
		const lastIndex = stops.length - 1;
		let lowerIndex = 0;
		let upperIndex = lastIndex;
		let currentIndex = 0;
		let currentValue, nextValue;
		while (lowerIndex <= upperIndex) {
			currentIndex = Math.floor((lowerIndex + upperIndex) / 2);
			currentValue = stops[currentIndex];
			nextValue = stops[currentIndex + 1];
			if (currentValue <= input) {
				if (currentIndex === lastIndex || input < nextValue) return currentIndex;
				lowerIndex = currentIndex + 1;
			} else if (currentValue > input) upperIndex = currentIndex - 1;
			else throw new RuntimeError("Input is not a number.", key);
		}
		return 0;
	}

	// src/expression/definitions/step.ts
	var Step = class Step {
		constructor(type, input, stops, key) {
			this.type = type;
			this.input = input;
			this.key = key;
			this.labels = [];
			this.outputs = [];
			for (const [label, expression] of stops) {
				this.labels.push(label);
				this.outputs.push(expression);
			}
		}
		static parse(args, context) {
			if (args.length - 1 < 4) return context.error(`Expected at least 4 arguments, but found only ${args.length - 1}.`);
			if ((args.length - 1) % 2 !== 0) return context.error("Expected an even number of arguments.");
			const input = context.parse(args[1], 1, NumberType);
			if (!input) return null;
			const stops = [];
			let outputType = null;
			if (context.expectedType && context.expectedType.kind !== "value") outputType = context.expectedType;
			for (let i = 1; i < args.length; i += 2) {
				const label = i === 1 ? -Infinity : args[i];
				const value = args[i + 1];
				const labelKey = i;
				const valueKey = i + 1;
				if (typeof label !== "number") return context.error("Input/output pairs for \"step\" expressions must be defined using literal numeric values (not computed expressions) for the input values.", labelKey);
				if (stops.length && stops[stops.length - 1][0] >= label) return context.error("Input/output pairs for \"step\" expressions must be arranged with input values in strictly ascending order.", labelKey);
				const parsed = context.parse(value, valueKey, outputType);
				if (!parsed) return null;
				outputType = outputType || parsed.type;
				stops.push([label, parsed]);
			}
			return new Step(outputType, input, stops, context.key);
		}
		evaluate(ctx) {
			const labels = this.labels;
			const outputs = this.outputs;
			if (labels.length === 1) return outputs[0].evaluate(ctx);
			const value = this.input.evaluate(ctx);
			if (value <= labels[0]) return outputs[0].evaluate(ctx);
			const stopCount = labels.length;
			if (value >= labels[stopCount - 1]) return outputs[stopCount - 1].evaluate(ctx);
			return outputs[findStopLessThanOrEqualTo(labels, value, this.key)].evaluate(ctx);
		}
		eachChild(fn) {
			fn(this.input);
			for (const expression of this.outputs) fn(expression);
		}
		outputDefined() {
			return this.outputs.every((out) => out.outputDefined());
		}
	};

	// node_modules/@mapbox/unitbezier/index.js
	function unitBezier(p1x, p1y, p2x, p2y) {
		const cx = 3 * p1x;
		const bx = 3 * (p2x - p1x) - cx;
		const ax = 1 - cx - bx;
		const cy = 3 * p1y;
		const by = 3 * (p2y - p1y) - cy;
		const ay = 1 - cy - by;
		return function solve(x, epsilon = 1e-6) {
			if (x <= 0) return 0;
			if (x >= 1) return 1;
			let t = x;
			for (let i = 0; i < 8; i++) {
				const x2 = ((ax * t + bx) * t + cx) * t - x;
				if (Math.abs(x2) < epsilon) return ((ay * t + by) * t + cy) * t;
				const d2 = (3 * ax * t + 2 * bx) * t + cx;
				if (Math.abs(d2) < 1e-6) break;
				t -= x2 / d2;
			}
			let t0 = 0;
			let t1 = 1;
			t = x;
			for (let i = 0; i < 20; i++) {
				const x2 = ((ax * t + bx) * t + cx) * t;
				if (Math.abs(x2 - x) < epsilon) break;
				if (x > x2) t0 = t;
				else t1 = t;
				t = (t0 + t1) * .5;
			}
			return ((ay * t + by) * t + cy) * t;
		};
	}

	// src/util/unbundle_jsonlint.ts
	/**
	* Checks whether a value is a boxed `Number`, `String` or `Boolean`, as created by jsonlint-lines-primitives.
	* `instanceof` on its own is not enough: given `{"__proto__": 1}` jsonlint creates an object that merely
	* inherits from a boxed primitive, on which e.g. `valueOf()` throws.
	* @param value - the value to check
	* @param constructor - the constructor of the boxed type to check for
	* @returns true if the value is a boxed primitive of the given type
	*/
	function isBoxed(value, constructor) {
		if (!(value instanceof constructor)) return false;
		try {
			constructor.prototype.valueOf.call(value);
			return true;
		} catch {
			return false;
		}
	}
	function unbundle(value) {
		if (isBoxed(value, Number) || isBoxed(value, String) || isBoxed(value, Boolean)) return value.valueOf();
		else return value;
	}
	function deepUnbundle(value) {
		if (Array.isArray(value)) return value.map(deepUnbundle);
		const unbundled = unbundle(value);
		if (unbundled instanceof Object) return Object.fromEntries(Object.entries(unbundled).map(([key, child]) => [key, deepUnbundle(child)]));
		return unbundled;
	}

	// src/util/to_display_string.ts
	/**
	* Formats an untrusted style value for use in an error message.
	*
	* Unlike `String(value)` or a template literal, this doesn't throw when the value is an object without
	* a usable `toString`, e.g. `{"toString": null}` or an object with a null prototype.
	* @param value - the value to format
	* @returns the string representation of primitives, JSON for everything else
	*/
	function toDisplayString(value) {
		const unbundled = unbundle(value);
		return typeof unbundled === "object" && unbundled !== null ? JSON.stringify(unbundled) : String(unbundled);
	}

	// src/expression/definitions/interpolate.ts
	var Interpolate = class Interpolate {
		constructor(type, operator, interpolation, input, stops, key) {
			this.type = type;
			this.operator = operator;
			this.interpolation = interpolation;
			this.input = input;
			this.key = key;
			this.labels = [];
			this.outputs = [];
			for (const [label, expression] of stops) {
				this.labels.push(label);
				this.outputs.push(expression);
			}
		}
		static interpolationFactor(interpolation, input, lower, upper) {
			let t = 0;
			if (interpolation.name === "exponential") t = exponentialInterpolation(input, interpolation.base, lower, upper);
			else if (interpolation.name === "linear") t = exponentialInterpolation(input, 1, lower, upper);
			else if (interpolation.name === "cubic-bezier") {
				const c = interpolation.controlPoints;
				t = unitBezier(c[0], c[1], c[2], c[3])(exponentialInterpolation(input, 1, lower, upper));
			}
			return t;
		}
		static parse(args, context) {
			let [operator, interpolation, input, ...rest] = args;
			if (!Array.isArray(interpolation) || interpolation.length === 0) return context.error("Expected an interpolation type expression.", 1);
			if (interpolation[0] === "linear") interpolation = { name: "linear" };
			else if (interpolation[0] === "exponential") {
				const base = interpolation[1];
				if (typeof base !== "number") return context.error("Exponential interpolation requires a numeric base.", 1, 1);
				interpolation = {
					name: "exponential",
					base
				};
			} else if (interpolation[0] === "cubic-bezier") {
				const controlPoints = interpolation.slice(1);
				if (controlPoints.length !== 4 || controlPoints.some((t) => typeof t !== "number" || t < 0 || t > 1)) return context.error("Cubic bezier interpolation requires four numeric arguments with values between 0 and 1.", 1);
				interpolation = {
					name: "cubic-bezier",
					controlPoints
				};
			} else return context.error(`Unknown interpolation type ${toDisplayString(interpolation[0])}`, 1, 0);
			if (args.length - 1 < 4) return context.error(`Expected at least 4 arguments, but found only ${args.length - 1}.`);
			if ((args.length - 1) % 2 !== 0) return context.error("Expected an even number of arguments.");
			input = context.parse(input, 2, NumberType);
			if (!input) return null;
			const stops = [];
			let outputType = null;
			if ((operator === "interpolate-hcl" || operator === "interpolate-lab" || operator === "interpolate-oklch" || operator === "interpolate-oklab") && context.expectedType != ColorArrayType) outputType = ColorType;
			else if (context.expectedType && context.expectedType.kind !== "value") outputType = context.expectedType;
			for (let i = 0; i < rest.length; i += 2) {
				const label = rest[i];
				const value = rest[i + 1];
				const labelKey = i + 3;
				const valueKey = i + 4;
				if (typeof label !== "number") return context.error("Input/output pairs for \"interpolate\" expressions must be defined using literal numeric values (not computed expressions) for the input values.", labelKey);
				if (stops.length && stops[stops.length - 1][0] >= label) return context.error("Input/output pairs for \"interpolate\" expressions must be arranged with input values in strictly ascending order.", labelKey);
				const parsed = context.parse(value, valueKey, outputType);
				if (!parsed) return null;
				outputType = outputType || parsed.type;
				stops.push([label, parsed]);
			}
			if (!verifyType(outputType, NumberType) && !verifyType(outputType, ProjectionDefinitionType) && !verifyType(outputType, ColorType) && !verifyType(outputType, PaddingType) && !verifyType(outputType, NumberArrayType) && !verifyType(outputType, ColorArrayType) && !verifyType(outputType, VariableAnchorOffsetCollectionType) && !verifyType(outputType, array(NumberType))) return context.error(`Type ${typeToString(outputType)} is not interpolatable.`);
			return new Interpolate(outputType, operator, interpolation, input, stops, context.key);
		}
		evaluate(ctx) {
			const labels = this.labels;
			const outputs = this.outputs;
			if (labels.length === 1) return outputs[0].evaluate(ctx);
			const value = this.input.evaluate(ctx);
			if (value <= labels[0]) return outputs[0].evaluate(ctx);
			const stopCount = labels.length;
			if (value >= labels[stopCount - 1]) return outputs[stopCount - 1].evaluate(ctx);
			const index = findStopLessThanOrEqualTo(labels, value, this.key);
			const lower = labels[index];
			const upper = labels[index + 1];
			const t = Interpolate.interpolationFactor(this.interpolation, value, lower, upper);
			const outputLower = outputs[index].evaluate(ctx);
			const outputUpper = outputs[index + 1].evaluate(ctx);
			switch (this.operator) {
				case "interpolate": switch (this.type.kind) {
					case "number": return interpolateNumber(outputLower, outputUpper, t);
					case "color": return Color.interpolate(outputLower, outputUpper, t);
					case "padding": return Padding.interpolate(outputLower, outputUpper, t);
					case "colorArray": return ColorArray.interpolate(outputLower, outputUpper, t);
					case "numberArray": return NumberArray.interpolate(outputLower, outputUpper, t);
					case "variableAnchorOffsetCollection": return VariableAnchorOffsetCollection.interpolate(outputLower, outputUpper, t, this.key);
					case "array": return interpolateArray(outputLower, outputUpper, t);
					case "projectionDefinition": return ProjectionDefinition.interpolate(outputLower, outputUpper, t);
				}
				case "interpolate-hcl": switch (this.type.kind) {
					case "color": return Color.interpolate(outputLower, outputUpper, t, "hcl");
					case "colorArray": return ColorArray.interpolate(outputLower, outputUpper, t, "hcl");
				}
				case "interpolate-lab": switch (this.type.kind) {
					case "color": return Color.interpolate(outputLower, outputUpper, t, "lab");
					case "colorArray": return ColorArray.interpolate(outputLower, outputUpper, t, "lab");
				}
				case "interpolate-oklch": switch (this.type.kind) {
					case "color": return Color.interpolate(outputLower, outputUpper, t, "oklch");
					case "colorArray": return ColorArray.interpolate(outputLower, outputUpper, t, "oklch");
				}
				case "interpolate-oklab": switch (this.type.kind) {
					case "color": return Color.interpolate(outputLower, outputUpper, t, "oklab");
					case "colorArray": return ColorArray.interpolate(outputLower, outputUpper, t, "oklab");
				}
			}
		}
		eachChild(fn) {
			fn(this.input);
			for (const expression of this.outputs) fn(expression);
		}
		outputDefined() {
			return this.outputs.every((out) => out.outputDefined());
		}
	};
	/**
	* Returns a ratio that can be used to interpolate between exponential function
	* stops.
	* How it works: Two consecutive stop values define a (scaled and shifted) exponential function `f(x) = a * base^x + b`, where `base` is the user-specified base,
	* and `a` and `b` are constants affording sufficient degrees of freedom to fit
	* the function to the given stops.
	*
	* Here's a bit of algebra that lets us compute `f(x)` directly from the stop
	* values without explicitly solving for `a` and `b`:
	*
	* First stop value: `f(x0) = y0 = a * base^x0 + b`
	* Second stop value: `f(x1) = y1 = a * base^x1 + b`
	* => `y1 - y0 = a(base^x1 - base^x0)`
	* => `a = (y1 - y0)/(base^x1 - base^x0)`
	*
	* Desired value: `f(x) = y = a * base^x + b`
	* => `f(x) = y0 + a * (base^x - base^x0)`
	*
	* From the above, we can replace the `a` in `a * (base^x - base^x0)` and do a
	* little algebra:
	* ```
	* a * (base^x - base^x0) = (y1 - y0)/(base^x1 - base^x0) * (base^x - base^x0)
	*                     = (y1 - y0) * (base^x - base^x0) / (base^x1 - base^x0)
	* ```
	*
	* If we let `(base^x - base^x0) / (base^x1 base^x0)`, then we have
	* `f(x) = y0 + (y1 - y0) * ratio`.  In other words, `ratio` may be treated as
	* an interpolation factor between the two stops' output values.
	*
	* (Note: a slightly different form for `ratio`,
	* `(base^(x-x0) - 1) / (base^(x1-x0) - 1) `, is equivalent, but requires fewer
	* expensive `Math.pow()` operations.)
	*
	* @private
	*/
	function exponentialInterpolation(input, base, lowerValue, upperValue) {
		const difference = upperValue - lowerValue;
		const progress = input - lowerValue;
		if (difference === 0) return 0;
		else if (base === 1) return progress / difference;
		else return (Math.pow(base, progress) - 1) / (Math.pow(base, difference) - 1);
	}
	const interpolateFactory = {
		color: Color.interpolate,
		number: interpolateNumber,
		padding: Padding.interpolate,
		numberArray: NumberArray.interpolate,
		colorArray: ColorArray.interpolate,
		variableAnchorOffsetCollection: VariableAnchorOffsetCollection.interpolate,
		array: interpolateArray
	};

	// src/expression/definitions/coalesce.ts
	var Coalesce = class Coalesce {
		constructor(type, args) {
			this.type = type;
			this.args = args;
		}
		static parse(args, context) {
			if (args.length < 2) return context.error("Expected at least one argument.");
			let outputType = null;
			const expectedType = context.expectedType;
			if (expectedType && expectedType.kind !== "value") outputType = expectedType;
			const parsedArgs = [];
			for (const arg of args.slice(1)) {
				const parsed = context.parse(arg, 1 + parsedArgs.length, outputType, void 0, { typeAnnotation: "omit" });
				if (!parsed) return null;
				outputType = outputType || parsed.type;
				parsedArgs.push(parsed);
			}
			if (!outputType) throw new Error("No output type");
			return expectedType && parsedArgs.some((arg) => checkSubtype(expectedType, arg.type)) ? new Coalesce(ValueType, parsedArgs) : new Coalesce(outputType, parsedArgs);
		}
		evaluate(ctx) {
			let result = null;
			let argCount = 0;
			let requestedImageName;
			for (const arg of this.args) {
				argCount++;
				result = arg.evaluate(ctx);
				if (result && result instanceof ResolvedImage && !result.available) {
					if (!requestedImageName) requestedImageName = result.name;
					result = null;
					if (argCount === this.args.length) result = requestedImageName;
				}
				if (result !== null) break;
			}
			return result;
		}
		eachChild(fn) {
			this.args.forEach(fn);
		}
		outputDefined() {
			return this.args.every((arg) => arg.outputDefined());
		}
	};

	// src/expression/definitions/comparison.ts
	function isComparableType(op, type) {
		if (op === "==" || op === "!=") return type.kind === "boolean" || type.kind === "string" || type.kind === "number" || type.kind === "null" || type.kind === "value";
		else return type.kind === "string" || type.kind === "number" || type.kind === "value";
	}
	function eq(ctx, a, b) {
		return a === b;
	}
	function neq(ctx, a, b) {
		return a !== b;
	}
	function lt(ctx, a, b) {
		return a < b;
	}
	function gt(ctx, a, b) {
		return a > b;
	}
	function lteq(ctx, a, b) {
		return a <= b;
	}
	function gteq(ctx, a, b) {
		return a >= b;
	}
	function eqCollate(ctx, a, b, c) {
		return c.compare(a, b) === 0;
	}
	function neqCollate(ctx, a, b, c) {
		return !eqCollate(ctx, a, b, c);
	}
	function ltCollate(ctx, a, b, c) {
		return c.compare(a, b) < 0;
	}
	function gtCollate(ctx, a, b, c) {
		return c.compare(a, b) > 0;
	}
	function lteqCollate(ctx, a, b, c) {
		return c.compare(a, b) <= 0;
	}
	function gteqCollate(ctx, a, b, c) {
		return c.compare(a, b) >= 0;
	}
	/**
	* Special form for comparison operators, implementing the signatures:
	* - (T, T, ?Collator) => boolean
	* - (T, value, ?Collator) => boolean
	* - (value, T, ?Collator) => boolean
	*
	* For inequalities, T must be either value, string, or number. For ==/!=, it
	* can also be boolean or null.
	*
	* Equality semantics are equivalent to Javascript's strict equality (===/!==)
	* -- i.e., when the arguments' types don't match, == evaluates to false, != to
	* true.
	*
	* When types don't match in an ordering comparison, a runtime error is thrown.
	*
	* @private
	*/
	function makeComparison(op, compareBasic, compareWithCollator) {
		const isOrderComparison = op !== "==" && op !== "!=";
		return class Comparison {
			constructor(lhs, rhs, key, collator) {
				this.lhs = lhs;
				this.rhs = rhs;
				this.key = key;
				this.collator = collator;
				this.type = BooleanType;
				this.hasUntypedArgument = lhs.type.kind === "value" || rhs.type.kind === "value";
			}
			static parse(args, context) {
				if (args.length !== 3 && args.length !== 4) return context.error("Expected two or three arguments.");
				const op = args[0];
				let lhs = context.parse(args[1], 1, ValueType);
				if (!lhs) return null;
				if (!isComparableType(op, lhs.type)) return context.concat(1).error(`"${op}" comparisons are not supported for type '${typeToString(lhs.type)}'.`);
				let rhs = context.parse(args[2], 2, ValueType);
				if (!rhs) return null;
				if (!isComparableType(op, rhs.type)) return context.concat(2).error(`"${op}" comparisons are not supported for type '${typeToString(rhs.type)}'.`);
				if (lhs.type.kind !== rhs.type.kind && lhs.type.kind !== "value" && rhs.type.kind !== "value") return context.error(`Cannot compare types '${typeToString(lhs.type)}' and '${typeToString(rhs.type)}'.`);
				if (isOrderComparison) {
					if (lhs.type.kind === "value" && rhs.type.kind !== "value") lhs = new Assertion(rhs.type, [lhs], context.key);
					else if (lhs.type.kind !== "value" && rhs.type.kind === "value") rhs = new Assertion(lhs.type, [rhs], context.key);
				}
				let collator = null;
				if (args.length === 4) {
					if (lhs.type.kind !== "string" && rhs.type.kind !== "string" && lhs.type.kind !== "value" && rhs.type.kind !== "value") return context.error("Cannot use collator to compare non-string types.");
					collator = context.parse(args[3], 3, CollatorType);
					if (!collator) return null;
				}
				return new Comparison(lhs, rhs, context.key, collator);
			}
			evaluate(ctx) {
				const lhs = this.lhs.evaluate(ctx);
				const rhs = this.rhs.evaluate(ctx);
				if (isOrderComparison && this.hasUntypedArgument) {
					const lt = typeOf(lhs);
					const rt = typeOf(rhs);
					if (lt.kind !== rt.kind || !(lt.kind === "string" || lt.kind === "number")) throw new RuntimeError(`Expected arguments for "${op}" to be (string, string) or (number, number), but found (${lt.kind}, ${rt.kind}) instead.`, this.key);
				}
				if (this.collator && !isOrderComparison && this.hasUntypedArgument) {
					const lt = typeOf(lhs);
					const rt = typeOf(rhs);
					if (lt.kind !== "string" || rt.kind !== "string") return compareBasic(ctx, lhs, rhs);
				}
				return this.collator ? compareWithCollator(ctx, lhs, rhs, this.collator.evaluate(ctx)) : compareBasic(ctx, lhs, rhs);
			}
			eachChild(fn) {
				fn(this.lhs);
				fn(this.rhs);
				if (this.collator) fn(this.collator);
			}
			outputDefined() {
				return true;
			}
		};
	}
	const Equals = makeComparison("==", eq, eqCollate);
	const NotEquals = makeComparison("!=", neq, neqCollate);
	const LessThan = makeComparison("<", lt, ltCollate);
	const GreaterThan = makeComparison(">", gt, gtCollate);
	const LessThanOrEqual = makeComparison("<=", lteq, lteqCollate);
	const GreaterThanOrEqual = makeComparison(">=", gteq, gteqCollate);

	// src/expression/definitions/collator.ts
	var CollatorExpression = class CollatorExpression {
		constructor(caseSensitive, diacriticSensitive, locale) {
			this.type = CollatorType;
			this.locale = locale;
			this.caseSensitive = caseSensitive;
			this.diacriticSensitive = diacriticSensitive;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error("Expected one argument.");
			const options = args[1];
			if (typeof options !== "object" || options === null || Array.isArray(options)) return context.error("Collator options argument must be an object.");
			const caseSensitive = context.parse(options["case-sensitive"] === void 0 ? false : options["case-sensitive"], 1, BooleanType);
			if (!caseSensitive) return null;
			const diacriticSensitive = context.parse(options["diacritic-sensitive"] === void 0 ? false : options["diacritic-sensitive"], 1, BooleanType);
			if (!diacriticSensitive) return null;
			let locale = null;
			if (options["locale"]) {
				locale = context.parse(options["locale"], 1, StringType);
				if (!locale) return null;
			}
			return new CollatorExpression(caseSensitive, diacriticSensitive, locale);
		}
		evaluate(ctx) {
			return new Collator(this.caseSensitive.evaluate(ctx), this.diacriticSensitive.evaluate(ctx), this.locale ? this.locale.evaluate(ctx) : null);
		}
		eachChild(fn) {
			fn(this.caseSensitive);
			fn(this.diacriticSensitive);
			if (this.locale) fn(this.locale);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/number_format.ts
	var NumberFormat = class NumberFormat {
		constructor(number, locale, currency, unit, minFractionDigits, maxFractionDigits) {
			this.type = StringType;
			this.number = number;
			this.locale = locale;
			this.currency = currency;
			this.unit = unit;
			this.minFractionDigits = minFractionDigits;
			this.maxFractionDigits = maxFractionDigits;
		}
		static parse(args, context) {
			if (args.length !== 3) return context.error("Expected two arguments.");
			const number = context.parse(args[1], 1, NumberType);
			if (!number) return null;
			const options = args[2];
			if (typeof options !== "object" || options === null || Array.isArray(options)) return context.error("NumberFormat options argument must be an object.");
			let locale = null;
			if (options["locale"]) {
				locale = context.parse(options["locale"], 1, StringType);
				if (!locale) return null;
			}
			let currency = null;
			if (options["currency"]) {
				currency = context.parse(options["currency"], 1, StringType);
				if (!currency) return null;
			}
			let unit = null;
			if (options["unit"]) {
				unit = context.parse(options["unit"], 1, StringType);
				if (!unit) return null;
			}
			if (currency && unit) return context.error("NumberFormat options `currency` and `unit` are mutually exclusive");
			let minFractionDigits = null;
			if (options["min-fraction-digits"] != null) {
				minFractionDigits = context.parse(options["min-fraction-digits"], 1, NumberType);
				if (!minFractionDigits) return null;
			}
			let maxFractionDigits = null;
			if (options["max-fraction-digits"] != null) {
				maxFractionDigits = context.parse(options["max-fraction-digits"], 1, NumberType);
				if (!maxFractionDigits) return null;
			}
			return new NumberFormat(number, locale, currency, unit, minFractionDigits, maxFractionDigits);
		}
		evaluate(ctx) {
			return new Intl.NumberFormat(this.locale ? this.locale.evaluate(ctx) : [], {
				style: this.currency ? "currency" : this.unit ? "unit" : "decimal",
				currency: this.currency ? this.currency.evaluate(ctx) : void 0,
				unit: this.unit ? this.unit.evaluate(ctx) : void 0,
				minimumFractionDigits: this.minFractionDigits ? this.minFractionDigits.evaluate(ctx) : void 0,
				maximumFractionDigits: this.maxFractionDigits ? this.maxFractionDigits.evaluate(ctx) : void 0
			}).format(this.number.evaluate(ctx));
		}
		eachChild(fn) {
			fn(this.number);
			if (this.locale) fn(this.locale);
			if (this.currency) fn(this.currency);
			if (this.unit) fn(this.unit);
			if (this.minFractionDigits) fn(this.minFractionDigits);
			if (this.maxFractionDigits) fn(this.maxFractionDigits);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/format.ts
	var FormatExpression = class FormatExpression {
		constructor(sections) {
			this.type = FormattedType;
			this.sections = sections;
		}
		static parse(args, context) {
			if (args.length < 2) return context.error("Expected at least one argument.");
			const firstArg = args[1];
			if (!Array.isArray(firstArg) && typeof firstArg === "object") return context.error("First argument must be an image or text section.");
			const sections = [];
			let nextTokenMayBeObject = false;
			for (let i = 1; i <= args.length - 1; ++i) {
				const arg = args[i];
				if (nextTokenMayBeObject && typeof arg === "object" && arg !== null && !Array.isArray(arg)) {
					nextTokenMayBeObject = false;
					let scale = null;
					if (arg["font-scale"]) {
						scale = context.parse(arg["font-scale"], 1, NumberType);
						if (!scale) return null;
					}
					let font = null;
					if (arg["text-font"]) {
						font = context.parse(arg["text-font"], 1, array(StringType));
						if (!font) return null;
					}
					let textColor = null;
					if (arg["text-color"]) {
						textColor = context.parse(arg["text-color"], 1, ColorType);
						if (!textColor) return null;
					}
					let verticalAlign = null;
					if (arg["vertical-align"]) {
						if (typeof arg["vertical-align"] === "string" && !VERTICAL_ALIGN_OPTIONS.includes(arg["vertical-align"])) return context.error(`'vertical-align' must be one of: 'bottom', 'center', 'top' but found '${arg["vertical-align"]}' instead.`);
						verticalAlign = context.parse(arg["vertical-align"], 1, StringType);
						if (!verticalAlign) return null;
					}
					const lastExpression = sections[sections.length - 1];
					lastExpression.scale = scale;
					lastExpression.font = font;
					lastExpression.textColor = textColor;
					lastExpression.verticalAlign = verticalAlign;
				} else {
					const content = context.parse(args[i], 1, ValueType);
					if (!content) return null;
					const kind = content.type.kind;
					if (kind !== "string" && kind !== "value" && kind !== "null" && kind !== "resolvedImage") return context.error("Formatted text type must be 'string', 'value', 'image' or 'null'.");
					nextTokenMayBeObject = true;
					sections.push({
						content,
						scale: null,
						font: null,
						textColor: null,
						verticalAlign: null
					});
				}
			}
			return new FormatExpression(sections);
		}
		evaluate(ctx) {
			const evaluateSection = (section) => {
				const evaluatedContent = section.content.evaluate(ctx);
				if (typeOf(evaluatedContent) === ResolvedImageType) return new FormattedSection("", evaluatedContent, null, null, null, section.verticalAlign ? section.verticalAlign.evaluate(ctx) : null);
				return new FormattedSection(valueToString(evaluatedContent), null, section.scale ? section.scale.evaluate(ctx) : null, section.font ? section.font.evaluate(ctx).join(",") : null, section.textColor ? section.textColor.evaluate(ctx) : null, section.verticalAlign ? section.verticalAlign.evaluate(ctx) : null);
			};
			return new Formatted(this.sections.map(evaluateSection));
		}
		eachChild(fn) {
			for (const section of this.sections) {
				fn(section.content);
				if (section.scale) fn(section.scale);
				if (section.font) fn(section.font);
				if (section.textColor) fn(section.textColor);
				if (section.verticalAlign) fn(section.verticalAlign);
			}
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/image.ts
	var ImageExpression = class ImageExpression {
		constructor(input) {
			this.type = ResolvedImageType;
			this.input = input;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error("Expected two arguments.");
			const name = context.parse(args[1], 1, StringType);
			if (!name) return context.error("No image name provided.");
			return new ImageExpression(name);
		}
		evaluate(ctx) {
			const evaluatedImageName = this.input.evaluate(ctx);
			const value = ResolvedImage.fromString(evaluatedImageName);
			if (value && ctx.availableImages) value.available = ctx.availableImages.indexOf(evaluatedImageName) > -1;
			return value;
		}
		eachChild(fn) {
			fn(this.input);
		}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/length.ts
	var Length = class Length {
		constructor(input, key) {
			this.input = input;
			this.key = key;
			this.type = NumberType;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`Expected 1 argument, but found ${args.length - 1} instead.`);
			const input = context.parse(args[1], 1);
			if (!input) return null;
			if (input.type.kind !== "array" && input.type.kind !== "string" && input.type.kind !== "value") return context.error(`Expected argument of type string or array, but found ${typeToString(input.type)} instead.`);
			return new Length(input, context.key);
		}
		evaluate(ctx) {
			const input = this.input.evaluate(ctx);
			if (typeof input === "string") return [...input].length;
			else if (Array.isArray(input)) return input.length;
			else throw new RuntimeError(`Expected value to be of type string or array, but found ${typeToString(typeOf(input))} instead.`, this.key);
		}
		eachChild(fn) {
			fn(this.input);
		}
		outputDefined() {
			return false;
		}
	};

	// src/util/geojson.ts
	/**
	* How deep positions are nested in the `coordinates` of each geometry type.
	*/
	const COORDINATES_DEPTH = {
		Point: 0,
		MultiPoint: 1,
		LineString: 1,
		MultiLineString: 2,
		Polygon: 2,
		MultiPolygon: 3
	};
	function areValidCoordinates(coordinates, depth) {
		if (!Array.isArray(coordinates)) return false;
		if (depth === 0) return coordinates.length >= 2 && coordinates.every((c) => typeof c === "number");
		return coordinates.every((c) => areValidCoordinates(c, depth - 1));
	}
	/**
	* Checks that an untrusted value is a geometry whose `coordinates` have the structure its `type` requires.
	* @param geometry - the value to check
	* @returns true if the value is a well-formed geometry. Geometry collections are not supported.
	*/
	function isSimpleGeometry(geometry) {
		if (typeof geometry !== "object" || geometry === null) return false;
		const { type, coordinates } = geometry;
		return typeof type === "string" && Object.keys(COORDINATES_DEPTH).includes(type) && areValidCoordinates(coordinates, COORDINATES_DEPTH[type]);
	}
	/**
	* Extracts the geometries of an untrusted value that is expected to be GeoJSON.
	* Unlocated features (having a `null` geometry) and geometry collections are skipped.
	* @param geojson - the value to extract geometries from
	* @returns the geometries, or null if the value isn't well-formed GeoJSON
	*/
	function getSimpleGeometries(geojson) {
		if (typeof geojson !== "object" || geojson === null) return null;
		const { type, geometry, features } = geojson;
		let candidates;
		if (type === "FeatureCollection") {
			if (!Array.isArray(features)) return null;
			candidates = [];
			for (const feature of features) {
				if (typeof feature !== "object" || feature === null) return null;
				if (feature.geometry !== null) candidates.push(feature.geometry);
			}
		} else if (type === "Feature") candidates = [geometry];
		else return isSimpleGeometry(geojson) ? [geojson] : null;
		const geometries = [];
		for (const candidate of candidates) if (isSimpleGeometry(candidate)) geometries.push(candidate);
		else if (candidate?.type !== "GeometryCollection") return null;
		return geometries;
	}

	// src/util/geometry_util.ts
	const EXTENT = 8192;
	function getTileCoordinates(p, canonical) {
		const x = mercatorXfromLng(p[0]);
		const y = mercatorYfromLat(p[1]);
		const tilesAtZoom = Math.pow(2, canonical.z);
		return [Math.round(x * tilesAtZoom * EXTENT), Math.round(y * tilesAtZoom * EXTENT)];
	}
	function getLngLatFromTileCoord(coord, canonical) {
		const tilesAtZoom = Math.pow(2, canonical.z);
		const x = (coord[0] / EXTENT + canonical.x) / tilesAtZoom;
		const y = (coord[1] / EXTENT + canonical.y) / tilesAtZoom;
		return [lngFromMercatorXfromLng(x), latFromMercatorY(y)];
	}
	function mercatorXfromLng(lng) {
		return (180 + lng) / 360;
	}
	function lngFromMercatorXfromLng(mercatorX) {
		return mercatorX * 360 - 180;
	}
	function mercatorYfromLat(lat) {
		return (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
	}
	function latFromMercatorY(mercatorY) {
		return 360 / Math.PI * Math.atan(Math.exp((180 - mercatorY * 360) * Math.PI / 180)) - 90;
	}
	function updateBBox(bbox, coord) {
		bbox[0] = Math.min(bbox[0], coord[0]);
		bbox[1] = Math.min(bbox[1], coord[1]);
		bbox[2] = Math.max(bbox[2], coord[0]);
		bbox[3] = Math.max(bbox[3], coord[1]);
	}
	function boxWithinBox(bbox1, bbox2) {
		if (bbox1[0] <= bbox2[0]) return false;
		if (bbox1[2] >= bbox2[2]) return false;
		if (bbox1[1] <= bbox2[1]) return false;
		if (bbox1[3] >= bbox2[3]) return false;
		return true;
	}
	function rayIntersect(p, p1, p2) {
		return p1[1] > p[1] !== p2[1] > p[1] && p[0] < (p2[0] - p1[0]) * (p[1] - p1[1]) / (p2[1] - p1[1]) + p1[0];
	}
	function pointOnBoundary(p, p1, p2) {
		const x1 = p[0] - p1[0];
		const y1 = p[1] - p1[1];
		const x2 = p[0] - p2[0];
		const y2 = p[1] - p2[1];
		return x1 * y2 - x2 * y1 === 0 && x1 * x2 <= 0 && y1 * y2 <= 0;
	}
	function segmentIntersectSegment(a, b, c, d) {
		const vectorP = [b[0] - a[0], b[1] - a[1]];
		if (perp([d[0] - c[0], d[1] - c[1]], vectorP) === 0) return false;
		if (twoSided(a, b, c, d) && twoSided(c, d, a, b)) return true;
		return false;
	}
	function lineIntersectPolygon(p1, p2, polygon) {
		for (const ring of polygon) for (let j = 0; j < ring.length - 1; ++j) if (segmentIntersectSegment(p1, p2, ring[j], ring[j + 1])) return true;
		return false;
	}
	function pointWithinPolygon(point, rings, trueIfOnBoundary = false) {
		let inside = false;
		for (const ring of rings) for (let j = 0; j < ring.length - 1; j++) {
			if (pointOnBoundary(point, ring[j], ring[j + 1])) return trueIfOnBoundary;
			if (rayIntersect(point, ring[j], ring[j + 1])) inside = !inside;
		}
		return inside;
	}
	function pointWithinPolygons(point, polygons) {
		for (const polygon of polygons) if (pointWithinPolygon(point, polygon)) return true;
		return false;
	}
	function lineStringWithinPolygon(line, polygon) {
		for (const point of line) if (!pointWithinPolygon(point, polygon)) return false;
		for (let i = 0; i < line.length - 1; ++i) if (lineIntersectPolygon(line[i], line[i + 1], polygon)) return false;
		return true;
	}
	function lineStringWithinPolygons(line, polygons) {
		for (const polygon of polygons) if (lineStringWithinPolygon(line, polygon)) return true;
		return false;
	}
	function perp(v1, v2) {
		return v1[0] * v2[1] - v1[1] * v2[0];
	}
	function twoSided(p1, p2, q1, q2) {
		const x1 = p1[0] - q1[0];
		const y1 = p1[1] - q1[1];
		const x2 = p2[0] - q1[0];
		const y2 = p2[1] - q1[1];
		const x3 = q2[0] - q1[0];
		const y3 = q2[1] - q1[1];
		const det1 = x1 * y3 - x3 * y1;
		const det2 = x2 * y3 - x3 * y2;
		if (det1 > 0 && det2 < 0 || det1 < 0 && det2 > 0) return true;
		return false;
	}

	// src/expression/definitions/within.ts
	function getTilePolygon(coordinates, bbox, canonical) {
		const polygon = [];
		for (let i = 0; i < coordinates.length; i++) {
			const ring = [];
			for (let j = 0; j < coordinates[i].length; j++) {
				const coord = getTileCoordinates(coordinates[i][j], canonical);
				updateBBox(bbox, coord);
				ring.push(coord);
			}
			polygon.push(ring);
		}
		return polygon;
	}
	function getTilePolygons(coordinates, bbox, canonical) {
		const polygons = [];
		for (let i = 0; i < coordinates.length; i++) {
			const polygon = getTilePolygon(coordinates[i], bbox, canonical);
			polygons.push(polygon);
		}
		return polygons;
	}
	function updatePoint(p, bbox, polyBBox, worldSize) {
		if (p[0] < polyBBox[0] || p[0] > polyBBox[2]) {
			const halfWorldSize = worldSize * .5;
			let shift = p[0] - polyBBox[0] > halfWorldSize ? -worldSize : polyBBox[0] - p[0] > halfWorldSize ? worldSize : 0;
			if (shift === 0) shift = p[0] - polyBBox[2] > halfWorldSize ? -worldSize : polyBBox[2] - p[0] > halfWorldSize ? worldSize : 0;
			p[0] += shift;
		}
		updateBBox(bbox, p);
	}
	function resetBBox(bbox) {
		bbox[0] = bbox[1] = 1e400;
		bbox[2] = bbox[3] = -Infinity;
	}
	function getTilePoints(geometry, pointBBox, polyBBox, canonical) {
		const worldSize = Math.pow(2, canonical.z) * EXTENT;
		const shifts = [canonical.x * EXTENT, canonical.y * EXTENT];
		const tilePoints = [];
		for (const points of geometry) for (const point of points) {
			const p = [point.x + shifts[0], point.y + shifts[1]];
			updatePoint(p, pointBBox, polyBBox, worldSize);
			tilePoints.push(p);
		}
		return tilePoints;
	}
	function getTileLines(geometry, lineBBox, polyBBox, canonical) {
		const worldSize = Math.pow(2, canonical.z) * EXTENT;
		const shifts = [canonical.x * EXTENT, canonical.y * EXTENT];
		const tileLines = [];
		for (const line of geometry) {
			const tileLine = [];
			for (const point of line) {
				const p = [point.x + shifts[0], point.y + shifts[1]];
				updateBBox(lineBBox, p);
				tileLine.push(p);
			}
			tileLines.push(tileLine);
		}
		if (lineBBox[2] - lineBBox[0] <= worldSize / 2) {
			resetBBox(lineBBox);
			for (const line of tileLines) for (const p of line) updatePoint(p, lineBBox, polyBBox, worldSize);
		}
		return tileLines;
	}
	function pointsWithinPolygons(ctx, polygonGeometry) {
		const pointBBox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		const polyBBox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		const canonical = ctx.canonicalID();
		if (polygonGeometry.type === "Polygon") {
			const tilePolygon = getTilePolygon(polygonGeometry.coordinates, polyBBox, canonical);
			const tilePoints = getTilePoints(ctx.geometry(), pointBBox, polyBBox, canonical);
			if (!boxWithinBox(pointBBox, polyBBox)) return false;
			for (const point of tilePoints) if (!pointWithinPolygon(point, tilePolygon)) return false;
		}
		if (polygonGeometry.type === "MultiPolygon") {
			const tilePolygons = getTilePolygons(polygonGeometry.coordinates, polyBBox, canonical);
			const tilePoints = getTilePoints(ctx.geometry(), pointBBox, polyBBox, canonical);
			if (!boxWithinBox(pointBBox, polyBBox)) return false;
			for (const point of tilePoints) if (!pointWithinPolygons(point, tilePolygons)) return false;
		}
		return true;
	}
	function linesWithinPolygons(ctx, polygonGeometry) {
		const lineBBox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		const polyBBox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		const canonical = ctx.canonicalID();
		if (polygonGeometry.type === "Polygon") {
			const tilePolygon = getTilePolygon(polygonGeometry.coordinates, polyBBox, canonical);
			const tileLines = getTileLines(ctx.geometry(), lineBBox, polyBBox, canonical);
			if (!boxWithinBox(lineBBox, polyBBox)) return false;
			for (const line of tileLines) if (!lineStringWithinPolygon(line, tilePolygon)) return false;
		}
		if (polygonGeometry.type === "MultiPolygon") {
			const tilePolygons = getTilePolygons(polygonGeometry.coordinates, polyBBox, canonical);
			const tileLines = getTileLines(ctx.geometry(), lineBBox, polyBBox, canonical);
			if (!boxWithinBox(lineBBox, polyBBox)) return false;
			for (const line of tileLines) if (!lineStringWithinPolygons(line, tilePolygons)) return false;
		}
		return true;
	}
	var Within = class Within {
		constructor(geojson, geometries) {
			this.type = BooleanType;
			this.geojson = geojson;
			this.geometries = geometries;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`'within' expression requires exactly one argument, but found ${args.length - 1} instead.`);
			const geometries = isValue(args[1]) ? getSimpleGeometries(args[1]) : null;
			if (geometries) {
				const geojson = args[1];
				if (geojson.type === "FeatureCollection") {
					const polygonsCoords = [];
					for (const { type, coordinates } of geometries) {
						if (type === "Polygon") polygonsCoords.push(coordinates);
						if (type === "MultiPolygon") polygonsCoords.push(...coordinates);
					}
					if (polygonsCoords.length) return new Within(geojson, {
						type: "MultiPolygon",
						coordinates: polygonsCoords
					});
				} else {
					const geometry = geometries[0];
					if (geometry?.type === "Polygon" || geometry?.type === "MultiPolygon") return new Within(geojson, geometry);
				}
			}
			return context.error("'within' expression requires valid geojson object that contains polygon geometry type.");
		}
		evaluate(ctx) {
			if (ctx.geometry() != null && ctx.canonicalID() != null) {
				if (ctx.geometryType() === "Point") return pointsWithinPolygons(ctx, this.geometries);
				else if (ctx.geometryType() === "LineString") return linesWithinPolygons(ctx, this.geometries);
			}
			return false;
		}
		eachChild() {}
		outputDefined() {
			return true;
		}
	};

	// node_modules/tinyqueue/index.js
	var TinyQueue = class {
		constructor(data = [], compare = (a, b) => a < b ? -1 : a > b ? 1 : 0) {
			this.data = data;
			this.length = this.data.length;
			this.compare = compare;
			if (this.length > 0) for (let i = (this.length >> 1) - 1; i >= 0; i--) this._down(i);
		}
		push(item) {
			this.data.push(item);
			this._up(this.length++);
		}
		pop() {
			if (this.length === 0) return void 0;
			const top = this.data[0];
			const bottom = this.data.pop();
			if (--this.length > 0) {
				this.data[0] = bottom;
				this._down(0);
			}
			return top;
		}
		peek() {
			return this.data[0];
		}
		_up(pos) {
			const { data, compare } = this;
			const item = data[pos];
			while (pos > 0) {
				const parent = pos - 1 >> 1;
				const current = data[parent];
				if (compare(item, current) >= 0) break;
				data[pos] = current;
				pos = parent;
			}
			data[pos] = item;
		}
		_down(pos) {
			const { data, compare } = this;
			const halfLength = this.length >> 1;
			const item = data[pos];
			while (pos < halfLength) {
				let bestChild = (pos << 1) + 1;
				const right = bestChild + 1;
				if (right < this.length && compare(data[right], data[bestChild]) < 0) bestChild = right;
				if (compare(data[bestChild], item) >= 0) break;
				data[pos] = data[bestChild];
				pos = bestChild;
			}
			data[pos] = item;
		}
	};

	// node_modules/quickselect/index.js
	/**
	* Rearranges items so that all items in the [left, k] are the smallest.
	* The k-th element will have the (k - left + 1)-th smallest value in [left, right].
	*
	* @template T
	* @param {T[]} arr the array to partially sort (in place)
	* @param {number} k middle index for partial sorting (as defined above)
	* @param {number} [left=0] left index of the range to sort
	* @param {number} [right=arr.length-1] right index
	* @param {(a: T, b: T) => number} [compare = (a, b) => a - b] compare function
	*/
	function quickselect(arr, k, left = 0, right = arr.length - 1, compare = defaultCompare) {
		while (right > left) {
			if (right - left > 600) {
				const n = right - left + 1;
				const m = k - left + 1;
				const z = Math.log(n);
				const s = .5 * Math.exp(2 * z / 3);
				const sd = .5 * Math.sqrt(z * s * (n - s) / n) * (m - n / 2 < 0 ? -1 : 1);
				quickselect(arr, k, Math.max(left, Math.floor(k - m * s / n + sd)), Math.min(right, Math.floor(k + (n - m) * s / n + sd)), compare);
			}
			const t = arr[k];
			let i = left;
			/** @type {number} */
			let j = right;
			swap(arr, left, k);
			if (compare(arr[right], t) > 0) swap(arr, left, right);
			while (i < j) {
				swap(arr, i, j);
				i++;
				j--;
				while (compare(arr[i], t) < 0) i++;
				while (compare(arr[j], t) > 0) j--;
			}
			if (compare(arr[left], t) === 0) swap(arr, left, j);
			else {
				j++;
				swap(arr, j, right);
			}
			if (j <= k) left = j + 1;
			if (k <= j) right = j - 1;
		}
	}
	/**
	* @template T
	* @param {T[]} arr
	* @param {number} i
	* @param {number} j
	*/
	function swap(arr, i, j) {
		const tmp = arr[i];
		arr[i] = arr[j];
		arr[j] = tmp;
	}
	/**
	* @template T
	* @param {T} a
	* @param {T} b
	* @returns {number}
	*/
	function defaultCompare(a, b) {
		return a < b ? -1 : a > b ? 1 : 0;
	}

	// src/util/classify_rings.ts
	/**
	* Classifies an array of rings into polygons with outer rings and holes
	* @param rings - the rings to classify
	* @param maxRings - the maximum number of rings to include in a polygon, use 0 to include all rings
	* @returns an array of polygons with internal rings as holes
	*/
	function classifyRings(rings, maxRings) {
		if (rings.length <= 1) return [rings];
		const polygons = [];
		let polygon;
		let ccw;
		for (const ring of rings) {
			const area = calculateSignedArea(ring);
			if (area === 0) continue;
			ring.area = Math.abs(area);
			if (ccw === void 0) ccw = area < 0;
			if (ccw === area < 0) {
				if (polygon) polygons.push(polygon);
				polygon = [ring];
			} else polygon.push(ring);
		}
		if (polygon) polygons.push(polygon);
		if (maxRings > 1) for (let j = 0; j < polygons.length; j++) {
			if (polygons[j].length <= maxRings) continue;
			quickselect(polygons[j], maxRings, 1, polygons[j].length - 1, compareAreas);
			polygons[j] = polygons[j].slice(0, maxRings);
		}
		return polygons;
	}
	function compareAreas(a, b) {
		return b.area - a.area;
	}
	/**
	* Returns the signed area for the polygon ring.  Positive areas are exterior rings and
	* have a clockwise winding.  Negative areas are interior rings and have a counter clockwise
	* ordering.
	*
	* @param ring - Exterior or interior ring
	* @returns Signed area
	*/
	function calculateSignedArea(ring) {
		let sum = 0;
		for (let i = 0, len = ring.length, j = len - 1, p1, p2; i < len; j = i++) {
			p1 = ring[i];
			p2 = ring[j];
			sum += (p2.x - p1.x) * (p1.y + p2.y);
		}
		return sum;
	}

	// src/util/cheap_ruler.ts
	const RE = 6378.137;
	const E2 = .0066943799901413165;
	const RAD = Math.PI / 180;
	var CheapRuler = class {
		constructor(lat) {
			const m = RAD * RE * 1e3;
			const coslat = Math.cos(lat * RAD);
			const w2 = 1 / (1 - E2 * (1 - coslat * coslat));
			const w = Math.sqrt(w2);
			this.kx = m * w * coslat;
			this.ky = m * w * w2 * .9933056200098587;
		}
		/**
		* Given two points of the form [longitude, latitude], returns the distance.
		*
		* @param a - point [longitude, latitude]
		* @param b - point [longitude, latitude]
		* @returns distance
		* @example
		* const distance = ruler.distance([30.5, 50.5], [30.51, 50.49]);
		* //=distance
		*/
		distance(a, b) {
			const dx = this.wrap(a[0] - b[0]) * this.kx;
			const dy = (a[1] - b[1]) * this.ky;
			return Math.sqrt(dx * dx + dy * dy);
		}
		/**
		* Returns an object of the form {point, index, t}, where point is closest point on the line
		* from the given point, index is the start index of the segment with the closest point,
		* and t is a parameter from 0 to 1 that indicates where the closest point is on that segment.
		*
		* @param line - an array of points that form the line
		* @param p - point [longitude, latitude]
		* @returns the nearest point, its index in the array and the proportion along the line
		* @example
		* const point = ruler.pointOnLine(line, [-67.04, 50.5]).point;
		* //=point
		*/
		pointOnLine(line, p) {
			let minDist = 1e400;
			let minX, minY, minI, minT;
			for (let i = 0; i < line.length - 1; i++) {
				let x = line[i][0];
				let y = line[i][1];
				let dx = this.wrap(line[i + 1][0] - x) * this.kx;
				let dy = (line[i + 1][1] - y) * this.ky;
				let t = 0;
				if (dx !== 0 || dy !== 0) {
					t = (this.wrap(p[0] - x) * this.kx * dx + (p[1] - y) * this.ky * dy) / (dx * dx + dy * dy);
					if (t > 1) {
						x = line[i + 1][0];
						y = line[i + 1][1];
					} else if (t > 0) {
						x += dx / this.kx * t;
						y += dy / this.ky * t;
					}
				}
				dx = this.wrap(p[0] - x) * this.kx;
				dy = (p[1] - y) * this.ky;
				const sqDist = dx * dx + dy * dy;
				if (sqDist < minDist) {
					minDist = sqDist;
					minX = x;
					minY = y;
					minI = i;
					minT = t;
				}
			}
			return {
				point: [minX, minY],
				index: minI,
				t: Math.max(0, Math.min(1, minT))
			};
		}
		wrap(deg) {
			while (deg < -180) deg += 360;
			while (deg > 180) deg -= 360;
			return deg;
		}
	};

	// src/expression/definitions/distance.ts
	const MinPointsSize = 100;
	const MinLinePointsSize = 50;
	function compareDistPair(a, b) {
		return b[0] - a[0];
	}
	function getRangeSize(range) {
		return range[1] - range[0] + 1;
	}
	function isRangeSafe(range, threshold) {
		return range[1] >= range[0] && range[1] < threshold;
	}
	function splitRange(range, isLine) {
		if (range[0] > range[1]) return [null, null];
		const size = getRangeSize(range);
		if (isLine) {
			if (size === 2) return [range, null];
			const size1 = Math.floor(size / 2);
			return [[range[0], range[0] + size1], [range[0] + size1, range[1]]];
		}
		if (size === 1) return [range, null];
		const size1 = Math.floor(size / 2) - 1;
		return [[range[0], range[0] + size1], [range[0] + size1 + 1, range[1]]];
	}
	function getBBox(coords, range) {
		if (!isRangeSafe(range, coords.length)) return [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		const bbox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		for (let i = range[0]; i <= range[1]; ++i) updateBBox(bbox, coords[i]);
		return bbox;
	}
	function getPolygonBBox(polygon) {
		const bbox = [
			1e400,
			1e400,
			-Infinity,
			-Infinity
		];
		for (const ring of polygon) for (const coord of ring) updateBBox(bbox, coord);
		return bbox;
	}
	function isValidBBox(bbox) {
		return bbox[0] !== -Infinity && bbox[1] !== -Infinity && bbox[2] !== 1e400 && bbox[3] !== 1e400;
	}
	function bboxToBBoxDistance(bbox1, bbox2, ruler) {
		if (!isValidBBox(bbox1) || !isValidBBox(bbox2)) return NaN;
		let dx = 0;
		let dy = 0;
		if (bbox1[2] < bbox2[0]) dx = bbox2[0] - bbox1[2];
		if (bbox1[0] > bbox2[2]) dx = bbox1[0] - bbox2[2];
		if (bbox1[1] > bbox2[3]) dy = bbox1[1] - bbox2[3];
		if (bbox1[3] < bbox2[1]) dy = bbox2[1] - bbox1[3];
		return ruler.distance([0, 0], [dx, dy]);
	}
	function pointToLineDistance(point, line, ruler) {
		const nearestPoint = ruler.pointOnLine(line, point);
		return ruler.distance(point, nearestPoint.point);
	}
	function segmentToSegmentDistance(p1, p2, q1, q2, ruler) {
		const dist1 = Math.min(pointToLineDistance(p1, [q1, q2], ruler), pointToLineDistance(p2, [q1, q2], ruler));
		const dist2 = Math.min(pointToLineDistance(q1, [p1, p2], ruler), pointToLineDistance(q2, [p1, p2], ruler));
		return Math.min(dist1, dist2);
	}
	function lineToLineDistance(line1, range1, line2, range2, ruler) {
		if (!(isRangeSafe(range1, line1.length) && isRangeSafe(range2, line2.length))) return 1e400;
		let dist = 1e400;
		for (let i = range1[0]; i < range1[1]; ++i) {
			const p1 = line1[i];
			const p2 = line1[i + 1];
			for (let j = range2[0]; j < range2[1]; ++j) {
				const q1 = line2[j];
				const q2 = line2[j + 1];
				if (segmentIntersectSegment(p1, p2, q1, q2)) return 0;
				dist = Math.min(dist, segmentToSegmentDistance(p1, p2, q1, q2, ruler));
			}
		}
		return dist;
	}
	function pointsToPointsDistance(points1, range1, points2, range2, ruler) {
		if (!(isRangeSafe(range1, points1.length) && isRangeSafe(range2, points2.length))) return NaN;
		let dist = 1e400;
		for (let i = range1[0]; i <= range1[1]; ++i) for (let j = range2[0]; j <= range2[1]; ++j) {
			dist = Math.min(dist, ruler.distance(points1[i], points2[j]));
			if (dist === 0) return dist;
		}
		return dist;
	}
	function pointToPolygonDistance(point, polygon, ruler) {
		if (pointWithinPolygon(point, polygon, true)) return 0;
		let dist = 1e400;
		for (const ring of polygon) {
			const front = ring[0];
			const back = ring[ring.length - 1];
			if (front !== back) {
				dist = Math.min(dist, pointToLineDistance(point, [back, front], ruler));
				if (dist === 0) return dist;
			}
			const nearestPoint = ruler.pointOnLine(ring, point);
			dist = Math.min(dist, ruler.distance(point, nearestPoint.point));
			if (dist === 0) return dist;
		}
		return dist;
	}
	function lineToPolygonDistance(line, range, polygon, ruler) {
		if (!isRangeSafe(range, line.length)) return NaN;
		for (let i = range[0]; i <= range[1]; ++i) if (pointWithinPolygon(line[i], polygon, true)) return 0;
		let dist = 1e400;
		for (let i = range[0]; i < range[1]; ++i) {
			const p1 = line[i];
			const p2 = line[i + 1];
			for (const ring of polygon) for (let j = 0, len = ring.length, k = len - 1; j < len; k = j++) {
				const q1 = ring[k];
				const q2 = ring[j];
				if (segmentIntersectSegment(p1, p2, q1, q2)) return 0;
				dist = Math.min(dist, segmentToSegmentDistance(p1, p2, q1, q2, ruler));
			}
		}
		return dist;
	}
	function polygonIntersect(poly1, poly2) {
		for (const ring of poly1) for (const point of ring) if (pointWithinPolygon(point, poly2, true)) return true;
		return false;
	}
	function polygonToPolygonDistance(polygon1, polygon2, ruler, currentMiniDist = 1e400) {
		const bbox1 = getPolygonBBox(polygon1);
		const bbox2 = getPolygonBBox(polygon2);
		if (currentMiniDist !== 1e400 && bboxToBBoxDistance(bbox1, bbox2, ruler) >= currentMiniDist) return currentMiniDist;
		if (boxWithinBox(bbox1, bbox2)) {
			if (polygonIntersect(polygon1, polygon2)) return 0;
		} else if (polygonIntersect(polygon2, polygon1)) return 0;
		let dist = 1e400;
		for (const ring1 of polygon1) for (let i = 0, len1 = ring1.length, l = len1 - 1; i < len1; l = i++) {
			const p1 = ring1[l];
			const p2 = ring1[i];
			for (const ring2 of polygon2) for (let j = 0, len2 = ring2.length, k = len2 - 1; j < len2; k = j++) {
				const q1 = ring2[k];
				const q2 = ring2[j];
				if (segmentIntersectSegment(p1, p2, q1, q2)) return 0;
				dist = Math.min(dist, segmentToSegmentDistance(p1, p2, q1, q2, ruler));
			}
		}
		return dist;
	}
	function updateQueue(distQueue, miniDist, ruler, points, polyBBox, rangeA) {
		if (!rangeA) return;
		const tempDist = bboxToBBoxDistance(getBBox(points, rangeA), polyBBox, ruler);
		if (tempDist < miniDist) distQueue.push([
			tempDist,
			rangeA,
			[0, 0]
		]);
	}
	function updateQueueTwoSets(distQueue, miniDist, ruler, pointSet1, pointSet2, range1, range2) {
		if (!range1 || !range2) return;
		const tempDist = bboxToBBoxDistance(getBBox(pointSet1, range1), getBBox(pointSet2, range2), ruler);
		if (tempDist < miniDist) distQueue.push([
			tempDist,
			range1,
			range2
		]);
	}
	function pointsToPolygonDistance(points, isLine, polygon, ruler, currentMiniDist = 1e400) {
		let miniDist = Math.min(ruler.distance(points[0], polygon[0][0]), currentMiniDist);
		if (miniDist === 0) return miniDist;
		const distQueue = new TinyQueue([[
			0,
			[0, points.length - 1],
			[0, 0]
		]], compareDistPair);
		const polyBBox = getPolygonBBox(polygon);
		while (distQueue.length > 0) {
			const distPair = distQueue.pop();
			if (distPair[0] >= miniDist) continue;
			const range = distPair[1];
			const threshold = isLine ? MinLinePointsSize : MinPointsSize;
			if (getRangeSize(range) <= threshold) {
				if (!isRangeSafe(range, points.length)) return NaN;
				if (isLine) {
					const tempDist = lineToPolygonDistance(points, range, polygon, ruler);
					if (isNaN(tempDist) || tempDist === 0) return tempDist;
					miniDist = Math.min(miniDist, tempDist);
				} else for (let i = range[0]; i <= range[1]; ++i) {
					const tempDist = pointToPolygonDistance(points[i], polygon, ruler);
					miniDist = Math.min(miniDist, tempDist);
					if (miniDist === 0) return 0;
				}
			} else {
				const newRangesA = splitRange(range, isLine);
				updateQueue(distQueue, miniDist, ruler, points, polyBBox, newRangesA[0]);
				updateQueue(distQueue, miniDist, ruler, points, polyBBox, newRangesA[1]);
			}
		}
		return miniDist;
	}
	function pointSetToPointSetDistance(pointSet1, isLine1, pointSet2, isLine2, ruler, currentMiniDist = 1e400) {
		let miniDist = Math.min(currentMiniDist, ruler.distance(pointSet1[0], pointSet2[0]));
		if (miniDist === 0) return miniDist;
		const distQueue = new TinyQueue([[
			0,
			[0, pointSet1.length - 1],
			[0, pointSet2.length - 1]
		]], compareDistPair);
		while (distQueue.length > 0) {
			const distPair = distQueue.pop();
			if (distPair[0] >= miniDist) continue;
			const rangeA = distPair[1];
			const rangeB = distPair[2];
			const threshold1 = isLine1 ? MinLinePointsSize : MinPointsSize;
			const threshold2 = isLine2 ? MinLinePointsSize : MinPointsSize;
			if (getRangeSize(rangeA) <= threshold1 && getRangeSize(rangeB) <= threshold2) {
				if (!isRangeSafe(rangeA, pointSet1.length) && isRangeSafe(rangeB, pointSet2.length)) return NaN;
				let tempDist;
				if (isLine1 && isLine2) {
					tempDist = lineToLineDistance(pointSet1, rangeA, pointSet2, rangeB, ruler);
					miniDist = Math.min(miniDist, tempDist);
				} else if (isLine1 && !isLine2) {
					const sublibe = pointSet1.slice(rangeA[0], rangeA[1] + 1);
					for (let i = rangeB[0]; i <= rangeB[1]; ++i) {
						tempDist = pointToLineDistance(pointSet2[i], sublibe, ruler);
						miniDist = Math.min(miniDist, tempDist);
						if (miniDist === 0) return miniDist;
					}
				} else if (!isLine1 && isLine2) {
					const sublibe = pointSet2.slice(rangeB[0], rangeB[1] + 1);
					for (let i = rangeA[0]; i <= rangeA[1]; ++i) {
						tempDist = pointToLineDistance(pointSet1[i], sublibe, ruler);
						miniDist = Math.min(miniDist, tempDist);
						if (miniDist === 0) return miniDist;
					}
				} else {
					tempDist = pointsToPointsDistance(pointSet1, rangeA, pointSet2, rangeB, ruler);
					miniDist = Math.min(miniDist, tempDist);
				}
			} else {
				const newRangesA = splitRange(rangeA, isLine1);
				const newRangesB = splitRange(rangeB, isLine2);
				updateQueueTwoSets(distQueue, miniDist, ruler, pointSet1, pointSet2, newRangesA[0], newRangesB[0]);
				updateQueueTwoSets(distQueue, miniDist, ruler, pointSet1, pointSet2, newRangesA[0], newRangesB[1]);
				updateQueueTwoSets(distQueue, miniDist, ruler, pointSet1, pointSet2, newRangesA[1], newRangesB[0]);
				updateQueueTwoSets(distQueue, miniDist, ruler, pointSet1, pointSet2, newRangesA[1], newRangesB[1]);
			}
		}
		return miniDist;
	}
	function pointToGeometryDistance(ctx, geometries) {
		const tilePoints = ctx.geometry();
		const pointPosition = tilePoints.flat().map((p) => getLngLatFromTileCoord([p.x, p.y], ctx.canonical));
		if (tilePoints.length === 0) return NaN;
		const ruler = new CheapRuler(pointPosition[0][1]);
		let dist = 1e400;
		for (const geometry of geometries) {
			switch (geometry.type) {
				case "Point":
					dist = Math.min(dist, pointSetToPointSetDistance(pointPosition, false, [geometry.coordinates], false, ruler, dist));
					break;
				case "LineString":
					dist = Math.min(dist, pointSetToPointSetDistance(pointPosition, false, geometry.coordinates, true, ruler, dist));
					break;
				case "Polygon": dist = Math.min(dist, pointsToPolygonDistance(pointPosition, false, geometry.coordinates, ruler, dist));
			}
			if (dist === 0) return dist;
		}
		return dist;
	}
	function lineStringToGeometryDistance(ctx, geometries) {
		const tileLine = ctx.geometry();
		const linePositions = tileLine.flat().map((p) => getLngLatFromTileCoord([p.x, p.y], ctx.canonical));
		if (tileLine.length === 0) return NaN;
		const ruler = new CheapRuler(linePositions[0][1]);
		let dist = 1e400;
		for (const geometry of geometries) {
			switch (geometry.type) {
				case "Point":
					dist = Math.min(dist, pointSetToPointSetDistance(linePositions, true, [geometry.coordinates], false, ruler, dist));
					break;
				case "LineString":
					dist = Math.min(dist, pointSetToPointSetDistance(linePositions, true, geometry.coordinates, true, ruler, dist));
					break;
				case "Polygon": dist = Math.min(dist, pointsToPolygonDistance(linePositions, true, geometry.coordinates, ruler, dist));
			}
			if (dist === 0) return dist;
		}
		return dist;
	}
	function polygonToGeometryDistance(ctx, geometries) {
		const tilePolygon = ctx.geometry();
		if (tilePolygon.length === 0 || tilePolygon[0].length === 0) return NaN;
		const polygons = classifyRings(tilePolygon, 0).map((polygon) => {
			return polygon.map((ring) => {
				return ring.map((p) => getLngLatFromTileCoord([p.x, p.y], ctx.canonical));
			});
		});
		const ruler = new CheapRuler(polygons[0][0][0][1]);
		let dist = 1e400;
		for (const geometry of geometries) for (const polygon of polygons) {
			switch (geometry.type) {
				case "Point":
					dist = Math.min(dist, pointsToPolygonDistance([geometry.coordinates], false, polygon, ruler, dist));
					break;
				case "LineString":
					dist = Math.min(dist, pointsToPolygonDistance(geometry.coordinates, true, polygon, ruler, dist));
					break;
				case "Polygon": dist = Math.min(dist, polygonToPolygonDistance(polygon, geometry.coordinates, ruler, dist));
			}
			if (dist === 0) return dist;
		}
		return dist;
	}
	function toSimpleGeometry(geometry) {
		if (geometry.type === "MultiPolygon") return geometry.coordinates.map((polygon) => {
			return {
				type: "Polygon",
				coordinates: polygon
			};
		});
		if (geometry.type === "MultiLineString") return geometry.coordinates.map((lineString) => {
			return {
				type: "LineString",
				coordinates: lineString
			};
		});
		if (geometry.type === "MultiPoint") return geometry.coordinates.map((point) => {
			return {
				type: "Point",
				coordinates: point
			};
		});
		return [geometry];
	}
	var Distance = class Distance {
		constructor(geojson, geometries) {
			this.type = NumberType;
			this.geojson = geojson;
			this.geometries = geometries;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`'distance' expression requires exactly one argument, but found ${args.length - 1} instead.`);
			const geometries = isValue(args[1]) ? getSimpleGeometries(args[1]) : null;
			if (geometries) return new Distance(args[1], geometries.flatMap((geometry) => toSimpleGeometry(geometry)));
			return context.error("'distance' expression requires valid geojson object that contains polygon geometry type.");
		}
		evaluate(ctx) {
			if (ctx.geometry() != null && ctx.canonicalID() != null) {
				if (ctx.geometryType() === "Point") return pointToGeometryDistance(ctx, this.geometries);
				else if (ctx.geometryType() === "LineString") return lineStringToGeometryDistance(ctx, this.geometries);
				else if (ctx.geometryType() === "Polygon") return polygonToGeometryDistance(ctx, this.geometries);
			}
			return NaN;
		}
		eachChild() {}
		outputDefined() {
			return true;
		}
	};

	// src/expression/definitions/semiliteral.ts
	var Semiliteral = class Semiliteral {
		constructor(arr) {
			let elementType = null;
			for (const expr of arr) if (!elementType) elementType = expr.type;
			else if (elementType === expr.type) continue;
			else {
				elementType = ValueType;
				break;
			}
			this.type = array(elementType ?? ValueType, arr.length);
			this.arr = arr;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`'semiliteral' expression requires exactly one argument, but found ${args.length - 1} instead.`);
			if (!isValue(args[1])) return context.error(`invalid value of type "${typeof args[1]}"`);
			const value = args[1];
			const type = typeOf(value);
			if (type.kind === "array") {
				const arr = value;
				const arrayContext = context.concat(1);
				const parsed = [];
				for (let i = 0; i < arr.length; i++) {
					const item = arrayContext.parse(arr[i], i, ValueType);
					if (!item) return null;
					parsed.push(item);
				}
				return new Semiliteral(parsed);
			} else return new Literal(type, value);
		}
		evaluate(ctx) {
			return this.arr.map((arg) => arg.evaluate(ctx));
		}
		eachChild(fn) {
			this.arr.forEach(fn);
		}
		outputDefined() {
			return this.arr.every((arg) => arg.outputDefined());
		}
	};

	// src/expression/definitions/global_state.ts
	var GlobalState = class GlobalState {
		constructor(key) {
			this.key = key;
			this.type = ValueType;
		}
		static parse(args, context) {
			if (args.length !== 2) return context.error(`Expected 1 argument, but found ${args.length - 1} instead.`);
			const key = args[1];
			if (key === void 0 || key === null) return context.error("Global state property must be defined.");
			if (typeof key !== "string") return context.error(`Global state property must be string, but found ${typeof args[1]} instead.`);
			return new GlobalState(key);
		}
		evaluate(ctx) {
			const globalState = ctx.globals?.globalState;
			if (!globalState || Object.keys(globalState).length === 0) return null;
			return getOwn(globalState, this.key) ?? null;
		}
		eachChild() {}
		outputDefined() {
			return false;
		}
	};

	// src/expression/definitions/index.ts
	const expressions$1 = {
		"==": Equals,
		"!=": NotEquals,
		">": GreaterThan,
		"<": LessThan,
		">=": GreaterThanOrEqual,
		"<=": LessThanOrEqual,
		array: Assertion,
		at: At,
		boolean: Assertion,
		case: Case,
		coalesce: Coalesce,
		collator: CollatorExpression,
		format: FormatExpression,
		image: ImageExpression,
		in: In,
		"index-of": IndexOf,
		interpolate: Interpolate,
		"interpolate-hcl": Interpolate,
		"interpolate-lab": Interpolate,
		"interpolate-oklch": Interpolate,
		"interpolate-oklab": Interpolate,
		length: Length,
		let: Let,
		literal: Literal,
		match: Match,
		number: Assertion,
		"number-format": NumberFormat,
		object: Assertion,
		semiliteral: Semiliteral,
		slice: Slice,
		step: Step,
		string: Assertion,
		"to-boolean": Coercion,
		"to-color": Coercion,
		"to-number": Coercion,
		"to-string": Coercion,
		var: Var,
		within: Within,
		distance: Distance,
		"global-state": GlobalState
	};

	// src/expression/compound_expression.ts
	/**
	* The expressions that read the camera, which only symbol placement can supply: they are supported only in the
	* filters of symbol layers.
	*/
	const cameraExpressions = [
		"pitch",
		"bearing",
		"distance-from-camera"
	];
	const cameraExpressionsError = "\"pitch\", \"bearing\" and \"distance-from-camera\" expressions are only supported in symbol layer filters.";
	var CompoundExpression = class CompoundExpression {
		constructor(name, type, evaluate, args, key) {
			this.name = name;
			this.type = type;
			this._evaluate = evaluate;
			this.args = args;
			this.key = key;
		}
		evaluate(ctx) {
			return this._evaluate(ctx, this.args, this.key);
		}
		eachChild(fn) {
			this.args.forEach(fn);
		}
		outputDefined() {
			return false;
		}
		static parse(args, context) {
			const op = args[0];
			const definition = CompoundExpression.definitions[op];
			if (!definition) return context.error(`Unknown expression "${op}". If you wanted a literal array, use ["literal", [...]].`, 0);
			const type = Array.isArray(definition) ? definition[0] : definition.type;
			const availableOverloads = Array.isArray(definition) ? [[definition[1], definition[2]]] : definition.overloads;
			const overloads = availableOverloads.filter(([signature]) => !Array.isArray(signature) || signature.length === args.length - 1);
			let signatureContext = null;
			for (const [params, evaluate] of overloads) {
				signatureContext = new ParsingContext(context.registry, isExpressionConstant, context.path, null, context.scope);
				const parsedArgs = [];
				let argParseFailed = false;
				for (let i = 1; i < args.length; i++) {
					const arg = args[i];
					const expectedType = Array.isArray(params) ? params[i - 1] : params.type;
					const parsed = signatureContext.parse(arg, 1 + parsedArgs.length, expectedType);
					if (!parsed) {
						argParseFailed = true;
						break;
					}
					parsedArgs.push(parsed);
				}
				if (argParseFailed) continue;
				if (Array.isArray(params)) {
					if (params.length !== parsedArgs.length) {
						signatureContext.error(`Expected ${params.length} arguments, but found ${parsedArgs.length} instead.`);
						continue;
					}
				}
				for (let i = 0; i < parsedArgs.length; i++) {
					const expected = Array.isArray(params) ? params[i] : params.type;
					const arg = parsedArgs[i];
					signatureContext.concat(i + 1).checkSubtype(expected, arg.type);
				}
				if (signatureContext.errors.length === 0) return new CompoundExpression(op, type, evaluate, parsedArgs, context.key);
			}
			if (overloads.length === 1) context.errors.push(...signatureContext.errors);
			else {
				const signatures = (overloads.length ? overloads : availableOverloads).map(([params]) => stringifySignature(params)).join(" | ");
				const actualTypes = [];
				for (let i = 1; i < args.length; i++) {
					const parsed = context.parse(args[i], 1 + actualTypes.length);
					if (!parsed) return null;
					actualTypes.push(typeToString(parsed.type));
				}
				context.error(`Expected arguments of type ${signatures}, but found (${actualTypes.join(", ")}) instead.`);
			}
			return null;
		}
		static register(registry, definitions) {
			CompoundExpression.definitions = definitions;
			for (const name in definitions) registry[name] = CompoundExpression;
		}
	};
	function rgba(ctx, [r, g, b, a], key) {
		r = r.evaluate(ctx);
		g = g.evaluate(ctx);
		b = b.evaluate(ctx);
		const alpha = a ? a.evaluate(ctx) : 1;
		const error = validateRGBA(r, g, b, alpha);
		if (error) throw new RuntimeError(error, key);
		return new Color(r / 255, g / 255, b / 255, alpha, false);
	}
	function has(key, obj) {
		return key in obj && obj[key] !== void 0;
	}
	function get(key, obj) {
		const v = obj[key];
		return typeof v === "undefined" ? null : v;
	}
	function binarySearch(v, a, i, j) {
		while (i <= j) {
			const m = i + j >> 1;
			if (a[m] === v) return true;
			if (a[m] > v) j = m - 1;
			else i = m + 1;
		}
		return false;
	}
	function varargs(type) {
		return { type };
	}
	CompoundExpression.register(expressions$1, {
		error: [
			ErrorType,
			[StringType],
			(ctx, [v], key) => {
				throw new RuntimeError(v.evaluate(ctx), key);
			}
		],
		typeof: [
			StringType,
			[ValueType],
			(ctx, [v]) => typeToString(typeOf(v.evaluate(ctx)))
		],
		"to-rgba": [
			array(NumberType, 4),
			[ColorType],
			(ctx, [v]) => {
				const [r, g, b, a] = v.evaluate(ctx).rgb;
				return [
					r * 255,
					g * 255,
					b * 255,
					a
				];
			}
		],
		rgb: [
			ColorType,
			[
				NumberType,
				NumberType,
				NumberType
			],
			rgba
		],
		rgba: [
			ColorType,
			[
				NumberType,
				NumberType,
				NumberType,
				NumberType
			],
			rgba
		],
		has: {
			type: BooleanType,
			overloads: [[[StringType], (ctx, [key]) => has(key.evaluate(ctx), ctx.properties())], [[StringType, ObjectType], (ctx, [key, obj]) => has(key.evaluate(ctx), obj.evaluate(ctx))]]
		},
		get: {
			type: ValueType,
			overloads: [[[StringType], (ctx, [key]) => get(key.evaluate(ctx), ctx.properties())], [[StringType, ObjectType], (ctx, [key, obj]) => get(key.evaluate(ctx), obj.evaluate(ctx))]]
		},
		"feature-state": [
			ValueType,
			[StringType],
			(ctx, [key]) => get(key.evaluate(ctx), ctx.featureState || {})
		],
		properties: [
			ObjectType,
			[],
			(ctx) => ctx.properties()
		],
		"geometry-type": [
			StringType,
			[],
			(ctx) => ctx.geometryType()
		],
		id: [
			ValueType,
			[],
			(ctx) => ctx.id()
		],
		zoom: [
			NumberType,
			[],
			(ctx) => ctx.globals.zoom
		],
		pitch: [
			NumberType,
			[],
			(ctx) => ctx.globals.pitch || 0
		],
		bearing: [
			NumberType,
			[],
			(ctx) => ctx.globals.bearing || 0
		],
		"distance-from-camera": [
			NumberType,
			[],
			(ctx) => ctx.globals.distanceFromCamera ?? 1
		],
		"heatmap-density": [
			NumberType,
			[],
			(ctx) => ctx.globals.heatmapDensity || 0
		],
		elevation: [
			NumberType,
			[],
			(ctx) => ctx.globals.elevation || 0
		],
		"line-progress": [
			NumberType,
			[],
			(ctx) => ctx.globals.lineProgress || 0
		],
		accumulated: [
			ValueType,
			[],
			(ctx) => ctx.globals.accumulated === void 0 ? null : ctx.globals.accumulated
		],
		"+": [
			NumberType,
			varargs(NumberType),
			(ctx, args) => {
				let result = 0;
				for (const arg of args) result += arg.evaluate(ctx);
				return result;
			}
		],
		"*": [
			NumberType,
			varargs(NumberType),
			(ctx, args) => {
				let result = 1;
				for (const arg of args) result *= arg.evaluate(ctx);
				return result;
			}
		],
		"-": {
			type: NumberType,
			overloads: [[[NumberType, NumberType], (ctx, [a, b]) => a.evaluate(ctx) - b.evaluate(ctx)], [[NumberType], (ctx, [a]) => -a.evaluate(ctx)]]
		},
		"/": [
			NumberType,
			[NumberType, NumberType],
			(ctx, [a, b]) => a.evaluate(ctx) / b.evaluate(ctx)
		],
		"%": [
			NumberType,
			[NumberType, NumberType],
			(ctx, [a, b]) => a.evaluate(ctx) % b.evaluate(ctx)
		],
		ln2: [
			NumberType,
			[],
			() => Math.LN2
		],
		pi: [
			NumberType,
			[],
			() => Math.PI
		],
		e: [
			NumberType,
			[],
			() => Math.E
		],
		"^": [
			NumberType,
			[NumberType, NumberType],
			(ctx, [b, e]) => Math.pow(b.evaluate(ctx), e.evaluate(ctx))
		],
		sqrt: [
			NumberType,
			[NumberType],
			(ctx, [x]) => Math.sqrt(x.evaluate(ctx))
		],
		log10: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.log(n.evaluate(ctx)) / Math.LN10
		],
		ln: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.log(n.evaluate(ctx))
		],
		log2: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.log(n.evaluate(ctx)) / Math.LN2
		],
		sin: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.sin(n.evaluate(ctx))
		],
		cos: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.cos(n.evaluate(ctx))
		],
		tan: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.tan(n.evaluate(ctx))
		],
		asin: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.asin(n.evaluate(ctx))
		],
		acos: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.acos(n.evaluate(ctx))
		],
		atan: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.atan(n.evaluate(ctx))
		],
		min: [
			NumberType,
			varargs(NumberType),
			(ctx, args) => Math.min(...args.map((arg) => arg.evaluate(ctx)))
		],
		max: [
			NumberType,
			varargs(NumberType),
			(ctx, args) => Math.max(...args.map((arg) => arg.evaluate(ctx)))
		],
		abs: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.abs(n.evaluate(ctx))
		],
		round: [
			NumberType,
			[NumberType],
			(ctx, [n]) => {
				const v = n.evaluate(ctx);
				return v < 0 ? -Math.round(-v) : Math.round(v);
			}
		],
		floor: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.floor(n.evaluate(ctx))
		],
		ceil: [
			NumberType,
			[NumberType],
			(ctx, [n]) => Math.ceil(n.evaluate(ctx))
		],
		"filter-==": [
			BooleanType,
			[StringType, ValueType],
			(ctx, [k, v]) => ctx.properties()[k.value] === v.value
		],
		"filter-id-==": [
			BooleanType,
			[ValueType],
			(ctx, [v]) => ctx.id() === v.value
		],
		"filter-type-==": [
			BooleanType,
			[StringType],
			(ctx, [v]) => ctx.geometryType() === v.value
		],
		"filter-<": [
			BooleanType,
			[StringType, ValueType],
			(ctx, [k, v]) => {
				const a = ctx.properties()[k.value];
				const b = v.value;
				return typeof a === typeof b && a < b;
			}
		],
		"filter-id-<": [
			BooleanType,
			[ValueType],
			(ctx, [v]) => {
				const a = ctx.id();
				const b = v.value;
				return typeof a === typeof b && a < b;
			}
		],
		"filter->": [
			BooleanType,
			[StringType, ValueType],
			(ctx, [k, v]) => {
				const a = ctx.properties()[k.value];
				const b = v.value;
				return typeof a === typeof b && a > b;
			}
		],
		"filter-id->": [
			BooleanType,
			[ValueType],
			(ctx, [v]) => {
				const a = ctx.id();
				const b = v.value;
				return typeof a === typeof b && a > b;
			}
		],
		"filter-<=": [
			BooleanType,
			[StringType, ValueType],
			(ctx, [k, v]) => {
				const a = ctx.properties()[k.value];
				const b = v.value;
				return typeof a === typeof b && a <= b;
			}
		],
		"filter-id-<=": [
			BooleanType,
			[ValueType],
			(ctx, [v]) => {
				const a = ctx.id();
				const b = v.value;
				return typeof a === typeof b && a <= b;
			}
		],
		"filter->=": [
			BooleanType,
			[StringType, ValueType],
			(ctx, [k, v]) => {
				const a = ctx.properties()[k.value];
				const b = v.value;
				return typeof a === typeof b && a >= b;
			}
		],
		"filter-id->=": [
			BooleanType,
			[ValueType],
			(ctx, [v]) => {
				const a = ctx.id();
				const b = v.value;
				return typeof a === typeof b && a >= b;
			}
		],
		"filter-has": [
			BooleanType,
			[ValueType],
			(ctx, [k]) => {
				const key = k.value;
				const props = ctx.properties();
				return key in props && props[key] !== void 0;
			}
		],
		"filter-has-id": [
			BooleanType,
			[],
			(ctx) => ctx.id() !== null && ctx.id() !== void 0
		],
		"filter-type-in": [
			BooleanType,
			[array(StringType)],
			(ctx, [v]) => v.value.indexOf(ctx.geometryType()) >= 0
		],
		"filter-id-in": [
			BooleanType,
			[array(ValueType)],
			(ctx, [v]) => v.value.indexOf(ctx.id()) >= 0
		],
		"filter-in-small": [
			BooleanType,
			[StringType, array(ValueType)],
			(ctx, [k, v]) => v.value.indexOf(ctx.properties()[k.value]) >= 0
		],
		"filter-in-large": [
			BooleanType,
			[StringType, array(ValueType)],
			(ctx, [k, v]) => binarySearch(ctx.properties()[k.value], v.value, 0, v.value.length - 1)
		],
		all: {
			type: BooleanType,
			overloads: [[[BooleanType, BooleanType], (ctx, [a, b]) => a.evaluate(ctx) && b.evaluate(ctx)], [varargs(BooleanType), (ctx, args) => {
				for (const arg of args) if (!arg.evaluate(ctx)) return false;
				return true;
			}]]
		},
		any: {
			type: BooleanType,
			overloads: [[[BooleanType, BooleanType], (ctx, [a, b]) => a.evaluate(ctx) || b.evaluate(ctx)], [varargs(BooleanType), (ctx, args) => {
				for (const arg of args) if (arg.evaluate(ctx)) return true;
				return false;
			}]]
		},
		"!": [
			BooleanType,
			[BooleanType],
			(ctx, [b]) => !b.evaluate(ctx)
		],
		"is-supported-script": [
			BooleanType,
			[StringType],
			(ctx, [s]) => {
				const isSupportedScript = ctx.globals && ctx.globals.isSupportedScript;
				if (isSupportedScript) return isSupportedScript(s.evaluate(ctx));
				return true;
			}
		],
		upcase: [
			StringType,
			[StringType],
			(ctx, [s]) => s.evaluate(ctx).toUpperCase()
		],
		downcase: [
			StringType,
			[StringType],
			(ctx, [s]) => s.evaluate(ctx).toLowerCase()
		],
		concat: [
			StringType,
			varargs(ValueType),
			(ctx, args) => args.map((arg) => valueToString(arg.evaluate(ctx))).join("")
		],
		split: [
			array(StringType),
			[StringType, StringType],
			(ctx, [s, delim]) => s.evaluate(ctx).split(delim.evaluate(ctx))
		],
		join: [
			StringType,
			[array(StringType), StringType],
			(ctx, [arr, delim]) => arr.evaluate(ctx).join(delim.evaluate(ctx))
		],
		"resolved-locale": [
			StringType,
			[CollatorType],
			(ctx, [collator]) => collator.evaluate(ctx).resolvedLocale()
		]
	});
	function stringifySignature(signature) {
		if (Array.isArray(signature)) return `(${signature.map(typeToString).join(", ")})`;
		else return `(${typeToString(signature.type)}...)`;
	}
	function isExpressionConstant(expression) {
		if (expression instanceof Var) return isExpressionConstant(expression.boundExpression);
		else if (expression instanceof CompoundExpression && expression.name === "error") return false;
		else if (expression instanceof CollatorExpression) return false;
		else if (expression instanceof Within) return false;
		else if (expression instanceof Distance) return false;
		else if (expression instanceof GlobalState) return false;
		const isTypeAnnotation = expression instanceof Coercion || expression instanceof Assertion;
		let childrenConstant = true;
		expression.eachChild((child) => {
			if (isTypeAnnotation) childrenConstant = childrenConstant && isExpressionConstant(child);
			else childrenConstant = childrenConstant && child instanceof Literal;
		});
		if (!childrenConstant) return false;
		return isFeatureConstant(expression) && isGlobalPropertyConstant(expression, [
			"zoom",
			...cameraExpressions,
			"heatmap-density",
			"elevation",
			"line-progress",
			"accumulated",
			"is-supported-script"
		]);
	}
	function isFeatureConstant(e) {
		if (e instanceof CompoundExpression) {
			if (e.name === "get" && e.args.length === 1) return false;
			else if (e.name === "feature-state") return false;
			else if (e.name === "has" && e.args.length === 1) return false;
			else if (e.name === "properties" || e.name === "geometry-type" || e.name === "id") return false;
			else if (/^filter-/.test(e.name)) return false;
		}
		if (e instanceof Within) return false;
		if (e instanceof Distance) return false;
		let result = true;
		e.eachChild((arg) => {
			if (result && !isFeatureConstant(arg)) result = false;
		});
		return result;
	}
	function isStateConstant(e) {
		if (e instanceof CompoundExpression) {
			if (e.name === "feature-state") return false;
		}
		let result = true;
		e.eachChild((arg) => {
			if (result && !isStateConstant(arg)) result = false;
		});
		return result;
	}
	function isGlobalPropertyConstant(e, properties) {
		if (e instanceof CompoundExpression && properties.indexOf(e.name) >= 0) return false;
		let result = true;
		e.eachChild((arg) => {
			if (result && !isGlobalPropertyConstant(arg, properties)) result = false;
		});
		return result;
	}

	// src/util/result.ts
	function success(value) {
		return {
			result: "success",
			value
		};
	}
	function error(value) {
		return {
			result: "error",
			value
		};
	}

	// src/util/properties.ts
	function supportsPropertyExpression(spec) {
		return spec["property-type"] === "data-driven" || spec["property-type"] === "cross-faded-data-driven";
	}
	function supportsZoomExpression(spec) {
		return !!spec.expression && spec.expression.parameters.indexOf("zoom") > -1;
	}
	function supportsInterpolation(spec) {
		return !!spec.expression && spec.expression.interpolated;
	}
	/**
	* Matches a `<property>-transition` key and captures the property it belongs to.
	*/
	const transitionPropertyRegExp = /^(.*)-transition$/;

	// src/util/get_type.ts
	function getType(val) {
		if (isBoxed(val, Number)) return "number";
		else if (isBoxed(val, String)) return "string";
		else if (isBoxed(val, Boolean)) return "boolean";
		else if (Array.isArray(val)) return "array";
		else if (val === null) return "null";
		else return typeof val;
	}

	// src/function/index.ts
	function isFunction$1(value) {
		return typeof value === "object" && value !== null && !Array.isArray(value) && typeOf(value) === ObjectType;
	}
	function identityFunction(x) {
		return x;
	}
	function getParseFunction(propertySpec) {
		switch (propertySpec.type) {
			case "color": return Color.parse;
			case "padding": return Padding.parse;
			case "numberArray": return NumberArray.parse;
			case "colorArray": return ColorArray.parse;
			default: return null;
		}
	}
	function getInnerFunction(type) {
		switch (type) {
			case "exponential": return evaluateExponentialFunction;
			case "interval": return evaluateIntervalFunction;
			case "categorical": return evaluateCategoricalFunction;
			case "identity": return evaluateIdentityFunction;
			default: throw new Error(`Unknown function type "${type}"`);
		}
	}
	function createFunction(parameters, propertySpec) {
		const zoomAndFeatureDependent = parameters.stops && typeof parameters.stops[0][0] === "object";
		const featureDependent = zoomAndFeatureDependent || parameters.property !== void 0;
		const zoomDependent = zoomAndFeatureDependent || !featureDependent;
		const type = parameters.type || (supportsInterpolation(propertySpec) ? "exponential" : "interval");
		const parseFn = getParseFunction(propertySpec);
		if (parseFn) {
			parameters = { ...parameters };
			if (parameters.stops) parameters.stops = parameters.stops.map((stop) => {
				return [stop[0], parseFn(stop[1])];
			});
			if (parameters.default) parameters.default = parseFn(parameters.default);
			else parameters.default = parseFn(propertySpec.default);
		}
		if (parameters.colorSpace && !isSupportedInterpolationColorSpace(parameters.colorSpace)) throw new Error(`Unknown color space: "${parameters.colorSpace}"`);
		const innerFun = getInnerFunction(type);
		let hashedStops;
		let categoricalKeyType;
		if (type === "categorical") {
			hashedStops = Object.create(null);
			for (const stop of parameters.stops) hashedStops[stop[0]] = stop[1];
			categoricalKeyType = typeof parameters.stops[0][0];
		}
		if (zoomAndFeatureDependent) {
			const featureFunctions = {};
			const zoomStops = [];
			for (let s = 0; s < parameters.stops.length; s++) {
				const stop = parameters.stops[s];
				const zoom = stop[0].zoom;
				if (featureFunctions[zoom] === void 0) {
					featureFunctions[zoom] = {
						zoom,
						type: parameters.type,
						property: parameters.property,
						default: parameters.default,
						colorSpace: parameters.colorSpace,
						stops: []
					};
					zoomStops.push(zoom);
				}
				featureFunctions[zoom].stops.push([stop[0].value, stop[1]]);
			}
			const featureFunctionStops = [];
			for (const z of zoomStops) featureFunctionStops.push([featureFunctions[z].zoom, createFunction(featureFunctions[z], propertySpec)]);
			const interpolationType = { name: "linear" };
			return {
				kind: "composite",
				interpolationType,
				interpolationFactor: Interpolate.interpolationFactor.bind(void 0, interpolationType),
				zoomStops: featureFunctionStops.map((s) => s[0]),
				evaluate({ zoom }, properties) {
					return evaluateExponentialFunction({
						stops: featureFunctionStops,
						base: parameters.base,
						colorSpace: parameters.colorSpace
					}, propertySpec, zoom).evaluate(zoom, properties);
				}
			};
		} else if (zoomDependent) {
			const interpolationType = type === "exponential" ? {
				name: "exponential",
				base: parameters.base !== void 0 ? parameters.base : 1
			} : null;
			return {
				kind: "camera",
				interpolationType,
				interpolationFactor: Interpolate.interpolationFactor.bind(void 0, interpolationType),
				zoomStops: parameters.stops.map((s) => s[0]),
				evaluate: ({ zoom }) => innerFun(parameters, propertySpec, zoom, hashedStops, categoricalKeyType)
			};
		} else return {
			kind: "source",
			evaluate(_, feature) {
				const value = feature && feature.properties ? feature.properties[parameters.property] : void 0;
				if (value === void 0) return coalesce$1(parameters.default, propertySpec.default);
				return innerFun(parameters, propertySpec, value, hashedStops, categoricalKeyType);
			}
		};
	}
	function coalesce$1(a, b, c) {
		if (a !== void 0) return a;
		if (b !== void 0) return b;
		if (c !== void 0) return c;
	}
	function evaluateCategoricalFunction(parameters, propertySpec, input, hashedStops, keyType) {
		return coalesce$1(typeof input === keyType ? hashedStops[input] : void 0, parameters.default, propertySpec.default);
	}
	function evaluateIntervalFunction(parameters, propertySpec, input) {
		if (getType(input) !== "number") return coalesce$1(parameters.default, propertySpec.default);
		const n = parameters.stops.length;
		if (n === 1) return parameters.stops[0][1];
		if (input <= parameters.stops[0][0]) return parameters.stops[0][1];
		if (input >= parameters.stops[n - 1][0]) return parameters.stops[n - 1][1];
		const index = findStopLessThanOrEqualTo(parameters.stops.map((stop) => stop[0]), input, "");
		return parameters.stops[index][1];
	}
	function evaluateExponentialFunction(parameters, propertySpec, input) {
		const base = parameters.base !== void 0 ? parameters.base : 1;
		if (getType(input) !== "number") return coalesce$1(parameters.default, propertySpec.default);
		const n = parameters.stops.length;
		if (n === 1) return parameters.stops[0][1];
		if (input <= parameters.stops[0][0]) return parameters.stops[0][1];
		if (input >= parameters.stops[n - 1][0]) return parameters.stops[n - 1][1];
		const index = findStopLessThanOrEqualTo(parameters.stops.map((stop) => stop[0]), input, "");
		const t = interpolationFactor(input, base, parameters.stops[index][0], parameters.stops[index + 1][0]);
		const outputLower = parameters.stops[index][1];
		const outputUpper = parameters.stops[index + 1][1];
		const interp = interpolateFactory[propertySpec.type] || identityFunction;
		if (typeof outputLower.evaluate === "function") return { evaluate(...args) {
			const evaluatedLower = outputLower.evaluate.apply(void 0, args);
			const evaluatedUpper = outputUpper.evaluate.apply(void 0, args);
			if (evaluatedLower === void 0 || evaluatedUpper === void 0) return;
			return interp(evaluatedLower, evaluatedUpper, t, parameters.colorSpace);
		} };
		return interp(outputLower, outputUpper, t, parameters.colorSpace);
	}
	function evaluateIdentityFunction(parameters, propertySpec, input) {
		switch (propertySpec.type) {
			case "color":
				input = Color.parse(input);
				break;
			case "formatted":
				input = Formatted.fromString(input.toString());
				break;
			case "resolvedImage":
				input = ResolvedImage.fromString(input.toString());
				break;
			case "padding":
				input = Padding.parse(input);
				break;
			case "colorArray":
				input = ColorArray.parse(input);
				break;
			case "numberArray":
				input = NumberArray.parse(input);
				break;
			default: if (getType(input) !== propertySpec.type && (propertySpec.type !== "enum" || !propertySpec.values[input])) input = void 0;
		}
		return coalesce$1(input, parameters.default, propertySpec.default);
	}
	/**
	* Returns a ratio that can be used to interpolate between exponential function
	* stops.
	*
	* How it works:
	* Two consecutive stop values define a (scaled and shifted) exponential
	* function `f(x) = a * base^x + b`, where `base` is the user-specified base,
	* and `a` and `b` are constants affording sufficient degrees of freedom to fit
	* the function to the given stops.
	*
	* Here's a bit of algebra that lets us compute `f(x)` directly from the stop
	* values without explicitly solving for `a` and `b`:
	*
	* First stop value: `f(x0) = y0 = a * base^x0 + b`
	* Second stop value: `f(x1) = y1 = a * base^x1 + b`
	* => `y1 - y0 = a(base^x1 - base^x0)`
	* => `a = (y1 - y0)/(base^x1 - base^x0)`
	*
	* Desired value: `f(x) = y = a * base^x + b`
	* => `f(x) = y0 + a * (base^x - base^x0)`
	*
	* From the above, we can replace the `a` in `a * (base^x - base^x0)` and do a
	* little algebra:
	* ```
	* a * (base^x - base^x0) = (y1 - y0)/(base^x1 - base^x0) * (base^x - base^x0)
	*                     = (y1 - y0) * (base^x - base^x0) / (base^x1 - base^x0)
	* ```
	*
	* If we let `(base^x - base^x0) / (base^x1 base^x0)`, then we have
	* `f(x) = y0 + (y1 - y0) * ratio`.  In other words, `ratio` may be treated as
	* an interpolation factor between the two stops' output values.
	*
	* (Note: a slightly different form for `ratio`,
	* `(base^(x-x0) - 1) / (base^(x1-x0) - 1) `, is equivalent, but requires fewer
	* expensive `Math.pow()` operations.)
	*
	* @private
	*/
	function interpolationFactor(input, base, lowerValue, upperValue) {
		const difference = upperValue - lowerValue;
		const progress = input - lowerValue;
		if (difference === 0) return 0;
		else if (base === 1) return progress / difference;
		else return (Math.pow(base, progress) - 1) / (Math.pow(base, difference) - 1);
	}

	// src/expression/index.ts
	var StyleExpression = class {
		constructor(expression, rootKey, propertySpec, globalState) {
			this.expression = expression;
			this._warningHistory = {};
			this._evaluator = new EvaluationContext();
			this._defaultValue = propertySpec ? getDefaultValue(propertySpec) : null;
			this._enumValues = propertySpec && propertySpec.type === "enum" ? propertySpec.values : null;
			this._globalState = globalState;
			this._rootKey = rootKey;
		}
		evaluateWithoutErrorHandling(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			this._evaluator.globals = globals;
			this._evaluator.feature = feature;
			this._evaluator.featureState = featureState;
			this._evaluator.canonical = canonical;
			this._evaluator.availableImages = availableImages || null;
			this._evaluator.formattedSection = formattedSection;
			return this.expression.evaluate(this._evaluator);
		}
		evaluate(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			this._evaluator.globals = globals;
			this._evaluator.feature = feature || null;
			this._evaluator.featureState = featureState || null;
			this._evaluator.canonical = canonical;
			this._evaluator.availableImages = availableImages || null;
			this._evaluator.formattedSection = formattedSection || null;
			try {
				const val = this.expression.evaluate(this._evaluator);
				if (val === null || val === void 0 || typeof val === "number" && val !== val) return this._defaultValue;
				if (this._enumValues && !(val in this._enumValues)) throw new RuntimeError(`Expected value to be one of ${Object.keys(this._enumValues).map((v) => JSON.stringify(v)).join(", ")}, but found ${JSON.stringify(val)} instead.`, "");
				return val;
			} catch (e) {
				const path = e instanceof RuntimeError ? e.path : "";
				const dedupKey = `${path}|${e.message}`;
				if (!this._warningHistory[dedupKey]) {
					this._warningHistory[dedupKey] = true;
					if (typeof console !== "undefined") console.warn(formatRuntimeWarning(this._rootKey, path, e.message, this._defaultValue));
				}
				return this._defaultValue;
			}
		}
	};
	/**
	* Builds the warning logged when an expression or legacy function fails at
	* evaluation: a `rootKey + index path` location prefix, plus the fallback
	* value being used.
	* @param rootKey Caller-supplied location of the expression in the style JSON
	* @param path Index path of the throwing sub-expression ('' for the root)
	* @param message The error message from the failed evaluation
	* @param defaultValue The value being fallen back to
	* @returns The formatted warning string
	*/
	function formatRuntimeWarning(rootKey, path, message, defaultValue) {
		return `${rootKey}${path}: ${message}${defaultValue == null ? "" : ` Falling back to ${String(defaultValue)}.`}`;
	}
	/**
	* Rejects a missing or empty root key. The location prefix is what makes
	* runtime warnings actionable, so callers must always supply one; failing
	* here surfaces the programmer error at style load instead of producing
	* unattributable warnings at render time.
	* @param rootKey The root key to check
	*/
	function assertRootKey(rootKey) {
		if (!rootKey) throw new Error("rootKey must identify the location of the expression in the style JSON, e.g. \"layers[3].paint.line-width\".");
	}
	function isExpression(expression) {
		return Array.isArray(expression) && expression.length > 0 && typeof expression[0] === "string" && getOwn(expressions$1, expression[0]) !== void 0;
	}
	/**
	* Parse and typecheck the given style spec JSON expression.  If
	* options.defaultValue is provided, then the resulting StyleExpression's
	* `evaluate()` method will handle errors by logging a warning (once per
	* message) and returning the default value.  Otherwise, it will throw
	* evaluation errors.
	*
	* @private
	*/
	function createExpression(expression, rootKey, propertySpec, globalState) {
		assertRootKey(rootKey);
		const parser = new ParsingContext(expressions$1, isExpressionConstant, [], propertySpec ? getExpectedType(propertySpec) : void 0);
		const parsed = parser.parse(expression, void 0, void 0, void 0, propertySpec && propertySpec.type === "string" ? { typeAnnotation: "coerce" } : void 0);
		if (!parsed) return error(parser.errors);
		return success(new StyleExpression(parsed, rootKey, propertySpec, globalState));
	}
	var ZoomConstantExpression = class {
		constructor(kind, expression, globalState) {
			this.kind = kind;
			this._styleExpression = expression;
			this.isStateDependent = kind !== "constant" && !isStateConstant(expression.expression);
			this.globalStateRefs = findGlobalStateRefs(expression.expression);
			this._globalState = globalState;
		}
		evaluateWithoutErrorHandling(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			return this._styleExpression.evaluateWithoutErrorHandling(globals, feature, featureState, canonical, availableImages, formattedSection);
		}
		evaluate(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			return this._styleExpression.evaluate(globals, feature, featureState, canonical, availableImages, formattedSection);
		}
	};
	var ZoomDependentExpression = class {
		constructor(kind, expression, zoomStops, interpolationType, globalState) {
			this.kind = kind;
			this.zoomStops = zoomStops;
			this._styleExpression = expression;
			this.isStateDependent = kind !== "camera" && !isStateConstant(expression.expression);
			this.globalStateRefs = findGlobalStateRefs(expression.expression);
			this.interpolationType = interpolationType;
			this._globalState = globalState;
		}
		evaluateWithoutErrorHandling(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			return this._styleExpression.evaluateWithoutErrorHandling(globals, feature, featureState, canonical, availableImages, formattedSection);
		}
		evaluate(globals, feature, featureState, canonical, availableImages, formattedSection) {
			if (this._globalState) globals = addGlobalState(globals, this._globalState);
			return this._styleExpression.evaluate(globals, feature, featureState, canonical, availableImages, formattedSection);
		}
		interpolationFactor(input, lower, upper) {
			if (this.interpolationType) return Interpolate.interpolationFactor(this.interpolationType, input, lower, upper);
			else return 0;
		}
	};
	function isZoomExpression(expression) {
		return expression._styleExpression !== void 0;
	}
	function createPropertyExpression(expressionInput, rootKey, propertySpec, globalState) {
		const expression = createExpression(expressionInput, rootKey, propertySpec, globalState);
		if (expression.result === "error") return expression;
		const parsed = expression.value.expression;
		const isFeatureConstantResult = isFeatureConstant(parsed);
		if (!isFeatureConstantResult && !supportsPropertyExpression(propertySpec)) return error([new ExpressionParsingError("", "data expressions not supported")]);
		const isZoomConstant = isGlobalPropertyConstant(parsed, ["zoom"]);
		if (!isZoomConstant && !supportsZoomExpression(propertySpec)) return error([new ExpressionParsingError("", "zoom expressions not supported")]);
		if (!isGlobalPropertyConstant(parsed, cameraExpressions)) return error([new ExpressionParsingError("", cameraExpressionsError)]);
		const zoomCurve = findZoomCurve(parsed);
		if (!zoomCurve && !isZoomConstant) return error([new ExpressionParsingError("", "\"zoom\" expression may only be used as input to a top-level \"step\" or \"interpolate\" expression.")]);
		else if (zoomCurve instanceof ExpressionParsingError) return error([zoomCurve]);
		else if (zoomCurve instanceof Interpolate && !supportsInterpolation(propertySpec)) return error([new ExpressionParsingError("", "\"interpolate\" expressions cannot be used with this property")]);
		if (!zoomCurve) return success(isFeatureConstantResult ? new ZoomConstantExpression("constant", expression.value, globalState) : new ZoomConstantExpression("source", expression.value, globalState));
		const interpolationType = zoomCurve instanceof Interpolate ? zoomCurve.interpolation : void 0;
		return success(isFeatureConstantResult ? new ZoomDependentExpression("camera", expression.value, zoomCurve.labels, interpolationType, globalState) : new ZoomDependentExpression("composite", expression.value, zoomCurve.labels, interpolationType, globalState));
	}
	var StylePropertyFunction = class StylePropertyFunction {
		constructor(parameters, rootKey, specification) {
			this.isStateDependent = false;
			this.globalStateRefs = /* @__PURE__ */ new Set();
			this._globalState = null;
			assertRootKey(rootKey);
			this._parameters = parameters;
			this._specification = specification;
			this._rootKey = rootKey;
			this._defaultValue = getDefaultValue(specification);
			this._warningHistory = {};
			const fn = createFunction(this._parameters, this._specification);
			this.kind = fn.kind;
			this.interpolationFactor = fn.interpolationFactor;
			this.zoomStops = fn.zoomStops;
			this.interpolationType = fn.interpolationType;
			this._innerEvaluate = fn.evaluate;
		}
		/**
		* Evaluates the legacy function, handling a runtime throw (e.g. interpolating
		* mismatched value types) by warning with the property location and falling
		* back to the spec default, mirroring {@link StyleExpression.evaluate}.
		* @param globals Global evaluation properties (e.g. zoom)
		* @param feature The feature being evaluated, if any
		* @returns The function result, or the spec default if evaluation throws
		*/
		evaluate(globals, feature) {
			try {
				return this._innerEvaluate(globals, feature);
			} catch (e) {
				const message = e instanceof Error ? e.message : String(e);
				const dedupKey = `|${message}`;
				if (!this._warningHistory[dedupKey]) {
					this._warningHistory[dedupKey] = true;
					if (typeof console !== "undefined") console.warn(formatRuntimeWarning(this._rootKey, "", message, this._defaultValue));
				}
				return this._defaultValue;
			}
		}
		static deserialize(serialized) {
			return new StylePropertyFunction(serialized._parameters, serialized._rootKey, serialized._specification);
		}
		static serialize(input) {
			return {
				_parameters: input._parameters,
				_specification: input._specification,
				_rootKey: input._rootKey
			};
		}
	};
	function normalizePropertyExpression(value, rootKey, specification, globalState) {
		if (isFunction$1(value)) return new StylePropertyFunction(value, rootKey, specification);
		else if (isExpression(value)) {
			const expression = createPropertyExpression(value, rootKey, specification, globalState);
			if (expression.result === "error") throw new Error(expression.value.map((err) => `${err.key}: ${err.message}`).join(", "));
			return expression.value;
		} else {
			let constant = value;
			if (specification.type === "color" && typeof value === "string") constant = Color.parse(value);
			else if (specification.type === "padding" && (typeof value === "number" || Array.isArray(value))) constant = Padding.parse(value);
			else if (specification.type === "numberArray" && (typeof value === "number" || Array.isArray(value))) constant = NumberArray.parse(value);
			else if (specification.type === "colorArray" && (typeof value === "string" || Array.isArray(value))) constant = ColorArray.parse(value);
			else if (specification.type === "variableAnchorOffsetCollection" && Array.isArray(value)) constant = VariableAnchorOffsetCollection.parse(value);
			else if (specification.type === "projectionDefinition" && typeof value === "string") constant = ProjectionDefinition.parse(value);
			return {
				globalStateRefs: /* @__PURE__ */ new Set(),
				_globalState: null,
				kind: "constant",
				evaluate: () => constant
			};
		}
	}
	function findZoomCurve(expression, seen = /* @__PURE__ */ new Map()) {
		if (seen.has(expression)) return seen.get(expression);
		let result = null;
		if (expression instanceof Let) result = findZoomCurve(expression.result, seen);
		else if (expression instanceof Coalesce) for (const arg of expression.args) {
			result = findZoomCurve(arg, seen);
			if (result) break;
		}
		else if ((expression instanceof Step || expression instanceof Interpolate) && expression.input instanceof CompoundExpression && expression.input.name === "zoom") result = expression;
		if (result instanceof ExpressionParsingError) {
			seen.set(expression, result);
			return result;
		}
		expression.eachChild((child) => {
			const childResult = findZoomCurve(child, seen);
			if (childResult instanceof ExpressionParsingError) result = childResult;
			else if (!result && childResult) result = new ExpressionParsingError("", "\"zoom\" expression may only be used as input to a top-level \"step\" or \"interpolate\" expression.");
			else if (result && childResult && result !== childResult) result = new ExpressionParsingError("", "Only one zoom-based \"step\" or \"interpolate\" subexpression may be used in an expression.");
		});
		seen.set(expression, result);
		return result;
	}
	function findGlobalStateRefs(expression, results = /* @__PURE__ */ new Set()) {
		if (expression instanceof GlobalState) results.add(expression.key);
		expression.eachChild((childExpression) => {
			findGlobalStateRefs(childExpression, results);
		});
		return results;
	}
	function getExpectedType(spec) {
		const types = {
			color: ColorType,
			string: StringType,
			number: NumberType,
			enum: StringType,
			boolean: BooleanType,
			formatted: FormattedType,
			padding: PaddingType,
			numberArray: NumberArrayType,
			colorArray: ColorArrayType,
			projectionDefinition: ProjectionDefinitionType,
			resolvedImage: ResolvedImageType,
			variableAnchorOffsetCollection: VariableAnchorOffsetCollectionType
		};
		if (spec.type === "array") return array(types[spec.value] || ValueType, spec.length);
		return types[spec.type];
	}
	function getDefaultValue(spec) {
		if (spec.type === "color" && isFunction$1(spec.default)) return new Color(0, 0, 0, 0);
		switch (spec.type) {
			case "color": return Color.parse(spec.default) || null;
			case "padding": return Padding.parse(spec.default) || null;
			case "numberArray": return NumberArray.parse(spec.default) || null;
			case "colorArray": return ColorArray.parse(spec.default) || null;
			case "variableAnchorOffsetCollection": return VariableAnchorOffsetCollection.parse(spec.default) || null;
			case "projectionDefinition": return ProjectionDefinition.parse(spec.default) || null;
			default: return spec.default === void 0 ? null : spec.default;
		}
	}
	function addGlobalState(globals, globalState) {
		const { zoom, pitch, bearing, distanceFromCamera, heatmapDensity, elevation, lineProgress, isSupportedScript, accumulated } = globals ?? {};
		return {
			zoom,
			pitch,
			bearing,
			distanceFromCamera,
			heatmapDensity,
			elevation,
			lineProgress,
			isSupportedScript,
			accumulated,
			globalState
		};
	}

	// src/feature_filter/index.ts
	function classifyChildren(children) {
		let sawLegacy = false;
		for (const child of children) {
			const classification = classifyFilter(child);
			if (classification === "expression") return "expression";
			if (classification === "legacy") sawLegacy = true;
		}
		return sawLegacy ? "legacy" : "neutral";
	}
	function classifyFilter(filter) {
		if (typeof filter === "boolean") return "neutral";
		if (!Array.isArray(filter) || filter.length === 0) return "legacy";
		switch (filter[0]) {
			case "has":
				if (filter.length < 2 || filter[1] === "$id" || filter[1] === "$type") return "legacy";
				return filter.length === 2 ? "neutral" : "expression";
			case "in": return filter.length >= 3 && (typeof filter[1] !== "string" || Array.isArray(filter[2])) ? "expression" : "legacy";
			case "!in":
			case "!has": return "legacy";
			case "==":
			case "!=":
			case ">":
			case ">=":
			case "<":
			case "<=": return filter.length !== 3 || Array.isArray(filter[1]) || Array.isArray(filter[2]) ? "expression" : "legacy";
			case "none": return "legacy";
			case "any":
			case "all": return classifyChildren(filter.slice(1));
			default: return "expression";
		}
	}
	function isExpressionFilter(filter) {
		return classifyFilter(filter) !== "legacy";
	}
	function getFilterPropertyExpression(property) {
		if (property === "$type") return ["geometry-type"];
		if (property === "$id") return ["id"];
		return ["get", property];
	}
	function getLegacyFilterExpressionSuggestion(filter) {
		switch (filter[0]) {
			case "==":
			case "!=":
			case "<":
			case "<=":
			case ">":
			case ">=":
				if (filter.length !== 3 || typeof filter[1] !== "string") return null;
				return [
					filter[0],
					getFilterPropertyExpression(filter[1]),
					filter[2]
				];
			case "in":
			case "!in": {
				if (filter.length < 2 || typeof filter[1] !== "string") return null;
				const expression = [
					"in",
					getFilterPropertyExpression(filter[1]),
					["literal", filter.slice(2)]
				];
				return filter[0] === "!in" ? ["!", expression] : expression;
			}
			case "has":
			case "!has": {
				if (filter.length !== 2 || typeof filter[1] !== "string") return null;
				if (filter[1] === "$type" || filter[1] === "$id") return null;
				const expression = ["has", filter[1]];
				return filter[0] === "!has" ? ["!", expression] : expression;
			}
			default: return null;
		}
	}
	function getMixedFilterMessage(filter) {
		if ((filter[0] === "<" || filter[0] === "<=" || filter[0] === ">" || filter[0] === ">=") && filter[1] === "$type") return `"$type" cannot be use with operator "${filter[0]}"`;
		const suggestion = getLegacyFilterExpressionSuggestion(filter);
		if (suggestion) return `Mixing deprecated filter syntax with expression syntax is not supported. Replace ${JSON.stringify(filter)} with ${JSON.stringify(suggestion)}.`;
		return `Mixing deprecated filter syntax with expression syntax is not supported. Convert ${JSON.stringify(filter)} to expression syntax.`;
	}
	function checkChild(index, path, filter) {
		const child = filter[index];
		if (!Array.isArray(child)) return null;
		if (!isExpressionFilter(child)) return {
			path: path.concat(index),
			legacyFilter: child
		};
		return findMixedLegacyFilter(child, path.concat(index));
	}
	function findMixedLegacyFilter(filter, path = []) {
		if (!Array.isArray(filter) || filter.length < 1) return null;
		switch (filter[0]) {
			case "all":
			case "any":
			case "none":
				for (let i = 1; i < filter.length; i++) {
					const diagnostic = checkChild(i, path, filter);
					if (diagnostic) return diagnostic;
				}
				break;
			case "!": {
				const diagnostic = checkChild(1, path, filter);
				if (diagnostic) return diagnostic;
				break;
			}
			case "case": for (let i = 1; i < filter.length - 1; i += 2) {
				const diagnostic = checkChild(i, path, filter);
				if (diagnostic) return diagnostic;
			}
		}
		return null;
	}
	function warnAboutMixedLegacyFilter(filter, rootKey) {
		const diagnostic = findMixedLegacyFilter(filter);
		if (!diagnostic || typeof console === "undefined") return;
		const path = diagnostic.path.map((index) => `[${index}]`).join("");
		console.warn(`${rootKey}${path}: ${getMixedFilterMessage(diagnostic.legacyFilter)}`);
	}
	const filterSpec = {
		type: "boolean",
		default: false,
		transition: false,
		"property-type": "data-driven",
		expression: {
			interpolated: false,
			parameters: [
				"zoom",
				"feature",
				"pitch",
				"bearing",
				"distance-from-camera"
			]
		}
	};
	/**
	* Given a filter expressed as nested arrays, return a new function
	* that evaluates whether a given feature (with a .properties or .tags property)
	* passes its test.
	*
	* @private
	* @param filter MapLibre filter
	* @param rootKey Location of the filter in the style JSON (e.g. `layers[3].filter`),
	* used to prefix runtime warnings
	* @param [globalState] Global state object to be used for evaluating 'global-state' expressions
	* @returns filter-evaluating function
	*/
	function featureFilter(filter, rootKey, globalState) {
		if (filter === null || filter === void 0) return {
			filter: () => true,
			needGeometry: false,
			needCamera: false,
			getGlobalStateRefs: () => /* @__PURE__ */ new Set()
		};
		if (!isExpressionFilter(filter)) filter = convertFilter$1(filter);
		else warnAboutMixedLegacyFilter(filter, rootKey);
		const compiled = createExpression(filter, rootKey, filterSpec, globalState);
		if (compiled.result === "error") throw new Error(compiled.value.map((err) => `${err.key}: ${err.message}`).join(", "));
		else return {
			filter: (globalProperties, feature, canonical) => compiled.value.evaluate(globalProperties, feature, {}, canonical),
			needGeometry: geometryNeeded(filter),
			needCamera: !isGlobalPropertyConstant(compiled.value.expression, cameraExpressions),
			getGlobalStateRefs: () => findGlobalStateRefs(compiled.value.expression)
		};
	}
	/**
	* Returns the part of a filter that can be applied before the camera is known: the conditions of its top-level `all`
	* that don't read the camera. A feature that fails it fails the whole filter, so a renderer can drop the feature when
	* it builds a tile and leave the rest of the filter to symbol placement. Two filters with the same camera-independent
	* part build the same tiles.
	* @param filter - the filter, in either syntax
	* @param rootKey - where the filter is in the style, e.g. `layers[3].filter`
	* @returns the filter itself when it doesn't read the camera or doesn't compile, the conditions of its top-level `all`
	* that don't read the camera, or `undefined` when no condition is left
	*/
	function getCameraIndependentFilter(filter, rootKey) {
		if (filter === null || filter === void 0) return void 0;
		if (!isExpressionFilter(filter)) return filter;
		const compiled = createExpression(filter, rootKey, filterSpec);
		if (compiled.result === "error") return filter;
		const expression = compiled.value.expression;
		if (isGlobalPropertyConstant(expression, cameraExpressions)) return filter;
		if (!(expression instanceof CompoundExpression && expression.name === "all")) return void 0;
		const cameraIndependent = filter.slice(1).filter((_, index) => isGlobalPropertyConstant(expression.args[index], cameraExpressions));
		return cameraIndependent.length > 0 ? ["all", ...cameraIndependent] : void 0;
	}
	function compare(a, b) {
		return a < b ? -1 : a > b ? 1 : 0;
	}
	function geometryNeeded(filter) {
		if (!Array.isArray(filter)) return false;
		if (filter[0] === "within" || filter[0] === "distance") return true;
		for (let index = 1; index < filter.length; index++) if (geometryNeeded(filter[index])) return true;
		return false;
	}
	function convertFilter$1(filter) {
		if (!filter) return true;
		const op = filter[0];
		if (filter.length <= 1) return op !== "any";
		return op === "==" ? convertComparisonOp$1(filter[1], filter[2], "==") : op === "!=" ? convertNegation(convertComparisonOp$1(filter[1], filter[2], "==")) : op === "<" || op === ">" || op === "<=" || op === ">=" ? convertComparisonOp$1(filter[1], filter[2], op) : op === "any" ? convertDisjunctionOp(filter.slice(1)) : op === "all" ? ["all"].concat(filter.slice(1).map(convertFilter$1)) : op === "none" ? ["all"].concat(filter.slice(1).map(convertFilter$1).map(convertNegation)) : op === "in" ? convertInOp$1(filter[1], filter.slice(2)) : op === "!in" ? convertNegation(convertInOp$1(filter[1], filter.slice(2))) : op === "has" ? convertHasOp$1(filter[1]) : op === "!has" ? convertNegation(convertHasOp$1(filter[1])) : true;
	}
	function convertComparisonOp$1(property, value, op) {
		switch (property) {
			case "$type": return [`filter-type-${op}`, value];
			case "$id": return [`filter-id-${op}`, value];
			default: return [
				`filter-${op}`,
				property,
				value
			];
		}
	}
	function convertDisjunctionOp(filters) {
		return ["any"].concat(filters.map(convertFilter$1));
	}
	function convertInOp$1(property, values) {
		if (values.length === 0) return false;
		switch (property) {
			case "$type": return ["filter-type-in", ["literal", values]];
			case "$id": return ["filter-id-in", ["literal", values]];
			default: if (values.length > 200 && !values.some((v) => typeof v !== typeof values[0])) return [
				"filter-in-large",
				property,
				["literal", values.sort(compare)]
			];
			else return [
				"filter-in-small",
				property,
				["literal", values]
			];
		}
	}
	function convertHasOp$1(property) {
		switch (property) {
			case "$type": return true;
			case "$id": return ["filter-has-id"];
			default: return ["filter-has", property];
		}
	}
	function convertNegation(filter) {
		return ["!", filter];
	}

	// src/feature_filter/convert.ts
	function convertFilter(filter, expectedTypes = {}) {
		if (isExpressionFilter(filter)) return filter;
		if (!filter) return true;
		const legacyFilter = filter;
		const legacyOp = legacyFilter[0];
		if (filter.length <= 1) return legacyOp !== "any";
		switch (legacyOp) {
			case "==":
			case "!=":
			case "<":
			case ">":
			case "<=":
			case ">=": {
				const [, property, value] = filter;
				return convertComparisonOp(property, value, legacyOp, expectedTypes);
			}
			case "any": {
				const [, ...conditions] = legacyFilter;
				return ["any", ...conditions.map((f) => {
					const types = {};
					const child = convertFilter(f, types);
					const typechecks = runtimeTypeChecks(types);
					return typechecks === true ? child : [
						"case",
						typechecks,
						child,
						false
					];
				})];
			}
			case "all": {
				const [, ...conditions] = legacyFilter;
				const children = conditions.map((f) => convertFilter(f, expectedTypes));
				return children.length > 1 ? ["all", ...children] : children[0];
			}
			case "none": {
				const [, ...conditions] = legacyFilter;
				return ["!", convertFilter(["any", ...conditions], {})];
			}
			case "in": {
				const [, property, ...values] = legacyFilter;
				return convertInOp(property, values);
			}
			case "!in": {
				const [, property, ...values] = legacyFilter;
				return convertInOp(property, values, true);
			}
			case "has": return convertHasOp(legacyFilter[1]);
			case "!has": return ["!", convertHasOp(legacyFilter[1])];
			default: return true;
		}
	}
	function runtimeTypeChecks(expectedTypes) {
		const conditions = [];
		for (const property in expectedTypes) {
			const get = property === "$id" ? ["id"] : ["get", property];
			conditions.push([
				"==",
				["typeof", get],
				expectedTypes[property]
			]);
		}
		if (conditions.length === 0) return true;
		if (conditions.length === 1) return conditions[0];
		return ["all", ...conditions];
	}
	function convertComparisonOp(property, value, op, expectedTypes) {
		let get;
		if (property === "$type") return [
			op,
			["geometry-type"],
			value
		];
		else if (property === "$id") get = ["id"];
		else get = ["get", property];
		if (expectedTypes && value !== null) expectedTypes[property] = typeof value;
		if (op === "==" && property !== "$id" && value === null) return [
			"all",
			["has", property],
			[
				"==",
				get,
				null
			]
		];
		else if (op === "!=" && property !== "$id" && value === null) return [
			"any",
			["!", ["has", property]],
			[
				"!=",
				get,
				null
			]
		];
		return [
			op,
			get,
			value
		];
	}
	function convertInOp(property, values, negate = false) {
		if (values.length === 0) return negate;
		let get;
		if (property === "$type") get = ["geometry-type"];
		else if (property === "$id") get = ["id"];
		else get = ["get", property];
		let uniformTypes = true;
		const type = typeof values[0];
		for (const value of values) if (typeof value !== type) {
			uniformTypes = false;
			break;
		}
		if (uniformTypes && (type === "string" || type === "number")) {
			const uniqueValues = values.sort().filter((v, i) => i === 0 || values[i - 1] !== v);
			return [
				"match",
				get,
				uniqueValues,
				!negate,
				negate
			];
		}
		if (negate) return ["all", ...values.map((v) => [
			"!=",
			get,
			v
		])];
		else return ["any", ...values.map((v) => [
			"==",
			get,
			v
		])];
	}
	function convertHasOp(property) {
		if (property === "$type") return true;
		else if (property === "$id") return [
			"!=",
			["id"],
			null
		];
		else return ["has", property];
	}

	// src/function/convert.ts
	function convertLiteral(value) {
		return typeof value === "object" ? ["literal", value] : value;
	}
	function convertFunction(parameters, propertySpec) {
		let stops = parameters.stops;
		if (!stops) return convertIdentityFunction(parameters, propertySpec);
		const zoomAndFeatureDependent = stops && typeof stops[0][0] === "object";
		const featureDependent = zoomAndFeatureDependent || parameters.property !== void 0;
		const zoomDependent = zoomAndFeatureDependent || !featureDependent;
		stops = stops.map((stop) => {
			if (!featureDependent && propertySpec.tokens && typeof stop[1] === "string") return [stop[0], convertTokenString(stop[1])];
			return [stop[0], convertLiteral(stop[1])];
		});
		if (zoomAndFeatureDependent) return convertZoomAndPropertyFunction(parameters, propertySpec, stops);
		else if (zoomDependent) return convertZoomFunction(parameters, propertySpec, stops);
		else return convertPropertyFunction(parameters, propertySpec, stops);
	}
	function convertIdentityFunction(parameters, propertySpec) {
		const get = ["get", parameters.property];
		if (parameters.default === void 0) return propertySpec.type === "string" ? ["string", get] : get;
		else if (propertySpec.type === "enum") return [
			"match",
			get,
			Object.keys(propertySpec.values),
			get,
			parameters.default
		];
		else {
			const expression = [
				propertySpec.type === "color" ? "to-color" : propertySpec.type,
				get,
				convertLiteral(parameters.default)
			];
			if (propertySpec.type === "array") expression.splice(1, 0, propertySpec.value, propertySpec.length || null);
			return expression;
		}
	}
	function getInterpolateOperator(parameters) {
		switch (parameters.colorSpace) {
			case "hcl": return "interpolate-hcl";
			case "lab": return "interpolate-lab";
			case "oklch": return "interpolate-oklch";
			case "oklab": return "interpolate-oklab";
			default: return "interpolate";
		}
	}
	function convertZoomAndPropertyFunction(parameters, propertySpec, stops) {
		const featureFunctionParameters = {};
		const featureFunctionStops = {};
		const zoomStops = [];
		for (let s = 0; s < stops.length; s++) {
			const stop = stops[s];
			const zoom = stop[0].zoom;
			if (featureFunctionParameters[zoom] === void 0) {
				featureFunctionParameters[zoom] = {
					zoom,
					type: parameters.type,
					property: parameters.property,
					default: parameters.default,
					colorSpace: parameters.colorSpace
				};
				featureFunctionStops[zoom] = [];
				zoomStops.push(zoom);
			}
			featureFunctionStops[zoom].push([stop[0].value, stop[1]]);
		}
		if (getFunctionType({}, propertySpec) === "exponential") {
			const expression = [
				getInterpolateOperator(parameters),
				["linear"],
				["zoom"]
			];
			for (const z of zoomStops) appendStopPair(expression, z, convertPropertyFunction(featureFunctionParameters[z], propertySpec, featureFunctionStops[z]), false);
			return expression;
		} else {
			const expression = ["step", ["zoom"]];
			for (const z of zoomStops) appendStopPair(expression, z, convertPropertyFunction(featureFunctionParameters[z], propertySpec, featureFunctionStops[z]), true);
			fixupDegenerateStepCurve(expression);
			return expression;
		}
	}
	function coalesce(a, b) {
		if (a !== void 0) return a;
		if (b !== void 0) return b;
	}
	function getFallback(parameters, propertySpec) {
		const defaultValue = convertLiteral(coalesce(parameters.default, propertySpec.default));
		if (defaultValue === void 0 && propertySpec.type === "resolvedImage") return "";
		return defaultValue;
	}
	function convertPropertyFunction(parameters, propertySpec, stops) {
		const type = getFunctionType(parameters, propertySpec);
		const get = ["get", parameters.property];
		if (type === "categorical" && typeof stops[0][0] === "boolean") {
			const expression = ["case"];
			for (const stop of stops) expression.push([
				"==",
				get,
				stop[0]
			], stop[1]);
			expression.push(getFallback(parameters, propertySpec));
			return expression;
		} else if (type === "categorical") {
			const expression = ["match", get];
			for (const stop of stops) appendStopPair(expression, stop[0], stop[1], false);
			expression.push(getFallback(parameters, propertySpec));
			return expression;
		} else if (type === "interval") {
			const expression = ["step", ["number", get]];
			for (const stop of stops) appendStopPair(expression, stop[0], stop[1], true);
			fixupDegenerateStepCurve(expression);
			return parameters.default === void 0 ? expression : [
				"case",
				[
					"==",
					["typeof", get],
					"number"
				],
				expression,
				convertLiteral(parameters.default)
			];
		} else if (type === "exponential") {
			const base = parameters.base !== void 0 ? parameters.base : 1;
			const expression = [
				getInterpolateOperator(parameters),
				base === 1 ? ["linear"] : ["exponential", base],
				["number", get]
			];
			for (const stop of stops) appendStopPair(expression, stop[0], stop[1], false);
			return parameters.default === void 0 ? expression : [
				"case",
				[
					"==",
					["typeof", get],
					"number"
				],
				expression,
				convertLiteral(parameters.default)
			];
		} else throw new Error(`Unknown property function type ${type}`);
	}
	function convertZoomFunction(parameters, propertySpec, stops, input = ["zoom"]) {
		const type = getFunctionType(parameters, propertySpec);
		let expression;
		let isStep = false;
		if (type === "interval") {
			expression = ["step", input];
			isStep = true;
		} else if (type === "exponential") {
			const base = parameters.base !== void 0 ? parameters.base : 1;
			expression = [
				getInterpolateOperator(parameters),
				base === 1 ? ["linear"] : ["exponential", base],
				input
			];
		} else throw new Error(`Unknown zoom function type "${type}"`);
		for (const stop of stops) appendStopPair(expression, stop[0], stop[1], isStep);
		fixupDegenerateStepCurve(expression);
		return expression;
	}
	function fixupDegenerateStepCurve(expression) {
		if (expression[0] === "step" && expression.length === 3) {
			expression.push(0);
			expression.push(expression[2]);
		}
	}
	function appendStopPair(curve, input, output, isStep) {
		if (curve.length > 3 && input === curve[curve.length - 2]) return;
		if (!(isStep && curve.length === 2)) curve.push(input);
		curve.push(output);
	}
	function getFunctionType(parameters, propertySpec) {
		if (parameters.type) return parameters.type;
		else return propertySpec.expression.interpolated ? "exponential" : "interval";
	}
	function convertTokenString(s) {
		const result = ["concat"];
		const re = /{([^{}]+)}/g;
		let pos = 0;
		for (let match = re.exec(s); match !== null; match = re.exec(s)) {
			const literal = s.slice(pos, re.lastIndex - match[0].length);
			pos = re.lastIndex;
			if (literal.length > 0) result.push(literal);
			result.push(["get", match[1]]);
		}
		if (result.length === 1) return s;
		if (pos < s.length) result.push(s.slice(pos));
		else if (result.length === 2) return ["to-string", result[1]];
		return result;
	}

	// src/visit.ts
	function getPropertyReference(propertyName) {
		for (let i = 0; i < v8_default.layout.length; i++) for (const key in v8_default[v8_default.layout[i]]) if (key === propertyName) return v8_default[v8_default.layout[i]][key];
		for (let i = 0; i < v8_default.paint.length; i++) for (const key in v8_default[v8_default.paint[i]]) if (key === propertyName) return v8_default[v8_default.paint[i]][key];
		return null;
	}
	function eachSource(style, callback) {
		for (const k in style.sources) callback(style.sources[k]);
	}
	function eachLayer(style, callback) {
		for (const layer of style.layers) callback(layer);
	}
	function eachProperty(style, options, callback) {
		function inner(layer, propertyType) {
			const properties = layer[propertyType];
			if (!properties) return;
			Object.keys(properties).forEach((key) => {
				callback({
					path: [
						layer.id,
						propertyType,
						key
					],
					key,
					value: properties[key],
					reference: getPropertyReference(key),
					set(x) {
						properties[key] = x;
					}
				});
			});
		}
		eachLayer(style, (layer) => {
			if (options.paint) inner(layer, "paint");
			if (options.layout) inner(layer, "layout");
		});
	}

	// src/group_by_layout.ts
	function stringify$1(obj) {
		const type = typeof obj;
		if (type === "number" || type === "boolean" || type === "string" || obj === void 0 || obj === null) return JSON.stringify(obj);
		if (Array.isArray(obj)) {
			let str = "[";
			for (const val of obj) str += `${stringify$1(val)},`;
			return `${str}]`;
		}
		const keys = Object.keys(obj).sort();
		let str = "{";
		for (let i = 0; i < keys.length; i++) str += `${JSON.stringify(keys[i])}:${stringify$1(obj[keys[i]])},`;
		return `${str}}`;
	}
	function getKey(layer) {
		let key = "";
		for (const k of refProperties) key += `/${stringify$1(layer[k])}`;
		return key;
	}
	/**
	* Groups layers by their layout-affecting properties.
	* These are the properties that were formerly used by explicit `ref` mechanism
	* for layers: 'type', 'source', 'source-layer', 'minzoom', 'maxzoom',
	* 'filter', and 'layout'.
	*
	* The input is not modified. The output layers are references to the
	* input layers.
	*
	* @param layers - an array of {@link LayerSpecification}.
	* @param cachedKeys - an object to keep already calculated keys.
	* @returns an array of arrays of {@link LayerSpecification} objects, where each inner array
	* contains layers that share the same layout-affecting properties.
	*/
	function groupByLayout(layers, cachedKeys) {
		const groups = {};
		for (let i = 0; i < layers.length; i++) {
			const k = cachedKeys && cachedKeys[layers[i].id] || getKey(layers[i]);
			if (cachedKeys) cachedKeys[layers[i].id] = k;
			let group = groups[k];
			if (!group) group = groups[k] = [];
			group.push(layers[i]);
		}
		const result = [];
		for (const k in groups) result.push(groups[k]);
		return result;
	}

	// src/empty.ts
	function emptyStyle() {
		const style = {};
		const version = latest["$version"];
		for (const styleKey in latest["$root"]) {
			const specification = latest["$root"][styleKey];
			if (specification.required) {
				let value = null;
				if (styleKey === "version") value = version;
				else if (specification.type === "array") value = [];
				else value = {};
				if (value != null) style[styleKey] = value;
			}
		}
		return style;
	}

	// src/validate/validate_constants.ts
	function validateConstants(options) {
		const key = options.key;
		const constants = options.value;
		if (constants) return [new ValidationError(key, constants, "constants have been deprecated as of v8")];
		else return [];
	}

	// src/validate/validate_object.ts
	function validateObject(options) {
		const key = options.key;
		const object = options.value;
		const elementSpecs = options.valueSpec || {};
		const elementValidators = options.objectElementValidators || {};
		const style = options.style;
		const styleSpec = options.styleSpec;
		const validateSpec = options.validateSpec;
		let errors = [];
		const type = getType(object);
		if (type !== "object") return [new ValidationError(key, object, `object expected, ${type} found`)];
		for (const objectKey in object) {
			const elementSpecKey = objectKey.split(".")[0];
			const elementSpec = getOwn(elementSpecs, elementSpecKey) || elementSpecs["*"];
			let validateElement;
			if (getOwn(elementValidators, elementSpecKey)) validateElement = elementValidators[elementSpecKey];
			else if (getOwn(elementSpecs, elementSpecKey)) {
				if (object[objectKey] === void 0) continue;
				validateElement = validateSpec;
			} else if (elementValidators["*"]) validateElement = elementValidators["*"];
			else if (elementSpecs["*"]) validateElement = validateSpec;
			else {
				errors.push(new ValidationError(key, object[objectKey], `unknown property "${objectKey}"`));
				continue;
			}
			errors = errors.concat(validateElement({
				key: (key ? `${key}.` : key) + objectKey,
				value: object[objectKey],
				valueSpec: elementSpec,
				style,
				styleSpec,
				object,
				objectKey,
				validateSpec
			}, object));
		}
		for (const elementSpecKey in elementSpecs) {
			if (elementValidators[elementSpecKey]) continue;
			if (elementSpecs[elementSpecKey].required && elementSpecs[elementSpecKey]["default"] === void 0 && object[elementSpecKey] === void 0) errors.push(new ValidationError(key, object, `missing required property "${elementSpecKey}"`));
		}
		return errors;
	}

	// src/validate/validate_array.ts
	function validateArray(options) {
		const array = options.value;
		const arraySpec = options.valueSpec;
		const validateSpec = options.validateSpec;
		const style = options.style;
		const styleSpec = options.styleSpec;
		const key = options.key;
		const validateArrayElement = options.arrayElementValidator || validateSpec;
		if (getType(array) !== "array") return [new ValidationError(key, array, `array expected, ${getType(array)} found`)];
		if (arraySpec.length && array.length !== arraySpec.length) return [new ValidationError(key, array, `array length ${arraySpec.length} expected, length ${array.length} found`)];
		let arrayElementSpec = {
			type: arraySpec.value,
			values: arraySpec.values
		};
		if (styleSpec.$version < 7) arrayElementSpec["function"] = arraySpec.function;
		if (getType(arraySpec.value) === "object") arrayElementSpec = arraySpec.value;
		let errors = [];
		for (let i = 0; i < array.length; i++) errors = errors.concat(validateArrayElement({
			array,
			arrayIndex: i,
			value: array[i],
			valueSpec: arrayElementSpec,
			validateSpec: options.validateSpec,
			style,
			styleSpec,
			key: `${key}[${i}]`
		}));
		return errors;
	}

	// src/validate/validate_number.ts
	function validateNumber(options) {
		const key = options.key;
		const value = options.value;
		const valueSpec = options.valueSpec;
		let type = getType(value);
		if (type === "number" && value !== value) type = "NaN";
		if (type !== "number") return [new ValidationError(key, value, `number expected, ${type} found`)];
		if ("minimum" in valueSpec && value < valueSpec.minimum) return [new ValidationError(key, value, `${value} is less than the minimum value ${valueSpec.minimum}`)];
		if ("maximum" in valueSpec && value > valueSpec.maximum) return [new ValidationError(key, value, `${value} is greater than the maximum value ${valueSpec.maximum}`)];
		return [];
	}

	// src/validate/validate_function.ts
	function validateFunction(options) {
		const functionValueSpec = options.valueSpec;
		const functionType = unbundle(options.value.type);
		let stopKeyType;
		let stopDomainValues = {};
		let previousStopDomainValue;
		let previousStopDomainZoom;
		const isZoomFunction = functionType !== "categorical" && options.value.property === void 0;
		const isPropertyFunction = !isZoomFunction;
		const isZoomAndPropertyFunction = getType(options.value.stops) === "array" && getType(options.value.stops[0]) === "array" && getType(options.value.stops[0][0]) === "object";
		const errors = validateObject({
			key: options.key,
			value: options.value,
			valueSpec: options.styleSpec.function,
			validateSpec: options.validateSpec,
			style: options.style,
			styleSpec: options.styleSpec,
			objectElementValidators: {
				stops: validateFunctionStops,
				default: validateFunctionDefault
			}
		});
		if (functionType === "identity" && isZoomFunction) errors.push(new ValidationError(options.key, options.value, "missing required property \"property\""));
		if (functionType !== "identity" && !options.value.stops) errors.push(new ValidationError(options.key, options.value, "missing required property \"stops\""));
		if (functionType === "exponential" && options.valueSpec.expression && !supportsInterpolation(options.valueSpec)) errors.push(new ValidationError(options.key, options.value, "exponential functions not supported"));
		if (options.styleSpec.$version >= 8) {
			if (isPropertyFunction && !supportsPropertyExpression(options.valueSpec)) errors.push(new ValidationError(options.key, options.value, "property functions not supported"));
			else if (isZoomFunction && !supportsZoomExpression(options.valueSpec)) errors.push(new ValidationError(options.key, options.value, "zoom functions not supported"));
		}
		if ((functionType === "categorical" || isZoomAndPropertyFunction) && options.value.property === void 0) errors.push(new ValidationError(options.key, options.value, "\"property\" property is required"));
		return errors;
		function validateFunctionStops(options) {
			if (functionType === "identity") return [new ValidationError(options.key, options.value, "identity function may not have a \"stops\" property")];
			let errors = [];
			const value = options.value;
			errors = errors.concat(validateArray({
				key: options.key,
				value,
				valueSpec: options.valueSpec,
				validateSpec: options.validateSpec,
				style: options.style,
				styleSpec: options.styleSpec,
				arrayElementValidator: validateFunctionStop
			}));
			if (getType(value) === "array" && value.length === 0) errors.push(new ValidationError(options.key, value, "array must have at least one stop"));
			return errors;
		}
		function validateFunctionStop(options) {
			let errors = [];
			const value = options.value;
			const key = options.key;
			if (getType(value) !== "array") return [new ValidationError(key, value, `array expected, ${getType(value)} found`)];
			if (value.length !== 2) return [new ValidationError(key, value, `array length 2 expected, length ${value.length} found`)];
			if (isZoomAndPropertyFunction) {
				if (getType(value[0]) !== "object") return [new ValidationError(key, value, `object expected, ${getType(value[0])} found`)];
				if (value[0].zoom === void 0) return [new ValidationError(key, value, "object stop key must have zoom")];
				if (value[0].value === void 0) return [new ValidationError(key, value, "object stop key must have value")];
				if (getType(value[0].zoom) !== "number") return [new ValidationError(`${key}[0].zoom`, value[0].zoom, `number expected, ${getType(value[0].zoom)} found`)];
				if (previousStopDomainZoom && previousStopDomainZoom > unbundle(value[0].zoom)) return [new ValidationError(key, value[0].zoom, "stop zoom values must appear in ascending order")];
				if (unbundle(value[0].zoom) !== previousStopDomainZoom) {
					previousStopDomainZoom = unbundle(value[0].zoom);
					previousStopDomainValue = void 0;
					stopDomainValues = {};
				}
				errors = errors.concat(validateObject({
					key: `${key}[0]`,
					value: value[0],
					valueSpec: { zoom: {} },
					validateSpec: options.validateSpec,
					style: options.style,
					styleSpec: options.styleSpec,
					objectElementValidators: {
						zoom: validateNumber,
						value: validateStopDomainValue
					}
				}));
			} else errors = errors.concat(validateStopDomainValue({
				key: `${key}[0]`,
				value: value[0],
				validateSpec: options.validateSpec,
				style: options.style,
				styleSpec: options.styleSpec
			}, value));
			if (isExpression(deepUnbundle(value[1]))) return errors.concat([new ValidationError(`${key}[1]`, value[1], "expressions are not allowed in function stops.")]);
			return errors.concat(options.validateSpec({
				key: `${key}[1]`,
				value: value[1],
				valueSpec: functionValueSpec,
				validateSpec: options.validateSpec,
				style: options.style,
				styleSpec: options.styleSpec
			}));
		}
		function validateStopDomainValue(options, stop) {
			const type = getType(options.value);
			const value = unbundle(options.value);
			const reportValue = options.value !== null ? options.value : stop;
			if (!stopKeyType) stopKeyType = type;
			else if (type !== stopKeyType) return [new ValidationError(options.key, reportValue, `${type} stop domain type must match previous stop domain type ${stopKeyType}`)];
			if (type !== "number" && type !== "string" && type !== "boolean") return [new ValidationError(options.key, reportValue, "stop domain value must be a number, string, or boolean")];
			if (type !== "number" && functionType !== "categorical") {
				let message = `number expected, ${type} found`;
				if (supportsPropertyExpression(functionValueSpec) && functionType === void 0) message += "\nIf you intended to use a categorical function, specify `\"type\": \"categorical\"`.";
				return [new ValidationError(options.key, reportValue, message)];
			}
			if (functionType === "categorical" && type === "number" && (!isFinite(value) || Math.floor(value) !== value)) return [new ValidationError(options.key, reportValue, `integer expected, found ${value}`)];
			if (functionType !== "categorical" && type === "number" && previousStopDomainValue !== void 0 && value < previousStopDomainValue) return [new ValidationError(options.key, reportValue, "stop domain values must appear in ascending order")];
			else previousStopDomainValue = value;
			if (functionType === "categorical" && value in stopDomainValues) return [new ValidationError(options.key, reportValue, "stop domain values must be unique")];
			else stopDomainValues[value] = true;
			return [];
		}
		function validateFunctionDefault(options) {
			return options.validateSpec({
				key: options.key,
				value: options.value,
				valueSpec: functionValueSpec,
				validateSpec: options.validateSpec,
				style: options.style,
				styleSpec: options.styleSpec
			});
		}
	}

	// src/validate/validate_expression.ts
	function validateExpression(options) {
		const expression = (options.expressionContext === "property" ? createPropertyExpression : createExpression)(deepUnbundle(options.value), options.key, options.valueSpec);
		if (expression.result === "error") return expression.value.map((error) => {
			return new ValidationError(`${options.key}${error.key}`, options.value, error.message);
		});
		const expressionObj = expression.value.expression || expression.value._styleExpression.expression;
		if (options.expressionContext === "property" && options.propertyKey === "text-font" && !expressionObj.outputDefined()) return [new ValidationError(options.key, options.value, `Invalid data expression for "${options.propertyKey}". Output values must be contained as literals within the expression.`)];
		if (options.expressionContext === "property" && options.propertyType === "layout" && !isStateConstant(expressionObj)) return [new ValidationError(options.key, options.value, "\"feature-state\" data expressions are not supported with layout properties.")];
		if (options.expressionContext === "filter" && !isStateConstant(expressionObj)) return [new ValidationError(options.key, options.value, "\"feature-state\" data expressions are not supported with filters.")];
		if (!(options.expressionContext === "filter" && options.layerType === "symbol") && !isGlobalPropertyConstant(expressionObj, cameraExpressions)) return [new ValidationError(options.key, options.value, cameraExpressionsError)];
		if (options.expressionContext && options.expressionContext.indexOf("cluster") === 0) {
			if (!isGlobalPropertyConstant(expressionObj, ["zoom", "feature-state"])) return [new ValidationError(options.key, options.value, "\"zoom\" and \"feature-state\" expressions are not supported with cluster properties.")];
			if (options.expressionContext === "cluster-initial" && !isFeatureConstant(expressionObj)) return [new ValidationError(options.key, options.value, "Feature data expressions are not supported with initial expression part of cluster properties.")];
		}
		return [];
	}

	// src/validate/validate_boolean.ts
	function validateBoolean(options) {
		const value = options.value;
		const key = options.key;
		const type = getType(value);
		if (type !== "boolean") return [new ValidationError(key, value, `boolean expected, ${type} found`)];
		return [];
	}

	// src/validate/validate_color.ts
	function validateColor(options) {
		const key = options.key;
		const value = options.value;
		const type = getType(value);
		if (type !== "string") return [new ValidationError(key, value, `color expected, ${type} found`)];
		if (!Color.parse(String(value))) return [new ValidationError(key, value, `color expected, "${value}" found`)];
		return [];
	}

	// src/validate/validate_enum.ts
	function validateEnum(options) {
		const key = options.key;
		const value = options.value;
		const valueSpec = options.valueSpec;
		const errors = [];
		if (Array.isArray(valueSpec.values)) {
			if (valueSpec.values.indexOf(unbundle(value)) === -1) errors.push(new ValidationError(key, value, `expected one of [${valueSpec.values.join(", ")}], ${JSON.stringify(value)} found`));
		} else if (Object.keys(valueSpec.values).indexOf(unbundle(value)) === -1) errors.push(new ValidationError(key, value, `expected one of [${Object.keys(valueSpec.values).join(", ")}], ${JSON.stringify(value)} found`));
		return errors;
	}

	// src/validate/validate_filter.ts
	function getValueAtPath(value, path) {
		let current = value;
		for (const index of path) current = current[index];
		return current;
	}
	/**
	* Reports a filter that mixes deprecated syntax into an expression tree as a *warning*.
	* @param options The validation options, used for the key and the un-unbundled value
	* @param value The unbundled filter to inspect
	* @returns A single warning, or an empty array when nothing is mixed
	*/
	function validateNoMixedLegacyFilter(options, value) {
		const diagnostic = findMixedLegacyFilter(value);
		if (!diagnostic) return [];
		const key = `${options.key}${diagnostic.path.map((index) => `[${index}]`).join("")}`;
		return [new ValidationError(key, getValueAtPath(options.value, diagnostic.path), getMixedFilterMessage(diagnostic.legacyFilter), null, "warning")];
	}
	function validateFilter(options) {
		const value = deepUnbundle(options.value);
		if (!isExpressionFilter(value)) return validateNonExpressionFilter(options);
		return [...validateNoMixedLegacyFilter(options, value), ...validateExpression({
			...options,
			expressionContext: "filter",
			valueSpec: { value: "boolean" }
		})];
	}
	function validateNonExpressionFilter(options) {
		const value = options.value;
		const key = options.key;
		if (getType(value) !== "array") return [new ValidationError(key, value, `array expected, ${getType(value)} found`)];
		const styleSpec = options.styleSpec;
		let type;
		let errors = [];
		if (value.length < 1) return [new ValidationError(key, value, "filter array must have at least 1 element")];
		errors = errors.concat(validateEnum({
			key: `${key}[0]`,
			value: value[0],
			valueSpec: styleSpec.filter_operator,
			style: options.style,
			styleSpec: options.styleSpec
		}));
		switch (unbundle(value[0])) {
			case "<":
			case "<=":
			case ">":
			case ">=": if (value.length >= 2 && unbundle(value[1]) === "$type") errors.push(new ValidationError(key, value, `"$type" cannot be use with operator "${value[0]}"`));
			case "==":
			case "!=": if (value.length !== 3) errors.push(new ValidationError(key, value, `filter array for operator "${value[0]}" must have 3 elements`));
			case "in":
			case "!in":
				if (value.length >= 2) {
					type = getType(value[1]);
					if (type !== "string") errors.push(new ValidationError(`${key}[1]`, value[1], `string expected, ${type} found`));
				}
				for (let i = 2; i < value.length; i++) {
					type = getType(value[i]);
					if (unbundle(value[1]) === "$type") errors = errors.concat(validateEnum({
						key: `${key}[${i}]`,
						value: value[i],
						valueSpec: styleSpec.geometry_type,
						style: options.style,
						styleSpec: options.styleSpec
					}));
					else if (type !== "string" && type !== "number" && type !== "boolean") errors.push(new ValidationError(`${key}[${i}]`, value[i], `string, number, or boolean expected, ${type} found`));
				}
				break;
			case "any":
			case "all":
			case "none":
				for (let i = 1; i < value.length; i++) errors = errors.concat(validateNonExpressionFilter({
					key: `${key}[${i}]`,
					value: value[i],
					style: options.style,
					styleSpec: options.styleSpec
				}));
				break;
			case "has":
			case "!has":
				type = getType(value[1]);
				if (value.length !== 2) errors.push(new ValidationError(key, value, `filter array for "${value[0]}" operator must have 2 elements`));
				else if (type !== "string") errors.push(new ValidationError(`${key}[1]`, value[1], `string expected, ${type} found`));
		}
		return errors;
	}

	// src/validate/validate_property.ts
	function validateProperty(options, propertyType) {
		const key = options.key;
		const validateSpec = options.validateSpec;
		const style = options.style;
		const styleSpec = options.styleSpec;
		const value = options.value;
		const propertyKey = options.objectKey;
		const layerSpec = typeof options.layerType === "string" ? getOwn(styleSpec, `${propertyType}_${options.layerType}`) : void 0;
		if (!layerSpec) return [];
		const transitionMatch = propertyKey.match(transitionPropertyRegExp);
		if (propertyType === "paint" && transitionMatch && getOwn(layerSpec, transitionMatch[1])?.transition) return validateSpec({
			key,
			value,
			valueSpec: styleSpec.transition,
			style,
			styleSpec
		});
		const valueSpec = options.valueSpec || getOwn(layerSpec, propertyKey);
		if (!valueSpec) return [new ValidationError(key, value, `unknown property "${propertyKey}"`)];
		let tokenMatch;
		if (getType(value) === "string" && supportsPropertyExpression(valueSpec) && !valueSpec.tokens && (tokenMatch = /^{([^}]+)}$/.exec(value))) return [new ValidationError(key, value, `"${propertyKey}" does not support interpolation syntax\nUse an identity property function instead: \`{ "type": "identity", "property": ${JSON.stringify(tokenMatch[1])} }\`.`)];
		const errors = [];
		if (options.layerType === "symbol") {
			if (propertyKey === "text-font" && isFunction$1(deepUnbundle(value)) && unbundle(value.type) === "identity") errors.push(new ValidationError(key, value, "\"text-font\" does not support identity functions"));
		}
		return errors.concat(validateSpec({
			key: options.key,
			value,
			valueSpec,
			style,
			styleSpec,
			expressionContext: "property",
			propertyType,
			propertyKey
		}));
	}

	// src/validate/validate_paint_property.ts
	function validatePaintProperty(options) {
		return validateProperty(options, "paint");
	}

	// src/validate/validate_layout_property.ts
	function validateLayoutProperty(options) {
		return validateProperty(options, "layout");
	}

	// src/validate/validate_layer.ts
	function validateLayer(options) {
		let errors = [];
		const layer = options.value;
		const key = options.key;
		const style = options.style;
		const styleSpec = options.styleSpec;
		if (getType(layer) !== "object") return [new ValidationError(key, layer, `object expected, ${getType(layer)} found`)];
		if (!layer.type && !layer.ref) errors.push(new ValidationError(key, layer, "either \"type\" or \"ref\" is required"));
		let type = unbundle(layer.type);
		const ref = unbundle(layer.ref);
		if (layer.id) {
			const layerId = unbundle(layer.id);
			for (let i = 0; i < options.arrayIndex; i++) {
				const otherLayer = style.layers[i];
				if (getType(otherLayer) === "object" && unbundle(otherLayer.id) === layerId) errors.push(new ValidationError(key, layer.id, `duplicate layer id "${toDisplayString(layer.id)}", previously used at line ${otherLayer.id.__line__}`));
			}
		}
		if ("ref" in layer) {
			[
				"type",
				"source",
				"source-layer",
				"filter",
				"layout"
			].forEach((p) => {
				if (p in layer) errors.push(new ValidationError(key, layer[p], `"${p}" is prohibited for ref layers`));
			});
			let parent;
			style.layers.forEach((layer) => {
				if (getType(layer) === "object" && unbundle(layer.id) === ref) parent = layer;
			});
			if (!parent) errors.push(new ValidationError(key, layer.ref, `ref layer "${toDisplayString(ref)}" not found`));
			else if (parent.ref) errors.push(new ValidationError(key, layer.ref, "ref cannot reference another ref layer"));
			else type = unbundle(parent.type);
		} else if (type !== "background") {
			if (!layer.source) errors.push(new ValidationError(key, layer, "missing required property \"source\""));
			else {
				const sourceId = toDisplayString(layer.source);
				const source = style.sources && getOwn(style.sources, sourceId);
				const sourceType = source && unbundle(source.type);
				if (!source) errors.push(new ValidationError(key, layer.source, `source "${sourceId}" not found`));
				else if (sourceType === "vector" && type === "raster") errors.push(new ValidationError(key, layer.source, `layer "${toDisplayString(layer.id)}" requires a raster source`));
				else if (sourceType !== "raster-dem" && type === "hillshade") errors.push(new ValidationError(key, layer.source, `layer "${toDisplayString(layer.id)}" requires a raster-dem source`));
				else if (sourceType !== "raster-dem" && type === "color-relief") errors.push(new ValidationError(key, layer.source, `layer "${toDisplayString(layer.id)}" requires a raster-dem source`));
				else if (sourceType === "raster" && type !== "raster") errors.push(new ValidationError(key, layer.source, `layer "${toDisplayString(layer.id)}" requires a vector source`));
				else if (sourceType === "vector" && !layer["source-layer"]) errors.push(new ValidationError(key, layer, `layer "${toDisplayString(layer.id)}" must specify a "source-layer"`));
				else if (sourceType === "raster-dem" && type !== "hillshade" && type !== "color-relief") errors.push(new ValidationError(key, layer.source, "raster-dem source can only be used with layer type 'hillshade' or 'color-relief'."));
				else if (type === "line" && layer.paint && layer.paint["line-gradient"] && (sourceType !== "geojson" || !source.lineMetrics)) errors.push(new ValidationError(key, layer, `layer "${toDisplayString(layer.id)}" specifies a line-gradient, which requires a GeoJSON source with \`lineMetrics\` enabled.`));
			}
		}
		if (type === "raster" && layer.paint?.resampling && layer.paint?.["raster-resampling"]) errors.push(new ValidationError(key, layer.paint, `layer "${toDisplayString(layer.id)}" redundantly specifies "resampling" and "raster-resampling" paint properties, but only one is allowed. It is advised to use "resampling".`));
		errors = errors.concat(validateObject({
			key,
			value: layer,
			valueSpec: styleSpec.layer,
			style: options.style,
			styleSpec: options.styleSpec,
			validateSpec: options.validateSpec,
			objectElementValidators: {
				"*"() {
					return [];
				},
				type() {
					return options.validateSpec({
						key: `${key}.type`,
						value: layer.type,
						valueSpec: styleSpec.layer.type,
						style: options.style,
						styleSpec: options.styleSpec,
						validateSpec: options.validateSpec,
						object: layer,
						objectKey: "type"
					});
				},
				filter(options) {
					return validateFilter({
						layerType: type,
						...options
					});
				},
				layout(options) {
					return validateObject({
						layer,
						key: options.key,
						value: options.value,
						style: options.style,
						styleSpec: options.styleSpec,
						validateSpec: options.validateSpec,
						objectElementValidators: { "*"(options) {
							return validateLayoutProperty({
								layerType: type,
								...options
							});
						} }
					});
				},
				paint(options) {
					return validateObject({
						layer,
						key: options.key,
						value: options.value,
						style: options.style,
						styleSpec: options.styleSpec,
						validateSpec: options.validateSpec,
						objectElementValidators: { "*"(options) {
							return validatePaintProperty({
								layerType: type,
								...options
							});
						} }
					});
				}
			}
		}));
		return errors;
	}

	// src/validate/validate_string.ts
	function validateString(options) {
		const value = options.value;
		const key = options.key;
		const type = getType(value);
		if (type !== "string") return [new ValidationError(key, value, `string expected, ${type} found`)];
		return [];
	}

	// src/validate/validate_raster_dem_source.ts
	function validateRasterDEMSource(options) {
		const sourceName = options.sourceName ?? "";
		const rasterDEM = options.value;
		const styleSpec = options.styleSpec;
		const rasterDEMSpec = styleSpec.source_raster_dem;
		const style = options.style;
		let errors = [];
		const rootType = getType(rasterDEM);
		if (rasterDEM === void 0) return errors;
		else if (rootType !== "object") {
			errors.push(new ValidationError("source_raster_dem", rasterDEM, `object expected, ${rootType} found`));
			return errors;
		}
		const isCustomEncoding = unbundle(rasterDEM.encoding) === "custom";
		const customEncodingKeys = [
			"redFactor",
			"greenFactor",
			"blueFactor",
			"baseShift"
		];
		const encodingName = options.value.encoding ? `"${toDisplayString(options.value.encoding)}"` : "Default";
		for (const key in rasterDEM) if (!isCustomEncoding && customEncodingKeys.includes(key)) errors.push(new ValidationError(key, rasterDEM[key], `In "${sourceName}": "${key}" is only valid when "encoding" is set to "custom". ${encodingName} encoding found`));
		else if (getOwn(rasterDEMSpec, key)) errors = errors.concat(options.validateSpec({
			key,
			value: rasterDEM[key],
			valueSpec: rasterDEMSpec[key],
			validateSpec: options.validateSpec,
			style,
			styleSpec
		}));
		else errors.push(new ValidationError(key, rasterDEM[key], `unknown property "${key}"`));
		return errors;
	}

	// src/validate/validate_source.ts
	const objectElementValidators = { promoteId: validatePromoteId };
	function validateSource(options) {
		const value = options.value;
		const key = options.key;
		const styleSpec = options.styleSpec;
		const style = options.style;
		const validateSpec = options.validateSpec;
		if (getType(value) !== "object") return [new ValidationError(key, value, `object expected, ${getType(value)} found`)];
		if (!value.type) return [new ValidationError(key, value, "\"type\" is required")];
		const type = unbundle(value.type);
		let errors;
		switch (type) {
			case "vector":
			case "raster":
				errors = validateObject({
					key,
					value,
					valueSpec: styleSpec[`source_${type.replace("-", "_")}`],
					style: options.style,
					styleSpec,
					objectElementValidators,
					validateSpec
				});
				return errors;
			case "raster-dem":
				errors = validateRasterDEMSource({
					sourceName: key,
					value,
					style: options.style,
					styleSpec,
					validateSpec
				});
				return errors;
			case "geojson":
				errors = validateObject({
					key,
					value,
					valueSpec: styleSpec.source_geojson,
					style,
					styleSpec,
					validateSpec,
					objectElementValidators
				});
				if (value.cluster && value.clusterProperties !== void 0) {
					if (getType(value.clusterProperties) !== "object") {
						errors.push(new ValidationError(`${key}.clusterProperties`, value.clusterProperties, `object expected, ${getType(value.clusterProperties)} found`));
						return errors;
					}
					for (const prop in value.clusterProperties) {
						const clusterProperty = value.clusterProperties[prop];
						if (getType(clusterProperty) !== "array") {
							errors.push(new ValidationError(`${key}.${prop}`, clusterProperty, `array expected, ${getType(clusterProperty)} found`));
							continue;
						}
						const [operator, mapExpr] = clusterProperty;
						const reduceExpr = typeof operator === "string" ? [
							operator,
							["accumulated"],
							["get", prop]
						] : operator;
						errors.push(...validateExpression({
							key: `${key}.${prop}.map`,
							value: mapExpr,
							expressionContext: "cluster-map"
						}));
						errors.push(...validateExpression({
							key: `${key}.${prop}.reduce`,
							value: reduceExpr,
							expressionContext: "cluster-reduce"
						}));
					}
				}
				return errors;
			case "video": return validateObject({
				key,
				value,
				valueSpec: styleSpec.source_video,
				style,
				validateSpec,
				styleSpec
			});
			case "image": return validateObject({
				key,
				value,
				valueSpec: styleSpec.source_image,
				style,
				validateSpec,
				styleSpec
			});
			case "canvas": return [new ValidationError(key, null, "Please use runtime APIs to add canvas sources, rather than including them in stylesheets.", "source.canvas")];
			default: return validateEnum({
				key: `${key}.type`,
				value: value.type,
				valueSpec: { values: [
					"vector",
					"raster",
					"raster-dem",
					"geojson",
					"video",
					"image"
				] }});
		}
	}
	function validatePromoteId({ key, value }) {
		if (getType(value) === "string") return validateString({
			key,
			value
		});
		else {
			const errors = [];
			for (const prop in value) errors.push(...validateString({
				key: `${key}.${prop}`,
				value: value[prop]
			}));
			return errors;
		}
	}

	// src/validate/validate_light.ts
	function validateLight(options) {
		const light = options.value;
		const styleSpec = options.styleSpec;
		const lightSpec = styleSpec.light;
		const style = options.style;
		let errors = [];
		const rootType = getType(light);
		if (light === void 0) return errors;
		else if (rootType !== "object") {
			errors = errors.concat([new ValidationError("light", light, `object expected, ${rootType} found`)]);
			return errors;
		}
		for (const key in light) {
			const transitionMatch = key.match(transitionPropertyRegExp);
			if (transitionMatch && getOwn(lightSpec, transitionMatch[1])?.transition) errors = errors.concat(options.validateSpec({
				key,
				value: light[key],
				valueSpec: styleSpec.transition,
				validateSpec: options.validateSpec,
				style,
				styleSpec
			}));
			else if (getOwn(lightSpec, key)) errors = errors.concat(options.validateSpec({
				key,
				value: light[key],
				valueSpec: lightSpec[key],
				validateSpec: options.validateSpec,
				style,
				styleSpec
			}));
			else errors = errors.concat([new ValidationError(key, light[key], `unknown property "${key}"`)]);
		}
		return errors;
	}

	// src/validate/validate_sky.ts
	function validateSky(options) {
		const sky = options.value;
		const styleSpec = options.styleSpec;
		const skySpec = styleSpec.sky;
		const style = options.style;
		const rootType = getType(sky);
		if (sky === void 0) return [];
		else if (rootType !== "object") return [new ValidationError("sky", sky, `object expected, ${rootType} found`)];
		let errors = [];
		for (const key in sky) {
			const transitionMatch = key.match(transitionPropertyRegExp);
			if (transitionMatch && getOwn(skySpec, transitionMatch[1])?.transition) errors = errors.concat(options.validateSpec({
				key,
				value: sky[key],
				valueSpec: styleSpec.transition,
				style,
				styleSpec
			}));
			else if (getOwn(skySpec, key)) errors = errors.concat(options.validateSpec({
				key,
				value: sky[key],
				valueSpec: skySpec[key],
				style,
				styleSpec
			}));
			else errors = errors.concat([new ValidationError(key, sky[key], `unknown property "${key}"`)]);
		}
		return errors;
	}

	// src/validate/validate_terrain.ts
	function validateTerrain(options) {
		const terrain = options.value;
		const styleSpec = options.styleSpec;
		const terrainSpec = styleSpec.terrain;
		const style = options.style;
		let errors = [];
		const rootType = getType(terrain);
		if (terrain === void 0) return errors;
		else if (rootType !== "object") {
			errors = errors.concat([new ValidationError("terrain", terrain, `object expected, ${rootType} found`)]);
			return errors;
		}
		for (const key in terrain) if (getOwn(terrainSpec, key)) errors = errors.concat(options.validateSpec({
			key,
			value: terrain[key],
			valueSpec: terrainSpec[key],
			validateSpec: options.validateSpec,
			style,
			styleSpec
		}));
		else errors = errors.concat([new ValidationError(key, terrain[key], `unknown property "${key}"`)]);
		return errors;
	}

	// src/validate/validate_formatted.ts
	function validateFormatted(options) {
		if (validateString(options).length === 0) return [];
		return validateExpression(options);
	}

	// src/validate/validate_image.ts
	function validateImage(options) {
		if (validateString(options).length === 0) return [];
		return validateExpression(options);
	}

	// src/validate/validate_padding.ts
	function validatePadding(options) {
		const key = options.key;
		const value = options.value;
		if (getType(value) === "array") {
			if (value.length < 1 || value.length > 4) return [new ValidationError(key, value, `padding requires 1 to 4 values; ${value.length} values found`)];
			const arrayElementSpec = { type: "number" };
			let errors = [];
			for (let i = 0; i < value.length; i++) errors = errors.concat(options.validateSpec({
				key: `${key}[${i}]`,
				value: value[i],
				validateSpec: options.validateSpec,
				valueSpec: arrayElementSpec
			}));
			return errors;
		} else return validateNumber({
			key,
			value,
			valueSpec: {}
		});
	}

	// src/validate/validate_number_array.ts
	function validateNumberArray(options) {
		const key = options.key;
		const value = options.value;
		if (getType(value) === "array") {
			const arrayElementSpec = { type: "number" };
			if (value.length < 1) return [new ValidationError(key, value, "array length at least 1 expected, length 0 found")];
			let errors = [];
			for (let i = 0; i < value.length; i++) errors = errors.concat(options.validateSpec({
				key: `${key}[${i}]`,
				value: value[i],
				validateSpec: options.validateSpec,
				valueSpec: arrayElementSpec
			}));
			return errors;
		} else return validateNumber({
			key,
			value,
			valueSpec: {}
		});
	}

	// src/validate/validate_color_array.ts
	function validateColorArray(options) {
		const key = options.key;
		const value = options.value;
		if (getType(value) === "array") {
			if (value.length < 1) return [new ValidationError(key, value, "array length at least 1 expected, length 0 found")];
			let errors = [];
			for (let i = 0; i < value.length; i++) errors = errors.concat(validateColor({
				key: `${key}[${i}]`,
				value: value[i]}));
			return errors;
		} else return validateColor({
			key,
			value});
	}

	// src/validate/validate_variable_anchor_offset_collection.ts
	function validateVariableAnchorOffsetCollection(options) {
		const key = options.key;
		const value = options.value;
		const type = getType(value);
		const styleSpec = options.styleSpec;
		if (type !== "array" || value.length < 1 || value.length % 2 !== 0) return [new ValidationError(key, value, "variableAnchorOffsetCollection requires a non-empty array of even length")];
		let errors = [];
		for (let i = 0; i < value.length; i += 2) {
			errors = errors.concat(validateEnum({
				key: `${key}[${i}]`,
				value: value[i],
				valueSpec: styleSpec["layout_symbol"]["text-anchor"]
			}));
			errors = errors.concat(validateArray({
				key: `${key}[${i + 1}]`,
				value: value[i + 1],
				valueSpec: {
					length: 2,
					value: "number"
				},
				validateSpec: options.validateSpec,
				style: options.style,
				styleSpec
			}));
		}
		return errors;
	}

	// src/validate/validate_sprite.ts
	function validateSprite(options) {
		let errors = [];
		const sprite = options.value;
		const key = options.key;
		if (!Array.isArray(sprite)) return validateString({
			key,
			value: sprite
		});
		else {
			const allSpriteIds = [];
			const allSpriteURLs = [];
			for (const i in sprite) {
				if (getType(sprite[i]) !== "object") {
					errors.push(new ValidationError(`${key}[${i}]`, sprite[i], `object expected, ${getType(sprite[i])} found`));
					continue;
				}
				if (sprite[i].id && allSpriteIds.includes(sprite[i].id)) errors.push(new ValidationError(key, sprite, `all the sprites' ids must be unique, but ${sprite[i].id} is duplicated`));
				allSpriteIds.push(sprite[i].id);
				if (sprite[i].url && allSpriteURLs.includes(sprite[i].url)) errors.push(new ValidationError(key, sprite, `all the sprites' URLs must be unique, but ${sprite[i].url} is duplicated`));
				allSpriteURLs.push(sprite[i].url);
				errors = errors.concat(validateObject({
					key: `${key}[${i}]`,
					value: sprite[i],
					valueSpec: {
						id: {
							type: "string",
							required: true
						},
						url: {
							type: "string",
							required: true
						}
					},
					validateSpec: options.validateSpec
				}));
			}
			return errors;
		}
	}

	// src/validate/validate_projection.ts
	function validateProjection(options) {
		const projection = options.value;
		const styleSpec = options.styleSpec;
		const projectionSpec = styleSpec.projection;
		const style = options.style;
		const rootType = getType(projection);
		if (projection === void 0) return [];
		else if (rootType !== "object") return [new ValidationError("projection", projection, `object expected, ${rootType} found`)];
		let errors = [];
		for (const key in projection) if (getOwn(projectionSpec, key)) errors = errors.concat(options.validateSpec({
			key,
			value: projection[key],
			valueSpec: projectionSpec[key],
			style,
			styleSpec
		}));
		else errors = errors.concat([new ValidationError(key, projection[key], `unknown property "${key}"`)]);
		return errors;
	}

	// src/validate/validate_projectiondefinition.ts
	function validateProjectionDefinition(options) {
		const key = options.key;
		let value = options.value;
		value = value instanceof String ? value.valueOf() : value;
		const type = getType(value);
		if (type === "array" && !isProjectionDefinitionValue(value) && !isPropertyValueSpecification(value)) return [new ValidationError(key, value, `projection expected, invalid array ${JSON.stringify(value)} found`)];
		else if (!["array", "string"].includes(type)) return [new ValidationError(key, value, `projection expected, invalid type "${type}" found`)];
		return [];
	}
	function isPropertyValueSpecification(value) {
		if ([
			"interpolate",
			"step",
			"literal"
		].includes(value[0])) return true;
		return false;
	}
	function isProjectionDefinitionValue(value) {
		return Array.isArray(value) && value.length === 3 && typeof value[0] === "string" && typeof value[1] === "string" && typeof value[2] === "number";
	}

	// src/util/is_object_literal.ts
	function isObjectLiteral(anything) {
		return Boolean(anything) && anything.constructor === Object;
	}

	// src/validate/validate_state.ts
	function validateState(options) {
		if (!isObjectLiteral(options.value)) return [new ValidationError(options.key, options.value, `object expected, ${getType(options.value)} found`)];
		return [];
	}

	// src/validate/validate_font_faces.ts
	const MAX_CODE_POINT = 1114111;
	/**
	* A single unicode range, as described by the [CSS descriptor with the same name](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/unicode-range):
	* a single code point (`U+26`), a range of code points (`U+0-7F`) or a wildcard range (`U+4??`).
	* At most six hexadecimal digits are allowed on either side.
	*/
	const UNICODE_RANGE_REGEX = /^u\+(?:([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?|([0-9a-f]{0,5}\?{1,6}))$/i;
	function validateUnicodeRange(key, value) {
		if (getType(value) !== "string") return [];
		const range = `${value}`;
		const invalid = () => [new ValidationError(key, value, `invalid unicode range, expected a value such as "U+26", "U+0-10FFFF" or "U+4??"`)];
		const match = range.match(UNICODE_RANGE_REGEX);
		if (!match) return invalid();
		const [, start, end, wildcard] = match;
		if (wildcard !== void 0) return wildcard.length > 6 ? invalid() : [];
		const startCodePoint = parseInt(start, 16);
		const endCodePoint = end === void 0 ? startCodePoint : parseInt(end, 16);
		if (startCodePoint > MAX_CODE_POINT || endCodePoint > MAX_CODE_POINT) return [new ValidationError(key, value, `unicode range is out of bounds, the maximum code point is U+10FFFF`)];
		if (startCodePoint > endCodePoint) return [new ValidationError(key, value, `unicode range start must not be greater than its end, but ${range} is`)];
		return [];
	}
	function validateFontFaces(options) {
		const key = options.key ?? "font-faces";
		const value = options.value;
		const validateSpec = options.validateSpec;
		const styleSpec = options.styleSpec ?? v8_default;
		const style = options.style;
		if (!isObjectLiteral(value)) return [new ValidationError(key, value, `object expected, ${getType(value)} found`)];
		const errors = [];
		for (const fontName in value) {
			const fontValue = value[fontName];
			const fontValueType = getType(fontValue);
			if (fontValueType === "string") errors.push(...validateString({
				key: `${key}.${fontName}`,
				value: fontValue
			}));
			else if (fontValueType === "array") {
				const fontFaceSpec = {
					url: {
						type: "string",
						required: true
					},
					"unicode-range": {
						type: "array",
						value: "string"
					}
				};
				for (const [i, fontFace] of fontValue.entries()) {
					const fontFaceKey = `${key}.${fontName}[${i}]`;
					errors.push(...validateObject({
						key: fontFaceKey,
						value: fontFace,
						valueSpec: fontFaceSpec,
						styleSpec,
						style,
						validateSpec
					}));
					const unicodeRanges = isObjectLiteral(fontFace) ? fontFace["unicode-range"] : void 0;
					if (getType(unicodeRanges) !== "array") continue;
					for (const [j, unicodeRange] of unicodeRanges.entries()) errors.push(...validateUnicodeRange(`${fontFaceKey}.unicode-range[${j}]`, unicodeRange));
				}
			} else errors.push(new ValidationError(`${key}.${fontName}`, fontValue, `string or array expected, ${fontValueType} found`));
		}
		return errors;
	}

	// src/validate/validate.ts
	const VALIDATORS = {
		"*"() {
			return [];
		},
		array: validateArray,
		boolean: validateBoolean,
		number: validateNumber,
		color: validateColor,
		constants: validateConstants,
		enum: validateEnum,
		filter: validateFilter,
		function: validateFunction,
		layer: validateLayer,
		object: validateObject,
		source: validateSource,
		light: validateLight,
		sky: validateSky,
		terrain: validateTerrain,
		projection: validateProjection,
		projectionDefinition: validateProjectionDefinition,
		string: validateString,
		formatted: validateFormatted,
		resolvedImage: validateImage,
		padding: validatePadding,
		numberArray: validateNumberArray,
		colorArray: validateColorArray,
		variableAnchorOffsetCollection: validateVariableAnchorOffsetCollection,
		sprite: validateSprite,
		state: validateState,
		fontFaces: validateFontFaces
	};
	/**
	* Main recursive validation function used internally.
	* You should use `validateStyleMin` in the browser or `validateStyle` in node env.
	* @param options - the options object
	* @param options.key - string representing location of validation in style tree. Used only
	* for more informative error reporting.
	* @param options.value - current value from style being evaluated. May be anything from a
	* high level object that needs to be descended into deeper or a simple
	* scalar value.
	* @param options.valueSpec - current spec being evaluated. Tracks value.
	* @param options.styleSpec - current full spec being evaluated.
	* @param options.validateSpec - the validate function itself
	* @param options.style - the style object
	* @param options.objectElementValidators - optional object of functions that will be called
	* @returns an array of errors, or an empty array if no errors are found.
	*/
	function validate(options) {
		const value = options.value;
		const valueSpec = options.valueSpec;
		const styleSpec = options.styleSpec;
		options.validateSpec = validate;
		if (valueSpec.expression && isFunction$1(unbundle(value))) return validateFunction(options);
		else if (valueSpec.expression && isExpression(deepUnbundle(value))) return validateExpression(options);
		else if (valueSpec.type && VALIDATORS[valueSpec.type]) return VALIDATORS[valueSpec.type](options);
		else return validateObject({
			...options,
			valueSpec: valueSpec.type ? styleSpec[valueSpec.type] : valueSpec
		});
	}

	// src/validate/validate_glyphs_url.ts
	function validateGlyphsUrl(options) {
		const value = options.value;
		const key = options.key;
		const errors = validateString(options);
		if (errors.length) return errors;
		if (value.indexOf("{fontstack}") === -1) errors.push(new ValidationError(key, value, "\"glyphs\" url must include a \"{fontstack}\" token"));
		if (value.indexOf("{range}") === -1) errors.push(new ValidationError(key, value, "\"glyphs\" url must include a \"{range}\" token"));
		return errors;
	}

	// src/validate_style.min.ts
	/**
	* Validate a MapLibre style against the style specification.
	* Use this when running in the browser.
	*
	* @param style - The style to be validated.
	* @param styleSpec - The style specification to validate against.
	* If omitted, the latest style spec is used.
	* @returns an array of errors, or an empty array if no errors are found.
	* @example
	*   const validate = require('@maplibre/maplibre-gl-style-spec/').validateStyleMin;
	*   const errors = validate(style);
	*/
	function validateStyleMin(style, styleSpec = latest) {
		let errors = [];
		errors = errors.concat(validate({
			key: "",
			value: style,
			valueSpec: styleSpec.$root,
			styleSpec,
			style,
			validateSpec: validate,
			objectElementValidators: {
				glyphs: validateGlyphsUrl,
				"*"() {
					return [];
				}
			}
		}));
		if (style?.["constants"]) errors = errors.concat(validateConstants({
			key: "constants",
			value: style["constants"]}));
		return sortErrors(errors);
	}
	validateStyleMin.source = wrapCleanErrors(injectValidateSpec(validateSource));
	validateStyleMin.sprite = wrapCleanErrors(injectValidateSpec(validateSprite));
	validateStyleMin.glyphs = wrapCleanErrors(injectValidateSpec(validateGlyphsUrl));
	validateStyleMin.fontFaces = wrapCleanErrors(injectValidateSpec(validateFontFaces));
	validateStyleMin.light = wrapCleanErrors(injectValidateSpec(validateLight));
	validateStyleMin.sky = wrapCleanErrors(injectValidateSpec(validateSky));
	validateStyleMin.terrain = wrapCleanErrors(injectValidateSpec(validateTerrain));
	validateStyleMin.state = wrapCleanErrors(injectValidateSpec(validateState));
	validateStyleMin.layer = wrapCleanErrors(injectValidateSpec(validateLayer));
	validateStyleMin.filter = wrapCleanErrors(injectValidateSpec(validateFilter));
	validateStyleMin.paintProperty = wrapCleanErrors(injectValidateSpec(validatePaintProperty));
	validateStyleMin.layoutProperty = wrapCleanErrors(injectValidateSpec(validateLayoutProperty));
	function injectValidateSpec(validator) {
		return function(options) {
			return validator(Object.assign({}, options, { validateSpec: validate }));
		};
	}
	function sortErrors(errors) {
		return [].concat(errors).sort((a, b) => {
			return a.line - b.line;
		});
	}
	function wrapCleanErrors(inner) {
		return function(...args) {
			return sortErrors(inner.apply(this, args));
		};
	}

	// node_modules/json-stringify-pretty-compact/index.js
	const stringOrChar = /("(?:[^\\"]|\\.)*")|[:,]/g;
	function stringify(passedObj, options = {}) {
		const indent = JSON.stringify([1], void 0, options.indent === void 0 ? 2 : options.indent).slice(2, -3);
		const maxLength = indent === "" ? 1e400 : options.maxLength === void 0 ? 80 : options.maxLength;
		let { replacer } = options;
		return (function _stringify(obj, currentIndent, reserved) {
			if (obj && typeof obj.toJSON === "function") obj = obj.toJSON();
			const string = JSON.stringify(obj, replacer);
			if (string === void 0) return string;
			const length = maxLength - currentIndent.length - reserved;
			if (string.length <= length) {
				const prettified = string.replace(stringOrChar, (match, stringLiteral) => {
					return stringLiteral || `${match} `;
				});
				if (prettified.length <= length) return prettified;
			}
			if (replacer != null) {
				obj = JSON.parse(string);
				replacer = void 0;
			}
			if (typeof obj === "object" && obj !== null) {
				const nextIndent = currentIndent + indent;
				const items = [];
				let index = 0;
				let start;
				let end;
				if (Array.isArray(obj)) {
					start = "[";
					end = "]";
					const { length } = obj;
					for (; index < length; index++) items.push(_stringify(obj[index], nextIndent, index === length - 1 ? 0 : 1) || "null");
				} else {
					start = "{";
					end = "}";
					const keys = Object.keys(obj);
					const { length } = keys;
					for (; index < length; index++) {
						const key = keys[index];
						const keyPart = `${JSON.stringify(key)}: `;
						const value = _stringify(obj[key], nextIndent, keyPart.length + (index === length - 1 ? 0 : 1));
						if (value !== void 0) items.push(keyPart + value);
					}
				}
				if (items.length > 0) return [
					start,
					indent + items.join(`,\n${nextIndent}`),
					end
				].join(`\n${currentIndent}`);
			}
			return string;
		})(passedObj, "", 0);
	}

	// src/format.ts
	function sortKeysBy(obj, reference) {
		const result = {};
		for (const key in reference) if (obj[key] !== void 0) result[key] = obj[key];
		for (const key in obj) if (result[key] === void 0) result[key] = obj[key];
		return result;
	}
	/**
	* Format a MapLibre Style.  Returns a stringified style with its keys
	* sorted in the same order as the reference style.
	*
	* The optional `space` argument is passed to
	* [`JSON.stringify`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify)
	* to generate formatted output.
	*
	* If `space` is unspecified, a default of `2` spaces will be used.
	*
	* The optional `maxLength` argument sets the maximum line length of the output.
	* Objects and arrays that fit within it are kept on a single line.
	* If `maxLength` is unspecified, a default of `80` characters will be used.
	*
	* @private
	* @param {Object} style a MapLibre Style
	* @param {number} [space] space argument to pass to `JSON.stringify`
	* @param {number} [maxLength] maximum line length of the output
	* @returns {string} stringified formatted JSON
	* @example
	* var fs = require('fs');
	* var format = require('maplibre-gl-style-spec').format;
	* var style = fs.readFileSync('./source.json', 'utf8');
	* fs.writeFileSync('./dest.json', format(style));
	* fs.writeFileSync('./dest.min.json', format(style, 0));
	*/
	function format(style, space = 2, maxLength = 80) {
		style = sortKeysBy(style, latest.$root);
		if (style.layers) style.layers = style.layers.map((layer) => sortKeysBy(layer, latest.layer));
		return stringify(style, {
			indent: space,
			maxLength
		});
	}

	// src/migrate/v8.ts
	function eachLayout(layer, callback) {
		for (const k in layer) if (k.indexOf("layout") === 0) callback(layer[k], k);
	}
	function eachPaint(layer, callback) {
		for (const k in layer) if (k.indexOf("paint") === 0) callback(layer[k], k);
	}
	function resolveConstant(style, value) {
		if (typeof value === "string" && value[0] === "@") return resolveConstant(style, style.constants[value]);
		else return value;
	}
	function isFunction(value) {
		return Array.isArray(value.stops);
	}
	function renameProperty(obj, from, to) {
		obj[to] = obj[from];
		delete obj[from];
	}
	function migrateV8(style) {
		style.version = 8;
		eachSource(style, (source) => {
			if (source.type === "video" && source["url"] !== void 0) renameProperty(source, "url", "urls");
			if (source.type === "video") source.coordinates.forEach((coord) => {
				return coord.reverse();
			});
		});
		eachLayer(style, (layer) => {
			eachLayout(layer, (layout) => {
				if (layout["symbol-min-distance"] !== void 0) renameProperty(layout, "symbol-min-distance", "symbol-spacing");
			});
			eachPaint(layer, (paint) => {
				if (paint["background-image"] !== void 0) renameProperty(paint, "background-image", "background-pattern");
				if (paint["line-image"] !== void 0) renameProperty(paint, "line-image", "line-pattern");
				if (paint["fill-image"] !== void 0) renameProperty(paint, "fill-image", "fill-pattern");
			});
		});
		eachProperty(style, {
			paint: true,
			layout: true
		}, (property) => {
			const value = resolveConstant(style, property.value);
			if (isFunction(value)) value.stops.forEach((stop) => {
				stop[1] = resolveConstant(style, stop[1]);
			});
			property.set(value);
		});
		delete style["constants"];
		eachLayer(style, (layer) => {
			eachLayout(layer, (layout) => {
				delete layout["text-max-size"];
				delete layout["icon-max-size"];
			});
			eachPaint(layer, (paint) => {
				if (paint["text-size"]) {
					if (!layer.layout) layer.layout = {};
					layer.layout["text-size"] = paint["text-size"];
					delete paint["text-size"];
				}
				if (paint["icon-size"]) {
					if (!layer.layout) layer.layout = {};
					layer.layout["icon-size"] = paint["icon-size"];
					delete paint["icon-size"];
				}
			});
		});
		function migrateFontStack(font) {
			function splitAndTrim(string) {
				return string.split(",").map((s) => {
					return s.trim();
				});
			}
			if (Array.isArray(font)) return font;
			else if (typeof font === "string") return splitAndTrim(font);
			else if (typeof font === "object") {
				font.stops.forEach((stop) => {
					stop[1] = splitAndTrim(stop[1]);
				});
				return font;
			} else throw new Error("unexpected font value");
		}
		eachLayer(style, (layer) => {
			eachLayout(layer, (layout) => {
				if (layout["text-font"]) layout["text-font"] = migrateFontStack(layout["text-font"]);
			});
		});
		let firstSymbolLayer = 0;
		for (let i = style.layers.length - 1; i >= 0; i--) if (style.layers[i].type !== "symbol") {
			firstSymbolLayer = i + 1;
			break;
		}
		const symbolLayers = style.layers.splice(firstSymbolLayer);
		symbolLayers.reverse();
		style.layers = style.layers.concat(symbolLayers);
		return style;
	}

	// src/migrate/expressions.ts
	/**
	* Migrate the given style object in place to use expressions. Specifically,
	* this will convert (a) "stop" functions, and (b) legacy filters to their
	* expression equivalents.
	* @param style The style object to migrate.
	* @returns The migrated style object.
	*/
	function expressions(style) {
		const converted = [];
		eachLayer(style, (layer) => {
			if (layer.filter) layer.filter = convertFilter(layer.filter);
		});
		eachProperty(style, {
			paint: true,
			layout: true
		}, ({ path, key, value, reference, set }) => {
			if (isExpression(value) || key.endsWith("-transition") || reference === null) return;
			if (typeof value === "object" && !Array.isArray(value)) {
				set(convertFunction(value, reference));
				converted.push(path.join("."));
			} else if (reference.tokens && typeof value === "string") set(convertTokenString(value));
		});
		return style;
	}

	// src/migrate/migrate_colors.ts
	/**
	* Migrate color style values to supported format.
	*
	* @param colorToMigrate Color value to migrate, could be a string or an expression.
	* @returns Color style value in supported format.
	*/
	function migrateColors(colorToMigrate) {
		return JSON.parse(migrateHslColors(JSON.stringify(colorToMigrate)));
	}
	/**
	* Created to migrate from colors supported by the former CSS color parsing
	* library `csscolorparser` but not compliant with the CSS Color specification,
	* like `hsl(900, 0.15, 90%)`.
	*
	* @param colorToMigrate Serialized color style value.
	* @returns A serialized color style value in which all non-standard hsl color values
	* have been converted to a format that complies with the CSS Color specification.
	*
	* @example
	* migrateHslColors('"hsl(900, 0.15, 90%)"'); // returns '"hsl(900, 15%, 90%)"'
	* migrateHslColors('"hsla(900, .15, .9)"'); // returns '"hsl(900, 15%, 90%)"'
	* migrateHslColors('"hsl(900, 15%, 90%)"'); // returns '"hsl(900, 15%, 90%)"' - no changes
	*/
	function migrateHslColors(colorToMigrate) {
		return colorToMigrate.replace(/"hsla?\((.+?)\)"/gi, (match, hslArgs) => {
			const argsMatch = hslArgs.match(/^(.+?)\s*,\s*(.+?)\s*,\s*(.+?)(?:\s*,\s*(.+))?$/i);
			if (argsMatch) {
				let [h, s, l, a] = argsMatch.slice(1);
				[s, l] = [s, l].map((v) => v.endsWith("%") ? v : `${parseFloat(v) * 100}%`);
				return `"hsl${typeof a === "string" ? "a" : ""}(${[
				h,
				s,
				l,
				a
			].filter(Boolean).join(",")})"`;
			}
			return match;
		});
	}

	// src/migrate.ts
	/**
	* Migrate a Mapbox/MapLibre GL Style to the latest version.
	*
	* @param style - a MapLibre Style
	* @returns a migrated style
	* @example
	* const fs = require('fs');
	* const migrate = require('@maplibre/maplibre-gl-style-spec').migrate;
	* const style = fs.readFileSync('./style.json', 'utf8');
	* fs.writeFileSync('./style.json', JSON.stringify(migrate(style)));
	*/
	function migrate(style) {
		let migrated = false;
		if (style.version === 7) {
			style = migrateV8(style);
			migrated = true;
		}
		if (style.version === 8) {
			migrated = !!expressions(style);
			migrated = true;
		}
		eachProperty(style, {
			paint: true,
			layout: true
		}, ({ value, reference, set }) => {
			if (reference?.type === "color") set(migrateColors(value));
		});
		if (!migrated) throw new Error(`Cannot migrate from ${style.version}`);
		return style;
	}

	// src/expression/visibility.ts
	const visibilitySpec = {
		type: "enum",
		"property-type": "data-constant",
		expression: {
			interpolated: false,
			parameters: ["global-state"]
		},
		values: {
			visible: {},
			none: {}
		},
		transition: false,
		default: "visible"
	};
	var VisibilityExpressionClass = class {
		constructor(visibility, rootKey, globalState) {
			this._rootKey = rootKey;
			this._globalState = globalState;
			this.setValue(visibility);
		}
		evaluate() {
			return this._literalValue ?? this._compiledValue.evaluate({});
		}
		setValue(visibility) {
			if (visibility === null || visibility === void 0 || visibility === "visible" || visibility === "none") {
				this._literalValue = visibility === "none" ? "none" : "visible";
				this._compiledValue = void 0;
				this._globalStateRefs = /* @__PURE__ */ new Set();
				return;
			}
			const compiled = createExpression(visibility, this._rootKey, visibilitySpec, this._globalState);
			if (compiled.result === "error") {
				this._literalValue = "visible";
				this._compiledValue = void 0;
				throw new Error(compiled.value.map((err) => `${err.key}: ${err.message}`).join(", "));
			}
			this._literalValue = void 0;
			this._compiledValue = compiled.value;
			this._globalStateRefs = findGlobalStateRefs(compiled.value.expression);
		}
		getGlobalStateRefs() {
			return this._globalStateRefs;
		}
	};
	/**
	* Creates a visibility expression from a visibility specification.
	* @param visibility - the visibility specification, literal or expression
	* @param rootKey - location of the visibility value in the style JSON
	* (e.g. `layers[3].layout.visibility`), used to prefix runtime warnings
	* @param globalState - the global state object
	* @returns visibility expression object
	*/
	function createVisibility(visibility, rootKey, globalState) {
		return new VisibilityExpressionClass(visibility, rootKey, globalState);
	}

	// src/index.ts
	const expression = {
		StyleExpression,
		StylePropertyFunction,
		ZoomConstantExpression,
		ZoomDependentExpression,
		createExpression,
		createPropertyExpression,
		isExpression,
		isExpressionFilter,
		isZoomExpression,
		normalizePropertyExpression
	};
	const styleFunction = {
		convertFunction,
		createFunction,
		isFunction: isFunction$1
	};
	const visit = {
		eachLayer,
		eachProperty,
		eachSource
	};

	var styleSpec = /*#__PURE__*/Object.freeze({
		__proto__: null,
		Color: Color,
		ColorArray: ColorArray,
		ColorType: ColorType,
		CompoundExpression: CompoundExpression,
		EvaluationContext: EvaluationContext,
		FormatExpression: FormatExpression,
		Formatted: Formatted,
		FormattedSection: FormattedSection,
		FormattedType: FormattedType,
		Interpolate: Interpolate,
		Literal: Literal,
		NullType: NullType,
		NumberArray: NumberArray,
		Padding: Padding,
		ParsingError: ParsingError,
		ProjectionDefinition: ProjectionDefinition,
		ProjectionDefinitionType: ProjectionDefinitionType,
		ResolvedImage: ResolvedImage,
		Step: Step,
		StyleExpression: StyleExpression,
		StylePropertyFunction: StylePropertyFunction,
		ValidationError: ValidationError,
		VariableAnchorOffsetCollection: VariableAnchorOffsetCollection,
		ZoomConstantExpression: ZoomConstantExpression,
		ZoomDependentExpression: ZoomDependentExpression,
		classifyRings: classifyRings,
		convertFilter: convertFilter,
		convertFunction: convertFunction,
		createExpression: createExpression,
		createFunction: createFunction,
		createPropertyExpression: createPropertyExpression,
		createVisibilityExpression: createVisibility,
		derefLayers: derefLayers,
		diff: diff,
		emptyStyle: emptyStyle,
		expression: expression,
		expressions: expressions$1,
		featureFilter: featureFilter,
		format: format,
		function: styleFunction,
		getCameraIndependentFilter: getCameraIndependentFilter,
		groupByLayout: groupByLayout,
		interpolates: interpolateFactory,
		isExpression: isExpression,
		isFunction: isFunction$1,
		isZoomExpression: isZoomExpression,
		latest: latest,
		migrate: migrate,
		normalizePropertyExpression: normalizePropertyExpression,
		supportsPropertyExpression: supportsPropertyExpression,
		toString: typeToString,
		typeOf: typeOf,
		v8: latest,
		validate: validate,
		validateStyleMin: validateStyleMin,
		visit: visit
	});

	var k=Object.defineProperty;var r=(a,e)=>k(a,"name",{value:e,configurable:true});function l(a,e){let n="script";return a==="name"?n="script":a==="name2"?n="script2":a==="name3"&&(n="script3"),[["coalesce",["get",`pgf:${a}`],["get",a]],{"text-font":["case",["==",["get",n],"Devanagari"],["literal",["Noto Sans Devanagari Regular v1"]],["literal",[e||"Noto Sans Regular"]]]}]}r(l,"get_name_block");function c(a,e,n){let i="name";return n==="name"?i="":n==="name2"?i="2":n==="name3"&&(i="3"),e==="Latin"?["has",`script${i}`]:a==="ja"?["all",["!=",["get",`script${i}`],"Han"],["!=",["get",`script${i}`],"Hiragana"],["!=",["get",`script${i}`],"Katakana"],["!=",["get",`script${i}`],"Mixed-Japanese"]]:["!=",["get",`script${i}`],e]}r(c,"is_not_in_target_script");function s(a){return a==="Devanagari"?{"text-font":["literal",["Noto Sans Devanagari Regular v1"]]}:{}}r(s,"get_font_formatting");function _(a){let e=g.find(n=>n.lang===a);return e===void 0?"Latin":e.script}r(_,"get_default_script");function d(a,e){let n=e||_(a),i;return n==="Devanagari"?i="pgf:":i="",["format",["coalesce",["get",`${i}name:${a}`],["get","name:en"]],s(n)]}r(d,"get_country_name");function o(a,e,n){let i=e||_(a),t;return i==="Devanagari"?t="pgf:":t="",["case",["all",["any",["has","name"],["has","pgf:name"]],["!",["any",["has","name2"],["has","pgf:name2"]]],["!",["any",["has","name3"],["has","pgf:name3"]]]],["case",c(a,i,"name"),["case",["any",["is-supported-script",["get","name"]],["has","pgf:name"]],["format",["coalesce",["get",`${t}name:${a}`],["get","name:en"]],s(i),`
`,{},["case",["all",["!",["has",`${t}name:${a}`]],["has","name:en"],["!",["has","script"]]],"",["coalesce",["get","pgf:name"],["get","name"]]],{"text-font":["case",["==",["get","script"],"Devanagari"],["literal",["Noto Sans Devanagari Regular v1"]],["literal",[n||"Noto Sans Regular"]]]}],["get","name:en"]],["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name"],["get","name"]],s(i)]],["all",["any",["has","name"],["has","pgf:name"]],["any",["has","name2"],["has","pgf:name2"]],["!",["any",["has","name3"],["has","pgf:name3"]]]],["case",["all",c(a,i,"name"),c(a,i,"name2")],["format",["get",`${t}name:${a}`],s(i),`
`,{},...l("name",n),`
`,{},...l("name2",n)],["case",c(a,i,"name2"),["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name"],["get","name"]],s(i),`
`,{},...l("name2",n)],["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name2"],["get","name2"]],s(i),`
`,{},...l("name",n)]]],["case",["all",c(a,i,"name"),c(a,i,"name2"),c(a,i,"name3")],["format",["get",`${t}name:${a}`],s(i),`
`,{},...l("name",n),`
`,{},...l("name2",n),`
`,{},...l("name3",n)],["case",["!",c(a,i,"name")],["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name"],["get","name"]],s(i),`
`,{},...l("name2",n),`
`,{},...l("name3",n)],["!",c(a,i,"name2")],["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name2"],["get","name2"]],s(i),`
`,{},...l("name",n),`
`,{},...l("name3",n)],["format",["coalesce",["get",`${t}name:${a}`],["get","pgf:name3"],["get","name3"]],s(i),`
`,{},...l("name",n),`
`,{},...l("name2",n)]]]]}r(o,"get_multiline_name");var g=[{lang:"ar",full_name:"Arabic",script:"Arabic"},{lang:"cs",full_name:"Czech",script:"Latin"},{lang:"bg",full_name:"Bulgarian",script:"Cyrillic"},{lang:"da",full_name:"Danish",script:"Latin"},{lang:"de",full_name:"German",script:"Latin"},{lang:"el",full_name:"Greek",script:"Greek"},{lang:"en",full_name:"English",script:"Latin"},{lang:"es",full_name:"Spanish",script:"Latin"},{lang:"et",full_name:"Estonian",script:"Latin"},{lang:"fa",full_name:"Persian",script:"Arabic"},{lang:"fi",full_name:"Finnish",script:"Latin"},{lang:"fr",full_name:"French",script:"Latin"},{lang:"ga",full_name:"Irish",script:"Latin"},{lang:"he",full_name:"Hebrew",script:"Hebrew"},{lang:"hi",full_name:"Hindi",script:"Devanagari"},{lang:"hr",full_name:"Croatian",script:"Latin"},{lang:"hu",full_name:"Hungarian",script:"Latin"},{lang:"id",full_name:"Indonesian",script:"Latin"},{lang:"it",full_name:"Italian",script:"Latin"},{lang:"ja",full_name:"Japanese",script:""},{lang:"ko",full_name:"Korean",script:"Hangul"},{lang:"lt",full_name:"Lithuanian",script:"Latin"},{lang:"lv",full_name:"Latvian",script:"Latin"},{lang:"ne",full_name:"Nepali",script:"Devanagari"},{lang:"nl",full_name:"Dutch",script:"Latin"},{lang:"no",full_name:"Norwegian",script:"Latin"},{lang:"mr",full_name:"Marathi",script:"Devanagari"},{lang:"mt",full_name:"Maltese",script:"Latin"},{lang:"pl",full_name:"Polish",script:"Latin"},{lang:"pt",full_name:"Portuguese",script:"Latin"},{lang:"ro",full_name:"Romanian",script:"Latin"},{lang:"ru",full_name:"Russian",script:"Cyrillic"},{lang:"sk",full_name:"Slovak",script:"Latin"},{lang:"sl",full_name:"Slovenian",script:"Latin"},{lang:"sv",full_name:"Swedish",script:"Latin"},{lang:"tr",full_name:"Turkish",script:"Latin"},{lang:"uk",full_name:"Ukrainian",script:"Cyrillic"},{lang:"ur",full_name:"Urdu",script:"Arabic"},{lang:"vi",full_name:"Vietnamese",script:"Latin"},{lang:"zh-Hans",full_name:"Chinese (Simplified)",script:"Han"},{lang:"zh-Hant",full_name:"Chinese (Traditional)",script:"Han"}];function f(a,e){return [{id:"background",type:"background",paint:{"background-color":e.background}},{id:"earth",type:"fill",filter:["==","$type","Polygon"],source:a,"source-layer":"earth",paint:{"fill-color":e.earth}},...e.landcover?[{id:"landcover",type:"fill",source:a,"source-layer":"landcover",paint:{"fill-color":["match",["get","kind"],"grassland",e.landcover.grassland,"barren",e.landcover.barren,"urban_area",e.landcover.urban_area,"farmland",e.landcover.farmland,"glacier",e.landcover.glacier,"scrub",e.landcover.scrub,e.landcover.forest],"fill-opacity":["interpolate",["linear"],["zoom"],5,1,7,0]}}]:[],{id:"landuse_park",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","national_park","park","cemetery","protected_area","nature_reserve","forest","golf_course","wood","scrub","grassland","grass","glacier","sand","military","naval_base","airfield"],paint:{"fill-opacity":["interpolate",["linear"],["zoom"],6,0,11,1],"fill-color":["case",["in",["get","kind"],["literal",["national_park","park","cemetery","protected_area","nature_reserve","forest","golf_course"]]],e.park_b,["==",["get","kind"],"wood"],e.wood_b,["in",["get","kind"],["literal",["scrub","grassland","grass"]]],e.scrub_b,["==",["get","kind"],"glacier"],e.glacier,["==",["get","kind"],"sand"],e.sand,["in",["get","kind"],["literal",["military","naval_base","airfield"]]],e.zoo,e.earth]}},{id:"landuse_urban_green",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","allotments","village_green","playground"],paint:{"fill-color":e.park_b,"fill-opacity":.7}},{id:"landuse_hospital",type:"fill",source:a,"source-layer":"landuse",filter:["==","kind","hospital"],paint:{"fill-color":e.hospital}},{id:"landuse_industrial",type:"fill",source:a,"source-layer":"landuse",filter:["==","kind","industrial"],paint:{"fill-color":e.industrial}},{id:"landuse_school",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","school","university","college"],paint:{"fill-color":e.school}},{id:"landuse_beach",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","beach"],paint:{"fill-color":e.beach}},{id:"landuse_zoo",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","zoo"],paint:{"fill-color":e.zoo}},{id:"landuse_aerodrome",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","aerodrome"],paint:{"fill-color":e.aerodrome}},{id:"roads_runway",type:"line",source:a,"source-layer":"roads",filter:["==","kind_detail","runway"],paint:{"line-color":e.runway,"line-width":["interpolate",["exponential",1.6],["zoom"],10,0,12,4,18,30]}},{id:"roads_taxiway",type:"line",source:a,"source-layer":"roads",minzoom:13,filter:["==","kind_detail","taxiway"],paint:{"line-color":e.runway,"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,15,6]}},{id:"landuse_runway",type:"fill",source:a,"source-layer":"landuse",filter:["any",["in","kind","runway","taxiway"]],paint:{"fill-color":e.runway}},{id:"water",type:"fill",filter:["==","$type","Polygon"],source:a,"source-layer":"water",paint:{"fill-color":e.water}},{id:"water_stream",type:"line",source:a,"source-layer":"water",minzoom:14,filter:["in","kind","stream"],paint:{"line-color":e.water,"line-width":.5}},{id:"water_river",type:"line",source:a,"source-layer":"water",minzoom:9,filter:["in","kind","river"],paint:{"line-color":e.water,"line-width":["interpolate",["exponential",1.6],["zoom"],9,0,9.5,1,18,12]}},{id:"landuse_pedestrian",type:"fill",source:a,"source-layer":"landuse",filter:["in","kind","pedestrian","dam"],paint:{"fill-color":e.pedestrian}},{id:"landuse_pier",type:"fill",source:a,"source-layer":"landuse",filter:["==","kind","pier"],paint:{"fill-color":e.pier}},{id:"roads_tunnels_other_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["in","kind","other","path"]],paint:{"line-color":e.tunnel_other_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],14,0,20,7]}},{id:"roads_tunnels_minor_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["==","kind","minor_road"]],paint:{"line-color":e.tunnel_minor_casing,"line-dasharray":[3,2],"line-gap-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],12,0,12.5,1]}},{id:"roads_tunnels_link_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["has","is_link"]],paint:{"line-color":e.tunnel_link_casing,"line-dasharray":[3,2],"line-gap-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],12,0,12.5,1]}},{id:"roads_tunnels_major_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["!has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.tunnel_major_casing,"line-dasharray":[3,2],"line-gap-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,.5,18,13],"line-width":["interpolate",["exponential",1.6],["zoom"],9,0,9.5,1]}},{id:"roads_tunnels_highway_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["!has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.tunnel_highway_casing,"line-dasharray":[6,.5],"line-gap-width":["interpolate",["exponential",1.6],["zoom"],3,0,3.5,.5,18,15],"line-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,1,20,15]}},{id:"roads_tunnels_other",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["in","kind","other","path"]],paint:{"line-color":e.tunnel_other,"line-dasharray":[4.5,.5],"line-width":["interpolate",["exponential",1.6],["zoom"],14,0,20,7]}},{id:"roads_tunnels_minor",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["==","kind","minor_road"]],paint:{"line-color":e.tunnel_minor,"line-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11]}},{id:"roads_tunnels_link",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["has","is_link"]],paint:{"line-color":e.tunnel_minor,"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11]}},{id:"roads_tunnels_major",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["==","kind","major_road"]],paint:{"line-color":e.tunnel_major,"line-width":["interpolate",["exponential",1.6],["zoom"],6,0,12,1.6,15,3,18,13]}},{id:"roads_tunnels_highway",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_tunnel"],["==",["get","kind"],"highway"],["!",["has","is_link"]]],paint:{"line-color":e.tunnel_highway,"line-width":["interpolate",["exponential",1.6],["zoom"],3,0,6,1.1,12,1.6,15,5,18,15]}},{id:"buildings",type:"fill",source:a,"source-layer":"buildings",filter:["in","kind","building","building_part"],paint:{"fill-color":e.buildings,"fill-opacity":.5}},{id:"roads_pier",type:"line",source:a,"source-layer":"roads",filter:["==","kind_detail","pier"],paint:{"line-color":e.pier,"line-width":["interpolate",["exponential",1.6],["zoom"],12,0,12.5,.5,20,16]}},{id:"roads_minor_service_casing",type:"line",source:a,"source-layer":"roads",minzoom:13,filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","minor_road"],["==","kind_detail","service"]],paint:{"line-color":e.minor_service_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],13,0,18,8],"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,.8]}},{id:"roads_minor_casing",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","minor_road"],["!=","kind_detail","service"]],paint:{"line-color":e.minor_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],12,0,12.5,1]}},{id:"roads_link_casing",type:"line",source:a,"source-layer":"roads",minzoom:13,filter:["has","is_link"],paint:{"line-color":e.minor_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1.5]}},{id:"roads_major_casing_late",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.major_casing_late,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],6,0,12,1.6,15,3,18,13],"line-width":["interpolate",["exponential",1.6],["zoom"],9,0,9.5,1]}},{id:"roads_highway_casing_late",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.highway_casing_late,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],3,0,3.5,.5,18,15],"line-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,1,20,15]}},{id:"roads_other",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["in","kind","other","path"],["!=","kind_detail","pier"]],paint:{"line-color":e.other,"line-width":["interpolate",["exponential",1.6],["zoom"],14,.5,20,12]}},{id:"roads_link",type:"line",source:a,"source-layer":"roads",filter:["has","is_link"],paint:{"line-color":e.link,"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11]}},{id:"roads_minor_service",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","minor_road"],["==","kind_detail","service"]],paint:{"line-color":e.minor_service,"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,18,8]}},{id:"roads_minor",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","minor_road"],["!=","kind_detail","service"]],paint:{"line-color":["interpolate",["exponential",1.6],["zoom"],11,e.minor_a,16,e.minor_b],"line-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11]}},{id:"roads_major_casing_early",type:"line",source:a,"source-layer":"roads",maxzoom:12,filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.major_casing_early,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,.5,18,13],"line-width":["interpolate",["exponential",1.6],["zoom"],9,0,9.5,1]}},{id:"roads_major",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.major,"line-width":["interpolate",["exponential",1.6],["zoom"],6,0,12,1.6,15,3,18,13]}},{id:"roads_highway_casing_early",type:"line",source:a,"source-layer":"roads",maxzoom:12,filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.highway_casing_early,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],3,0,3.5,.5,18,15],"line-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,1]}},{id:"roads_highway",type:"line",source:a,"source-layer":"roads",filter:["all",["!has","is_tunnel"],["!has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.highway,"line-width":["interpolate",["exponential",1.6],["zoom"],3,0,6,1.1,12,1.6,15,5,18,15]}},{id:"roads_rail",type:"line",source:a,"source-layer":"roads",filter:["==","kind","rail"],paint:{"line-dasharray":[.3,.75],"line-opacity":.5,"line-color":e.railway,"line-width":["interpolate",["exponential",1.6],["zoom"],3,0,6,.15,18,9]}},{id:"boundaries_country",type:"line",source:a,"source-layer":"boundaries",filter:["<=","kind_detail",2],paint:{"line-color":e.boundaries,"line-width":.7,"line-dasharray":["step",["zoom"],["literal",[2,0]],4,["literal",[2,1]]]}},{id:"boundaries",type:"line",source:a,"source-layer":"boundaries",filter:[">","kind_detail",2],paint:{"line-color":e.boundaries,"line-width":.4,"line-dasharray":["step",["zoom"],["literal",[2,0]],4,["literal",[2,1]]]}},{id:"roads_bridges_other_casing",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["in","kind","other","path"]],paint:{"line-color":e.bridges_other_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],14,0,20,7]}},{id:"roads_bridges_link_casing",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["has","is_link"]],paint:{"line-color":e.bridges_minor_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],12,0,12.5,1.5]}},{id:"roads_bridges_minor_casing",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["==","kind","minor_road"]],paint:{"line-color":e.bridges_minor_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11],"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,.8]}},{id:"roads_bridges_major_casing",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.bridges_major_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,.5,18,10],"line-width":["interpolate",["exponential",1.6],["zoom"],9,0,9.5,1.5]}},{id:"roads_bridges_other",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["in","kind","other","path"]],paint:{"line-color":e.bridges_other,"line-dasharray":[2,1],"line-width":["interpolate",["exponential",1.6],["zoom"],14,0,20,7]}},{id:"roads_bridges_minor",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["==","kind","minor_road"]],paint:{"line-color":e.bridges_minor,"line-width":["interpolate",["exponential",1.6],["zoom"],11,0,12.5,.5,15,2,18,11]}},{id:"roads_bridges_link",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["has","is_link"]],paint:{"line-color":e.bridges_minor,"line-width":["interpolate",["exponential",1.6],["zoom"],13,0,13.5,1,18,11]}},{id:"roads_bridges_major",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["==","kind","major_road"]],paint:{"line-color":e.bridges_major,"line-width":["interpolate",["exponential",1.6],["zoom"],6,0,12,1.6,15,3,18,13]}},{id:"roads_bridges_highway_casing",type:"line",source:a,"source-layer":"roads",minzoom:12,filter:["all",["has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.bridges_highway_casing,"line-gap-width":["interpolate",["exponential",1.6],["zoom"],3,0,3.5,.5,18,15],"line-width":["interpolate",["exponential",1.6],["zoom"],7,0,7.5,1,20,15]}},{id:"roads_bridges_highway",type:"line",source:a,"source-layer":"roads",filter:["all",["has","is_bridge"],["==","kind","highway"],["!has","is_link"]],paint:{"line-color":e.bridges_highway,"line-width":["interpolate",["exponential",1.6],["zoom"],3,0,6,1.1,12,1.6,15,5,18,15]}}]}r(f,"nolabels_layers");function p(a,e,n,i){return [{id:"address_label",type:"symbol",source:a,"source-layer":"buildings",minzoom:18,filter:["==","kind","address"],layout:{"symbol-placement":"point","text-font":[e.italic||"Noto Sans Italic"],"text-field":["get","addr_housenumber"],"text-size":12},paint:{"text-color":e.address_label,"text-halo-color":e.address_label_halo,"text-halo-width":1}},{id:"water_waterway_label",type:"symbol",source:a,"source-layer":"water",minzoom:13,filter:["in","kind","river","stream"],layout:{"symbol-placement":"line","text-font":[e.italic||"Noto Sans Italic"],"text-field":o(n,i,e.regular),"text-size":12,"text-letter-spacing":.2},paint:{"text-color":e.ocean_label,"text-halo-color":e.water,"text-halo-width":1}},{id:"roads_oneway",type:"symbol",source:a,"source-layer":"roads",minzoom:16,filter:["==",["get","oneway"],"yes"],layout:{"symbol-placement":"line","icon-image":"arrow","icon-rotate":90,"symbol-spacing":100}},{id:"roads_labels_minor",type:"symbol",source:a,"source-layer":"roads",minzoom:15,filter:["in","kind","minor_road","other","path"],layout:{"symbol-sort-key":["get","min_zoom"],"symbol-placement":"line","text-font":[e.regular||"Noto Sans Regular"],"text-field":o(n,i,e.regular),"text-size":12},paint:{"text-color":e.roads_label_minor,"text-halo-color":e.roads_label_minor_halo,"text-halo-width":1}},{id:"water_label_ocean",type:"symbol",source:a,"source-layer":"water",filter:["in","kind","sea","ocean","bay","strait","fjord"],layout:{"text-font":[e.italic||"Noto Sans Italic"],"text-field":o(n,i,e.regular),"text-size":["interpolate",["linear"],["zoom"],3,10,10,12],"text-letter-spacing":.1,"text-max-width":9,"text-transform":"uppercase"},paint:{"text-color":e.ocean_label,"text-halo-width":1,"text-halo-color":e.water}},{id:"earth_label_islands",type:"symbol",source:a,"source-layer":"earth",filter:["in","kind","island"],layout:{"text-font":[e.italic||"Noto Sans Italic"],"text-field":o(n,i,e.regular),"text-size":10,"text-letter-spacing":.1,"text-max-width":8},paint:{"text-color":e.subplace_label,"text-halo-color":e.subplace_label_halo,"text-halo-width":1}},{id:"water_label_lakes",type:"symbol",source:a,"source-layer":"water",filter:["in","kind","lake","water"],layout:{"text-font":[e.italic||"Noto Sans Italic"],"text-field":o(n,i,e.regular),"text-size":["interpolate",["linear"],["zoom"],3,10,6,12,10,12],"text-letter-spacing":.1,"text-max-width":9},paint:{"text-color":e.ocean_label,"text-halo-color":e.water,"text-halo-width":1}},{id:"roads_shields",type:"symbol",source:a,"source-layer":"roads",filter:["all",["in",["get","kind"],["literal",["highway","major_road"]]],["has","shield_text"],["<=",["length",["get","shield_text"]],5]],layout:{"icon-image":["match",["get","network"],"US:I",["concat","US:I-",["length",["get","shield_text"]],"char"],"NL:S-road",["concat","NL:S-road-",["length",["get","shield_text"]],"char"],["concat","generic_shield-",["length",["get","shield_text"]],"char"]],"text-field":["get","shield_text"],"text-font":[e.bold||"Noto Sans Medium"],"text-size":8,"icon-size":.8,"symbol-placement":"line","icon-rotation-alignment":"viewport","text-rotation-alignment":"viewport"},paint:{"text-color":e.roads_label_major}},{id:"roads_labels_major",type:"symbol",source:a,"source-layer":"roads",minzoom:11,filter:["in","kind","highway","major_road"],layout:{"symbol-sort-key":["get","min_zoom"],"symbol-placement":"line","text-font":[e.regular||"Noto Sans Regular"],"text-field":o(n,i,e.regular),"text-size":12},paint:{"text-color":e.roads_label_major,"text-halo-color":e.roads_label_major_halo,"text-halo-width":1}},...e.pois?[{id:"pois",type:"symbol",source:a,"source-layer":"pois",filter:["all",["in",["get","kind"],["literal",["beach","forest","marina","park","peak","zoo","garden","bench","aerodrome","station","bus_stop","ferry_terminal","stadium","university","library","school","animal","toilets","drinking_water","post_office","building","townhall","restaurant","fast_food","cafe","bar","supermarket","convenience","books","beauty","electronics","clothes","attraction","museum","theatre","artwork"]]],[">=",["zoom"],["+",["get","min_zoom"],0]]],layout:{"icon-image":["match",["get","kind"],"station","train_station",["get","kind"]],"text-font":[e.regular||"Noto Sans Regular"],"text-justify":"auto","text-field":o(n,i,e.regular),"text-size":["interpolate",["linear"],["zoom"],17,10,19,16],"text-max-width":8,"text-offset":[1.1,0],"text-variable-anchor":["left","right"]},paint:{"text-color":["case",["in",["get","kind"],["literal",["beach","forest","marina","park","peak","zoo","garden","bench"]]],e.pois.green,["in",["get","kind"],["literal",["aerodrome","station","bus_stop","ferry_terminal"]]],e.pois.lapis,["in",["get","kind"],["literal",["stadium","university","library","school","animal","toilets","drinking_water","post_office","building","townhall"]]],e.pois.slategray,["in",["get","kind"],["literal",["supermarket","convenience","books","beauty","electronics","clothes"]]],e.pois.blue,["in",["get","kind"],["literal",["restaurant","fast_food","cafe","bar"]]],e.pois.tangerine,["in",["get","kind"],["literal",["attraction","museum","theatre","artwork"]]],e.pois.pink,e.earth],"text-halo-color":e.earth,"text-halo-width":1}}]:[],{id:"places_subplace",type:"symbol",source:a,"source-layer":"places",filter:["in","kind","neighbourhood","macrohood"],layout:{"symbol-sort-key":["case",["has","sort_key"],["get","sort_key"],["get","min_zoom"]],"text-field":o(n,i,e.regular),"text-font":[e.regular||"Noto Sans Regular"],"text-max-width":7,"text-letter-spacing":.1,"text-padding":["interpolate",["linear"],["zoom"],5,2,8,4,12,18,15,20],"text-size":["interpolate",["exponential",1.2],["zoom"],11,8,14,14,18,24],"text-transform":"uppercase"},paint:{"text-color":e.subplace_label,"text-halo-color":e.subplace_label_halo,"text-halo-width":1}},{id:"places_region",type:"symbol",source:a,"source-layer":"places",filter:["==","kind","region"],layout:{"symbol-sort-key":["get","sort_key"],"text-field":["step",["zoom"],["coalesce",["get","ref:en"],["get","ref"]],6,o(n,i,e.regular)],"text-font":[e.regular||"Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],3,11,7,16],"text-radial-offset":.2,"text-anchor":"center","text-transform":"uppercase"},paint:{"text-color":e.state_label,"text-halo-color":e.state_label_halo,"text-halo-width":1}},{id:"places_locality",type:"symbol",source:a,"source-layer":"places",filter:["==","kind","locality"],layout:{"icon-image":["step",["zoom"],["case",["==",["get","capital"],"yes"],"capital","townspot"],8,""],"icon-size":.7,"text-field":o(n,i,e.regular),"text-font":["case",["<=",["get","min_zoom"],5],["literal",[e.bold||"Noto Sans Medium"]],["literal",[e.regular||"Noto Sans Regular"]]],"symbol-sort-key":["case",["has","sort_key"],["get","sort_key"],["get","min_zoom"]],"text-padding":["interpolate",["linear"],["zoom"],5,3,8,7,12,11],"text-size":["interpolate",["linear"],["zoom"],2,["case",["<",["get","population_rank"],13],8,[">=",["get","population_rank"],13],13,0],4,["case",["<",["get","population_rank"],13],10,[">=",["get","population_rank"],13],15,0],6,["case",["<",["get","population_rank"],12],11,[">=",["get","population_rank"],12],17,0],8,["case",["<",["get","population_rank"],11],11,[">=",["get","population_rank"],11],18,0],10,["case",["<",["get","population_rank"],9],12,[">=",["get","population_rank"],9],20,0],15,["case",["<",["get","population_rank"],8],12,[">=",["get","population_rank"],8],22,0]],"icon-padding":["interpolate",["linear"],["zoom"],0,0,8,4,10,8,12,6,22,2],"text-justify":"auto","text-variable-anchor":["step",["zoom"],["literal",["bottom","left","right","top"]],8,["literal",["center"]]],"text-radial-offset":.3},paint:{"text-color":e.city_label,"text-halo-color":e.city_label_halo,"text-halo-width":1}},{id:"places_country",type:"symbol",source:a,"source-layer":"places",filter:["==","kind","country"],layout:{"symbol-sort-key":["case",["has","sort_key"],["get","sort_key"],["get","min_zoom"]],"text-field":d(n,i),"text-font":[e.bold||"Noto Sans Medium"],"text-size":["interpolate",["linear"],["zoom"],2,["case",["<",["get","population_rank"],10],8,[">=",["get","population_rank"],10],12,0],6,["case",["<",["get","population_rank"],8],10,[">=",["get","population_rank"],8],18,0],8,["case",["<",["get","population_rank"],7],11,[">=",["get","population_rank"],7],20,0]],"icon-padding":["interpolate",["linear"],["zoom"],0,2,14,2,16,20,17,2,22,2],"text-transform":"uppercase"},paint:{"text-color":e.country_label,"text-halo-color":e.earth,"text-halo-width":1}}]}r(p,"labels_layers");var m={background:"#cccccc",earth:"#e2dfda",park_a:"#cfddd5",park_b:"#9cd3b4",hospital:"#e4dad9",industrial:"#d1dde1",school:"#e4ded7",wood_a:"#d0ded0",wood_b:"#a0d9a0",pedestrian:"#e3e0d4",scrub_a:"#cedcd7",scrub_b:"#99d2bb",glacier:"#e7e7e7",sand:"#e2e0d7",beach:"#e8e4d0",aerodrome:"#dadbdf",runway:"#e9e9ed",water:"#80deea",zoo:"#c6dcdc",military:"#dcdcdc",tunnel_other_casing:"#e0e0e0",tunnel_minor_casing:"#e0e0e0",tunnel_link_casing:"#e0e0e0",tunnel_major_casing:"#e0e0e0",tunnel_highway_casing:"#e0e0e0",tunnel_other:"#d5d5d5",tunnel_minor:"#d5d5d5",tunnel_link:"#d5d5d5",tunnel_major:"#d5d5d5",tunnel_highway:"#d5d5d5",pier:"#e0e0e0",buildings:"#cccccc",minor_service_casing:"#e0e0e0",minor_casing:"#e0e0e0",link_casing:"#e0e0e0",major_casing_late:"#e0e0e0",highway_casing_late:"#e0e0e0",other:"#ebebeb",minor_service:"#ebebeb",minor_a:"#ebebeb",minor_b:"#ffffff",link:"#ffffff",major_casing_early:"#e0e0e0",major:"#ffffff",highway_casing_early:"#e0e0e0",highway:"#ffffff",railway:"#a7b1b3",boundaries:"#adadad",bridges_other_casing:"#e0e0e0",bridges_minor_casing:"#e0e0e0",bridges_link_casing:"#e0e0e0",bridges_major_casing:"#e0e0e0",bridges_highway_casing:"#e0e0e0",bridges_other:"#ebebeb",bridges_minor:"#ffffff",bridges_link:"#ffffff",bridges_major:"#f5f5f5",bridges_highway:"#ffffff",roads_label_minor:"#91888b",roads_label_minor_halo:"#ffffff",roads_label_major:"#938a8d",roads_label_major_halo:"#ffffff",ocean_label:"#728dd4",subplace_label:"#8f8f8f",subplace_label_halo:"#e0e0e0",city_label:"#5c5c5c",city_label_halo:"#e0e0e0",state_label:"#b3b3b3",state_label_halo:"#e0e0e0",country_label:"#a3a3a3",address_label:"#91888b",address_label_halo:"#ffffff",pois:{blue:"#1A8CBD",green:"#20834D",lapis:"#315BCF",pink:"#EF56BA",red:"#F2567A",slategray:"#6A5B8F",tangerine:"#CB6704",turquoise:"#00C3D4"},landcover:{grassland:"rgba(210, 239, 207, 1)",barren:"rgba(255, 243, 215, 1)",urban_area:"rgba(230, 230, 230, 1)",farmland:"rgba(216, 239, 210, 1)",glacier:"rgba(255, 255, 255, 1)",scrub:"rgba(234, 239, 210, 1)",forest:"rgba(196, 231, 210, 1)"}},b={background:"#34373d",earth:"#1f1f1f",park_a:"#1c2421",park_b:"#192a24",hospital:"#252424",industrial:"#222222",school:"#262323",wood_a:"#202121",wood_b:"#202121",pedestrian:"#1e1e1e",scrub_a:"#222323",scrub_b:"#222323",glacier:"#1c1c1c",sand:"#212123",beach:"#28282a",aerodrome:"#1e1e1e",runway:"#333333",water:"#31353f",zoo:"#222323",military:"#242323",tunnel_other_casing:"#141414",tunnel_minor_casing:"#141414",tunnel_link_casing:"#141414",tunnel_major_casing:"#141414",tunnel_highway_casing:"#141414",tunnel_other:"#292929",tunnel_minor:"#292929",tunnel_link:"#292929",tunnel_major:"#292929",tunnel_highway:"#292929",pier:"#333333",buildings:"#111111",minor_service_casing:"#1f1f1f",minor_casing:"#1f1f1f",link_casing:"#1f1f1f",major_casing_late:"#1f1f1f",highway_casing_late:"#1f1f1f",other:"#333333",minor_service:"#333333",minor_a:"#3d3d3d",minor_b:"#333333",link:"#3d3d3d",major_casing_early:"#1f1f1f",major:"#3d3d3d",highway_casing_early:"#1f1f1f",highway:"#474747",railway:"#000000",boundaries:"#5b6374",bridges_other_casing:"#2b2b2b",bridges_minor_casing:"#1f1f1f",bridges_link_casing:"#1f1f1f",bridges_major_casing:"#1f1f1f",bridges_highway_casing:"#1f1f1f",bridges_other:"#333333",bridges_minor:"#333333",bridges_link:"#3d3d3d",bridges_major:"#3d3d3d",bridges_highway:"#474747",roads_label_minor:"#525252",roads_label_minor_halo:"#1f1f1f",roads_label_major:"#666666",roads_label_major_halo:"#1f1f1f",ocean_label:"#717784",subplace_label:"#525252",subplace_label_halo:"#1f1f1f",city_label:"#7a7a7a",city_label_halo:"#212121",state_label:"#3d3d3d",state_label_halo:"#1f1f1f",country_label:"#5c5c5c",address_label:"#525252",address_label_halo:"#1f1f1f",pois:{blue:"#4299BB",green:"#30C573",lapis:"#2B5CEA",pink:"#EF56BA",red:"#F2567A",slategray:"#93939F",tangerine:"#F19B6E",turquoise:"#00C3D4"},landcover:{grassland:"rgba(30, 41, 31, 1)",barren:"rgba(38, 38, 36, 1)",urban_area:"rgba(28, 28, 28, 1)",farmland:"rgba(31, 36, 32, 1)",glacier:"rgba(43, 43, 43, 1)",scrub:"rgba(34, 36, 30, 1)",forest:"rgba(28, 41, 37, 1)"}},h={background:"#ffffff",earth:"#ffffff",park_a:"#fcfcfc",park_b:"#fcfcfc",hospital:"#f8f8f8",industrial:"#fcfcfc",school:"#f8f8f8",wood_a:"#fafafa",wood_b:"#fafafa",pedestrian:"#fdfdfd",scrub_a:"#fafafa",scrub_b:"#fafafa",glacier:"#fcfcfc",sand:"#fafafa",beach:"#f6f6f6",aerodrome:"#fdfdfd",runway:"#efefef",water:"#dcdcdc",zoo:"#f7f7f7",military:"#fcfcfc",tunnel_other_casing:"#d6d6d6",tunnel_minor_casing:"#fcfcfc",tunnel_link_casing:"#fcfcfc",tunnel_major_casing:"#fcfcfc",tunnel_highway_casing:"#fcfcfc",tunnel_other:"#d6d6d6",tunnel_minor:"#d6d6d6",tunnel_link:"#d6d6d6",tunnel_major:"#d6d6d6",tunnel_highway:"#d6d6d6",pier:"#efefef",buildings:"#efefef",minor_service_casing:"#ffffff",minor_casing:"#ffffff",link_casing:"#ffffff",major_casing_late:"#ffffff",highway_casing_late:"#ffffff",other:"#f5f5f5",minor_service:"#f5f5f5",minor_a:"#ebebeb",minor_b:"#f5f5f5",link:"#ebebeb",major_casing_early:"#ffffff",major:"#ebebeb",highway_casing_early:"#ffffff",highway:"#ebebeb",railway:"#d6d6d6",boundaries:"#adadad",bridges_other_casing:"#ffffff",bridges_minor_casing:"#ffffff",bridges_link_casing:"#ffffff",bridges_major_casing:"#ffffff",bridges_highway_casing:"#ffffff",bridges_other:"#f5f5f5",bridges_minor:"#f5f5f5",bridges_link:"#ebebeb",bridges_major:"#ebebeb",bridges_highway:"#ebebeb",roads_label_minor:"#adadad",roads_label_minor_halo:"#ffffff",roads_label_major:"#999999",roads_label_major_halo:"#ffffff",ocean_label:"#adadad",subplace_label:"#8f8f8f",subplace_label_halo:"#ffffff",city_label:"#5c5c5c",city_label_halo:"#ffffff",state_label:"#b3b3b3",state_label_halo:"#ffffff",country_label:"#b8b8b8",address_label:"#adadad",address_label_halo:"#ffffff"},u={background:"#a3a3a3",earth:"#cccccc",park_a:"#c2c2c2",park_b:"#c2c2c2",hospital:"#d0d0d0",industrial:"#c6c6c6",school:"#d0d0d0",wood_a:"#c2c2c2",wood_b:"#c2c2c2",pedestrian:"#c4c4c4",scrub_a:"#c2c2c2",scrub_b:"#c2c2c2",glacier:"#d2d2d2",sand:"#d2d2d2",beach:"#d2d2d2",aerodrome:"#c9c9c9",runway:"#f5f5f5",water:"#a3a3a3",zoo:"#c7c7c7",military:"#bfbfbf",tunnel_other_casing:"#b8b8b8",tunnel_minor_casing:"#b8b8b8",tunnel_link_casing:"#b8b8b8",tunnel_major_casing:"#b8b8b8",tunnel_highway_casing:"#b8b8b8",tunnel_other:"#d6d6d6",tunnel_minor:"#d6d6d6",tunnel_link:"#d6d6d6",tunnel_major:"#d6d6d6",tunnel_highway:"#d6d6d6",pier:"#b8b8b8",buildings:"#e0e0e0",minor_service_casing:"#cccccc",minor_casing:"#cccccc",link_casing:"#cccccc",major_casing_late:"#cccccc",highway_casing_late:"#cccccc",other:"#e0e0e0",minor_service:"#e0e0e0",minor_a:"#ebebeb",minor_b:"#e0e0e0",link:"#ebebeb",major_casing_early:"#cccccc",major:"#ebebeb",highway_casing_early:"#cccccc",highway:"#ebebeb",railway:"#f5f5f5",boundaries:"#5c5c5c",bridges_other_casing:"#cccccc",bridges_minor_casing:"#cccccc",bridges_link_casing:"#cccccc",bridges_major_casing:"#cccccc",bridges_highway_casing:"#cccccc",bridges_other:"#e0e0e0",bridges_minor:"#e0e0e0",bridges_link:"#ebebeb",bridges_major:"#ebebeb",bridges_highway:"#ebebeb",roads_label_minor:"#999999",roads_label_minor_halo:"#e0e0e0",roads_label_major:"#8f8f8f",roads_label_major_halo:"#ebebeb",ocean_label:"#7a7a7a",subplace_label:"#7a7a7a",subplace_label_halo:"#cccccc",city_label:"#474747",city_label_halo:"#cccccc",state_label:"#999999",state_label_halo:"#cccccc",country_label:"#858585",address_label:"#999999",address_label_halo:"#e0e0e0"},y={background:"#2b2b2b",earth:"#141414",park_a:"#181818",park_b:"#181818",hospital:"#1d1d1d",industrial:"#101010",school:"#111111",wood_a:"#1a1a1a",wood_b:"#1a1a1a",pedestrian:"#191919",scrub_a:"#1c1c1c",scrub_b:"#1c1c1c",glacier:"#191919",sand:"#161616",beach:"#1f1f1f",aerodrome:"#191919",runway:"#323232",water:"#333333",zoo:"#191919",military:"#121212",tunnel_other_casing:"#101010",tunnel_minor_casing:"#101010",tunnel_link_casing:"#101010",tunnel_major_casing:"#101010",tunnel_highway_casing:"#101010",tunnel_other:"#292929",tunnel_minor:"#292929",tunnel_link:"#292929",tunnel_major:"#292929",tunnel_highway:"#292929",pier:"#0a0a0a",buildings:"#0a0a0a",minor_service_casing:"#141414",minor_casing:"#141414",link_casing:"#141414",major_casing_late:"#141414",highway_casing_late:"#141414",other:"#1f1f1f",minor_service:"#1f1f1f",minor_a:"#292929",minor_b:"#1f1f1f",link:"#1f1f1f",major_casing_early:"#141414",major:"#292929",highway_casing_early:"#141414",highway:"#292929",railway:"#292929",boundaries:"#707070",bridges_other_casing:"#141414",bridges_minor_casing:"#141414",bridges_link_casing:"#141414",bridges_major_casing:"#141414",bridges_highway_casing:"#141414",bridges_other:"#1f1f1f",bridges_minor:"#1f1f1f",bridges_link:"#292929",bridges_major:"#292929",bridges_highway:"#292929",roads_label_minor:"#525252",roads_label_minor_halo:"#141414",roads_label_major:"#5c5c5c",roads_label_major_halo:"#141414",ocean_label:"#707070",subplace_label:"#5c5c5c",subplace_label_halo:"#141414",city_label:"#999999",city_label_halo:"#141414",state_label:"#3d3d3d",state_label_halo:"#141414",country_label:"#707070",address_label:"#525252",address_label_halo:"#141414"};function C(a){switch(a){case "light":return m;case "dark":return b;case "white":return h;case "grayscale":return u;case "black":return y}throw new Error("Flavor not found")}r(C,"namedFlavor");function R(a,e,n){let i=[];return n!=null&&n.labelsOnly||(i=f(a,e)),n!=null&&n.lang&&(i=i.concat(p(a,e,n.lang))),i}r(R,"layers");

	var basemaps = /*#__PURE__*/Object.freeze({
		__proto__: null,
		BLACK: y,
		DARK: b,
		GRAYSCALE: u,
		LIGHT: m,
		WHITE: h,
		get_country_name: d,
		get_multiline_name: o,
		language_script_pairs: g,
		layers: R,
		namedFlavor: C
	});

	// Libraries for styling vector tiles (see src/fetch/mapshaper-vector-style-libs.mjs)
	window.modules = window.modules || {};
	window.modules['@maplibre/maplibre-gl-style-spec'] = styleSpec;
	window.modules['@protomaps/basemaps'] = basemaps;

})();
