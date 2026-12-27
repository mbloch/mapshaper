import cmd from '../mapshaper-cmd';
import { evalTemplateExpression } from '../expressions/mapshaper-template-expressions';
import { isReservedName } from '../expressions/mapshaper-expression-globals';
import { stop, message, getErrorDetail } from '../utils/mapshaper-logging';
import { getStashedVar } from '../mapshaper-stash';
import cli from '../cli/mapshaper-cli-utils';
import require from '../mapshaper-require';
import api from '../mapshaper-api';
import { isValidExternalCommand } from '../commands/mapshaper-external';

cmd.require = async function(opts) {
  var globals = getStashedVar('defs');
  var moduleFile, moduleName, mod;
  if (!opts.module) {
    stop("Missing module name or path to module");
  }
  if (cli.isFile(opts.module)) {
    moduleFile = opts.module;
  } else if (cli.isFile(opts.module + '.js')) {
    moduleFile = opts.module + '.js';
  } else {
    moduleName = opts.module;
  }
  try {
    // import CJS and ES modules
    mod = await (moduleFile ? importFile(moduleFile) : importPackage(moduleName));
    if (mod.default) {
      mod = mod.default;
    }
    if (typeof mod == 'function') {
      // assuming that functions are mapshaper command generators...
      // this MUST be changed asap.
      var retn = mod(api);
      if (retn && isValidExternalCommand(retn)) {
        cmd.registerCommand(retn.name, retn);
      }
    }
  } catch(e) {
    if (!mod) {
      stop('Unable to load external module:', e.message, getErrorDetail(e));
    }
  }
  if (opts.alias) {
    globals[opts.alias] = mod;
  } else if (moduleName) {
    globals[moduleName] = mod;
    importPackageNames(mod, moduleName, globals);
  } else {
    // names from a user's own file may replace mapshaper's helper functions
    Object.assign(globals, mod);
  }
  // instead of an init expression, you could use -run <expression>
  // if (opts.init) {
  //   await evalTemplateExpression(opts.init, targets);
  // }
};

function importFile(path) {
  return import(require('url').pathToFileURL(path));
}

// import() looks for packages relative to the mapshaper bundle, so if mapshaper
// is installed globally, it doesn't find packages in the user's project.
async function importPackage(name) {
  var path;
  try {
    return await import(name);
  } catch(e) {
    path = e.code == 'ERR_MODULE_NOT_FOUND' ? findLocalPackage(name) : null;
    if (!path) throw e;
  }
  return importFile(path);
}

// Returns the path of a package's main file, or null if the package is not found
function findLocalPackage(name) {
  if (!require.resolve || /^[./\\]/.test(name)) return null;
  try {
    // (this also searches NODE_PATH)
    return require.resolve(name, {paths: [process.cwd()]});
  } catch(e) {
    if (e.code == 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
      // e.g. the package only has an "import" entry point
      throw Error(`Package "${name}" can't be loaded by name from the current directory. ` +
        'Try using the path to its main file instead.');
    }
  }
  return null;
}

// Add the exports of a package to the expression context, except for names that
// are already in use. (All of the exports are also available via the package name)
function importPackageNames(mod, moduleName, globals) {
  var conflicts = [];
  Object.keys(mod).forEach(function(name) {
    if (!isIdentifier(name) || name == 'default') return;
    if (isReservedName(name) || Object.hasOwn(globals, name)) {
      // (a package might be loaded more than once)
      if (globals[name] !== mod[name]) conflicts.push(name);
    } else {
      globals[name] = mod[name];
    }
  });
  if (conflicts.length > 0) {
    message(`Some names from "${moduleName}" are already in use:`, conflicts.join(', ') + '.',
      'Use', getQualifiedName(moduleName, conflicts[0]), 'etc. to access them.');
  }
}

function getQualifiedName(moduleName, name) {
  return (isIdentifier(moduleName) ? moduleName : `global["${moduleName}"]`) + '.' + name;
}

function isIdentifier(str) {
  return /^[a-z_$][\w$]*$/i.test(str);
}
