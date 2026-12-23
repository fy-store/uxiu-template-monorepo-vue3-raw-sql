import type { Context, Next } from 'koa'

/** IP请求记录 */
export interface IpRecord {
	/** 请求时间 */
	requestTime: number | string | Date
	/** 请求地址 */
	requestUrl?: string
	/** 请求方法 */
	requestMethod?: string
	/** 请求查询参数 */
	requestQuery?: Record<string, string | string[]>
	/** 请求体 */
	requestBody?: Record<string, any>
	/** 请求路由参数 */
	requestParams?: Record<string, any>
	/** 请求头 */
	requestHeaders?: Record<string, string>
}

/** 高频访问判定配置 */
export interface FrequentAccessOptions {
	/** 统计时间窗口(毫秒) */
	windowMs?: number
	/** 同一接口在时间窗口内允许的最大请求次数, 超过后标记为高风险IP */
	maxRequests?: number
}

/** 敏感信息判定配置 */
export interface SensitiveInfoOptions {
	/** 敏感字段名列表, 命中请求参数键名时判定为敏感信息 */
	fields?: string[]
	/** 敏感内容规则, 字符串按包含匹配, 正则按正则匹配 */
	patterns?: (string | RegExp)[]
}

/** 名单拦截配置 */
export interface NameListInterceptHandleOptions {
	/** 黑名单IP列表 */
	blacklistIps?: Set<string>
	/** 高风险IP列表 */
	highRiskIps?: Set<string>
	/** IP记录 */
	ipRecord?: Map<string, IpRecord[]>
	/** 高频访问判定配置 */
	frequentAccess?: FrequentAccessOptions
	/** 敏感接口列表, 字符串按路径前缀匹配, 正则按正则匹配 */
	sensitiveApis?: (string | RegExp)[]
	/** 敏感信息判定配置 */
	sensitiveInfo?: SensitiveInfoOptions
	/** 敏感访问达到该次数后标记为高风险IP */
	highRiskThreshold?: number
	/** 高风险IP敏感访问达到该次数后加入黑名单 */
	blacklistThreshold?: number
	/** 高风险标记保留时长(毫秒), 到期后由定时器移除 */
	highRiskDurationMs?: number
	/** 敏感记录保留时长(毫秒), 超时后由定时器释放 */
	recordRetentionMs?: number
	/** 清理敏感记录的定时器间隔(毫秒) */
	cleanupIntervalMs?: number
	/** 是否开启定时清理 */
	enableCleanupTimer?: boolean
}

/** 解析默认值后的名单拦截配置 */
export interface ResolvedNameListInterceptOptions {
	/** 黑名单IP列表 */
	blacklistIps: Set<string>
	/** 高风险IP列表 */
	highRiskIps: Set<string>
	/** IP记录 */
	ipRecord: Map<string, IpRecord[]>
	/** 高频访问判定配置 */
	frequentAccess: Required<FrequentAccessOptions>
	/** 敏感接口列表 */
	sensitiveApis: (string | RegExp)[]
	/** 敏感信息判定配置 */
	sensitiveInfo: Required<SensitiveInfoOptions>
	/** 敏感访问达到该次数后标记为高风险IP */
	highRiskThreshold: number
	/** 高风险IP敏感访问达到该次数后加入黑名单 */
	blacklistThreshold: number
	/** 高风险标记保留时长(毫秒) */
	highRiskDurationMs: number
	/** 敏感记录保留时长(毫秒) */
	recordRetentionMs: number
	/** 清理敏感记录的定时器间隔(毫秒) */
	cleanupIntervalMs: number
	/** 是否开启定时清理 */
	enableCleanupTimer: boolean
}

/** 默认名单拦截配置 */
export const defaultNameListInterceptConfig = {
	/** 高频访问判定配置 */
	frequentAccess: {
		/** 统计时间窗口(毫秒), 默认 1 分钟 */
		windowMs: 60_000,
		/** 同一接口在时间窗口内允许的最大请求次数, 超过 120 次请求判定为高频访问 */
		maxRequests: 120
	},
	/** 敏感接口列表, 默认不配置 */
	sensitiveApis: [] as (string | RegExp)[],
	/** 敏感信息判定配置 */
	sensitiveInfo: {
		/** 敏感字段名列表, 默认不配置 */
		fields: [] as string[],
		/** 敏感内容规则, 默认不配置 */
		patterns: [] as (string | RegExp)[]
	},
	/** 敏感访问达到 20 次后标记为高风险IP */
	highRiskThreshold: 20,
	/** 高风险IP敏感访问达到 10 次后加入黑名单 */
	blacklistThreshold: 10,
	/** 高风险标记保留 10 分钟 */
	highRiskDurationMs: 10 * 60_000,
	/** 敏感记录保留 10 分钟 */
	recordRetentionMs: 10 * 60_000,
	/** 每 10 分钟清理一次 */
	cleanupIntervalMs: 10 * 60_000,
	/** 默认开启定时清理 */
	enableCleanupTimer: true
}

/**
 * 将时间转换为时间戳
 * @param time 时间值
 * @returns 毫秒时间戳, 无法解析时返回 0
 */
function toTimestamp(time: number | string | Date): number {
	if (typeof time === 'number') return time
	if (time instanceof Date) return time.getTime()
	const timestamp = Date.parse(time)
	return Number.isNaN(timestamp) ? 0 : timestamp
}

/** 访问次数统计 */
interface AccessCount {
	/** 访问次数 */
	count: number
	/** 统计到期时间戳(毫秒) */
	expireAt: number
}

/** 序列化后的正则规则 */
export interface SerializedRegExpRule {
	/** 正则表达式源字符串 */
	source: string
	/** 正则表达式标志 */
	flags: string
}

/** 序列化后的规则 */
export type SerializedRule = string | SerializedRegExpRule

/** 名单拦截处理器状态快照 */
export interface NameListInterceptSnapshot {
	/** 黑名单IP列表 */
	blacklistIps: string[]
	/** 高风险IP列表 */
	highRiskIps: string[]
	/** IP请求记录 */
	ipRecord: Record<string, IpRecord[]>
	/** 高频访问判定配置 */
	frequentAccess: Required<FrequentAccessOptions>
	/** 敏感接口列表 */
	sensitiveApis: SerializedRule[]
	/** 敏感信息判定配置 */
	sensitiveInfo: {
		/** 敏感字段名列表 */
		fields: string[]
		/** 敏感内容规则 */
		patterns: SerializedRule[]
	}
	/** 敏感访问达到该次数后标记为高风险IP */
	highRiskThreshold: number
	/** 高风险IP敏感访问达到该次数后加入黑名单 */
	blacklistThreshold: number
	/** 高风险标记保留时长(毫秒) */
	highRiskDurationMs: number
	/** 敏感记录保留时长(毫秒) */
	recordRetentionMs: number
	/** 清理敏感记录的定时器间隔(毫秒) */
	cleanupIntervalMs: number
	/** 是否开启定时清理 */
	enableCleanupTimer: boolean
	/** 各IP对各接口的访问时间记录 */
	requestTimes: Record<string, Record<string, number[]>>
	/** 各IP敏感访问次数统计 */
	sensitiveAccessCounts: Record<string, AccessCount>
	/** 各高风险IP敏感访问次数统计 */
	highRiskSensitiveCounts: Record<string, AccessCount>
	/** 高风险IP标记到期时间 */
	highRiskExpireAt: Record<string, number>
}

/**
 * 序列化敏感规则
 * @param rule 字符串或正则规则
 * @returns 可JSON序列化的规则
 */
function serializeRule(rule: string | RegExp): SerializedRule {
	if (rule instanceof RegExp) {
		return {
			source: rule.source,
			flags: rule.flags
		}
	}
	return rule
}

/** 名单拦截处理器 */
export class NameListInterceptHandler {
	/** 解析默认值后的名单拦截配置 */
	data: ResolvedNameListInterceptOptions
	/** 各IP对各接口的访问时间记录, 用于高频访问判定 */
	private requestTimes = new Map<string, Map<string, number[]>>()
	/** 各IP敏感访问次数统计 */
	private sensitiveAccessCounts = new Map<string, AccessCount>()
	/** 各高风险IP敏感访问次数统计 */
	private highRiskSensitiveCounts = new Map<string, AccessCount>()
	/** 高风险IP标记到期时间 */
	private highRiskExpireAt = new Map<string, number>()
	/** 定时清理器 */
	private cleanupTimer?: ReturnType<typeof setInterval>

	/**
	 * 创建名单拦截处理器
	 * @param defaultData 名单拦截配置
	 */
	constructor(defaultData: NameListInterceptHandleOptions = {}) {
		this.data = {
			blacklistIps: defaultData.blacklistIps ?? new Set<string>(),
			highRiskIps: defaultData.highRiskIps ?? new Set<string>(),
			ipRecord: defaultData.ipRecord ?? new Map<string, IpRecord[]>(),
			frequentAccess: {
				...defaultNameListInterceptConfig.frequentAccess,
				...defaultData.frequentAccess
			},
			sensitiveApis: defaultData.sensitiveApis ?? defaultNameListInterceptConfig.sensitiveApis,
			sensitiveInfo: {
				fields: defaultData.sensitiveInfo?.fields ?? defaultNameListInterceptConfig.sensitiveInfo.fields,
				patterns: defaultData.sensitiveInfo?.patterns ?? defaultNameListInterceptConfig.sensitiveInfo.patterns
			},
			highRiskThreshold: defaultData.highRiskThreshold ?? defaultNameListInterceptConfig.highRiskThreshold,
			blacklistThreshold: defaultData.blacklistThreshold ?? defaultNameListInterceptConfig.blacklistThreshold,
			highRiskDurationMs: defaultData.highRiskDurationMs ?? defaultNameListInterceptConfig.highRiskDurationMs,
			recordRetentionMs: defaultData.recordRetentionMs ?? defaultNameListInterceptConfig.recordRetentionMs,
			cleanupIntervalMs: defaultData.cleanupIntervalMs ?? defaultNameListInterceptConfig.cleanupIntervalMs,
			enableCleanupTimer: defaultData.enableCleanupTimer ?? defaultNameListInterceptConfig.enableCleanupTimer
		}

		if (this.data.enableCleanupTimer && this.data.cleanupIntervalMs > 0) {
			this.startCleanupTimer()
		}
	}

	/**
	 * 判断IP是否在黑名单中
	 * @param ip IP地址
	 * @returns 是否为黑名单IP
	 */
	isBlacklistIp(ip: string): boolean | Promise<boolean> {
		return this.data.blacklistIps.has(ip)
	}

	/**
	 * 响应黑名单IP错误
	 * @param ctx Koa上下文
	 */
	blacklistIpError(ctx: Context): void | Promise<void> {
		ctx.status = 403
		ctx.body = {
			code: 403,
			msg: '拒绝服务'
		}
	}

	/**
	 * 将IP加入黑名单
	 * @param ip IP地址
	 */
	addBlacklistIp(ip: string): void | Promise<void> {
		this.data.blacklistIps.add(ip)
	}

	/**
	 * 将IP移出黑名单
	 * @param ip IP地址
	 */
	removeBlacklistIp(ip: string): void | Promise<void> {
		this.data.blacklistIps.delete(ip)
	}

	/**
	 * 判断IP是否为高风险IP
	 * @param ip IP地址
	 * @returns 是否为高风险IP
	 */
	isHighRiskIp(ip: string): boolean | Promise<boolean> {
		return this.data.highRiskIps.has(ip)
	}

	/**
	 * 响应高风险IP错误
	 * @param ctx Koa上下文
	 */
	highRiskIpError(ctx: Context): void | Promise<void> {
		ctx.status = 403
		ctx.body = {
			code: 403,
			msg: '访问异常, 请稍后再试'
		}
	}

	/**
	 * 将IP标记为高风险IP
	 * @param ip IP地址
	 */
	addHighRiskIp(ip: string): void | Promise<void> {
		this.data.highRiskIps.add(ip)
	}

	/**
	 * 将IP移出高风险列表
	 * @param ip IP地址
	 */
	removeHighRiskIp(ip: string): void | Promise<void> {
		this.data.highRiskIps.delete(ip)
	}

	/**
	 * 添加IP请求记录
	 * @param ip IP地址
	 * @param record 请求记录
	 */
	addIpRecord(ip: string, record: IpRecord): void | Promise<void> {
		const records = this.data.ipRecord.get(ip)
		if (records) {
			records.push(record)
		} else {
			this.data.ipRecord.set(ip, [record])
		}
	}

	/**
	 * 获取IP请求记录
	 * @param ip IP地址
	 * @returns IP请求记录列表
	 */
	getIpRecord(ip: string): IpRecord[] | Promise<IpRecord[]> {
		return this.data.ipRecord.get(ip) ?? []
	}

	/**
	 * 记录一次接口访问并返回是否超出高频访问阈值
	 * @param ip IP地址
	 * @param path 请求路径
	 * @param now 当前时间戳(毫秒)
	 * @returns 是否超出高频访问阈值
	 */
	recordAccess(ip: string, path: string, now = Date.now()): boolean {
		const { windowMs, maxRequests } = this.data.frequentAccess
		const normalizedPath = path.split('?')[0] || '/'
		const windowStart = now - windowMs
		let pathTimes = this.requestTimes.get(ip)
		if (!pathTimes) {
			pathTimes = new Map<string, number[]>()
			this.requestTimes.set(ip, pathTimes)
		}
		const times = (pathTimes.get(normalizedPath) ?? []).filter((time) => time >= windowStart)
		times.push(now)
		pathTimes.set(normalizedPath, times)
		return times.length > maxRequests
	}

	/**
	 * 判断是否访问敏感接口
	 * @param path 请求路径
	 * @returns 是否为敏感接口
	 */
	isSensitiveApi(path: string): boolean {
		const normalizedPath = path.split('?')[0] || '/'
		return this.data.sensitiveApis.some((rule) => {
			if (rule instanceof RegExp) {
				rule.lastIndex = 0
				return rule.test(normalizedPath)
			}
			if (!rule) return false
			const normalizedRule = rule.replace(/\/+$/, '') || '/'
			if (normalizedRule === '/') return true
			return normalizedPath === normalizedRule || normalizedPath.startsWith(`${normalizedRule}/`)
		})
	}

	/**
	 * 判断是否传入敏感信息
	 * @param input 待检查的请求数据
	 * @returns 是否包含敏感信息
	 */
	isSensitiveInfo(input: unknown): boolean {
		const fields = this.data.sensitiveInfo.fields.filter(Boolean).map((field) => field.toLowerCase())
		const patterns = this.data.sensitiveInfo.patterns.filter((pattern) => {
			if (typeof pattern === 'string') return pattern.length > 0
			return true
		})
		if (!fields.length && !patterns.length) return false

		const visited = new WeakSet<object>()
		const checkValue = (value: unknown): boolean => {
			if (typeof value === 'string') {
				return patterns.some((pattern) => this.matchPattern(value, pattern))
			}
			if (Array.isArray(value)) {
				return value.some(checkValue)
			}
			if (value && typeof value === 'object') {
				if (visited.has(value)) return false
				visited.add(value)
				return Object.entries(value).some(([key, val]) => {
					const lowerKey = key.toLowerCase()
					if (fields.some((field) => lowerKey.includes(field))) return true
					return checkValue(val)
				})
			}
			return false
		}

		return checkValue(input)
	}

	/**
	 * 匹配敏感内容规则
	 * @param value 待匹配字符串
	 * @param pattern 敏感内容规则
	 * @returns 是否匹配成功
	 */
	private matchPattern(value: string, pattern: string | RegExp): boolean {
		if (pattern instanceof RegExp) {
			pattern.lastIndex = 0
			return pattern.test(value)
		}
		return value.toLowerCase().includes(pattern.toLowerCase())
	}

	/**
	 * 记录一次敏感访问并返回累计次数
	 * @param ip IP地址
	 * @param now 当前时间戳(毫秒)
	 * @returns 累计敏感访问次数
	 */
	recordSensitiveAccess(ip: string, now = Date.now()): number {
		const existing = this.sensitiveAccessCounts.get(ip)
		const count = (existing && existing.expireAt > now ? existing.count : 0) + 1
		this.sensitiveAccessCounts.set(ip, {
			count,
			expireAt: now + this.data.recordRetentionMs
		})
		return count
	}

	/**
	 * 记录一次高风险IP的敏感访问并返回累计次数
	 * @param ip IP地址
	 * @param now 当前时间戳(毫秒)
	 * @returns 高风险状态下累计敏感访问次数
	 */
	recordHighRiskSensitiveAccess(ip: string, now = Date.now()): number {
		const existing = this.highRiskSensitiveCounts.get(ip)
		const count = (existing && existing.expireAt > now ? existing.count : 0) + 1
		this.highRiskSensitiveCounts.set(ip, {
			count,
			expireAt: now + this.data.recordRetentionMs
		})
		return count
	}

	/**
	 * 标记为高风险IP, 记录请求并设置定期移除时间
	 * @param ip IP地址
	 * @param record 请求记录
	 */
	async markHighRiskIp(ip: string, record?: IpRecord): Promise<void> {
		if (record) {
			await this.addIpRecord(ip, record)
		}
		await this.addHighRiskIp(ip)
		this.sensitiveAccessCounts.delete(ip)
		this.highRiskSensitiveCounts.delete(ip)
		this.highRiskExpireAt.set(ip, Date.now() + this.data.highRiskDurationMs)
	}

	/**
	 * 清理过期的访问记录、敏感记录及高风险标记
	 */
	async cleanup(): Promise<void> {
		const now = Date.now()

		const windowStart = now - this.data.frequentAccess.windowMs
		for (const [ip, pathTimes] of this.requestTimes) {
			for (const [path, times] of pathTimes) {
				const validTimes = times.filter((time) => time >= windowStart)
				if (validTimes.length) {
					pathTimes.set(path, validTimes)
				} else {
					pathTimes.delete(path)
				}
			}
			if (!pathTimes.size) {
				this.requestTimes.delete(ip)
			}
		}

		const recordExpireAt = now - this.data.recordRetentionMs
		for (const [ip, records] of this.data.ipRecord) {
			const validRecords = records.filter((record) => toTimestamp(record.requestTime) >= recordExpireAt)
			if (validRecords.length) {
				this.data.ipRecord.set(ip, validRecords)
			} else {
				this.data.ipRecord.delete(ip)
			}
		}

		for (const [ip, accessCount] of this.sensitiveAccessCounts) {
			if (accessCount.expireAt <= now) {
				this.sensitiveAccessCounts.delete(ip)
			}
		}

		for (const [ip, accessCount] of this.highRiskSensitiveCounts) {
			if (accessCount.expireAt <= now) {
				this.highRiskSensitiveCounts.delete(ip)
			}
		}

		for (const [ip, expireAt] of this.highRiskExpireAt) {
			if (expireAt <= now) {
				this.highRiskExpireAt.delete(ip)
				this.highRiskSensitiveCounts.delete(ip)
				await this.removeHighRiskIp(ip)
			}
		}
	}

	/**
	 * 启动定时清理
	 */
	startCleanupTimer(): void {
		if (this.cleanupTimer) return
		this.cleanupTimer = setInterval(() => {
			void this.cleanup()
		}, this.data.cleanupIntervalMs)
		this.cleanupTimer.unref?.()
	}

	/**
	 * 停止定时清理
	 */
	stopCleanupTimer(): void {
		if (!this.cleanupTimer) return
		clearInterval(this.cleanupTimer)
		this.cleanupTimer = undefined
	}

	/**
	 * 销毁处理器, 移除所有副作用(例如定时器)
	 */
	destroy(): void {
		this.stopCleanupTimer()
	}

	/**
	 * 获取可序列化的处理器状态快照
	 * @returns 包含所有数据的快照对象
	 */
	toJSON(): NameListInterceptSnapshot {
		return {
			blacklistIps: [...this.data.blacklistIps],
			highRiskIps: [...this.data.highRiskIps],
			ipRecord: Object.fromEntries(this.data.ipRecord),
			frequentAccess: { ...this.data.frequentAccess },
			sensitiveApis: this.data.sensitiveApis.map(serializeRule),
			sensitiveInfo: {
				fields: [...this.data.sensitiveInfo.fields],
				patterns: this.data.sensitiveInfo.patterns.map(serializeRule)
			},
			highRiskThreshold: this.data.highRiskThreshold,
			blacklistThreshold: this.data.blacklistThreshold,
			highRiskDurationMs: this.data.highRiskDurationMs,
			recordRetentionMs: this.data.recordRetentionMs,
			cleanupIntervalMs: this.data.cleanupIntervalMs,
			enableCleanupTimer: this.data.enableCleanupTimer,
			requestTimes: Object.fromEntries(
				[...this.requestTimes].map(([ip, pathTimes]) => [ip, Object.fromEntries(pathTimes)])
			),
			sensitiveAccessCounts: Object.fromEntries(
				[...this.sensitiveAccessCounts].map(([ip, accessCount]) => [ip, { ...accessCount }])
			),
			highRiskSensitiveCounts: Object.fromEntries(
				[...this.highRiskSensitiveCounts].map(([ip, accessCount]) => [ip, { ...accessCount }])
			),
			highRiskExpireAt: Object.fromEntries(this.highRiskExpireAt)
		}
	}
}

export interface NameListInterceptOptions {
	mountNameListInterceptHandler: boolean
}

/**
 * 名单拦截中间件
 * - 自动拦截黑名单IP
 * - 自动拦截高风险IP
 * - 敏感访问达到阈值后标记为高风险IP并限制访问
 * - 高风险IP多次敏感访问后加入黑名单
 * - 自动记录敏感及高风险IP请求
 * - 定时释放过期敏感记录及高风险标记
 * @param handler 名单拦截处理函数
 * @param options 配置选项
 * @returns 中间件函数
 */
export function nameListIntercept(handler: NameListInterceptHandler, options?: NameListInterceptOptions) {
	if (!(handler instanceof NameListInterceptHandler)) {
		throw new Error('handler must be instanceof NameListInterceptHandler')
	}
	return async (ctx: Context, next: Next) => {
		if (options?.mountNameListInterceptHandler) {
			ctx.nameListInterceptHandler = handler
		}
		const ip = ctx.ip
		if (await handler.isBlacklistIp(ip)) {
			await handler.blacklistIpError(ctx)
			return
		}

		const now = Date.now()
		const record: IpRecord = {
			requestTime: new Date(now),
			requestUrl: ctx.url,
			requestMethod: ctx.method,
			requestQuery: ctx.query as Record<string, string | string[]>,
			requestBody: ctx.request.body as Record<string, any>,
			requestParams: ctx.params,
			requestHeaders: ctx.headers as Record<string, string>
		}

		const isFrequent = handler.recordAccess(ip, ctx.path, now)
		const isSensitiveApi = handler.isSensitiveApi(ctx.path)
		const isSensitiveInfo = handler.isSensitiveInfo({
			query: ctx.query,
			params: ctx.params,
			body: ctx.request.body,
			headers: ctx.headers
		})
		const isSensitiveAccess = isFrequent || isSensitiveApi || isSensitiveInfo

		if (await handler.isHighRiskIp(ip)) {
			await handler.addIpRecord(ip, record)
			if (isSensitiveAccess) {
				const count = handler.recordHighRiskSensitiveAccess(ip, now)
				if (count >= handler.data.blacklistThreshold) {
					await handler.addBlacklistIp(ip)
					await handler.blacklistIpError(ctx)
					return
				}
			}
			await handler.highRiskIpError(ctx)
			return
		}

		if (isSensitiveAccess) {
			await handler.addIpRecord(ip, record)
			const count = handler.recordSensitiveAccess(ip, now)
			if (count >= handler.data.highRiskThreshold) {
				await handler.markHighRiskIp(ip)
				await handler.highRiskIpError(ctx)
				return
			}
		}

		await next()
	}
}
