import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChunkRanges, chooseStorageProvider, formatStorageBytes, storageFreeTierBytes, uploadChunkBytes, uploadFileError } from '../shared/storage.js'

test('prefers the provider with the most free space that can fit the file', () => {
  const providers = [
    { id: 'r2', ready: true, availableBytes: 1_000 },
    { id: 'neon', ready: true, availableBytes: 5_000 },
  ]
  assert.equal(chooseStorageProvider(providers, 4_000)?.id, 'neon')
  assert.equal(chooseStorageProvider(providers, 6_000), null)
})

test('does not select storage that cannot serve a public playback URL or report usage', () => {
  const providers = [
    { id: 'r2', ready: false, availableBytes: 10_000 },
    { id: 'neon', ready: true, usageError: 'list denied', availableBytes: 5_000 },
  ]
  assert.equal(chooseStorageProvider(providers, 100), null)
})

test('uses the documented free tier caps as byte limits', () => {
  assert.equal(storageFreeTierBytes.r2, 10_000_000_000)
  assert.equal(storageFreeTierBytes.neon, 5_000_000_000)
})

test('splits large files into ordered chunks and leaves a smaller last part', () => {
  const chunks = buildChunkRanges(uploadChunkBytes * 2 + 23)
  assert.deepEqual(chunks, [
    { start: 0, end: uploadChunkBytes, partNumber: 1 },
    { start: uploadChunkBytes, end: uploadChunkBytes * 2, partNumber: 2 },
    { start: uploadChunkBytes * 2, end: uploadChunkBytes * 2 + 23, partNumber: 3 },
  ])
  assert.deepEqual(buildChunkRanges(0), [])
})

test('formats storage usage and validates upload files', () => {
  assert.equal(formatStorageBytes(0), '0 B')
  assert.equal(formatStorageBytes(1_500_000_000), '1.50 GB')
  assert.equal(uploadFileError({ name: 'feature.mp4', type: 'video/mp4', size: 1 }), '')
  assert.match(uploadFileError({ name: 'notes.txt', type: 'text/plain', size: 8 }), /Choose a video file/)
  assert.match(uploadFileError({ name: 'empty.mp4', type: 'video/mp4', size: 0 }), /non-empty/)
})
