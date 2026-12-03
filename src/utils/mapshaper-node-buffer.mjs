import require from '../mapshaper-require';

// Fall back to browserify's Buffer polyfill, which a browser worker doesn't
// have (worker scripts that import this module don't use Buffer)
var B = typeof Buffer != 'undefined' ? Buffer : (require('buffer') || {}).Buffer;
export { B as Buffer };

