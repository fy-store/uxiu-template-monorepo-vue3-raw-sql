import type { NameListInterceptHandler } from './index'

declare module 'koa' {
	interface Context {
		/** 名单拦截处理实例 */
		nameListInterceptHandler?: NameListInterceptHandler
	}

	interface DefaultContext {
		/** 名单拦截处理实例 */
		nameListInterceptHandler?: NameListInterceptHandler
	}

	interface Request {
		/** 名单拦截处理实例 */
		nameListInterceptHandler?: NameListInterceptHandler
	}
}

export {}
