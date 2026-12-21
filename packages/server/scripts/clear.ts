import fs from 'node:fs'
import path from 'node:path'
import { name, version } from '../../../package.json'
import { styleText } from 'node:util'

const archiveName = `${name}-${version}.tar.gz`
const clearItems = ['common/', 'public/', 'scripts/', 'src/', 'packages/', 'package.json', 'package.js', archiveName]

const warningPaths = ['/', '/home', '/root', '/etc']
async function clear() {
	const root = process.cwd().replaceAll('\\', '/')
	if (warningPaths.includes(root)) {
		console.log(styleText('yellow', '警告: 当前目录不是项目根目录，为避免误操作, 不允许执行清除操作'))
		return
	}
	await Promise.all(
		clearItems.map((it) => {
			return fs.promises.rm(path.join(root, it), { recursive: true, force: true })
		})
	)
}

await clear()
