import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const patches = join(root, 'patches');
const feature = '82-ui-single-window-projects.patch';
const platforms = ['windows', 'linux', 'osx'];
const gitEnv = { ...process.env };
for (const name of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) {
  delete gitEnv[name];
}

function git(directory, args, options = {}) {
  const result = spawnSync('git', args, {
    cwd: directory,
    env: gitEnv,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    ...options
  });
  if (result.status !== 0) {
    const detail = result.stderr?.trim() || result.error?.message || `exit ${result.status}`;
    throw new Error(`git ${args[0]}: ${detail}`);
  }
  return result.stdout;
}

function files(directory, suffix) {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(suffix))
    .map(entry => entry.name)
    .sort()
    .map(name => join(directory, name));
}

function stageOverlays(repository, env) {
  const source = join(root, 'src', 'stable');
  const overlays = readdirSync(source, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const file = join(entry.parentPath, entry.name);
      return { file, target: relative(source, file).replaceAll('\\', '/') };
    });
  overlays.push({ file: join(root, 'LICENSE'), target: 'LICENSE.txt' });
  const hashes = git(repository, ['hash-object', '-w', '--no-filters', '--stdin-paths'], {
    env,
    input: overlays.map(({ file }) => file.replaceAll('\\', '/')).join('\n') + '\n'
  }).trim().split(/\r?\n/);
  git(repository, ['update-index', '-z', '--index-info'], {
    env,
    input: overlays.map(({ target }, index) => `100644 ${hashes[index]}\t${target}\0`).join('')
  });
}

function applyActions(repository, env, file) {
  const actions = JSON.parse(readFileSync(file, 'utf8'));
  const indexed = new Set(git(repository, ['ls-files', '-z'], { env }).split('\0').filter(Boolean));
  const removed = [];
  for (const { action, paths } of actions) {
    if (action !== 'remove' || !Array.isArray(paths)) {
      throw new Error(`${relative(root, file)} contains an unsupported patch action`);
    }
    for (const path of paths) {
      const matches = [...indexed].filter(file => file === path || file.startsWith(`${path}/`));
      if (!matches.length) {
        throw new Error(`${relative(root, file)} cannot remove missing path ${path}`);
      }
      for (const match of matches) {
        indexed.delete(match);
        removed.push(match);
      }
    }
  }
  git(repository, ['update-index', '--force-remove', '-z', '--stdin'], {
    env,
    input: removed.map(path => `${path}\0`).join('')
  });
}

function applyPatch(repository, env, replacements, file) {
  const patch = readFileSync(file, 'utf8').replaceAll('\r\n', '\n').replace(/!!([A-Z_]+)!!/g,
    (match, name) => Object.hasOwn(replacements, name) ? replacements[name] : match);
  if (/^(?:(?:diff --git .*|--- |\+\+\+ )[ab]\/product\.json(?:\s|$)|(?:copy|rename) (?:from|to) product\.json$)/m.test(patch)) {
    throw new Error(`${relative(root, file)} touches product.json. Verify it through prepare_vscode.sh after product configuration.`);
  }
  try {
    git(repository, ['apply', '--cached', '--ignore-whitespace', '-'], { env, input: patch });
  } catch (error) {
    throw new Error(`${relative(root, file)} failed to apply\n${error.message}`);
  }
}

function check(source) {
  const pin = JSON.parse(readFileSync(join(root, 'upstream', 'stable.json'), 'utf8'));
  if (!/^[a-f0-9]{40}$/i.test(pin.commit) || typeof pin.tag !== 'string' || !pin.tag) {
    throw new Error('Provide a valid VS Code tag and commit in upstream/stable.json.');
  }
  const common = files(patches, '.patch');
  if (!common.includes(join(patches, feature))) {
    throw new Error(`Missing patches/${feature}. Keep the single-window Projects patch in the stable stack.`);
  }

  let objectSource;
  try {
    objectSource = git(source, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']).trim();
  } catch (error) {
    throw new Error(`Cannot read the VS Code Git checkout at ${source}\n${error.message}`);
  }
  const temporary = mkdtempSync(join(tmpdir(), 'vscodium-projects-check-'));
  try {
    git(temporary, ['init', '--quiet']);
    const env = {
      ...gitEnv,
      GIT_INDEX_FILE: join(temporary, 'patch-index'),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: objectSource,
      GIT_NO_LAZY_FETCH: '1'
    };
    try {
      git(temporary, ['read-tree', `${pin.commit}^{commit}`], { env });
    } catch (error) {
      throw new Error(`VS Code ${pin.tag} (${pin.commit}) is unavailable in ${source}. Fetch the pinned commit in that checkout and retry.\n${error.message}`);
    }

    const appName = process.env.APP_NAME || 'VSCodium';
    const binaryName = process.env.BINARY_NAME || 'codium';
    const replacements = {
      APP_NAME: appName,
      APP_NAME_LC: appName.toLowerCase(),
      ASSETS_REPOSITORY: process.env.ASSETS_REPOSITORY || 'VSCodium/vscodium',
      BINARY_NAME: binaryName,
      GH_REPO_PATH: process.env.GH_REPO_PATH || 'VSCodium/vscodium',
      GLOBAL_DIRNAME: process.env.GLOBAL_DIRNAME || appName.toLowerCase(),
      ORG_NAME: process.env.ORG_NAME || 'VSCodium',
      RELEASE_VERSION: process.env.RELEASE_VERSION || pin.tag,
      TUNNEL_APP_NAME: process.env.TUNNEL_APP_NAME || `${binaryName}-tunnel`
    };
    const apply = file => applyPatch(temporary, env, replacements, file);
    stageOverlays(temporary, env);
    const noUpdate = process.env.DISABLE_UPDATE === 'yes';
    if (noUpdate) {
      apply(join(patches, '00-update-disable.patch.yet'));
    }
    const actions = files(patches, '.json');
    for (const file of actions) {
      applyActions(temporary, env, file);
    }
    common.forEach(apply);
    const base = git(temporary, ['write-tree'], { env }).trim();
    const user = files(join(patches, 'user'), '.patch');
    const commonCount = common.length + Number(noUpdate);
    console.log(`VS Code ${pin.tag} (${pin.commit}) | ${commonCount} common patches and ${actions.length} JSON action files applied.`);
    for (const platform of platforms) {
      git(temporary, ['read-tree', base], { env });
      const platformPatches = files(join(patches, platform), '.patch');
      try {
        [...platformPatches, ...user].forEach(apply);
      } catch (error) {
        throw new Error(`${platform} stack: ${error.message}`);
      }
      console.log(`${platform}: ${commonCount + platformPatches.length + user.length} patches applied, including Projects.`);
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

const [source, ...extra] = process.argv.slice(2);
if (source === '--help' && !extra.length) {
  console.log('Usage: node dev/check-projects-patch.mjs [path-to-vscode-checkout]');
} else {
  try {
    if (extra.length || source?.startsWith('-')) {
      throw new Error('Usage: node dev/check-projects-patch.mjs [path-to-vscode-checkout]');
    }
    check(source ? resolve(source) : join(root, 'vscode'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
