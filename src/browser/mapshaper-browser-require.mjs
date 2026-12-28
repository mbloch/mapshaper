// Replaces ../mapshaper-require.mjs in the browser library. There's no
// reference to a native require(), because bundlers try to rewrite it.
import iconvLite from 'iconv-lite';
import * as tokml from '@placemarkio/tokml';
import * as togeojson from '@tmcw/togeojson';
import mproj from 'mproj';
import kdbush from 'kdbush';
import * as buffer from 'buffer';
import GeographicLib from 'geographiclib-geodesic';

var modules = {
  'iconv-lite': iconvLite,
  '@placemarkio/tokml': tokml,
  '@tmcw/togeojson': togeojson,
  'geographiclib-geodesic': GeographicLib,
  mproj,
  kdbush,
  buffer
};

export default function(name) {
  return modules[name];
}

export function addModules(obj) {
  Object.assign(modules, obj);
}
