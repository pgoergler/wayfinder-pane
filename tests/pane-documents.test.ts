import { describe, expect, test } from 'claude-code/testing'
import { listDocuments } from '../hooks/pane/documents'
import { ROOT, fakeFs } from './fake-fs'

describe('the documents behind a map', () => {
  test('what a local map produced, one level deep, then the domain documents', async () => {
    const fs = fakeFs({
      '.scratch/m/MAP.md': '# M\n',
      '.scratch/m/research/01-a.md': '# A\n',
      '.scratch/m/research/.DS_Store': '',
      '.scratch/m/prototypes/look/hooks/register.tsx': '',
      'CONTEXT.md': '# Context\n',
      'docs/adr/0001-a.md': '# A\n',
      'docs/adr/drafts/x.md': '# X\n',
    })

    expect(await listDocuments(fs, ROOT, '.scratch/m')).toEqual([
      { kind: 'file', label: 'research/01-a.md', path: '.scratch/m/research/01-a.md' },
      { kind: 'folder', label: 'prototypes/look/' },
      { kind: 'file', label: 'CONTEXT.md', path: 'CONTEXT.md' },
      { kind: 'file', label: 'docs/adr/0001-a.md', path: 'docs/adr/0001-a.md' },
    ])
  })

  test('a map at the root of the repository', async () => {
    const fs = fakeFs({ 'MAP.md': '# M\n', 'notes/n.md': '# N\n' })

    expect((await listDocuments(fs, ROOT, '.'))[0]).toEqual({
      kind: 'file',
      label: 'notes/n.md',
      path: 'notes/n.md',
    })
  })

  test('a map kept on GitHub has the domain documents alone, the absent ones named', async () => {
    const fs = fakeFs({ 'research/not-of-the-map.md': '# X\n' })

    expect(await listDocuments(fs, ROOT, null)).toEqual([
      { kind: 'missing', label: 'CONTEXT.md' },
      { kind: 'missing', label: 'docs/adr/' },
    ])
  })
})
