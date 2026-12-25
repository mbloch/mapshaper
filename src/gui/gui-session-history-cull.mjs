export function cullCommandHistory(commands, parseCommand, isStyleProperty) {
  var out = [];
  (commands || []).forEach(function(cmd) {
    addCommand(out, cmd, parseCommand, isStyleProperty);
  });
  return out;
}

// Test if a command is a -target that only selects layers (not one that also
// renames or isolates them, or that is followed by other commands)
export function isPlainTargetCommand(str, parseCommand) {
  var parsed;
  if (!/^-?target\b/.test(str)) return false;
  try {
    parsed = parseCommand(str);
  } catch(e) {
    return false;
  }
  return parsed.length == 1 && targetCommandIsPlain(parsed[0]);
}

function targetCommandIsPlain(cmd) {
  return cmd.name == 'target' && Object.keys(cmd.options || {}).every(function(k) {
    return k == 'target';
  });
}

function addCommand(commands, cmd, parseCommand, isStyleProperty) {
  var curr = getCullableCommand(cmd, parseCommand, isStyleProperty);
  var prev;
  if (!curr) {
    commands.push(cmd);
    return;
  }
  while (commands.length > 0) {
    prev = getCullableCommand(commands[commands.length - 1], parseCommand, isStyleProperty);
    if (!prev || !commandCanCull(curr, prev)) break;
    commands.pop();
  }
  commands.push(cmd);
}

function commandCanCull(curr, prev) {
  // a -target that only selects layers is superseded by the next -target
  if (curr.type == 'target' || prev.type == 'target') {
    return curr.type == prev.type && prev.plain;
  }
  if (curr.type != prev.type || curr.target != prev.target || curr.ids != prev.ids) {
    return false;
  }
  if (curr.type == 'style') {
    return isSuperset(curr.fields, prev.fields);
  }
  return curr.key == prev.key;
}

function getCullableCommand(str, parseCommand, isStyleProperty) {
  var parsed, cmd, opts;
  if (!parseCommand || !isStyleProperty) return null;
  try {
    parsed = parseCommand(str);
  } catch(e) {
    return null;
  }
  if (!parsed || parsed.length != 1) return null;
  cmd = parsed[0];
  opts = cmd.options || {};
  if (cmd.name == 'target') {
    return {type: 'target', plain: targetCommandIsPlain(cmd)};
  }
  if (cmd.name == 'style' || cmd.name == 'svg-style') {
    return getStyleCullInfo(opts, isStyleProperty);
  }
  // Adding a label or a labeled copy of a layer is not a style edit, and can
  // not be superseded by one.
  if (cmd.name == 'labels' && !('coordinates' in opts) && !opts.no_replace) {
    return getStyleCullInfo(getLabelStyleOpts(opts), isStyleProperty);
  }
  if (cmd.name == 'classify') {
    return getClassifyCullInfo(opts);
  }
  return null;
}

function getStyleCullInfo(opts, isStyleProperty) {
  var fields;
  if (opts.clear || opts.where) return null;
  fields = getStyleFields(opts, isStyleProperty);
  if (fields.length === 0) return null;
  return {
    type: 'style',
    target: getTargetKey(opts),
    ids: getIdsKey(opts),
    fields: fields
  };
}

// -labels text= writes the label-text property.
function getLabelStyleOpts(opts) {
  var o = Object.assign({}, opts);
  if ('text' in o) {
    o['label-text'] = o.text;
    delete o.text;
  }
  return o;
}

function getStyleFields(opts, isStyleProperty) {
  var fields = [];
  Object.keys(opts).forEach(function(name) {
    var field = name.replace(/_/g, '-');
    if (isStyleProperty(field) && fields.indexOf(field) == -1) {
      fields.push(field);
    }
  });
  return fields.sort();
}

// A -classify that assigns colors or values rewrites its output field in every
// feature, so it supersedes an earlier one that wrote the same field -- unless
// it reads that field, or writes a key file that would be lost.
function getClassifyCullInfo(opts) {
  var saveAs = opts.save_as || opts['save-as'] || '';
  var kind = opts.colors ? 'colors' : opts.values ? 'values' : '';
  if (opts.where || !kind || classifyWritesKey(opts)) return null;
  if ([opts.field, opts.index_field].some(function(field) {
    return field && (saveAs ? field == saveAs : ['fill', 'stroke', 'class'].includes(field));
  })) return null;
  return {
    type: 'classify',
    target: getTargetKey(opts),
    ids: getIdsKey(opts),
    key: kind + ':' + saveAs
  };
}

function classifyWritesKey(opts) {
  return Object.keys(opts).some(function(name) {
    return name == 'key' || name.indexOf('key_') === 0 || name.indexOf('key-') === 0;
  });
}

function getTargetKey(opts) {
  return opts.target ? String(opts.target) : '';
}

function getIdsKey(opts) {
  var ids;
  if (!opts.ids) return '';
  if (Array.isArray(opts.ids)) {
    return opts.ids.concat().sort(function(a, b) {return a - b;}).join(',');
  }
  ids = String(opts.ids).split(',').map(Number);
  if (ids.every(isFinite)) {
    return ids.sort(function(a, b) {return a - b;}).join(',');
  }
  return String(opts.ids);
}

function isSuperset(a, b) {
  for (var i=0; i<b.length; i++) {
    if (a.indexOf(b[i]) == -1) return false;
  }
  return true;
}
