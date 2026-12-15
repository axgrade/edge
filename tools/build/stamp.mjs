import { createHash } from 'node:crypto';

const VERSION_PLACEHOLDER = /(['"])0\.0\.0(?:-source)?\1/g;
const BUILD_PLACEHOLDER = /(['"])0{64}\1/g;
const PACKAGE_NAME_PLACEHOLDER = /(['"])@axgrade\/edge-node\1/g;

export function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

export function stampBuild(files, { name, version }) {
  for (const placeholder of [VERSION_PLACEHOLDER, BUILD_PLACEHOLDER]) {
    const count = files.reduce(
      (total, [, code]) => total + [...code.matchAll(placeholder)].length,
      0,
    );

    if (count !== 1) {
      throw new Error(
        'Expected one build stamp matching ' +
          String(placeholder) +
          ' in ' +
          name,
      );
    }
  }

  const versioned = files.map(([path, code]) => [
    path,
    code
      .replace(VERSION_PLACEHOLDER, (_, quote) => quote + version + quote)
      .replace(PACKAGE_NAME_PLACEHOLDER, (_, quote) => quote + name + quote),
  ]);

  const build = sha256(
    versioned.length === 1 ? versioned[0][1] : JSON.stringify(versioned),
  );

  return versioned.map(([path, code]) => [
    path,
    code.replace(BUILD_PLACEHOLDER, (_, quote) => quote + build + quote),
  ]);
}
