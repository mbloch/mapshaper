// Attach functions exported by modules to the "internal" object,
// so they can be run by tests and by the GUI.
// TODO: rewrite tests to import functions directly from modules,
//       export only functions called by the GUI.
var internal = {};
export default internal;

import * as GeojsonToSvg from './svg/geojson-to-svg';
import * as SvgPathUtils from './svg/svg-path-utils';
import * as SvgStringify from './svg/svg-stringify';
import * as SvgLabels from './svg/svg-labels';
import * as SvgSymbols from './svg/svg-symbols';
import * as SvgLabelPaths from './svg/svg-label-paths';
import * as SvgLabelFit from './svg/svg-label-fit';
import * as SvgLabelAlign from './svg/svg-label-align';
import * as SvgLabelMetrics from './svg/svg-label-metrics';
import * as SvgLabelHalo from './svg/svg-label-halo';
import * as SvgLabelCallout from './svg/svg-label-callout';
import * as SvgLabelBox from './svg/svg-label-box';
import * as SvgLabelBackground from './svg/svg-label-background';
import * as SvgFeatureUtils from './svg/svg-feature-utils';
import * as SvgLabelMarkup from './svg/svg-label-markup';
import * as SvgLineArrows from './svg/svg-line-arrows';
import * as SvgCurveSymbols from './svg/svg-curve-symbols';
import * as SvgGlow from './svg/svg-glow';
import * as SvgLineCasing from './svg/svg-line-casing';
import * as SvgLineTaper from './svg/svg-line-taper';
import * as SvgRasterize from './svg/mapshaper-svg-rasterize';
import { getIconBoundingRadius } from './svg/svg-symbol-bounds';

internal.svg = Object.assign({}, SvgStringify, SvgPathUtils, GeojsonToSvg,
  SvgFeatureUtils,
  SvgLabels, SvgSymbols, SvgLabelPaths, SvgLabelFit, SvgLabelAlign,
  SvgLabelMetrics, SvgLabelHalo, SvgLabelCallout, SvgLabelBox, SvgLabelBackground,
  SvgLabelMarkup, SvgLineArrows, SvgCurveSymbols, SvgGlow, SvgLineCasing, SvgLineTaper, SvgRasterize,
  {getIconBoundingRadius});

import * as FontLookup from './fonts/mapshaper-font-lookup';
import * as TextMeasure from './fonts/mapshaper-text-measure';
import * as ResvgFonts from './fonts/mapshaper-resvg-fonts';

// Reached through the bundle rather than imported from source, unlike most of
// what tests use, because these modules load fs and fontkit through the
// require shim -- which resolves to a stub outside the bundle, there being no
// require() in an ES module.
internal.fonts = Object.assign({}, FontLookup, TextMeasure, ResvgFonts);

import Dbf from './shapefile/dbf-writer';
import DbfReader from './shapefile/dbf-reader';
import DouglasPeucker from './simplify/mapshaper-dp';
import GeoJSON from './geojson/geojson-common';
import ShpType from './shapefile/shp-type';
import TopoJSON from './topojson/topojson-common';
import Visvalingam from './simplify/mapshaper-visvalingam';
import { ArcCollection } from './paths/mapshaper-arcs';
import { Bounds } from './geom/mapshaper-bounds';
import { clipIterByBounds } from './clipping/mapshaper-bbox-clipping';
import { CommandParser } from './cli/mapshaper-command-parser';
import { DataTable } from './datatable/mapshaper-data-table';
import { editArcs } from './paths/mapshaper-arc-editor';
import { Heap } from './simplify/mapshaper-heap';
import { IdLookupIndex } from './indexing/mapshaper-id-lookup-index';
import { NodeCollection } from './topology/mapshaper-nodes';
import { parseDMS, formatDMS } from './geom/mapshaper-dms';
import { parseDate } from './datatable/mapshaper-parse-date';
import { PathIndex } from './paths/mapshaper-path-index';
import { PolygonIndex } from './polygons/mapshaper-polygon-index';
import { ShpReader } from './shapefile/shp-reader';
import { Transform } from './geom/mapshaper-transform';
import { parseJSON, parseGeoJSON } from './geojson/json-parser';
import { Job } from './mapshaper-job';

// Assign functions and objects exported from modules to the 'internal' namespace
// to maintain compatibility with tests and to expose (some of) them to the GUI.

Object.assign(internal, {
  Job,
  Dbf,
  DbfReader,
  DouglasPeucker,
  parseGeoJSON,
  geojson: GeoJSON,
  json: { parse: parseJSON },
  ShpType,
  topojson: TopoJSON,
  Visvalingam,
  ArcCollection,
  Bounds,
  clipIterByBounds,
  CommandParser,
  DataTable,
  editArcs,
  Heap,
  IdLookupIndex,
  NodeCollection,
  parseDMS,
  parseDate,
  formatDMS,
  PathIndex,
  PolygonIndex,
  ShpReader,
  Transform
});

import * as AnchorPoints from './points/mapshaper-anchor-points';
import * as ArcClassifier from './topology/mapshaper-arc-classifier';
import * as ArcDissolve from './paths/mapshaper-arc-dissolve';
import * as ArcSplit from './paths/mapshaper-arc-split';
import * as ArcUtils from './paths/mapshaper-arc-utils';
import * as Bbox2Clipping from './clipping/mapshaper-bbox2-clipping';
import * as BinArray from './utils/mapshaper-binarray';
import * as Blur from './commands/mapshaper-blur';
// import * as BufferCommon from './buffer/mapshaper-buffer-common';
import * as Calc from './commands/mapshaper-calc';
import * as CalcUtils from './utils/mapshaper-calc-utils';
import * as Catalog from './dataset/mapshaper-catalog';
import * as ClipErase from './commands/mapshaper-clip-erase';
import * as ClipPoints from './clipping/mapshaper-point-clipping';
import * as ColorUtils from './color/color-utils';
import * as ColorRamps from './color/color-ramps';
import * as ColorSchemes from './color/color-schemes';
import * as HypsometricSchemes from './color/hypsometric-schemes';
import * as BathymetricSchemes from './color/bathymetric-schemes';
import * as HypsometricClimate from './color/hypsometric-climate';
import * as Oklab from './color/oklab';
import * as Colorizer from './commands/mapshaper-colorizer';
import * as CustomProjections from './crs/mapshaper-custom-projections';
import * as Airocean from './crs/mapshaper-airocean';
import * as ButterflyProjections from './crs/mapshaper-butterfly-projections';
import * as Narukawa2022 from './crs/mapshaper-narukawa2022';
import * as DataAggregation from './dissolve/mapshaper-data-aggregation';
import * as Diverging from './classification/mapshaper-diverging';
import { getSequentialBreaks } from './classification/mapshaper-sequential-classifier';
import { getInterpolatedValueGetter } from './classification/mapshaper-interpolation';
import { resolvePercentBreaks } from './classification/mapshaper-percent-breaks';
import * as DatasetUtils from './dataset/mapshaper-dataset-utils';
import * as DataUtils from './datatable/mapshaper-data-utils';
import * as DateFormat from './datatable/mapshaper-date-format';
import * as DbfImport from './shapefile/dbf-import';
import * as DelimExport from './text/mapshaper-delim-export';
import * as DelimImport from './text/mapshaper-delim-import';
import * as DelimReader from './text/mapshaper-delim-reader';
import * as EncodingDetection from './text/mapshaper-encoding-detection';
import * as Encodings from './text/mapshaper-encodings';
import * as Env from './mapshaper-env';
import * as Explode from './commands/mapshaper-explode';
import * as Export from './io/mapshaper-export';
import * as Expressions from './expressions/mapshaper-expressions';
import * as FeatureExpressions from './expressions/mapshaper-feature-expressions';
import * as FileExport from './io/mapshaper-file-export';
import * as FileImport from './io/mapshaper-file-import';
import * as FilenameUtils from './utils/mapshaper-filename-utils';
import * as FileReader from './io/mapshaper-file-reader';
import * as FileFormats from './io/mapshaper-dataset-formats';
import * as FileTypes from './io/mapshaper-file-types';
import * as FilterGeom from './commands/mapshaper-filter-geom';
import * as Frame from './commands/mapshaper-frame';
import * as FrameProjection from './furniture/mapshaper-frame-projection';
import * as FrameResolver from './furniture/mapshaper-frame-resolver';
import * as FrameMembers from './furniture/mapshaper-frame-members';
import * as FrameExport from './furniture/mapshaper-frame-export';
import * as HtmlExport from './html/mapshaper-html-export';
import * as Overlays from './furniture/mapshaper-overlays';
import * as LayerStacking from './dataset/mapshaper-layer-stacking';
import * as FrameUtils from './furniture/mapshaper-frame-utils';
import * as Furniture from './furniture/mapshaper-furniture';
import * as Geodesic from './geom/mapshaper-geodesic';
import * as GeojsonExport from './geojson/geojson-export';
import * as GeojsonImport from './geojson/geojson-import';
import * as Gzip from './io/mapshaper-gzip';
import * as Import from './io/mapshaper-import';
import * as Info from './commands/mapshaper-info';
import * as IntersectionCuts from './paths/mapshaper-intersection-cuts';
import * as Join from './commands/mapshaper-join';
import * as JoinCalc from './join/mapshaper-join-calc';
import * as JoinFilter from './join/mapshaper-join-filter';
import * as JoinTables from './join/mapshaper-join-tables';
import * as JsonImport from './io/mapshaper-json-import';
import * as JsonTable from './datatable/mapshaper-json-table';
import * as KeepShapes from './simplify/mapshaper-keep-shapes';
import * as GeoTIFFAux from './geotiff/mapshaper-geotiff-aux';
import * as GeoTIFFEncode from './geotiff/mapshaper-geotiff-encode';
import * as GeoTIFFGeoKeys from './geotiff/mapshaper-geotiff-geokeys';
import * as LatLon from './geom/mapshaper-latlon';
import * as LayerUtils from './dataset/mapshaper-layer-utils';
import * as Lines from './commands/mapshaper-lines';
import * as Logging from './utils/mapshaper-logging';
import * as Profile from './utils/mapshaper-profile';
import * as RasterBlur from './rasters/mapshaper-raster-blur';
import * as RasterContourBands from './rasters/mapshaper-raster-contour-bands';
import * as RasterContours from './rasters/mapshaper-raster-contours';
import * as RasterGrid from './rasters/mapshaper-raster-grid';
import * as RasterFill from './rasters/mapshaper-raster-fill';
import * as RasterMask from './rasters/mapshaper-raster-mask';
import * as RasterCoverage from './rasters/mapshaper-raster-coverage';
import * as RasterDisplayBands from './rasters/mapshaper-raster-display-bands';
import * as RasterSource from './rasters/mapshaper-raster-source';
import * as RasterSourceBands from './rasters/mapshaper-raster-source-bands';
import * as BoxBlur from './rasters/mapshaper-box-blur';
import * as Hillshade from './rasters/mapshaper-hillshade';
import * as HillshadeCommand from './commands/mapshaper-hillshade';
import * as HillshadeRunner from './rasters/mapshaper-hillshade-runner';
import * as HillshadeStages from './rasters/mapshaper-hillshade-stages';
import * as TerrainSmoothingOptions from './rasters/mapshaper-terrain-smoothing-options';
import * as RasterColor from './rasters/mapshaper-raster-color';
import * as RasterBlend from './rasters/mapshaper-raster-blend';
import * as RasterDraw from './rasters/mapshaper-raster-draw';
import * as RasterSharpen from './rasters/mapshaper-raster-sharpen';
import * as RasterResample from './rasters/mapshaper-raster-resample';
import * as ResampleCommand from './commands/mapshaper-resample';
import * as Deshadow from './rasters/mapshaper-deshadow';
import * as ToneCommand from './commands/mapshaper-tone';
import * as RasterTiles from './rasters/mapshaper-raster-tiles';
import * as TerrainSmoothing from './rasters/mapshaper-terrain-smoothing';
import * as WorkerPool from './utils/mapshaper-worker-pool';
import * as Interrupt from './utils/mapshaper-interrupt';
import * as ProgressMeter from './utils/mapshaper-progress-meter';
import * as WebPDecoder from './fetch/mapshaper-webp-decoder';
import * as Fetch from './commands/mapshaper-fetch';
import * as FetchSources from './fetch/mapshaper-fetch-sources';
import * as TileFetch from './fetch/mapshaper-tile-fetch';
import * as PlanetaryComputer from './fetch/mapshaper-planetary-computer';
import * as Overture from './fetch/mapshaper-overture';
import * as TileMath from './fetch/mapshaper-tile-math';
import * as ElevationDecoding from './fetch/mapshaper-elevation-decoding';
import * as RasterReprojection from './rasters/mapshaper-raster-reprojection';
import * as RasterUtils from './rasters/mapshaper-raster-utils';
import * as RasterPalette from './rasters/mapshaper-raster-palette';
import * as RasterClassify from './rasters/mapshaper-raster-classify';
import * as RasterCategories from './rasters/mapshaper-raster-categories';
import * as RasterHypsometric from './rasters/mapshaper-raster-hypsometric';
import * as RasterSeaMask from './rasters/mapshaper-raster-sea-mask';
import * as InlandSeas from './rasters/mapshaper-inland-seas';
import * as VerticalUnits from './rasters/mapshaper-vertical-units';
import * as Merging from './dataset/mapshaper-merging';
import * as MosaicIndex from './polygons/mapshaper-mosaic-index';
import * as OptionParsingUtils from './cli/mapshaper-option-parsing-utils';
import * as OutputFormat from './io/mapshaper-output-format';
import * as OverlayUtils from './clipping/mapshaper-overlay-utils';
import * as Pack from './pack/mapshaper-pack';
import * as PointToGrid from './commands/mapshaper-point-to-grid';
import * as Unpack from './pack/mapshaper-unpack';
import * as ParseCommands from './cli/mapshaper-parse-commands';
// import * as PathBuffer from './buffer/mapshaper-path-buffer';
import * as PathEndpoints from './paths/mapshaper-path-endpoints';
import * as PathExport from './paths/mapshaper-path-export';
import * as Pathfinder from './paths/mapshaper-pathfinder';
import * as PathfinderUtils from './paths/mapshaper-pathfinder-utils';
import * as PathImport from './paths/mapshaper-path-import';
import * as PathRepair from './paths/mapshaper-path-repair-utils';
import * as PathUtils from './paths/mapshaper-path-utils';
import * as PointPolygonJoin from './join/mapshaper-point-polygon-join';
import * as RasterCalc from './join/mapshaper-raster-calc';
import * as RasterPolygonJoin from './join/mapshaper-raster-polygon-join';
import * as Points from './commands/mapshaper-points';
import * as PointUtils from './points/mapshaper-point-utils';
import * as PolygonDissolve from './dissolve/mapshaper-polygon-dissolve';
import * as PolygonDissolve2 from './dissolve/mapshaper-polygon-dissolve2';
import * as PolygonHoles from './polygons/mapshaper-polygon-holes';
import * as PolygonMosaic from './polygons/mapshaper-polygon-mosaic';
import * as PolygonNeighbors from './polygons/mapshaper-polygon-neighbors';
import * as PolygonRepair from './polygons/mapshaper-polygon-repair';
import * as PolygonTiler from './polygons/mapshaper-polygon-tiler';
import * as PolylineClipping from './clipping/mapshaper-polyline-clipping';
import * as PointSideRepair from './simplify/mapshaper-point-side-repair';
import * as PostSimplifyRepair from './simplify/mapshaper-post-simplify-repair';
import * as Proj from './commands/mapshaper-proj';
import * as Projections from './crs/mapshaper-projections';
import * as ProjectionParams from './crs/mapshaper-projection-params';
import * as ProjectionTopology from './crs/mapshaper-projection-topology';
import * as Rectangle from './commands/mapshaper-rectangle';
import * as RectangleUtils from './paths/mapshaper-rectangle-utils';
import * as Rounding from './geom/mapshaper-rounding';
import * as RunCommands from './cli/mapshaper-run-commands';
import * as SymbolCollisions from './points/mapshaper-symbol-collisions';
import * as Scalebar from './commands/mapshaper-scalebar';
import * as SegmentIntersection from './paths/mapshaper-segment-intersection';
import * as Spikes from './paths/mapshaper-spikes';
import * as SegmentIntersectionRepair from './paths/mapshaper-segment-intersection-repair';
import * as SegmentGeom from './geom/mapshaper-segment-geom';
import * as ShapeIter from './paths/mapshaper-shape-iter';
import * as ShapeUtils from './paths/mapshaper-shape-utils';
import * as ShpCommon from './shapefile/shp-common';
import * as ShpExport from './shapefile/shp-export';
import * as ShpImport from './shapefile/shp-import';
import * as Simplify from './commands/mapshaper-simplify';
import * as SimplifyFast from './simplify/mapshaper-simplify-fast';
import * as SimplifyPct from './simplify/mapshaper-simplify-pct';
import * as Slivers from './polygons/mapshaper-slivers';
import * as Snapping from './paths/mapshaper-snapping';
import * as SourceUtils from './dataset/mapshaper-source-utils';
import * as Split from './commands/mapshaper-split';
import * as Stash from './mapshaper-stash';
import * as Stringify from './geojson/mapshaper-stringify';
import * as Svg from './svg/mapshaper-svg';
import * as SvgProperties from './svg/svg-properties';
import * as Symbols from './commands/mapshaper-symbols';
import * as TargetUtils from './dataset/mapshaper-target-utils';
import * as TopojsonExport from './topojson/topojson-export';
import * as TopojsonImport from './topojson/topojson-import';
import * as Topology from './topology/mapshaper-topology';
import * as UndoTransaction from './undo/mapshaper-undo-transaction';
import * as UndoTracking from './undo/mapshaper-undo-tracking';
import * as Units from './geom/mapshaper-units';
import * as CurveFit from './curves/mapshaper-curve-fit';
import * as PencilGaussian from './curves/mapshaper-pencil-gaussian';
import * as SvgHatch from './svg/svg-hatch';
import * as SvgEffect from './svg/svg-effect';
import * as VertexUtils from './paths/mapshaper-vertex-utils';
import * as Zip from './io/mapshaper-zip';

Object.assign(internal,
  AnchorPoints,
  ArcClassifier,
  ArcDissolve,
  ArcSplit,
  ArcUtils,
  Bbox2Clipping,
  BinArray,
  Blur,
  // BufferCommon,
  Calc,
  CalcUtils,
  CurveFit,
  Catalog,
  ClipErase,
  ClipPoints,
  ColorUtils,
  ColorRamps,
  ColorSchemes,
  HypsometricSchemes,
  BathymetricSchemes,
  HypsometricClimate,
  Oklab,
  Colorizer,
  CustomProjections,
  Airocean,
  ButterflyProjections,
  Narukawa2022,
  DataAggregation,
  Diverging,
  {getSequentialBreaks, getInterpolatedValueGetter, resolvePercentBreaks},
  DatasetUtils,
  DataUtils,
  DateFormat,
  DbfImport,
  DelimExport,
  DelimImport,
  DelimReader,
  EncodingDetection,
  Encodings,
  Explode,
  Export,
  Expressions,
  FeatureExpressions,
  FileExport,
  FileImport,
  FilenameUtils,
  FileReader,
  FileFormats,
  FileTypes,
  FilterGeom,
  Frame,
  FrameProjection,
  FrameResolver,
  FrameMembers,
  FrameExport,
  HtmlExport,
  Overlays,
  LayerStacking,
  FrameUtils,
  Furniture,
  Geodesic,
  GeojsonExport,
  GeojsonImport,
  Gzip,
  Import,
  Info,
  IntersectionCuts,
  Join,
  JoinCalc,
  JoinFilter,
  JoinTables,
  JsonImport,
  JsonTable,
  GeoTIFFAux,
  GeoTIFFEncode,
  GeoTIFFGeoKeys,
  KeepShapes,
  LatLon,
  LayerUtils,
  Lines,
  Logging,
  Profile,
  RasterBlur,
  RasterContourBands,
  RasterContours,
  RasterGrid,
  RasterFill,
  RasterMask,
  RasterCoverage,
  RasterDisplayBands,
  RasterSource,
  RasterSourceBands,
  BoxBlur,
  Hillshade,
  HillshadeCommand,
  HillshadeRunner,
  HillshadeStages,
  TerrainSmoothingOptions,
  RasterColor,
  RasterBlend,
  RasterDraw,
  RasterSharpen,
  RasterResample,
  ResampleCommand,
  Deshadow,
  ToneCommand,
  RasterTiles,
  TerrainSmoothing,
  WorkerPool,
  Interrupt,
  ProgressMeter,
  WebPDecoder,
  Fetch,
  FetchSources,
  TileFetch,
  PlanetaryComputer,
  Overture,
  TileMath,
  ElevationDecoding,
  RasterReprojection,
  RasterUtils,
  RasterPalette,
  RasterHypsometric,
  RasterSeaMask,
  InlandSeas,
  RasterClassify,
  RasterCategories,
  VerticalUnits,
  Merging,
  MosaicIndex,
  OptionParsingUtils,
  OutputFormat,
  OverlayUtils,
  Pack, Unpack,
  ParseCommands,
  // PathBuffer,
  PathEndpoints,
  PathExport,
  Pathfinder,
  PathfinderUtils,
  PencilGaussian,
  PathImport,
  PathRepair,
  PathUtils,
  // PixelTransform,
  PointPolygonJoin,
  RasterCalc,
  RasterPolygonJoin,
  Points,
  PointToGrid,
  PointUtils,
  PolygonDissolve,
  PolygonDissolve2,
  PolygonHoles,
  PolygonMosaic,
  PolygonNeighbors,
  PolygonRepair,
  PolygonTiler,
  PolylineClipping,
  PointSideRepair,
  PostSimplifyRepair,
  Proj,
  Projections,
  ProjectionParams,
  ProjectionTopology,
  Rectangle,
  RectangleUtils,
  Rounding,
  RunCommands,
  Scalebar,
  SegmentGeom,
  SegmentIntersection,
  Spikes,
  SegmentIntersectionRepair,
  ShapeIter,
  ShapeUtils,
  ShpCommon,
  ShpExport,
  ShpImport,
  Simplify,
  SimplifyFast,
  SimplifyPct,
  SymbolCollisions,
  Slivers,
  Snapping,
  SourceUtils,
  Split,
  Env,
  Stash,
  Stringify,
  Svg,
  SvgProperties,
  Symbols,
  TargetUtils,
  TopojsonExport,
  TopojsonImport,
  Topology,
  UndoTransaction,
  UndoTracking,
  Units,
  SvgHatch,
  SvgEffect,
  VertexUtils,
  Zip
);
