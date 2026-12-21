import type { Next, Context } from 'koa'
import type { IdentitySession as SessionType } from '@server/config'
import { DbSessionInfo } from '@server/db'
import { SessionStore, everydayTask } from 'uxiu'
import { sys } from '@server/config'

export const sessionStore = new SessionStore().create<SessionType>({
	store: {
		async add(id, value) {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			await sessionInfo.create(id, value)
			const result = await sessionInfo.get(id)
			await sessionInfo.submit()
			return result.value
		},

		async get(id) {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			const result = await sessionInfo.get(id)
			return result.value
		},

		async set(id, value) {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			await sessionInfo.update(id, value)
			const result = await sessionInfo.get(id)
			await sessionInfo.submit()
			return result.value
		},

		async del(id) {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			await sessionInfo.del(id)
			const data = await sessionInfo.get(id)
			await sessionInfo.submit()
			return data.value
		},
		async each(fn) {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			const data = await sessionInfo.getList()
			data.forEach(async (item) => {
				fn(item.id, item.value)
			})
		},
		async length() {
			using sessionInfo = new DbSessionInfo({ ctx: null })
			const data = await sessionInfo.getCount()
			return data.count
		}
	}
})

// 定时清理过期的会话
setTimeout(() => {
	everydayTask(
		async () => {
			const now = Date.now()
			await sessionStore.each(async (id, value) => {
				if (now - value.latelyOperationTimer > sys.config.loginVerify.expireInterval) {
					await sessionStore.del(id)
				}
			})
		},
		{
			hour: 2,
			exceedImmediatelyExecute: true
		}
	)
}, 0)

/**
 * 注入身份会话仓库
 */
export function identitySession() {
	return async (ctx: Context, next: Next) => {
		ctx.identitySessionStore = sessionStore
		await next()
	}
}
