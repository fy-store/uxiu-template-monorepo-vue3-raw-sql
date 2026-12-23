import type { Context, Next } from 'koa'
import type { ParsedUrlQuery } from 'node:querystring'
import { getType } from '@server/utils'
import { logger } from '@server/common/logger'
const riskLogger = logger.category('risk')

export interface RecordLog {
	requestId: string
	ip: string
	method: string
	url: string
	query: ParsedUrlQuery
	params: Record<string, string | string[]>
	requestContentType?: string
	requestBodyMetaInfo: {
		type: string
		keyLength?: number
	}
	requestBody?: any
	authorization?: string
	sessionId?: string
}

/**
 * 记录日志
 */
export function recordLog() {
	return async (ctx: Context, next: Next) => {
		const type = getType(ctx.request.body)
		const content: RecordLog = {
			requestId: ctx.requestId,
			ip: ctx.ip,
			authorization: ctx.header.authorization,
			sessionId: ctx.identitySessionId,
			method: ctx.method,
			url: ctx.url,
			query: ctx.query,
			params: ctx.params,
			requestContentType: ctx.request.type,
			requestBodyMetaInfo: {
				type,
				keyLength:
					type === 'array'
						? (ctx.request.body as any[]).length
						: type === 'object'
							? Object.keys(ctx.request.body as object).length
							: undefined
			}
		}
		ctx.logger!.access.info(content)

		try {
			await next()
		} finally {
			content.requestBody = ctx.request.body
			ctx.logger!.business.info(content)
			// 黑名单和敏感IP写入提交参数并记录风险日志
			if (ctx.nameListInterceptHandler) {
				if (ctx.nameListInterceptHandler.isBlacklistIp(ctx.ip) || ctx.nameListInterceptHandler.isHighRiskIp(ctx.ip)) {
					riskLogger.info(content)
				}
			}
		}
	}
}
