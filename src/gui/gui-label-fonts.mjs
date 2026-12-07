import { makeBlankFont } from './gui-blank-font';

var sans = [{
  name: 'NYTFranklin'
}, {
  name: 'Acumin Pro'
}, {
  name: 'Akzidenz-Grotesk'
}, {
  name: 'Arial'
}, {
  name: 'Arial Narrow'
}, {
  name: 'Avenir',
  alternates: ['Avenir Next']
}, {
  name: 'Bahnschrift'
}, {
  name: 'Barlow Condensed'
}, {
  name: 'Brandon Grotesque'
}, {
  name: 'Calibri'
}, {
  name: 'Clearview'
}, {
  name: 'Corbel'
}, {
  name: 'DIN 1451',
  alternates: ['DIN']
}, {
  name: 'DIN Condensed'
}, {
  name: 'FF Meta'
}, {
  name: 'Fira Sans'
}, {
  name: 'Fira Sans Condensed'
}, {
  name: 'Franklin Gothic',
  alternates: ['Franklin Gothic Medium']
}, {
  name: 'Frutiger',
  alternates: ['Frutiger Next']
}, {
  name: 'Futura'
}, {
  name: 'Gill Sans',
  alternates: ['Gill Sans MT']
}, {
  name: 'Gotham'
}, {
  name: 'Helvetica',
  alternates: ['Helvetica Neue']
}, {
  name: 'Helvetica Condensed'
}, {
  name: 'IBM Plex Sans'
}, {
  name: 'Inter'
}, {
  name: 'Interstate'
}, {
  name: 'ITC Stone Sans'
}, {
  name: 'Lato'
}, {
  name: 'Lucida Grande',
  alternates: ['Lucida Sans', 'Lucida Sans Unicode']
}, {
  name: 'Montserrat'
}, {
  name: 'Museo Sans'
}, {
  name: 'Myriad Pro'
}, {
  name: 'Neue Haas Grotesk',
  alternates: ['Neue Haas Grotesk Text Pro']
}, {
  name: 'News Gothic MT'
}, {
  name: 'Nunito Sans',
  alternates: ['Nunito']
}, {
  name: 'Open Sans'
}, {
  name: 'Optima'
}, {
  name: 'Overpass'
}, {
  name: 'Proxima Nova'
}, {
  name: 'PT Sans'
}, {
  name: 'PT Sans Narrow'
}, {
  name: 'Roboto',
  alternates: ['Noto Sans']
}, {
  name: 'Roboto Condensed'
}, {
  name: 'Rotis Sans Serif'
}, {
  name: 'Scala Sans'
}, {
  name: 'Source Sans Pro',
  alternates: ['Source Sans 3']
}, {
  name: 'Trade Gothic',
  alternates: ['Trade Gothic Next']
}, {
  name: 'Univers'
}, {
  name: 'Univers Condensed'
}, {
  name: 'Verdana'
}];

var serif = [{
  name: 'NYTCheltenham'
}, {
  name: 'Adobe Caslon Pro',
  alternates: ['Caslon']
}, {
  name: 'Adobe Garamond Pro',
  alternates: ['Garamond']
}, {
  name: 'Baskerville'
}, {
  name: 'Bodoni',
  alternates: ['Bodoni MT', 'Bodoni 72']
}, {
  name: 'Cambria'
}, {
  name: 'Century Schoolbook'
}, {
  name: 'Clarendon'
}, {
  name: 'Crimson Pro',
  alternates: ['Crimson Text']
}, {
  name: 'Didot'
}, {
  name: 'EB Garamond'
}, {
  name: 'Georgia'
}, {
  name: 'Hoefler Text'
}, {
  name: 'IBM Plex Serif'
}, {
  name: 'IM Fell'
}, {
  name: 'Libre Baskerville'
}, {
  name: 'Lora'
}, {
  name: 'Merriweather'
}, {
  name: 'Minion Pro'
}, {
  name: 'Noto Serif'
}, {
  name: 'Palatino',
  alternates: ['Palatino Linotype']
}, {
  name: 'PT Serif'
}, {
  name: 'Roboto Slab'
}, {
  name: 'Sabon',
  alternates: ['Sabon Next']
}, {
  name: 'Sitka'
}, {
  name: 'Source Serif Pro',
  alternates: ['Source Serif 4']
}, {
  name: 'Times New Roman'
}, {
  name: 'Zilla Slab'
}];

var fontCategories = [{
  name: 'Sans serif',
  fonts: sans
}, {
  name: 'Serif',
  fonts: serif
}];

var DEFAULT_FONT_WEIGHT = 400;

// The font the tool reaches for first when it makes a label, where the machine
// has it. See getNewLabelFontName().
var PREFERRED_FONT = 'NYTFranklin';

// Which installed family the browser's own sans-serif is likely to be, tried
// ahead of the rest so that the name written is the platform's own rather than
// one that merely measures the same. Arial and Helvetica are metric-compatible
// by design, so a signature match alone cannot tell a Mac's Helvetica from the
// Arial beside it.
var defaultFontCandidates = ['Helvetica', 'Arial', 'Segoe UI', 'Liberation Sans',
  'DejaVu Sans', 'Roboto'];

var BLANK_FONT_FAMILY = 'mapshaper-blank';
var blankFontPromise = null;
var blankFontLoaded = false;
var cachedScriptSamples = {};

var cjkSamples = {
  sc: '简体中文',
  tc: '繁體中文',
  zh: '中文',
  ja: '日本語',
  ko: '한국어'
};

// Names that say which language a font is for. The families on Windows and
// macOS without a region in their names are listed by name. A short token
// like "J" or "K" is safe here because only a font with these scripts is
// asked.
var cjkNameHints = [{
  hint: 'sc',
  names: /\b(SC|GB|CN|CHS|Simplified)\b|^(ST[A-Z]|SimSun|NSimSun|SimHei|SimKai|SimFang|KaiTi|FangSong|Microsoft YaHei|DengXian)/
}, {
  hint: 'tc',
  names: /\b(TC|HK|MO|HC|TW|CHT|Traditional)\b|^(PMingLiU|MingLiU|DFKai|BiauKai|LiSong|LiHei|Apple Li|Microsoft JhengHei)/
}, {
  hint: 'ja',
  names: /\b(JP|J|Japanese)\b/
}, {
  hint: 'ko',
  names: /\b(KR|K|Korean)\b/
}];

// Scripts that Latin fonts seldom draw
var scriptSamples = ['ไทย', 'ລາວ', 'ខ្មែរ', 'မြန်မာ', 'བོད་ཡིག', 'देवनागरी',
  'বাংলা', 'ਗੁਰਮੁਖੀ', 'ગુજરાતી', 'ଓଡ଼ିଆ', 'தமிழ்', 'తెలుగు', 'ಕನ್ನಡ', 'മലയാളം',
  'සිංහල', 'ግዕዝ', 'ᐃᓄᒃᑎᑐᑦ', 'ދިވެހި', 'ܣܘܪܝܝܐ', 'ᠮᠣᠩᠭᠣᠯ', 'ꆈꌠꉙ', 'ꦗꦮ', 'ߒߞߏ',
  'ⵜⵉⴼⵉⵏⴰⵖ'];

// Scripts that many Latin fonts draw as well
var commonScriptSamples = [{
  sample: 'العربية',
  names: /arabic|naskh|kufi|nastaliq|urdu|farsi|persian/i
}, {
  sample: 'עברית',
  names: /hebrew/i
}, {
  sample: 'Ελληνικά',
  names: /greek/i
}, {
  sample: 'Кириллица',
  names: /cyrillic/i
}, {
  sample: 'ქართული',
  names: /georgian/i
}, {
  sample: 'Հայերեն',
  names: /armenian/i
}, {
  sample: 'ᏣᎳᎩ',
  names: /cherokee/i
}];

var cachedFonts = null;
var cachedFontStyles = {};
var cachedDefaultFont;
var cachedDetector = null;
var cachedAvailability = {};
var fontWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900];
var fontStyles = ['normal', 'italic'];
// The widths the face menu offers. Expanded faces are rare enough to leave out.
var fontWidths = ['normal', 'condensed', 'semi-condensed', 'extra-condensed',
  'ultra-condensed'];
var widthClasses = {
  'ultra-condensed': 1,
  'extra-condensed': 2,
  condensed: 3,
  'semi-condensed': 4,
  normal: 5
};
var widthNames = {
  'semi-condensed': 'Semi Condensed',
  condensed: 'Condensed',
  'extra-condensed': 'Extra Condensed',
  'ultra-condensed': 'Ultra Condensed'
};
var preferredWeights = [400, 700, 900, 500, 300, 600, 800, 200, 100];
var weightNames = {
  100: 'Thin',
  200: 'Extra Light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semi Bold',
  700: 'Bold',
  800: 'Extra Bold',
  900: 'Black'
};

// Return a list of the above fonts that are installed on the user's computer
// sorted by category, alphabetically within each category.
export function getInstalledFonts() {
  if (!cachedFonts) {
    cachedFonts = detectInstalledFonts();
  }
  return cachedFonts;
}

export function getFontStyleVariants(fontName) {
  if (!fontName) return [];
  if (!cachedFontStyles[fontName]) {
    cachedFontStyles[fontName] = detectFontStyleVariants(fontName);
  }
  return cachedFontStyles[fontName];
}

// Whether words in @fontName can be set in bold: a bold the browser
// synthesizes is not one the Node measurer can match, so wrapping and the
// path-fit check would disagree with what is drawn. A font that cannot be
// identified is given the benefit of the doubt -- the browser finds whatever
// bold it has, and there is nothing to check against.
export function fontHasBoldFace(fontName) {
  var variants = fontName ? getFontStyleVariants(fontName) : null;
  if (!variants || variants.length === 0) return true;
  return variants.some(function(variant) {
    return Number(variant.weight) >= 600;
  });
}

// The installed font the browser draws unfonted text in, or '' if it cannot
// be worked out.
//
// A label with no font-family is drawn in whatever this browser resolves
// sans-serif to -- Helvetica on a Mac, Arial on Windows -- and neither the
// user nor mapshaper can see which. That is fine until the data leaves: Node
// has no family to find metrics for, and an exported SVG saying sans-serif is
// opened somewhere that resolves it to a different face. Naming it is what
// lets a label be measured anywhere, so the tool writes this onto the labels
// it creates.
//
// Found by measuring, not by guessing from the platform: the name is written
// onto the user's labels, so a wrong one would change how they are drawn.
// Nothing is returned unless an installed font measures identically to the
// generic, in which case naming it cannot change anything.
export function getDefaultFontName() {
  if (cachedDefaultFont === undefined) {
    cachedDefaultFont = detectDefaultFont();
  }
  return cachedDefaultFont;
}

function detectDefaultFont() {
  var ctx = getCanvasContext();
  var generic, names;
  if (!ctx) return '';
  generic = measureFamilyVariant(ctx, 'sans-serif', DEFAULT_FONT_WEIGHT, 'normal');
  names = getDefaultFontSearchOrder();
  for (var i = 0; i < names.length; i++) {
    if (measureFontVariant(ctx, names[i], DEFAULT_FONT_WEIGHT, 'normal') == generic) {
      return names[i];
    }
  }
  return '';
}

// The font the tool gives a label it creates: the preferred font where the
// machine has it, and otherwise the font unfonted text is already drawn in.
//
// A tool default like label-pos=c, and a different question from
// getDefaultFontName(): that one identifies what is already on screen and must
// not be a preference, because it is also what an unfonted label is *named*
// as, and naming a label something it is not drawn in would restyle it. This
// one only ever applies to a label that does not exist yet, so it is free to
// prefer a font that changes how the label looks.
export function getNewLabelFontName() {
  return chooseNewLabelFont(PREFERRED_FONT, getInstalledFontNames(),
    getDefaultFontName());
}

// Separated from the detection around it so that the rule can be tested
// without a browser to install fonts in.
export function chooseNewLabelFont(preferred, installed, drawnFont) {
  if (preferred && (installed || []).indexOf(preferred) > -1) return preferred;
  return drawnFont || '';
}

// The font menu's groups, in order: the fonts chosen most recently, the
// recommended fonts above, and then every other font the computer has listed.
// A recent font is in its own group as well; the rest are listed once.
//   recommended: getInstalledFonts()
//   others: family names from the computer's own font list, if it was read
//   recent: names of installed fonts, most recent first
export function getFontMenuGroups(recommended, others, recent) {
  var listed = {};
  var groups = [];
  var otherFonts;
  recommended.forEach(function(group) {
    group.fonts.forEach(function(name) { listed[name] = true; });
  });
  otherFonts = (others || []).filter(function(name) { return !listed[name]; });
  if (recent && recent.length > 0) {
    groups.push({name: 'Recent', fonts: recent});
  }
  groups = groups.concat(recommended);
  if (otherFonts.length > 0) {
    groups.push({name: 'More fonts', fonts: otherFonts});
  }
  return groups;
}

// @list with @name moved to the front, as a most-recent-first list of at most
// @max names
export function addRecentFont(list, name, max) {
  return [name].concat((list || []).filter(function(item) {
    return item != name;
  })).slice(0, max);
}

// The recent-font list after @name is chosen for @target, where @trial is what
// the previous call returned, or null. Fonts chosen one after another for the
// same target are tries at a single choice, so only the last of them is kept:
// each is added to the list as it was before the first, which also puts back
// a font that was moved up only to be tried.
//   target: an array of parts that say what the font is for, compared with ===
//     (a part that is an array is compared item by item)
// Returns {list, trial}
export function noteFontChoice(list, trial, target, name, max) {
  var base = trial && sameFontTarget(trial.target, target) ? trial.base : list;
  return {
    list: addRecentFont(base, name, max),
    trial: {target: target, base: base}
  };
}

function sameFontTarget(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length != b.length) return false;
  return a.every(function(part, i) {
    var other = b[i];
    if (Array.isArray(part) && Array.isArray(other)) {
      return part.length == other.length && part.every(function(item, j) {
        return item === other[j];
      });
    }
    return part === other;
  });
}

// The families in a list of faces from the browser's queryLocalFonts(), each
// once, in alphabetical order, without the ones that are not typefaces to
// choose:
// - names beginning with a dot (fonts macOS keeps out of font menus) or "@"
//   (vertical-writing versions of Windows fonts)
// - LastResort, a placeholder glyph for every character
// - Windows' CJK extension fonts (SimSun-ExtB, MingLiU_HKSCS-ExtB), which hold
//   only rare characters beyond the common set, for Windows to draw when
//   SimSun or MingLiU lacks one. Chosen directly, they would draw everyday
//   Chinese in some other font.
export function getSystemFontFamilies(faces) {
  var seen = {};
  var names = [];
  (faces || []).forEach(function(face) {
    var name = face && face.family;
    if (!name || seen[name] || !isChoosableFamily(name)) return;
    seen[name] = true;
    names.push(name);
  });
  return names.sort(sortNames);
}

function isChoosableFamily(name) {
  return !/^[.#@]/.test(name) && !/lastresort/i.test(name) && !/[-_]Ext[A-Z]$/.test(name);
}

// The families in @names that a stylesheet can name, found with the same check
// as the recommended fonts. That check measures Latin text, so a font with no
// Latin letters (Geeza Pro, Kailasa) is kept if it has a script sample
// instead, which needs loadFontScriptProbe() first. Zapf Dingbats has neither.
//
// In slices, so that a computer with thousands of fonts does not freeze the
// page while they are checked: the first check of a font loads it.
export function filterUsableFontFamilies(names) {
  var detector = getCanvasFontDetector();
  var found = [];
  var i = 0;
  if (!detector) return Promise.resolve([]);
  return new Promise(function(resolve) {
    next();
    function next() {
      var start = Date.now();
      while (i < names.length && Date.now() - start < 30) {
        if (getFontScriptSample(names[i]) || detector(names[i])) found.push(names[i]);
        i++;
      }
      if (i < names.length) {
        setTimeout(next, 0);
      } else {
        resolve(found);
      }
    }
  });
}

// The text shown after a font's name in the menu for a font made for another
// writing system, in that font: the script's or the language's own name, so
// that it says what the font is for and shows what it looks like. '' for a
// font with none, and for every font until loadFontScriptProbe() is done.
export function getFontScriptSample(fontName) {
  var ctx;
  if (!blankFontLoaded) return '';
  if (!(fontName in cachedScriptSamples)) {
    ctx = getCanvasContext();
    cachedScriptSamples[fontName] = ctx ?
      chooseFontScriptSample(fontName, getScriptCoverageTest(ctx, fontName)) : '';
  }
  return cachedScriptSamples[fontName];
}

// Loads the font that getFontScriptSample() measures against (see
// gui-blank-font.mjs). Resolves false where it cannot be loaded, and the menu
// goes without samples.
export function loadFontScriptProbe() {
  if (!blankFontPromise) {
    blankFontPromise = Promise.resolve().then(function() {
      return new FontFace(BLANK_FONT_FAMILY, makeBlankFont()).load();
    }).then(function(face) {
      document.fonts.add(face);
      blankFontLoaded = true;
      return true;
    }).catch(function() {
      return false;
    });
  }
  return blankFontPromise;
}

// Whether a font draws any of a text: measured in the font with the blank font
// behind it, whatever the font lacks takes no space.
function getScriptCoverageTest(ctx, fontName) {
  var font = '72px ' + quoteFontName(fontName) + ', ' + BLANK_FONT_FAMILY;
  return function(text) {
    ctx.font = font;
    return ctx.measureText(text).width > 0;
  };
}

// Chinese, Japanese and Korean fonts draw Latin letters too, so the menu would
// show them as Latin fonts without a sample. Coverage alone cannot say which
// Chinese a font is for, because many Simplified Chinese fonts have the
// Traditional characters too: what differs is the shapes, which the name
// usually gives (PingFang SC, Songti TC). So the name decides, then:
// - Hangul and no Simplified characters is Korean, and kana and none is
//   Japanese (Korean and Japanese fonts have Traditional forms and often kana)
// - Simplified characters and no Traditional ones is 简体中文, the reverse is
//   繁體中文, and both is 中文
// A font with one of these gets no other sample: Songti SC draws Tibetan.
//
// The other scripts are tagged wherever the font has them, except that Arial
// and Times draw Arabic and Hebrew, most fonts Greek and Cyrillic, and Geneva
// Cherokee, so those are tagged only for a font with no Latin letters or one
// named for the script.
// At most two samples, for a font that draws everything.
//
//   covers(text): whether the font draws any of @text
export function chooseFontScriptSample(fontName, covers) {
  var cjk = chooseCjkSample(fontName, covers);
  var hasLatin, samples;
  if (cjk) return cjk;
  hasLatin = covers('abcxyz');
  samples = scriptSamples.filter(covers);
  commonScriptSamples.forEach(function(o) {
    if ((!hasLatin || o.names.test(fontName)) && covers(o.sample)) samples.push(o.sample);
  });
  return samples.slice(0, 2).join(' ');
}

function chooseCjkSample(fontName, covers) {
  var han = covers('中文');
  var kana = covers('あア');
  var hangul = covers('한국어');
  var hint, simplified, traditional;
  if (!han && !kana && !hangul) return '';
  hint = getCjkNameHint(fontName);
  if (hint) return cjkSamples[hint];
  simplified = coversEach('们这说简', covers);
  if (hangul && !simplified) return cjkSamples.ko;
  if (kana && !simplified) return cjkSamples.ja;
  if (!han) return '';
  traditional = coversEach('們這說簡', covers);
  if (simplified && !traditional) return cjkSamples.sc;
  if (traditional && !simplified) return cjkSamples.tc;
  return cjkSamples.zh;
}

function coversEach(chars, covers) {
  return chars.split('').every(function(c) { return covers(c); });
}

function getCjkNameHint(fontName) {
  var hint = '';
  cjkNameHints.some(function(o) {
    if (o.names.test(fontName)) hint = o.hint;
    return !!hint;
  });
  return hint;
}

// Whether @fontName is installed here, whether or not it is one of the fonts
// above
export function fontIsAvailable(fontName) {
  if (!(fontName in cachedAvailability)) {
    if (!cachedDetector) cachedDetector = getCanvasFontDetector();
    cachedAvailability[fontName] = !!cachedDetector && cachedDetector(fontName);
  }
  return cachedAvailability[fontName];
}

export function quoteFontName(name) {
  return '"' + String(name).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

// Whether @fontName is one of the fonts above and installed here.
export function isInstalledFont(fontName) {
  return getInstalledFontNames().indexOf(fontName) > -1;
}

function getInstalledFontNames() {
  var names = [];
  getInstalledFonts().forEach(function(group) {
    names = names.concat(group.fonts);
  });
  return names;
}

function getDefaultFontSearchOrder() {
  var installed = getInstalledFontNames();
  return defaultFontCandidates.filter(function(name) {
    return installed.indexOf(name) > -1;
  }).concat(installed.filter(function(name) {
    return defaultFontCandidates.indexOf(name) == -1;
  }));
}

// The face of @fontName to show for a label set in (@style, @weight,
// @stretch), which is how a font that is being changed keeps the face it was
// in: Bold Italic in one font is Bold Italic in the next, and the nearest thing
// to it in a font that has no such face.
export function getNearestFontStyleVariant(fontName, style, weight, stretch) {
  return getNearestVariant(getFontStyleVariants(fontName), style, weight, stretch);
}

// Width first, as CSS matches it, then upright before oblique, then the
// nearest weight. Slant is the more visible of the last two, and the one a
// user chose on purpose: a Light Italic asked for in a font with no italic is
// better answered by Light than by Bold Italic. A tie between two weights goes
// to the heavier, which is the direction a display face is usually missing
// weights in.
export function getNearestVariant(variants, style, weight, stretch) {
  var wanted = isFinite(Number(weight)) && Number(weight) > 0 ?
    Number(weight) : DEFAULT_FONT_WEIGHT;
  var wantedStyle = style == 'italic' ? 'italic' : 'normal';
  var best = null;
  var bestScore;
  (variants || []).forEach(function(variant) {
    var score = [
      getWidthDistance(variant.stretch, stretch),
      variant.style == wantedStyle ? 0 : 1,
      Math.abs(Number(variant.weight) - wanted),
      Number(variant.weight) < wanted ? 1 : 0
    ];
    if (!best || compareScores(score, bestScore) < 0) {
      best = variant;
      bestScore = score;
    }
  });
  return best;
}

// Whether a variant is the one a label carries no font-style or font-weight
// for. Regular is what a font is set in unless something says otherwise, so
// the panel shows it selected and writes nothing for it.
export function variantIsRegular(variant) {
  return !!variant && variant.style == 'normal' &&
    Number(variant.weight) == DEFAULT_FONT_WEIGHT;
}

// Whether a variant is narrower than the font's normal width, and so is
// written with a font-stretch
export function variantIsCondensed(variant) {
  return !!variant && !!variant.stretch && variant.stretch != 'normal';
}

// How far faces of width @have are from a request for @want, in the order CSS
// tries them: for a condensed request the nearest narrower width, then the
// nearest wider one. A width this menu does not offer counts as normal.
export function getWidthDistance(have, want) {
  var h = widthClasses[have] || 5;
  var w = widthClasses[want] || 5;
  return h <= w ? w - h : 10 + h - w;
}

function compareScores(a, b) {
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return a[i] - b[i];
  }
  return 0;
}

function detectInstalledFonts() {
  var detector = getCanvasFontDetector();
  return fontCategories.map(function(category) {
    var fonts = category.fonts.filter(function(font) {
      return detector && fontIsInstalled(font, detector);
    });
    return {
      name: category.name,
      fonts: fonts.map(function(font) {
        return font.name;
      }).sort(sortNames)
    };
  }).filter(function(category) {
    return category.fonts.length > 0;
  });
}

function fontIsInstalled(font, detector) {
  return getFontNames(font).some(function(name) {
    return detector(name);
  });
}

function getFontNames(font) {
  var alternates = font.alternates || [];
  if (!Array.isArray(alternates)) {
    alternates = [alternates];
  }
  return [font.name].concat(alternates);
}

function sortNames(a, b) {
  return a.toLowerCase() < b.toLowerCase() ? -1 :
    a.toLowerCase() > b.toLowerCase() ? 1 : 0;
}

function getCanvasContext() {
  var canvas;
  if (typeof document == 'undefined') return null;
  canvas = document.createElement('canvas');
  return canvas && canvas.getContext && canvas.getContext('2d') || null;
}

function getCanvasFontDetector() {
  var ctx = getCanvasContext();
  var baselines;
  if (!ctx) return null;
  baselines = getBaselineWidths(ctx);
  return function(fontName) {
    return fontIsDetectable(ctx, baselines, fontName);
  };
}

function getBaselineWidths(ctx) {
  return {
    monospace: measureFont(ctx, 'monospace'),
    'sans-serif': measureFont(ctx, 'sans-serif'),
    serif: measureFont(ctx, 'serif')
  };
}

function fontIsDetectable(ctx, baselines, fontName) {
  return Object.keys(baselines).some(function(generic) {
    return measureFont(ctx, quoteFontName(fontName) + ',' + generic) != baselines[generic];
  });
}

function measureFont(ctx, fontFamily) {
  ctx.font = '72px ' + fontFamily;
  return ctx.measureText('mmmmmmmmmmlliMW@#0123456789').width;
}

// A browser does not squeeze a font it has no condensed face of, so a width
// that measures the same as another is the same faces. Width is matched before
// slant and weight, across the whole family, which is why one measurement per
// width is enough to tell. The widths are tried with condensed first, so that
// a family with one condensed width is offered under that name whichever of
// the four keywords it answers to.
function detectFontStyleVariants(fontName) {
  var ctx = getCanvasContext();
  var widthSigs = [];
  var variants = [];
  if (!ctx) return getDefaultFontStyleVariants();
  fontWidths.forEach(function(stretch) {
    var sig = measureFontVariant(ctx, fontName, DEFAULT_FONT_WEIGHT, 'normal', stretch);
    if (widthSigs.indexOf(sig) > -1) return;
    widthSigs.push(sig);
    variants = variants.concat(detectWidthVariants(ctx, fontName, stretch));
  });
  return variants.length > 0 ? variants.sort(sortFontStyleVariants) :
    getDefaultFontStyleVariants();
}

function detectWidthVariants(ctx, fontName, stretch) {
  var variants = [];
  fontStyles.forEach(function(style) {
    var groups = {};
    var weightGroups;
    fontWeights.forEach(function(weight) {
      var sig = measureFontVariant(ctx, fontName, weight, style, stretch);
      if (!groups[sig]) groups[sig] = [];
      groups[sig].push(weight);
    });
    weightGroups = Object.keys(groups).map(function(sig) { return groups[sig]; });
    getFaceWeights(weightGroups).forEach(function(weight) {
      variants.push(getFontStyleVariant(weight, style, stretch));
    });
  });
  return variants;
}

// The weight of the face behind each of @groups, where a group is the weights
// a browser drew with one face. The face is named for its own weight, not for
// the weight asked for: Helvetica Neue's condensed faces are Bold and Black,
// and a request for 400 is drawn in the Bold, which is not "Condensed".
//
// Found by trying weights from each group until faces of those weights would
// have drawn every request with the face it was drawn with. Two rules of
// matching are tried, because browsers do not all follow the CSS one for an
// installed font: Chrome on a Mac draws a request with the nearest weight, a
// tie going to the heavier. Nine weights cannot be grouped more than 27 ways,
// so the search is short. If nothing fits, which a synthesized face could
// cause, each group is named by the weight it would most likely have been
// chosen for.
export function getFaceWeights(groups) {
  var candidates = groups.map(function(weights) {
    return preferredWeights.filter(function(w) {
      return weights.indexOf(w) > -1;
    }).concat(weights.filter(function(w) {
      return preferredWeights.indexOf(w) == -1;
    }));
  });
  var found = null;
  search([], 0);
  return found || groups.map(getPreferredWeight);

  function search(chosen, i) {
    if (found) return;
    if (i == groups.length) {
      if (weightsFit(chosen, groups)) found = chosen.slice();
      return;
    }
    candidates[i].forEach(function(w) {
      search(chosen.concat(w), i + 1);
    });
  }
}

function weightsFit(faces, groups) {
  return [matchFontWeight, matchNearestWeight].some(function(match) {
    return groups.every(function(weights, i) {
      return weights.every(function(w) {
        return match(faces, w) == faces[i];
      });
    });
  });
}

function matchNearestWeight(faces, wanted) {
  var best = null;
  faces.forEach(function(w) {
    var d = Math.abs(w - wanted);
    if (best === null || d < Math.abs(best - wanted) ||
        d == Math.abs(best - wanted) && w > best) {
      best = w;
    }
  });
  return best;
}

// The weight among @faces that CSS font matching draws a request for @wanted
// with
function matchFontWeight(faces, wanted) {
  var lighter = faces.filter(function(w) { return w < wanted; })
    .sort(function(a, b) { return b - a; });
  var heavier = faces.filter(function(w) { return w > wanted; })
    .sort(function(a, b) { return a - b; });
  var upTo500;
  if (faces.indexOf(wanted) > -1) return wanted;
  if (wanted >= 400 && wanted <= 500) {
    upTo500 = heavier.filter(function(w) { return w <= 500; });
    return upTo500.concat(lighter, heavier.filter(function(w) { return w > 500; }))[0];
  }
  return wanted < 400 ? lighter.concat(heavier)[0] : heavier.concat(lighter)[0];
}

function getDefaultFontStyleVariants() {
  return [getFontStyleVariant(400, 'normal', 'normal')];
}

// A normal-width face's value is 'style|weight', and a narrower one's
// 'style|weight|stretch'
function getFontStyleVariant(weight, style, stretch) {
  var condensed = stretch && stretch != 'normal';
  return {
    label: getFontStyleLabel(weight, style, stretch),
    value: style + '|' + weight + (condensed ? '|' + stretch : ''),
    style: style,
    weight: String(weight),
    stretch: condensed ? stretch : 'normal'
  };
}

function getPreferredWeight(weights) {
  for (var i=0; i<preferredWeights.length; i++) {
    if (weights.indexOf(preferredWeights[i]) > -1) {
      return preferredWeights[i];
    }
  }
  return weights[0];
}

// Widest first, then upright before italic, then by weight
function sortFontStyleVariants(a, b) {
  var wa = widthClasses[a.stretch] || 5;
  var wb = widthClasses[b.stretch] || 5;
  if (wa != wb) return wb - wa;
  if (a.style != b.style) {
    return a.style == 'normal' ? -1 : 1;
  }
  return Number(a.weight) - Number(b.weight);
}

// "Bold Italic Condensed": the width goes last, and stands alone for Regular, as
// Italic does
function getFontStyleLabel(weight, style, stretch) {
  var name = weightNames[weight] || String(weight);
  var label = name;
  if (style == 'italic') {
    label = weight == 400 ? 'Italic' : name + ' Italic';
  }
  if (widthNames[stretch]) {
    label = (label == 'Regular' ? '' : label + ' ') + widthNames[stretch];
  }
  return label;
}

function measureFontVariant(ctx, fontName, weight, style, stretch) {
  return measureFamilyVariant(ctx, quoteFontName(fontName) + ',sans-serif',
    weight, style, stretch);
}

// @family is a CSS font-family list, so that a generic can be measured as
// itself rather than as a family of that name.
function measureFamilyVariant(ctx, family, weight, style, stretch) {
  var font = style + ' ' + weight + ' ' + (stretch || 'normal') + ' 72px ' + family;
  return [
    measureFontSample(ctx, font, 'Hamburgefonts 0123456789'),
    measureFontSample(ctx, font, 'mmmmmmmmmmlliMW@#'),
    measureFontSample(ctx, font, 'Quick brown fox')
  ].join('|');
}

function measureFontSample(ctx, font, text) {
  var metrics;
  ctx.font = font;
  metrics = ctx.measureText(text);
  return [
    metrics.width,
    metrics.actualBoundingBoxLeft || 0,
    metrics.actualBoundingBoxRight || 0,
    metrics.actualBoundingBoxAscent || 0,
    metrics.actualBoundingBoxDescent || 0
  ].map(roundMetric).join(',');
}

function roundMetric(val) {
  return Math.round(val * 100) / 100;
}
