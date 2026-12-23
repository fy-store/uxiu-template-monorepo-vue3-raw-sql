import type { Context } from 'koa'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
	defaultNameListInterceptConfig,
	NameListInterceptHandler,
	nameListIntercept
} from './index'

interface CtxOptions {
	ip?: string
	path?: string
	method?: string
	query?: Record<string, any>
	body?: any
	params?: Record<string, any>
	headers?: Record<string, any>
}

function createCtx(options: CtxOptions = {}): Context {
	const path = options.path ?? '/api/v1/test'
	return {
		ip: options.ip ?? '127.0.0.1',
		path,
		url: path,
		method: options.method ?? 'GET',
		query: options.query ?? {},
		request: { body: options.body ?? {} },
		params: options.params ?? {},
		headers: options.headers ?? {},
		status: 200,
		body: undefined
	} as unknown as Context
}

function createHandler(options: ConstructorParameters<typeof NameListInterceptHandler>[0] = {}) {
	return new NameListInterceptHandler({
		enableCleanupTimer: false,
		...options
	})
}

describe('NameListInterceptHandler 基础方法', () => {
	it('使用默认配置', () => {
		const handler = new NameListInterceptHandler({ enableCleanupTimer: false })
		expect(handler.data.frequentAccess).toEqual(defaultNameListInterceptConfig.frequentAccess)
		expect(handler.data.highRiskThreshold).toBe(defaultNameListInterceptConfig.highRiskThreshold)
		expect(handler.data.blacklistThreshold).toBe(defaultNameListInterceptConfig.blacklistThreshold)
		expect(handler.data.highRiskDurationMs).toBe(defaultNameListInterceptConfig.highRiskDurationMs)
		expect(handler.data.recordRetentionMs).toBe(defaultNameListInterceptConfig.recordRetentionMs)
		expect(handler.data.cleanupIntervalMs).toBe(defaultNameListInterceptConfig.cleanupIntervalMs)
		expect(handler.data.enableCleanupTimer).toBe(false)
	})

	it('合并传入配置', () => {
		const handler = createHandler({
			frequentAccess: { maxRequests: 3 },
			sensitiveApis: ['/api/v1/login'],
			sensitiveInfo: { fields: ['password'] },
			highRiskThreshold: 2,
			blacklistThreshold: 4,
			highRiskDurationMs: 1000,
			recordRetentionMs: 2000,
			cleanupIntervalMs: 3000
		})
		expect(handler.data.frequentAccess).toEqual({
			windowMs: defaultNameListInterceptConfig.frequentAccess.windowMs,
			maxRequests: 3
		})
		expect(handler.data.sensitiveApis).toEqual(['/api/v1/login'])
		expect(handler.data.sensitiveInfo).toEqual({ fields: ['password'], patterns: [] })
		expect(handler.data.highRiskThreshold).toBe(2)
		expect(handler.data.blacklistThreshold).toBe(4)
		expect(handler.data.highRiskDurationMs).toBe(1000)
		expect(handler.data.recordRetentionMs).toBe(2000)
		expect(handler.data.cleanupIntervalMs).toBe(3000)
	})

	it('管理黑名单IP', async () => {
		const handler = createHandler()
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)
		await handler.addBlacklistIp('1.1.1.1')
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(true)
		await handler.removeBlacklistIp('1.1.1.1')
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)
	})

	it('管理高风险IP', async () => {
		const handler = createHandler()
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)
		await handler.addHighRiskIp('1.1.1.1')
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
		await handler.removeHighRiskIp('1.1.1.1')
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)
	})

	it('管理IP请求记录', async () => {
		const handler = createHandler()
		expect(await handler.getIpRecord('1.1.1.1')).toEqual([])
		const record = { requestTime: new Date(), requestUrl: '/api/v1/test' }
		await handler.addIpRecord('1.1.1.1', record)
		await handler.addIpRecord('1.1.1.1', record)
		expect(await handler.getIpRecord('1.1.1.1')).toEqual([record, record])
	})

	it('响应黑名单与高风险IP错误', async () => {
		const handler = createHandler()
		const blacklistCtx = createCtx()
		await handler.blacklistIpError(blacklistCtx)
		expect(blacklistCtx.status).toBe(403)
		expect(blacklistCtx.body).toEqual({ code: 403, msg: '拒绝服务' })

		const highRiskCtx = createCtx()
		await handler.highRiskIpError(highRiskCtx)
		expect(highRiskCtx.status).toBe(403)
		expect(highRiskCtx.body).toEqual({ code: 403, msg: '访问异常, 请稍后再试' })
	})
})

describe('NameListInterceptHandler 访问判定', () => {
	it('同一接口高频访问达到阈值', () => {
		const handler = createHandler({ frequentAccess: { windowMs: 1000, maxRequests: 2 } })
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 0)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 100)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 200)).toBe(true)
	})

	it('不同接口分别统计访问次数', () => {
		const handler = createHandler({ frequentAccess: { windowMs: 1000, maxRequests: 1 } })
		expect(handler.recordAccess('1.1.1.1', '/api/v1/a', 0)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/b', 100)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/a', 200)).toBe(true)
	})

	it('超出时间窗口后重新计数', () => {
		const handler = createHandler({ frequentAccess: { windowMs: 1000, maxRequests: 1 } })
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 0)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 100)).toBe(true)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test', 2000)).toBe(false)
	})

	it('访问路径会忽略查询参数', () => {
		const handler = createHandler({ frequentAccess: { windowMs: 1000, maxRequests: 1 } })
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test?a=1', 0)).toBe(false)
		expect(handler.recordAccess('1.1.1.1', '/api/v1/test?b=2', 100)).toBe(true)
	})

	it('判断敏感接口', () => {
		const handler = createHandler({
			sensitiveApis: ['/api/v1/admin', /^\/api\/v1\/debug\/\d+$/]
		})
		expect(handler.isSensitiveApi('/api/v1/admin')).toBe(true)
		expect(handler.isSensitiveApi('/api/v1/admin/users')).toBe(true)
		expect(handler.isSensitiveApi('/api/v1/admin?x=1')).toBe(true)
		expect(handler.isSensitiveApi('/api/v1/administrator')).toBe(false)
		expect(handler.isSensitiveApi('/api/v1/debug/123')).toBe(true)
		expect(handler.isSensitiveApi('/api/v1/debug/abc')).toBe(false)
	})

	it('敏感接口规则为根路径时匹配所有接口', () => {
		const handler = createHandler({ sensitiveApis: ['/'] })
		expect(handler.isSensitiveApi('/api/v1/test')).toBe(true)
	})

	it('判断敏感信息字段与内容', () => {
		const handler = createHandler({
			sensitiveInfo: {
				fields: ['password', 'secret'],
				patterns: ['id-card', /^token-\d+$/]
			}
		})
		expect(handler.isSensitiveInfo({ user: { password: '123' } })).toBe(true)
		expect(handler.isSensitiveInfo({ list: [{ SECRET_KEY: 'x' }] })).toBe(true)
		expect(handler.isSensitiveInfo({ value: 'my-id-card-number' })).toBe(true)
		expect(handler.isSensitiveInfo({ value: 'TOKEN-123' })).toBe(false)
		expect(handler.isSensitiveInfo({ value: 'token-123' })).toBe(true)
		expect(handler.isSensitiveInfo({ value: 'normal' })).toBe(false)
		expect(handler.isSensitiveInfo('plain id-card')).toBe(true)
		expect(handler.isSensitiveInfo(123)).toBe(false)
	})

	it('未配置敏感信息规则时不判定为敏感', () => {
		const handler = createHandler()
		expect(handler.isSensitiveInfo({ password: '123', value: 'token-1' })).toBe(false)
	})

	it('敏感信息检测支持循环引用', () => {
		const handler = createHandler({ sensitiveInfo: { fields: ['password'] } })
		const input: Record<string, any> = { a: 1 }
		input.self = input
		expect(handler.isSensitiveInfo(input)).toBe(false)
		input.password = '123'
		expect(handler.isSensitiveInfo(input)).toBe(true)
	})
})

describe('NameListInterceptHandler 敏感访问与清理', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('统计敏感访问次数并在过期后重置', () => {
		const handler = createHandler({ recordRetentionMs: 1000 })
		const now = Date.now()
		expect(handler.recordSensitiveAccess('1.1.1.1', now)).toBe(1)
		expect(handler.recordSensitiveAccess('1.1.1.1', now + 100)).toBe(2)
		expect(handler.recordSensitiveAccess('1.1.1.1', now + 1200)).toBe(1)
	})

	it('统计高风险IP敏感访问次数', () => {
		const handler = createHandler({ recordRetentionMs: 1000 })
		const now = Date.now()
		expect(handler.recordHighRiskSensitiveAccess('1.1.1.1', now)).toBe(1)
		expect(handler.recordHighRiskSensitiveAccess('1.1.1.1', now + 100)).toBe(2)
		expect(handler.recordHighRiskSensitiveAccess('1.1.1.1', now + 1200)).toBe(1)
	})

	it('标记高风险IP时记录请求但不加入黑名单', async () => {
		const handler = createHandler({ highRiskDurationMs: 1000, recordRetentionMs: 1000 })
		handler.recordSensitiveAccess('1.1.1.1')
		await handler.markHighRiskIp('1.1.1.1', {
			requestTime: new Date(),
			requestUrl: '/api/v1/test'
		})
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)
		expect(await handler.getIpRecord('1.1.1.1')).toHaveLength(1)
		expect(handler.recordSensitiveAccess('1.1.1.1')).toBe(1)
	})

	it('清理过期的访问记录、敏感记录与计数', async () => {
		const handler = createHandler({
			frequentAccess: { windowMs: 1000, maxRequests: 10 },
			recordRetentionMs: 1000
		})
		handler.recordAccess('1.1.1.1', '/api/v1/test')
		await handler.addIpRecord('1.1.1.1', {
			requestTime: new Date(),
			requestUrl: '/api/v1/test'
		})
		handler.recordSensitiveAccess('1.1.1.1')
		handler.recordHighRiskSensitiveAccess('1.1.1.1')

		vi.advanceTimersByTime(1001)
		await handler.cleanup()

		expect((handler as any).requestTimes.size).toBe(0)
		expect(await handler.getIpRecord('1.1.1.1')).toEqual([])
		expect((handler as any).sensitiveAccessCounts.size).toBe(0)
		expect((handler as any).highRiskSensitiveCounts.size).toBe(0)
	})

	it('清理到期后移除高风险标记', async () => {
		const handler = createHandler({ highRiskDurationMs: 1000, recordRetentionMs: 5000 })
		await handler.addHighRiskIp('1.1.1.1')
		await handler.markHighRiskIp('1.1.1.1')
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)

		vi.advanceTimersByTime(999)
		await handler.cleanup()
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)

		vi.advanceTimersByTime(1)
		await handler.cleanup()
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)
		expect((handler as any).highRiskExpireAt.size).toBe(0)
	})

	it('定时清理器按间隔执行且销毁后停止', async () => {
		const handler = new NameListInterceptHandler({ cleanupIntervalMs: 1000 })
		const cleanupSpy = vi.spyOn(handler, 'cleanup').mockResolvedValue()

		vi.advanceTimersByTime(1000)
		expect(cleanupSpy).toHaveBeenCalledTimes(1)

		handler.destroy()
		vi.advanceTimersByTime(3000)
		expect(cleanupSpy).toHaveBeenCalledTimes(1)
		expect((handler as any).cleanupTimer).toBeUndefined()
	})

	it('关闭定时清理时不启动定时器', () => {
		const handler = new NameListInterceptHandler({ enableCleanupTimer: false })
		expect((handler as any).cleanupTimer).toBeUndefined()
	})

	it('销毁处理器时停止定时清理且可重复调用', () => {
		const handler = new NameListInterceptHandler({ cleanupIntervalMs: 1000 })
		expect((handler as any).cleanupTimer).toBeDefined()
		handler.destroy()
		expect((handler as any).cleanupTimer).toBeUndefined()
		expect(() => handler.destroy()).not.toThrow()
	})

	it('序列化处理器中的所有数据为JSON字符串', async () => {
		const handler = createHandler({
			sensitiveApis: ['/api/v1/admin', /^\/api\/v1\/debug\/\d+$/i],
			sensitiveInfo: { fields: ['password'], patterns: [/token-\d+/g] },
			highRiskThreshold: 2,
			blacklistThreshold: 3
		})
		await handler.addBlacklistIp('1.1.1.1')
		await handler.addHighRiskIp('2.2.2.2')
		await handler.addIpRecord('1.1.1.1', {
			requestTime: new Date(),
			requestUrl: '/api/v1/test'
		})
		handler.recordAccess('1.1.1.1', '/api/v1/test')
		handler.recordSensitiveAccess('1.1.1.1')
		handler.recordHighRiskSensitiveAccess('2.2.2.2')
		await handler.markHighRiskIp('3.3.3.3')

		const snapshot = JSON.parse(JSON.stringify(handler.toJSON()))

		expect(snapshot.blacklistIps).toEqual(['1.1.1.1'])
		expect(snapshot.highRiskIps).toEqual(['2.2.2.2', '3.3.3.3'])
		expect(snapshot.ipRecord['1.1.1.1']).toHaveLength(1)
		expect(snapshot.frequentAccess).toEqual(handler.data.frequentAccess)
		expect(snapshot.sensitiveApis).toEqual([
			'/api/v1/admin',
			{ source: '^\\/api\\/v1\\/debug\\/\\d+$', flags: 'i' }
		])
		expect(snapshot.sensitiveInfo).toEqual({
			fields: ['password'],
			patterns: [{ source: 'token-\\d+', flags: 'g' }]
		})
		expect(snapshot.highRiskThreshold).toBe(2)
		expect(snapshot.blacklistThreshold).toBe(3)
		expect(snapshot.requestTimes['1.1.1.1']['/api/v1/test']).toHaveLength(1)
		expect(snapshot.sensitiveAccessCounts['1.1.1.1'].count).toBe(1)
		expect(snapshot.highRiskSensitiveCounts['2.2.2.2'].count).toBe(1)
		expect(snapshot.highRiskExpireAt['3.3.3.3']).toBeGreaterThan(Date.now())
	})
})

describe('nameListIntercept 中间件', () => {
	let logSpy: ReturnType<typeof vi.spyOn>

	beforeEach(() => {
		logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
	})

	afterEach(() => {
		logSpy.mockRestore()
	})

	it('handler 类型不合法时抛出错误', () => {
		expect(() => nameListIntercept({} as NameListInterceptHandler)).toThrow(
			'handler must be instanceof NameListInterceptHandler'
		)
	})

	it('正常请求放行并调用 next', async () => {
		const handler = createHandler()
		const middleware = nameListIntercept(handler)
		const ctx = createCtx()
		const next = vi.fn(async () => {})
		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		expect(ctx.status).toBe(200)
	})

	it('黑名单IP直接拒绝且不调用 next', async () => {
		const handler = createHandler()
		await handler.addBlacklistIp('1.1.1.1')
		const middleware = nameListIntercept(handler)
		const ctx = createCtx({ ip: '1.1.1.1' })
		const next = vi.fn(async () => {})
		await middleware(ctx, next)
		expect(next).not.toHaveBeenCalled()
		expect(ctx.status).toBe(403)
		expect(ctx.body).toEqual({ code: 403, msg: '拒绝服务' })
	})

	it('敏感访问达到阈值后标记为高风险IP并拒绝访问', async () => {
		const handler = createHandler({
			highRiskThreshold: 2,
			blacklistThreshold: 2,
			sensitiveApis: ['/api/v1/sensitive']
		})
		const middleware = nameListIntercept(handler)
		const next = vi.fn(async () => {})
		const ctx = createCtx({ ip: '1.1.1.1', path: '/api/v1/sensitive' })

		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		expect(ctx.status).toBe(200)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)
		expect(await handler.getIpRecord('1.1.1.1')).toHaveLength(1)

		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		expect(ctx.status).toBe(403)
		expect(ctx.body).toEqual({ code: 403, msg: '访问异常, 请稍后再试' })
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)
		expect(await handler.getIpRecord('1.1.1.1')).toHaveLength(2)
	})

	it('高风险IP多次敏感访问后才加入黑名单', async () => {
		const handler = createHandler({
			highRiskThreshold: 2,
			blacklistThreshold: 2,
			sensitiveApis: ['/api/v1/sensitive']
		})
		const middleware = nameListIntercept(handler)
		const next = vi.fn(async () => {})
		const ctx = createCtx({ ip: '1.1.1.1', path: '/api/v1/sensitive' })

		// 前两次敏感访问达到高风险阈值
		await middleware(ctx, next)
		await middleware(ctx, next)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)

		// 高风险状态下普通请求仅记录并拦截，不计入敏感访问
		const normalCtx = createCtx({ ip: '1.1.1.1', path: '/api/v1/normal' })
		await middleware(normalCtx, next)
		expect(normalCtx.status).toBe(403)
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)
		expect(await handler.getIpRecord('1.1.1.1')).toHaveLength(3)

		// 高风险状态下第一次敏感访问仍未加入黑名单
		await middleware(ctx, next)
		expect(ctx.status).toBe(403)
		expect(ctx.body).toEqual({ code: 403, msg: '访问异常, 请稍后再试' })
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(false)

		// 高风险状态下第二次敏感访问后加入黑名单
		await middleware(ctx, next)
		expect(ctx.status).toBe(403)
		expect(ctx.body).toEqual({ code: 403, msg: '拒绝服务' })
		expect(await handler.isBlacklistIp('1.1.1.1')).toBe(true)
	})

	it('传入敏感信息触发高风险判定', async () => {
		const handler = createHandler({
			highRiskThreshold: 2,
			sensitiveInfo: { fields: ['password'] }
		})
		const middleware = nameListIntercept(handler)
		const next = vi.fn(async () => {})
		const ctx = createCtx({ ip: '1.1.1.1', body: { password: '123456' } })

		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)

		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		expect(ctx.status).toBe(403)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
	})

	it('同一接口高频访问触发高风险判定', async () => {
		const handler = createHandler({
			frequentAccess: { windowMs: 60_000, maxRequests: 1 },
			highRiskThreshold: 2
		})
		const middleware = nameListIntercept(handler)
		const next = vi.fn(async () => {})
		const ctx = createCtx({ ip: '1.1.1.1', path: '/api/v1/frequent' })

		// 第一次访问未超阈值
		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(1)
		// 第二次访问超出高频阈值，敏感访问计数为 1，仍放行
		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(2)
		// 第三次访问再次超出高频阈值，达到高风险阈值
		await middleware(ctx, next)
		expect(next).toHaveBeenCalledTimes(2)
		expect(ctx.status).toBe(403)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(true)
	})

	it('不同接口高频访问互不影响', async () => {
		const handler = createHandler({
			frequentAccess: { windowMs: 60_000, maxRequests: 1 },
			highRiskThreshold: 2
		})
		const middleware = nameListIntercept(handler)
		const next = vi.fn(async () => {})
		await middleware(createCtx({ ip: '1.1.1.1', path: '/api/v1/a' }), next)
		await middleware(createCtx({ ip: '1.1.1.1', path: '/api/v1/b' }), next)
		await middleware(createCtx({ ip: '1.1.1.1', path: '/api/v1/c' }), next)
		expect(next).toHaveBeenCalledTimes(3)
		expect(await handler.isHighRiskIp('1.1.1.1')).toBe(false)
	})

	it('记录高风险IP的请求详情', async () => {
		const handler = createHandler({ sensitiveApis: ['/api/v1/sensitive'] })
		await handler.addHighRiskIp('1.1.1.1')
		const middleware = nameListIntercept(handler)
		const ctx = createCtx({
			ip: '1.1.1.1',
			path: '/api/v1/sensitive',
			method: 'POST',
			query: { a: '1' },
			body: { b: 2 },
			params: { id: '3' },
			headers: { 'x-test': '4' }
		})
		await middleware(ctx, vi.fn(async () => {}))

		const [record] = await handler.getIpRecord('1.1.1.1')
		expect(record).toMatchObject({
			requestUrl: '/api/v1/sensitive',
			requestMethod: 'POST',
			requestQuery: { a: '1' },
			requestBody: { b: 2 },
			requestParams: { id: '3' },
			requestHeaders: { 'x-test': '4' }
		})
		expect(record?.requestTime).toBeInstanceOf(Date)
	})
})
