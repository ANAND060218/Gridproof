import fs from 'fs';
import path from 'path';

const FRONTEND_DIR = path.resolve(__dirname, '../frontend/main-ui-kit');
const RESOLVERS_DIR = path.resolve(__dirname, '../resolvers');

describe('Frontend-to-resolver invoke() contract parity', () => {
  const jsxFiles = fs.readdirSync(FRONTEND_DIR).filter((name) => name.endsWith('.jsx'));

  test.each(jsxFiles)('%s only invokes resolvers defined in its matching resolver module', (jsxFile) => {
    const baseName = jsxFile.replace(/\.jsx$/, '');
    const jsxPath = path.join(FRONTEND_DIR, jsxFile);
    const resolverPath = path.join(RESOLVERS_DIR, `${baseName}.js`);

    expect(fs.existsSync(resolverPath)).toBe(true);

    const jsxSource = fs.readFileSync(jsxPath, 'utf8');
    const resolverSource = fs.readFileSync(resolverPath, 'utf8');

    const invokedNames = [...jsxSource.matchAll(/\binvoke\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    const definedNames = new Set(
      [...resolverSource.matchAll(/resolver\.define\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
    );

    expect(invokedNames.length).toBeGreaterThan(0);
    const missing = [...new Set(invokedNames)].filter((name) => !definedNames.has(name));
    expect(missing).toEqual([]);
  });
});
