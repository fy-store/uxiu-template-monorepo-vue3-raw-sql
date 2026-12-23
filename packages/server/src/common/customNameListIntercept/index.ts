import { NameListInterceptHandler } from '@server/middleware'
import { sys } from '@server/config'
import fs from 'fs/promises'
import { FileManage } from '@server/utils'
import path from 'path'

export const blacklistPath = path.join(process.cwd(), sys.config.nameList.storage.blacklist)
// 持久化黑白名中间件
export class CustomNameListInterceptHandler extends NameListInterceptHandler {
	isSensitiveApi(path: string): boolean {
		const r = sys.config.nameList.sensitiveApis.some((item) => path.includes(item))
		if (r) return r
		return super.isSensitiveApi(path)
	}

	async addBlacklistIp(ip: string): Promise<void> {
		await fs.mkdir(path.dirname(blacklistPath), { recursive: true })
		await fs.appendFile(blacklistPath, `${ip}\n`)
		return super.addBlacklistIp(ip)
	}

	async removeBlacklistIp(ip: string): Promise<void> {
		try {
			const content = await fs.readFile(blacklistPath, 'utf8')
			const lines = content.split(/\r?\n/).filter((line) => line.trim() && line.trim() !== ip)
			await fs.writeFile(blacklistPath, lines.length ? `${lines.join('\n')}\n` : '')
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
		}
		await super.removeBlacklistIp(ip)
	}
}

export async function getBlacklistIps() {
	const blacklistIps = new Set<string>()
	if (!(await new FileManage().isFileExist(blacklistPath))) return blacklistIps
	const content = await fs.readFile(blacklistPath, 'utf8')
	for (const line of content.split(/\r?\n/)) {
		const ip = line.trim()
		if (ip) blacklistIps.add(ip)
	}
	return blacklistIps
}
