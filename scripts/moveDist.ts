import { FileManage } from '../packages/server/src/utils/FileManage'
import path from 'node:path'
import { styleText } from 'node:util'
import { create } from 'tar'
import { name, description, version } from '../package.json'

const fm = new FileManage()
try {
	const root = process.cwd()
	console.log('')
	console.log(styleText('green', `正在整合文件...`))
	console.log('')
	const target = path.join(root, '/dist')
	if (fm.isDirExistSync(target)) {
		const children = fm.getDirChildrenSync(target)
		const fileterPathInfo = children.filter((it) => {
			if (it.isDirectory && it.name === 'node_modules') {
				return false
			}
			if (it.isFile && (it.name === 'package-lock.json' || it.name === 'pnpm-lock.yaml' || it.name === 'yarn.lock')) {
				return false
			}
			return true
		})
		await Promise.all(
			fileterPathInfo.map((it) => {
				return fm.remove(path.join(it.parentPath, it.name))
			})
		)
	}
	fm.createDirSync(root, '/dist')
	// 移动 server
	await fm.moveChildren(path.join(root, '/packages/server/dist'), target, { replace: true })
	// 移动 admin-web
	await fm.moveChildren(path.join(root, '/packages/admin-web/dist'), path.join(root, '/dist/public'), { replace: true })
	// 移动 web-app
	await fm.moveChildren(path.join(root, '/packages/mobile-web/dist'), path.join(root, '/dist/public/m'), {
		replace: true
	})
	const pack = JSON.parse(await fm.readToText(path.join(root, '/dist/package.json')))
	pack.name = name
	pack.description = description
	pack.version = version
	await fm.writeFileFromText(path.join(root, '/dist/package.json'), JSON.stringify(pack, null, 2))
	// 打包 .tar.gz
	const isFirst = process.env.BUILD_MODE === 'first'
	const archiveName = `${name}-${version}.tar.gz`
	const archivePath = path.join(target, archiveName)
	if (fm.isFileExistSync(archivePath)) {
		await fm.remove(archivePath)
	}
	const excludeNames = isFirst ? [archiveName] : [archiveName, 'sys.config.json5', 'node_modules']
	await create(
		{
			gzip: true,
			cwd: target,
			file: archivePath,
			filter: (p) => !excludeNames.includes(path.posix.basename(p.replaceAll('\\', '/')))
		},
		['.']
	)
	if (isFirst) {
		console.log(styleText('green', `本次 .tar.gz 打包包含所有文件, 若需排除 sys.config.json5, 请执行 pnpm build`))
	} else {
		console.log(styleText('green', `本次 .tar.gz 打包不包含 sys.config.json5, 若需包含, 请执行 pnpm build:first`))
	}
	console.log('')
	console.log(styleText('green', `整合完成: ${path.join(root, 'dist').replaceAll('\\', '/')}`))
	console.log('')
	console.log(styleText('green', `已打包: ${archivePath.replaceAll('\\', '/')}`))
	console.log('')
	process.exit(0)
} catch (error) {
	console.error(error)
	process.exit(1)
}
