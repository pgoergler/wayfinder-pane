/** Paths with `/` only, as `$.fs` takes them. The empty path is the root. */

/** Folds `.`, `..` and doubled separators; `..` above the start is kept. */
export const normalize = (path: string): string => {
  const isAbsolute = path.startsWith('/')
  const kept: string[] = []

  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..' && kept.length > 0 && kept.at(-1) !== '..') kept.pop()
    else if (segment !== '..' || !isAbsolute) kept.push(segment)
  }

  return (isAbsolute ? '/' : '') + kept.join('/')
}

export const join = (...parts: string[]): string =>
  normalize(parts.filter(part => part !== '').join('/'))

export const dirname = (path: string): string => {
  const cut = path.lastIndexOf('/')

  return cut < 0 ? '' : path.slice(0, cut)
}

export const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
