import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveSafeReviewPath } from '../src/main/reviewPath'

const mockState = vi.hoisted(() => ({
  userData: '',
  openPath: vi.fn(async (_filePath: string) => '')
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => mockState.userData
  },
  shell: {
    openPath: (filePath: string) => mockState.openPath(filePath)
  }
}))

import { openReview, reviewsDir } from '../src/main/review'

describe('reviewSecurity', () => {
  let tmpRoot = ''
  let reviewRoot = ''

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'quadrant-review-sec-'))
    reviewRoot = path.join(tmpRoot, 'reviews')
    await fs.mkdir(reviewRoot, { recursive: true })
    mockState.userData = tmpRoot
    mockState.openPath.mockClear()
  })

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true })
    }
  })

  it('allows a valid direct-child .docx file inside reviewsDir', async () => {
    const validFile = path.join(reviewRoot, '2026年12月20日周日复盘.docx')
    await fs.writeFile(validFile, 'fake-docx')

    const checked = await resolveSafeReviewPath(validFile, reviewRoot)
    expect(checked.ok).toBe(true)
    if (checked.ok) {
      expect(checked.resolvedPath).toBe(await fs.realpath(validFile))
    }

    const res = await openReview(validFile)
    expect(res).toEqual({ ok: true })
    expect(mockState.openPath).toHaveBeenCalledTimes(1)
    expect(mockState.openPath).toHaveBeenCalledWith(await fs.realpath(validFile))
    expect(reviewsDir()).toBe(reviewRoot)
  })

  it('rejects path traversal, nested directories, and absolute paths outside reviewsDir', async () => {
    const outsideDocx = path.join(tmpRoot, 'outside.docx')
    const outsideJson = path.join(tmpRoot, 'plan.json')
    const nestedDir = path.join(reviewRoot, 'sub')
    const nestedDocx = path.join(nestedDir, 'nested.docx')
    await fs.mkdir(nestedDir, { recursive: true })
    await fs.writeFile(outsideDocx, 'x')
    await fs.writeFile(outsideJson, '{}')
    await fs.writeFile(nestedDocx, 'x')

    const candidates = [
      path.join(reviewRoot, '..', 'plan.json'),
      path.join(reviewRoot, '..', 'outside.docx'),
      outsideDocx,
      outsideJson,
      nestedDocx
    ]

    for (const candidate of candidates) {
      const res = await openReview(candidate)
      expect(res.ok).toBe(false)
    }
    expect(mockState.openPath).not.toHaveBeenCalled()
  })

  it('rejects non-.docx extensions, empty values, NUL bytes, and directories ending with .docx', async () => {
    const badExe = path.join(reviewRoot, 'evil.exe')
    const badTxt = path.join(reviewRoot, 'note.txt')
    const fakeDir = path.join(reviewRoot, 'fake.docx')
    await fs.writeFile(badExe, 'x')
    await fs.writeFile(badTxt, 'x')
    await fs.mkdir(fakeDir)

    for (const candidate of [badExe, badTxt, fakeDir, '', '   ', 'a.docx\0.txt', null as unknown as string]) {
      const res = await resolveSafeReviewPath(candidate, reviewRoot)
      expect(res.ok).toBe(false)
    }
    expect(await openReview(badExe)).toMatchObject({ ok: false })
    expect(mockState.openPath).not.toHaveBeenCalled()
  })

  it('returns the existing missing-file message when a direct-child .docx does not exist', async () => {
    const missing = path.join(reviewRoot, 'missing.docx')
    await expect(openReview(missing)).resolves.toEqual({
      ok: false,
      error: '文件不存在或已被移动'
    })
    expect(mockState.openPath).not.toHaveBeenCalled()
  })

  it('rejects symlinks inside reviewsDir pointing outside the directory', async () => {
    const outsideDocx = path.join(tmpRoot, 'escape.docx')
    const linkPath = path.join(reviewRoot, 'link.docx')
    await fs.writeFile(outsideDocx, 'secret')

    let created = false
    try {
      await fs.symlink(outsideDocx, linkPath, 'file')
      created = true
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EPERM') return
      throw err
    }

    if (created) {
      const res = await openReview(linkPath)
      expect(res.ok).toBe(false)
      expect(mockState.openPath).not.toHaveBeenCalled()
    }
  })
})
