import fs from 'node:fs'
import path from 'node:path'
import { name, version } from '../../../package.json'

const archiveName = `${name}-${version}.tar.gz`
const clearItems = ['common/', 'public/', 'scripts/', 'src/', 'packages/', 'package.json', 'package.js', archiveName]

async function clear() {
	const root = process.cwd()
	await Promise.all(
		clearItems.map((it) => {
			return fs.promises.rm(path.join(root, it), { recursive: true, force: true })
		})
	)
}

await clear()
